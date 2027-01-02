const { Router } = require('express');
const { z } = require('zod');
const db = require('../../config/db');
const ApiError = require('../../utils/ApiError');
const { validate } = require('../../middleware/validate');
const { ok, created } = require('../../utils/response');
const { listQuerySchema, idParam, optionalId, runList } = require('../../utils/list');
const { num } = require('../../utils/helpers');
const { allow } = require('./gpAccess');
const { P, R } = require('./n9');
const C = require('./constants');
const { checkFyDate, optRealDate } = require('./fyDate');
const { insertId, textSql } = require('../../db/dialect');

/**
 * नमुना १२ — आकस्मित खर्चाचे प्रमाणक. Amounts follow the legacy form:
 *   base          = rate × quantity (or typed directly)
 *   additions     = base × cgst% , base × sgst% , security deposit, labour cess, insurance, royalty, other, fees
 *   bill          = base + additions
 *   deductions    = base × gst% , base × income-tax% , base × security% , base × labour% , base × insurance% , royalty, other
 *   payable       = bill − deductions;  paid = payable unless typed lower
 * The server recomputes every figure from the inputs; the client only previews.
 */
const router = Router({ mergeParams: true });

const blank = (v) => (v === '' || v === null ? undefined : v);
const amt = z.coerce.number().min(0, 'रक्कम ० किंवा जास्त').max(99_999_999);
const pct = z.coerce.number().min(0, '० ते १००').max(100, '० ते १००');
const optStr = (max) => z.preprocess(blank, z.string().trim().max(max).optional()).transform((v) => v ?? null);
const optDate = z.preprocess(blank, z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional()).transform((v) => v ?? null);
const optId = z.preprocess(blank, z.coerce.number().int().positive().optional()).transform((v) => v ?? null);
const optNum = (max) => z.preprocess(blank, z.coerce.number().min(0).max(max).optional()).transform((v) => v ?? null);
const defAmt = z.preprocess((v) => (v === '' || v === null || v === undefined ? 0 : v), amt);
const defPct = z.preprocess((v) => (v === '' || v === null || v === undefined ? 0 : v), pct);

