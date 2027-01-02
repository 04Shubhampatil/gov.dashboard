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
 * नमुना ७ — सामान्य पावती (general receipt): money received under a fund and account head
 * from a numbered नमुना ७ receipt book. Receipts are cancelled, never deleted.
 */
const router = Router({ mergeParams: true });

const blank = (v) => (v === '' || v === null ? undefined : v);
const optStr = (max) => z.preprocess(blank, z.string().trim().max(max).optional()).transform((v) => v ?? null);
const optDate = z.preprocess(blank, z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional()).transform((v) => v ?? null);
const optId = z.preprocess(blank, z.coerce.number().int().positive().optional()).transform((v) => v ?? null);

const base = (gpId) =>
  db('n7_receipts as r')
    .join('m_fund_names as fd', 'fd.id', 'r.fund_id')
    .join('m_up_lekhashirsh as ac', 'ac.id', 'r.account_id')
    .join('gp_receipt_books as b', 'b.id', 'r.book_id')
    .join('financial_years as f', 'f.id', 'r.financial_year_id')
    .leftJoin('gp_banks as bk', 'bk.id', 'r.bank_id')
    .where('r.grampanchayat_id', gpId);
const SELECT = ['r.*', 'fd.name as fund_name', 'ac.name as account_name', 'ac.account_head_no', 'b.book_no', 'f.label as fy_label', 'bk.bank_name', 'bk.account_no as bank_account'];

const toReceipt = (r) => ({
  id: r.id,
  financialYearId: r.financial_year_id,
  financialYear: r.fy_label,
  fundId: r.fund_id,
  fund: r.fund_name,
  accountId: r.account_id,
  account: r.account_name,
  accountHeadNo: r.account_head_no,
  bookId: r.book_id,
  bookNo: r.book_no,
  receiptNo: r.receipt_no,
  receiptDate: r.receipt_date,
  jamaType: r.jama_type,
  jamaTypeLabel: C.labelOf(C.JAMA_TYPES, r.jama_type),
  payerName: r.payer_name,
  amount: num(r.amount),
  paymentMode: r.payment_mode,
  paymentModeLabel: C.labelOf(C.PAYMENT_MODES, r.payment_mode),
  bank: r.bank_name ? `${r.bank_name} (****${String(r.bank_account).slice(-4)})` : null,
  draweeBank: r.drawee_bank,
  chequeNo: r.cheque_no,
  chequeDate: r.cheque_date,
  ref1: r.ref1,
  ref2: r.ref2,
  remarks: r.remarks,
  isCancelled: Boolean(r.cancelled_at),
  cancelledAt: r.cancelled_at,
  cancelReason: r.cancel_reason,
});

async function getReceipt(gpId, id) {
  const r = await base(gpId).where('r.id', id).first(SELECT);
  if (!r) throw ApiError.notFound('पावती सापडली नाही');
  return toReceipt(r);
}

const receiptSchema = z
  .object({
    fundId: z.coerce.number({ message: 'फंडाचे नाव निवडा' }).int().positive('फंडाचे नाव निवडा'),
    accountId: z.coerce.number({ message: 'खाते नाव निवडा' }).int().positive('खाते नाव निवडा'),
    bookId: z.coerce.number({ message: 'पावती बुक निवडा' }).int().positive('पावती बुक निवडा'),
    receiptNo: z.coerce.number({ message: 'पावती क्रमांक आवश्यक' }).int().positive('पावती क्रमांक आवश्यक'),
    receiptDate: z.string({ message: 'जमा दिनांक आवश्यक' }).regex(/^\d{4}-\d{2}-\d{2}$/, 'जमा दिनांक आवश्यक'),
    jamaType: z.enum(C.values(C.JAMA_TYPES), { message: 'जमा प्रकार निवडा' }),
    payerName: z.string({ message: 'जमा करणाऱ्याचे नाव आवश्यक' }).trim().min(1, 'जमा करणाऱ्याचे नाव आवश्यक').max(150),
    amount: z.coerce.number({ message: 'जमा रक्कम आवश्यक' }).positive('जमा रक्कम ० पेक्षा जास्त असावी').max(99_999_999),
    paymentMode: z.enum(C.values(C.PAYMENT_MODES), { message: 'वसूल प्रकार निवडा' }),
    bankId: optId,
    draweeBank: optStr(150),
    chequeNo: z.preprocess(blank, z.string().trim().regex(/^\d{6}$/, 'चेक नंबर ६ अंकी').optional()).transform((v) => v ?? null),
    chequeDate: optRealDate,
    ref1: optStr(60),
    ref2: optStr(60),
    remarks: optStr(255),
  })
  .superRefine((b, ctx) => {
    if (b.paymentMode === 'cash') return;
    if (!b.bankId) ctx.addIssue({ code: 'custom', path: ['bankId'], message: 'चेक / रक्कम जमा बँक निवडा' });
    if (b.paymentMode === 'cheque') {
      if (!b.chequeNo) ctx.addIssue({ code: 'custom', path: ['chequeNo'], message: 'चेक नंबर आवश्यक' });
      if (!b.chequeDate) ctx.addIssue({ code: 'custom', path: ['chequeDate'], message: 'चेक दिनांक आवश्यक' });
      if (!b.draweeBank) ctx.addIssue({ code: 'custom', path: ['draweeBank'], message: 'बँकेचे नाव आवश्यक' });
    } else if (!b.ref1) ctx.addIssue({ code: 'custom', path: ['ref1'], message: 'व्यवहार संदर्भ क्रमांक आवश्यक' });
  });