const voucherSchema = z
  .object({
    financialYearId: z.coerce.number({ message: 'आर्थिक वर्ष निवडा' }).int().positive('आर्थिक वर्ष निवडा'),
    fundId: z.coerce.number({ message: 'फंडाचे नाव निवडा' }).int().positive('फंडाचे नाव निवडा'),
    voucherNo: z.preprocess(blank, z.coerce.number().int().positive('व्हा. क्र. आवश्यक').max(999_999).optional()),
    expenseDate: z.string({ message: 'खर्च दिनांक आवश्यक' }).regex(/^\d{4}-\d{2}-\d{2}$/, 'खर्च दिनांक आवश्यक'),
    supplierId: optId,
    payeeName: optStr(150),
    accountId: z.coerce.number({ message: 'खाते नाव निवडा' }).int().positive('खाते नाव निवडा'),
    expenseType: z.enum(C.values(C.EXPENSE_TYPES), { message: 'खर्च प्रकार निवडा' }),
    purpose: z.string({ message: 'कोणत्या कारणासाठी ते लिहा' }).trim().min(1, 'कोणत्या कारणासाठी ते लिहा').max(255),
    resolutionNo: optStr(60),
    resolutionDate: optRealDate,
    budgetProvision: defAmt,
    previousExpense: defAmt,
    itemId: optId,
    itemName: optStr(150),
    unit: optStr(20),
    rate: optNum(99_999_999),
    quantity: optNum(9_999_999),
    baseAmount: defAmt,
    cgstPct: defPct,
    sgstPct: defPct,
    securityDeposit: defAmt,
    labourCess: defAmt,
    insurance: defAmt,
    royalty: defAmt,
    otherCharges: defAmt,
    fees: defAmt,
    dedGstPct: defPct,
    dedIncomeTaxPct: defPct,
    dedSecurityPct: defPct,
    dedLabourPct: defPct,
    dedInsurancePct: defPct,
    dedRoyalty: defAmt,
    dedOther: defAmt,
    paidAmount: z.preprocess(blank, amt.optional()),
    paymentMode: z.enum(['cash', 'cheque', 'neft', 'rtgs'], { message: 'अदा प्रकार निवडा' }),
    bankId: optId,
    chequeBookId: optId,
    chequeNo: z.preprocess(blank, z.coerce.number().int().min(1).max(999_999_999).optional()).transform((v) => v ?? null),
    paymentDate: optRealDate,
    ref1: optStr(60),
    ref2: optStr(60),
    schemeNo: optStr(60),
    schemeDate: optRealDate,
  })
  .superRefine((b, ctx) => {
    if (!b.supplierId && !b.payeeName) ctx.addIssue({ code: 'custom', path: ['supplierId'], message: 'कोणास अदा केले ते निवडा' });
    if (b.rate !== null && b.quantity === null) ctx.addIssue({ code: 'custom', path: ['quantity'], message: 'संख्या (Qty) भरा' });
    if (b.paymentMode !== 'cash') {
      if (!b.bankId) ctx.addIssue({ code: 'custom', path: ['bankId'], message: 'बँकेचे नाव निवडा' });
      if (!b.paymentDate) ctx.addIssue({ code: 'custom', path: ['paymentDate'], message: 'दिनांक आवश्यक' });
    }
    if (b.paymentMode === 'cheque') {
      if (!b.chequeBookId) ctx.addIssue({ code: 'custom', path: ['chequeBookId'], message: 'चेक बुक नंबर निवडा' });
      if (!b.chequeNo) ctx.addIssue({ code: 'custom', path: ['chequeNo'], message: 'चेक नंबर आवश्यक' });
    }
    if ((b.paymentMode === 'neft' || b.paymentMode === 'rtgs') && !b.ref1) ctx.addIssue({ code: 'custom', path: ['ref1'], message: 'NEFT/RTGS संदर्भ आवश्यक' });
  });

/** Computes every derived figure in paise, then returns rupees. */
function compute(b) {
  const base = b.rate !== null && b.quantity !== null ? Math.round(b.rate * b.quantity * 100) : P(b.baseAmount);
  const pc = (p) => Math.round((base * p) / 100);
  const cgst = pc(b.cgstPct);
  const sgst = pc(b.sgstPct);
  const bill = base + cgst + sgst + P(b.securityDeposit) + P(b.labourCess) + P(b.insurance) + P(b.royalty) + P(b.otherCharges) + P(b.fees);
  const ded = { gst: pc(b.dedGstPct), incomeTax: pc(b.dedIncomeTaxPct), security: pc(b.dedSecurityPct), labour: pc(b.dedLabourPct), insurance: pc(b.dedInsurancePct), royalty: P(b.dedRoyalty), other: P(b.dedOther) };
  const totalDed = Object.values(ded).reduce((s, v) => s + v, 0);
  const payable = bill - totalDed;
  const paid = b.paidAmount === undefined || b.paidAmount === null ? payable : Math.min(P(b.paidAmount), payable);
  return {
    baseAmount: R(base), cgstAmount: R(cgst), sgstAmount: R(sgst), billAmount: R(bill),
    dedGst: R(ded.gst), dedIncomeTax: R(ded.incomeTax), dedSecurity: R(ded.security), dedLabour: R(ded.labour), dedInsurance: R(ded.insurance),
    totalDeductions: R(totalDed), payableAmount: R(payable), paidAmount: R(paid),
  };
}

const base = (gpId) =>
  db('n12_vouchers as v')
    .join('financial_years as f', 'f.id', 'v.financial_year_id')
    .join('m_fund_names as fd', 'fd.id', 'v.fund_id')
    .join('m_up_lekhashirsh as ac', 'ac.id', 'v.account_id')
    .leftJoin('gp_suppliers as s', 's.id', 'v.supplier_id')
    .leftJoin('gp_banks as bk', 'bk.id', 'v.bank_id')
    .leftJoin('gp_cheque_books as cb', 'cb.id', 'v.cheque_book_id')
    .where('v.grampanchayat_id', gpId);
const SELECT = ['v.*', 'f.label as fy_label', 'fd.name as fund_name', 'ac.name as account_name', 'ac.account_head_no', 's.name as supplier_name', 'bk.bank_name', 'bk.account_no as bank_account', 'cb.book_no as cheque_book_no'];

const toVoucher = (r) => ({
  id: r.id,
  financialYearId: r.financial_year_id,
  financialYear: r.fy_label,
  fundId: r.fund_id,
  fund: r.fund_name,
  voucherNo: r.voucher_no,
  expenseDate: r.expense_date,
  supplierId: r.supplier_id,
  payeeName: r.payee_name,
  accountId: r.account_id,
  account: r.account_name,
  accountHeadNo: r.account_head_no,
  expenseType: r.expense_type,
  expenseTypeLabel: C.labelOf(C.EXPENSE_TYPES, r.expense_type) || r.expense_type,
  purpose: r.purpose,
  resolutionNo: r.resolution_no,
  resolutionDate: r.resolution_date,
  budgetProvision: num(r.budget_provision),
  previousExpense: num(r.previous_expense),
  itemId: r.item_id,
  itemName: r.item_name,
  unit: r.unit,
  rate: num(r.rate),
  quantity: num(r.quantity),
  baseAmount: num(r.base_amount),
  cgstPct: num(r.cgst_pct),
  cgstAmount: num(r.cgst_amount),
  sgstPct: num(r.sgst_pct),
  sgstAmount: num(r.sgst_amount),
  securityDeposit: num(r.security_deposit),
  labourCess: num(r.labour_cess),
  insurance: num(r.insurance),
  royalty: num(r.royalty),
  otherCharges: num(r.other_charges),
  fees: num(r.fees),
  billAmount: num(r.bill_amount),
  dedGstPct: num(r.ded_gst_pct),
  dedGst: num(r.ded_gst),
  dedIncomeTaxPct: num(r.ded_income_tax_pct),
  dedIncomeTax: num(r.ded_income_tax),
  dedSecurityPct: num(r.ded_security_pct),
  dedSecurity: num(r.ded_security),
  dedLabourPct: num(r.ded_labour_pct),
  dedLabour: num(r.ded_labour),
  dedInsurancePct: num(r.ded_insurance_pct),
  dedInsurance: num(r.ded_insurance),
  dedRoyalty: num(r.ded_royalty),
  dedOther: num(r.ded_other),
  totalDeductions: num(r.total_deductions),
  payableAmount: num(r.payable_amount),
  paidAmount: num(r.paid_amount),
  paymentMode: r.payment_mode,
  paymentModeLabel: C.labelOf(C.PAYMENT_MODES, r.payment_mode),
  bankId: r.bank_id,
  bank: r.bank_name ? `${r.bank_name} (****${String(r.bank_account).slice(-4)})` : null,
  chequeBookId: r.cheque_book_id,
  chequeBook: r.cheque_book_no,
  chequeNo: r.cheque_no,
  paymentDate: r.payment_date,
  ref1: r.ref1,
  ref2: r.ref2,
  schemeNo: r.scheme_no,
  schemeDate: r.scheme_date,
  issuedDate: r.issued_date,
  isIssued: Boolean(r.issued_date),
  isCancelled: Boolean(r.cancelled_at),
  cancelledAt: r.cancelled_at,
  cancelReason: r.cancel_reason,
  updatedAt: r.updated_at,
});

async function getVoucher(gpId, id) {
  const r = await base(gpId).where('v.id', id).first(SELECT);
  if (!r) throw ApiError.notFound('प्रमाणक सापडले नाही');
  return toVoucher(r);
}