/** नमुना ७ receipt books with next free number. */
router.get('/books', allow(C.PERM.n7Receipt, 'list'), validate({ query: z.object({ financialYearId: optionalId }) }), async (req, res) => {
  const q = db('gp_receipt_books').where({ grampanchayat_id: req.gp.id, namuna: '7', is_active: 1 }).whereNull('deleted_at').orderBy('book_no');
  if (req.valid.query.financialYearId) q.where('financial_year_id', req.valid.query.financialYearId);
  const out = [];
  for (const b of await q) {
    // नमुना ७ books are shared with नमुना ११ receipts
    const used = new Set([...(await db('n7_receipts').where('book_id', b.id).pluck('receipt_no')), ...(await db('n11_receipts').where('book_id', b.id).pluck('receipt_no'))]);
    let next = null;
    for (let n = b.from_no; n <= b.to_no; n += 1) if (!used.has(n)) { next = n; break; }
    out.push({ value: b.id, label: `${b.book_no} (${b.from_no}–${b.to_no})`, nextNo: next, full: next === null, financialYearId: b.financial_year_id });
  }
  ok(res, out);
});

const listQuery = listQuerySchema.extend({
  financialYearId: optionalId,
  fundId: optionalId,
  bookId: optionalId,
  from: optDate,
  to: optDate,
  fromNo: z.preprocess(blank, z.coerce.number().int().positive().optional()),
  toNo: z.preprocess(blank, z.coerce.number().int().positive().optional()),
  state: z.enum(['valid', 'cancelled', 'all']).optional().default('valid'),
});
const applyFilters = (q) => (qb) => {
  if (q.financialYearId) qb.where('r.financial_year_id', q.financialYearId);
  if (q.fundId) qb.where('r.fund_id', q.fundId);
  if (q.bookId) qb.where('r.book_id', q.bookId);
  if (q.from) qb.where('r.receipt_date', '>=', q.from);
  if (q.to) qb.where('r.receipt_date', '<=', q.to);
  if (q.fromNo) qb.where('r.receipt_no', '>=', q.fromNo);
  if (q.toNo) qb.where('r.receipt_no', '<=', q.toNo);
  if (q.state === 'valid') qb.whereNull('r.cancelled_at');
  if (q.state === 'cancelled') qb.whereNotNull('r.cancelled_at');
};

router.get('/receipts', allow(C.PERM.n7Receipt, 'list'), validate({ query: listQuery }), async (req, res) => {
  const q = req.valid.query;
  const { data, meta } = await runList(
    {
      base: () => base(req.gp.id),
      select: SELECT,
      searchColumns: ['r.payer_name', 'b.book_no', 'fd.name', 'ac.name', db.raw(textSql(db, 'r.receipt_no'))],
      sortMap: { id: 'r.id', receiptNo: 'r.receipt_no', receiptDate: 'r.receipt_date', amount: 'r.amount', payerName: 'r.payer_name', fund: 'fd.name' },
      defaultSort: 'r.id',
      statusColumn: db.raw('(r.cancelled_at is null)'),
      applyFilters: applyFilters(q),
      map: toReceipt,
    },
    { ...q, status: 'all' },
  );
  ok(res, data, meta);
});

router.get('/receipts/:id', allow(C.PERM.n7Receipt, 'view'), validate({ params: idParam }), async (req, res) => ok(res, await getReceipt(req.gp.id, req.valid.params.id)));