async function nextVoucherNo(gpId, fyId, fundId, trx = db) {
  const r = await trx('n12_vouchers').where({ grampanchayat_id: gpId, financial_year_id: fyId, fund_id: fundId }).max('voucher_no as m').first();
  return (Number(r?.m) || 0) + 1;
}

async function checkRefs(gpId, b, trx) {
  if (!(await trx('financial_years').where('id', b.financialYearId).first('id'))) throw ApiError.validation([{ field: 'financialYearId', message: 'आर्थिक वर्ष अस्तित्वात नाही' }]);
  await checkFyDate(trx, b.financialYearId, b.expenseDate, 'expenseDate', 'खर्च दिनांक');
  if (!(await trx('m_fund_names').where('id', b.fundId).whereNull('deleted_at').first('id'))) throw ApiError.validation([{ field: 'fundId', message: 'फंड सापडला नाही' }]);
  const acc = await trx('m_up_lekhashirsh').where('id', b.accountId).whereNull('deleted_at').first('id', 'transaction_type');
  if (!acc) throw ApiError.validation([{ field: 'accountId', message: 'खाते सापडले नाही' }]);
  if (acc.transaction_type && acc.transaction_type !== 'kharch') throw ApiError.validation([{ field: 'accountId', message: 'खर्च प्रकारचे खाते निवडा' }]);
  const gpRow = async (table, idv, field, msg) => {
    if (idv && !(await trx(table).where({ id: idv, grampanchayat_id: gpId }).whereNull('deleted_at').first('id'))) throw ApiError.validation([{ field, message: msg }]);
  };
  await gpRow('gp_suppliers', b.supplierId, 'supplierId', 'पुरवठादार सापडला नाही');
  await gpRow('gp_items', b.itemId, 'itemId', 'वस्तू सापडली नाही');
  await gpRow('gp_banks', b.bankId, 'bankId', 'बँक सापडली नाही');
  if (b.chequeBookId) {
    const cb = await trx('gp_cheque_books').where({ id: b.chequeBookId, grampanchayat_id: gpId }).whereNull('deleted_at').first('first_no', 'last_no', 'bank_id');
    if (!cb) throw ApiError.validation([{ field: 'chequeBookId', message: 'चेकबुक सापडले नाही' }]);
    if (b.bankId && cb.bank_id !== b.bankId) throw ApiError.validation([{ field: 'chequeBookId', message: 'हे चेकबुक निवडलेल्या बँकेचे नाही' }]);
    if (b.chequeNo && (b.chequeNo < cb.first_no || b.chequeNo > cb.last_no)) throw ApiError.validation([{ field: 'chequeNo', message: `या चेकबुकमध्ये चेक क्र. ${cb.first_no} ते ${cb.last_no}` }]);
  }
}

async function chequeFree(b, excludeId, trx) {
  if (!b.chequeBookId || !b.chequeNo) return;
  const q = trx('n12_vouchers').where({ cheque_book_id: b.chequeBookId, cheque_no: b.chequeNo }).whereNull('cancelled_at');
  if (excludeId) q.whereNot('id', excludeId);
  if (await q.first('id')) throw ApiError.conflict('Used', [{ field: 'chequeNo', message: 'हा चेक क्रमांक दुसऱ्या प्रमाणकावर वापरला आहे' }]);
  const tr = await trx('n7_transfers').where({ cheque_book_id: b.chequeBookId, cheque_no: b.chequeNo }).whereNull('deleted_at').first('id');
  if (tr) throw ApiError.conflict('Used', [{ field: 'chequeNo', message: 'हा चेक क्रमांक खाते ट्रान्सफरमध्ये वापरला आहे' }]);
}

async function payeeOf(b, trx) {
  if (b.supplierId) {
    const s = await trx('gp_suppliers').where('id', b.supplierId).first('name');
    return s.name;
  }
  return b.payeeName;
}

const cols = (b, c, payee) => ({
  financial_year_id: b.financialYearId, fund_id: b.fundId, expense_date: b.expenseDate, supplier_id: b.supplierId, payee_name: payee, account_id: b.accountId,
  expense_type: b.expenseType, purpose: b.purpose, resolution_no: b.resolutionNo, resolution_date: b.resolutionDate, budget_provision: b.budgetProvision, previous_expense: b.previousExpense,
  item_id: b.itemId, item_name: b.itemName, unit: b.unit, rate: b.rate, quantity: b.quantity,
  base_amount: c.baseAmount, cgst_pct: b.cgstPct, cgst_amount: c.cgstAmount, sgst_pct: b.sgstPct, sgst_amount: c.sgstAmount,
  security_deposit: b.securityDeposit, labour_cess: b.labourCess, insurance: b.insurance, royalty: b.royalty, other_charges: b.otherCharges, fees: b.fees, bill_amount: c.billAmount,
  ded_gst_pct: b.dedGstPct, ded_gst: c.dedGst, ded_income_tax_pct: b.dedIncomeTaxPct, ded_income_tax: c.dedIncomeTax, ded_security_pct: b.dedSecurityPct, ded_security: c.dedSecurity,
  ded_labour_pct: b.dedLabourPct, ded_labour: c.dedLabour, ded_insurance_pct: b.dedInsurancePct, ded_insurance: c.dedInsurance, ded_royalty: b.dedRoyalty, ded_other: b.dedOther,
  total_deductions: c.totalDeductions, payable_amount: c.payableAmount, paid_amount: c.paidAmount,
  payment_mode: b.paymentMode, bank_id: b.paymentMode === 'cash' ? null : b.bankId, cheque_book_id: b.paymentMode === 'cheque' ? b.chequeBookId : null, cheque_no: b.paymentMode === 'cheque' ? b.chequeNo : null,
  payment_date: b.paymentMode === 'cash' ? null : b.paymentDate, ref1: b.paymentMode === 'neft' || b.paymentMode === 'rtgs' ? b.ref1 : null, ref2: b.paymentMode === 'neft' || b.paymentMode === 'rtgs' ? b.ref2 : null,
  scheme_no: b.expenseType === 'guntavnuk' ? b.schemeNo : null, scheme_date: b.expenseType === 'guntavnuk' ? b.schemeDate : null,
});

/* ------------------------------------------------------------------ */
/* routes                                                              */
/* ------------------------------------------------------------------ */

/** Form options + next voucher number for a fund / year. */
router.get('/options', allow(C.PERM.n12Voucher, 'list'), validate({ query: z.object({ financialYearId: optionalId, fundId: optionalId }) }), async (req, res) => {
  const gpId = req.gp.id;
  const q = req.valid.query;
  const [suppliers, items, banks, chequeBooks] = await Promise.all([
    db('gp_suppliers').where({ grampanchayat_id: gpId, is_active: 1 }).whereNull('deleted_at').orderBy('name').orderBy('id').select('id', 'name', 'mobile'),
    db('gp_items').where({ grampanchayat_id: gpId, is_active: 1 }).whereNull('deleted_at').orderBy('name').orderBy('id').select('id', 'name'),
    db('gp_banks').where({ grampanchayat_id: gpId, is_active: 1 }).whereNull('deleted_at').orderBy('bank_name').orderBy('id').select('id', 'bank_name', 'account_no'),
    db('gp_cheque_books').where({ grampanchayat_id: gpId, is_active: 1 }).whereNull('deleted_at').orderBy('book_no').select('id', 'book_no', 'bank_id', 'first_no', 'last_no'),
  ]);
  const nextNo = q.financialYearId && q.fundId ? await nextVoucherNo(gpId, q.financialYearId, q.fundId) : null;
  ok(res, {
    suppliers: suppliers.map((s) => ({ value: s.id, label: s.mobile ? `${s.name} (${s.mobile})` : s.name })),
    items: items.map((i) => ({ value: i.id, label: i.name })),
    banks: banks.map((b) => ({ value: b.id, label: `${b.bank_name} (****${String(b.account_no).slice(-4)})` })),
    chequeBooks: chequeBooks.map((c) => ({ value: c.id, label: `${c.book_no} (${c.first_no}–${c.last_no})`, bankId: c.bank_id, firstNo: c.first_no, lastNo: c.last_no })),
    expenseTypes: C.EXPENSE_TYPES,
    units: C.UNITS,
    nextNo,
  });
});