router.post('/receipts', allow(C.PERM.n7Receipt, 'create'), validate({ body: receiptSchema }), async (req, res) => {
  const b = req.valid.body;
  const gpId = req.gp.id;
  const newId = await db.transaction(async (trx) => {
    const book = await trx('gp_receipt_books').where({ id: b.bookId, grampanchayat_id: gpId, namuna: '7', is_active: 1 }).whereNull('deleted_at').forUpdate().first();
    if (!book) throw ApiError.validation([{ field: 'bookId', message: 'पावती बुक सापडले नाही' }]);
    await checkFyDate(trx, book.financial_year_id, b.receiptDate, 'receiptDate', 'जमा दिनांक');
    if (b.receiptNo < book.from_no || b.receiptNo > book.to_no) throw ApiError.validation([{ field: 'receiptNo', message: `या बुकमध्ये पावती क्र. ${book.from_no} ते ${book.to_no}` }]);
    const usedHere = await trx('n7_receipts').where({ book_id: book.id, receipt_no: b.receiptNo }).first('id');
    const usedN11 = await trx('n11_receipts').where({ book_id: book.id, receipt_no: b.receiptNo }).first('id');
    if (usedHere || usedN11) throw ApiError.conflict('Used', [{ field: 'receiptNo', message: 'हा पावती क्रमांक आधीच वापरला आहे' }]);
    if (!(await trx('m_fund_names').where('id', b.fundId).whereNull('deleted_at').first('id'))) throw ApiError.validation([{ field: 'fundId', message: 'फंड सापडला नाही' }]);
    const acc = await trx('m_up_lekhashirsh').where('id', b.accountId).whereNull('deleted_at').first('id', 'transaction_type');
    if (!acc) throw ApiError.validation([{ field: 'accountId', message: 'खाते सापडले नाही' }]);
    if (acc.transaction_type && acc.transaction_type !== 'jama') throw ApiError.validation([{ field: 'accountId', message: 'जमा प्रकारचे खाते निवडा' }]);
    if (b.bankId && !(await trx('gp_banks').where({ id: b.bankId, grampanchayat_id: gpId }).whereNull('deleted_at').first('id'))) throw ApiError.validation([{ field: 'bankId', message: 'बँक सापडली नाही' }]);
    const cash = b.paymentMode === 'cash';
    const chq = b.paymentMode === 'cheque';
    const id = await insertId(trx('n7_receipts').insert({
      grampanchayat_id: gpId, financial_year_id: book.financial_year_id, fund_id: b.fundId, account_id: b.accountId, book_id: book.id, receipt_no: b.receiptNo, receipt_date: b.receiptDate,
      jama_type: b.jamaType, payer_name: b.payerName, amount: b.amount, payment_mode: b.paymentMode,
      bank_id: cash ? null : b.bankId, drawee_bank: chq ? b.draweeBank : null, cheque_no: chq ? b.chequeNo : null, cheque_date: chq ? b.chequeDate : null,
      ref1: cash || chq ? null : b.ref1, ref2: cash || chq ? null : b.ref2, remarks: b.remarks, created_by: req.user.id, updated_by: req.user.id,
    }));
    return id;
  });
  created(res, await getReceipt(gpId, newId), 'पावती तयार झाली');
});

router.post('/receipts/:id/cancel', allow(C.PERM.n7Cancel, 'edit'), validate({ params: idParam, body: z.object({ reason: z.string({ message: 'कारण आवश्यक' }).trim().min(3, 'पावती रद्द कारण लिहा').max(255) }) }), async (req, res) => {
  const id = req.valid.params.id;
  const r = await db('n7_receipts').where({ id, grampanchayat_id: req.gp.id }).first('id', 'cancelled_at');
  if (!r) throw ApiError.notFound('पावती सापडली नाही');
  if (r.cancelled_at) throw ApiError.conflict('ही पावती आधीच रद्द केली आहे');
  // the condition is repeated in the update, so of several requests at the same moment only one succeeds
  const done = await db('n7_receipts').where('id', id).whereNull('cancelled_at').update({ cancelled_at: new Date(), cancel_reason: req.valid.body.reason, cancelled_by: req.user.id, updated_by: req.user.id });
  if (!done) throw ApiError.conflict('ही पावती आधीच रद्द केली आहे');
  ok(res, await getReceipt(req.gp.id, id), undefined, 'पावती रद्द केली');
});

/** सामान्य पावती अहवाल — all matching receipts with fund / account totals. */
router.get('/report', allow(C.PERM.n7Report, 'list'), validate({ query: listQuery.omit({ page: true, limit: true, search: true, sort: true, order: true, status: true }) }), async (req, res) => {
  const q = req.valid.query;
  const qb = base(req.gp.id).orderBy('r.receipt_date').orderBy('r.receipt_no');
  applyFilters(q)(qb);
  const rows = (await qb.select(SELECT)).map(toReceipt);
  const valid = rows.filter((r) => !r.isCancelled);
  const sumBy = (key) => Object.values(valid.reduce((m, r) => { (m[r[key]] ||= { label: r[key], amount: 0 }).amount += P(r.amount); return m; }, {})).map((x) => ({ ...x, amount: R(x.amount) }));
  ok(res, { gp: req.gp, rows, totals: { amount: R(valid.reduce((s, r) => s + P(r.amount), 0)), count: valid.length, cancelled: rows.length - valid.length, byFund: sumBy('fund'), byAccount: sumBy('account') } });
});

module.exports = { router };