/** Cheque numbers already used in a cheque book (vouchers + transfers), so the form can skip them. */
router.get('/used-cheques/:bookId', allow(C.PERM.n12Voucher, 'list'), validate({ params: z.object({ bookId: z.coerce.number().int().positive() }) }), async (req, res) => {
  const bookId = req.valid.params.bookId;
  const a = await db('n12_vouchers').where({ grampanchayat_id: req.gp.id, cheque_book_id: bookId }).whereNull('cancelled_at').pluck('cheque_no');
  const b = await db('n7_transfers').where({ grampanchayat_id: req.gp.id, cheque_book_id: bookId }).whereNull('deleted_at').pluck('cheque_no');
  ok(res, [...new Set([...a, ...b])].filter(Boolean).sort((x, y) => x - y));
});

const listQuery = listQuerySchema.extend({
  financialYearId: optionalId,
  fundId: optionalId,
  accountId: optionalId,
  expenseType: z.preprocess(blank, z.enum(C.values(C.EXPENSE_TYPES)).optional()),
  paymentMode: z.preprocess(blank, z.enum(['cash', 'cheque', 'neft', 'rtgs']).optional()),
  issued: z.enum(['yes', 'no', 'all']).optional().default('all'),
  state: z.enum(['valid', 'cancelled', 'all']).optional().default('valid'),
  from: optDate,
  to: optDate,
});
const applyFilters = (q) => (qb) => {
  if (q.financialYearId) qb.where('v.financial_year_id', q.financialYearId);
  if (q.fundId) qb.where('v.fund_id', q.fundId);
  if (q.accountId) qb.where('v.account_id', q.accountId);
  if (q.expenseType) qb.where('v.expense_type', q.expenseType);
  if (q.paymentMode) qb.where('v.payment_mode', q.paymentMode);
  if (q.issued === 'yes') qb.whereNotNull('v.issued_date');
  if (q.issued === 'no') qb.whereNull('v.issued_date');
  if (q.state === 'valid') qb.whereNull('v.cancelled_at');
  if (q.state === 'cancelled') qb.whereNotNull('v.cancelled_at');
  if (q.from) qb.where('v.expense_date', '>=', q.from);
  if (q.to) qb.where('v.expense_date', '<=', q.to);
};

router.get('/vouchers', allow(C.PERM.n12Voucher, 'list'), validate({ query: listQuery }), async (req, res) => {
  const q = req.valid.query;
  const { data, meta } = await runList(
    {
      base: () => base(req.gp.id),
      select: SELECT,
      searchColumns: ['v.payee_name', 'v.purpose', 'ac.name', db.raw(textSql(db, 'v.voucher_no'))],
      sortMap: { id: 'v.id', voucherNo: 'v.voucher_no', expenseDate: 'v.expense_date', payeeName: 'v.payee_name', billAmount: 'v.bill_amount', paidAmount: 'v.paid_amount' },
      defaultSort: 'v.id',
      statusColumn: db.raw('(v.cancelled_at is null)'),
      applyFilters: applyFilters(q),
      map: toVoucher,
    },
    { ...q, status: 'all' },
  );
  ok(res, data, meta);
});

router.get('/vouchers/:id', allow(C.PERM.n12Voucher, 'view'), validate({ params: idParam }), async (req, res) => ok(res, await getVoucher(req.gp.id, req.valid.params.id)));

/** Preview of the computed figures (nothing saved). */
const calcSchema = z.object({
  rate: optNum(99_999_999), quantity: optNum(9_999_999), baseAmount: defAmt, cgstPct: defPct, sgstPct: defPct,
  securityDeposit: defAmt, labourCess: defAmt, insurance: defAmt, royalty: defAmt, otherCharges: defAmt, fees: defAmt,
  dedGstPct: defPct, dedIncomeTaxPct: defPct, dedSecurityPct: defPct, dedLabourPct: defPct, dedInsurancePct: defPct, dedRoyalty: defAmt, dedOther: defAmt,
  paidAmount: z.preprocess(blank, amt.optional()),
});
router.post('/calc', allow(C.PERM.n12Voucher, 'list'), validate({ body: calcSchema }), (req, res) => ok(res, compute(req.valid.body)));

router.post('/vouchers', allow(C.PERM.n12Voucher, 'create'), validate({ body: voucherSchema }), async (req, res) => {
  const b = req.valid.body;
  const gpId = req.gp.id;
  const id = await db.transaction(async (trx) => {
    await checkRefs(gpId, b, trx);
    await chequeFree(b, null, trx);
    const voucherNo = b.voucherNo || (await nextVoucherNo(gpId, b.financialYearId, b.fundId, trx));
    if (await trx('n12_vouchers').where({ grampanchayat_id: gpId, financial_year_id: b.financialYearId, fund_id: b.fundId, voucher_no: voucherNo }).first('id')) {
      throw ApiError.conflict('Exists', [{ field: 'voucherNo', message: 'हा व्हा. क्र. या फंड / वर्षासाठी आधीच वापरला आहे' }]);
    }
    const c = compute(b);
    const newId = await insertId(trx('n12_vouchers').insert({ ...cols(b, c, await payeeOf(b, trx)), grampanchayat_id: gpId, voucher_no: voucherNo, created_by: req.user.id, updated_by: req.user.id }));
    return newId;
  });
  created(res, await getVoucher(gpId, id), 'प्रमाणक नोंदवले');
});

router.put('/vouchers/:id', allow(C.PERM.n12Voucher, 'edit'), validate({ params: idParam, body: voucherSchema }), async (req, res) => {
  const id = req.valid.params.id;
  const b = req.valid.body;
  const gpId = req.gp.id;
  await db.transaction(async (trx) => {
    const cur = await trx('n12_vouchers').where({ id, grampanchayat_id: gpId }).forUpdate().first();
    if (!cur) throw ApiError.notFound('प्रमाणक सापडले नाही');
    if (cur.cancelled_at) throw ApiError.conflict('रद्द केलेले प्रमाणक बदलता येत नाही');
    if (cur.issued_date) throw ApiError.conflict('काढलेले (अदा केलेले) प्रमाणक बदलता येत नाही');
    await checkRefs(gpId, b, trx);
    await chequeFree(b, id, trx);
    const voucherNo = b.voucherNo || cur.voucher_no;
    const dup = await trx('n12_vouchers').where({ grampanchayat_id: gpId, financial_year_id: b.financialYearId, fund_id: b.fundId, voucher_no: voucherNo }).whereNot('id', id).first('id');
    if (dup) throw ApiError.conflict('Exists', [{ field: 'voucherNo', message: 'हा व्हा. क्र. या फंड / वर्षासाठी आधीच वापरला आहे' }]);
    const c = compute(b);
    await trx('n12_vouchers').where('id', id).update({ ...cols(b, c, await payeeOf(b, trx)), voucher_no: voucherNo, updated_by: req.user.id });
  });
  ok(res, await getVoucher(gpId, id), undefined, 'प्रमाणक अद्ययावत केले');
});

/** प्रमाणक (व्हाऊचर) काढणे — mark the voucher as issued / paid out on a date. */
router.post('/vouchers/:id/issue', allow(C.PERM.n12Issue, 'create'), validate({ params: idParam, body: z.object({ issuedDate: z.string({ message: 'व्हाउचर दिनांक आवश्यक' }).regex(/^\d{4}-\d{2}-\d{2}$/, 'व्हाउचर दिनांक आवश्यक') }) }), async (req, res) => {
  const id = req.valid.params.id;
  const v = await db('n12_vouchers').where({ id, grampanchayat_id: req.gp.id }).first('id', 'financial_year_id', 'issued_date', 'cancelled_at');
  if (!v) throw ApiError.notFound('प्रमाणक सापडले नाही');
  if (v.cancelled_at) throw ApiError.conflict('रद्द केलेले प्रमाणक काढता येत नाही');
  if (v.issued_date) throw ApiError.conflict('हे प्रमाणक आधीच काढलेले आहे');
  await checkFyDate(db, v.financial_year_id, req.valid.body.issuedDate, 'issuedDate', 'व्हाउचर दिनांक');
  await db('n12_vouchers').where('id', id).update({ issued_date: req.valid.body.issuedDate, issued_by: req.user.id, updated_by: req.user.id });
  ok(res, await getVoucher(req.gp.id, id), undefined, 'प्रमाणक काढले');
});

router.post('/vouchers/:id/cancel', allow(C.PERM.n12Voucher, 'delete'), validate({ params: idParam, body: z.object({ reason: z.string({ message: 'कारण आवश्यक' }).trim().min(3, 'रद्द करण्याचे कारण लिहा').max(255) }) }), async (req, res) => {
  const id = req.valid.params.id;
  const v = await db('n12_vouchers').where({ id, grampanchayat_id: req.gp.id }).first('id', 'cancelled_at');
  if (!v) throw ApiError.notFound('प्रमाणक सापडले नाही');
  if (v.cancelled_at) throw ApiError.conflict('हे प्रमाणक आधीच रद्द केले आहे');
  await db('n12_vouchers').where('id', id).update({ cancelled_at: new Date(), cancel_reason: req.valid.body.reason, cancelled_by: req.user.id, updated_by: req.user.id });
  ok(res, await getVoucher(req.gp.id, id), undefined, 'प्रमाणक रद्द केले');
});

/** Report: all matching vouchers with totals (the page renders All / कपाती / GST / धनादेश रजिस्टर views). */
router.get('/report', allow(C.PERM.n12Report, 'list'), validate({ query: listQuery.omit({ page: true, limit: true, search: true, sort: true, order: true, status: true }) }), async (req, res) => {
  const q = req.valid.query;
  const qb = base(req.gp.id).orderBy('v.expense_date').orderBy('v.voucher_no');
  applyFilters(q)(qb);
  const rows = (await qb.select(SELECT)).map(toVoucher);
  const valid = rows.filter((r) => !r.isCancelled);
  const sum = (k) => R(valid.reduce((s, r) => s + P(r[k]), 0));
  const byAccount = Object.values(valid.reduce((m, r) => { (m[r.account] ||= { label: r.account, amount: 0 }).amount += P(r.paidAmount); return m; }, {})).map((x) => ({ ...x, amount: R(x.amount) }));
  ok(res, {
    gp: req.gp,
    rows,
    totals: {
      count: valid.length, cancelled: rows.length - valid.length,
      baseAmount: sum('baseAmount'), cgstAmount: sum('cgstAmount'), sgstAmount: sum('sgstAmount'), billAmount: sum('billAmount'),
      dedGst: sum('dedGst'), dedIncomeTax: sum('dedIncomeTax'), dedSecurity: sum('dedSecurity'), dedLabour: sum('dedLabour'), dedInsurance: sum('dedInsurance'), dedRoyalty: sum('dedRoyalty'), dedOther: sum('dedOther'),
      totalDeductions: sum('totalDeductions'), payableAmount: sum('payableAmount'), paidAmount: sum('paidAmount'),
      byAccount,
    },
  });
});

module.exports = { router, compute };
