const { Router } = require('express');
const { z } = require('zod');
const db = require('../../config/db');
const ApiError = require('../../utils/ApiError');
const { validate } = require('../../middleware/validate');
const { ok } = require('../../utils/response');
const { num } = require('../../utils/helpers');
const { listQuerySchema, idParam, optionalId, runList } = require('../../utils/list');
const { allow } = require('./gpAccess');
const { P, R } = require('./n9');
const C = require('./constants');
const { insertId, textSql, serialLock, forUpdateMysql } = require('../../db/dialect');

/**
 * नमुना २१ — कर्मचारी पगार.
 *   /defaults   basic pay of an employee for a month (latest नमुना १३ वेतनमान effective by the month's end)
 *   /salaries   salary vouchers: one live voucher per employee and month; cancelled, never deleted
 *   /register   कर्मचारी पगार अहवाल — a month's salary register for a fund
 */
const router = Router({ mergeParams: true });
const PERM = C.PERM.n21;
const MODES = { cash: 'रोख', cheque: 'चेक', neft: 'NEFT / RTGS' };
const EARN = ['basic', 'da', 'hra', 'other_allowance'];
const DED = ['pf', 'professional_tax', 'income_tax', 'advance_recovery', 'other_deduction'];
const camel = (s) => s.replace(/_([a-z])/g, (_, c) => c.toUpperCase());
const blank = (v) => (v === '' || v === null ? undefined : v);
const ID = (msg) => z.coerce.number({ message: msg }).int().positive(msg);
const MONTH = z.string({ message: 'महिना निवडा' }).regex(/^\d{4}-(0[1-9]|1[0-2])$/, 'महिना निवडा');
const DATE = (msg) => z.string({ message: msg }).regex(/^\d{4}-\d{2}-\d{2}$/, msg);
const monthEnd = (m) => { const [y, mo] = m.split('-').map(Number); return new Date(Date.UTC(y, mo, 0)).toISOString().slice(0, 10); };

async function basicFor(gpId, employeeId, month) {
  const row = await db('n13_pay_scales').where({ grampanchayat_id: gpId, employee_id: employeeId, is_active: 1 }).whereNull('deleted_at')
    .where('effective_date', '<=', monthEnd(month)).orderBy('effective_date', 'desc').orderBy('id', 'desc').first('pay', 'effective_date');
  return row ? { pay: num(row.pay), effectiveDate: row.effective_date } : null;
}

router.get('/defaults', allow(PERM, 'list'), validate({ query: z.object({ employeeId: ID('कर्मचारी निवडा'), month: MONTH }) }), async (req, res) => {
  const { employeeId, month } = req.valid.query;
  const emp = await db('n13_employees as e').join('n13_posts as p', 'p.id', 'e.post_id').where({ 'e.id': employeeId, 'e.grampanchayat_id': req.gp.id }).whereNull('e.deleted_at').first('e.name', 'e.employee_no', 'p.name as post', 'e.joining_date');
  if (!emp) throw ApiError.notFound('कर्मचारी सापडला नाही');
  const paid = await db('n21_salaries').where({ grampanchayat_id: req.gp.id, employee_id: employeeId, month }).whereNull('cancelled_at').first('voucher_no');
  ok(res, { employee: emp.name, employeeNo: emp.employee_no, post: emp.post, joiningDate: emp.joining_date, basic: await basicFor(req.gp.id, employeeId, month), paidVoucher: paid?.voucher_no || null });
});

const base = (gpId) =>
  db('n21_salaries as x')
    .join('n13_employees as e', 'e.id', 'x.employee_id')
    .join('n13_posts as p', 'p.id', 'e.post_id')
    .join('m_fund_names as fn', 'fn.id', 'x.fund_id')
    .join('financial_years as f', 'f.id', 'x.financial_year_id')
    .join('m_up_lekhashirsh as ac', 'ac.id', 'x.account_id')
    .leftJoin('gp_banks as b', 'b.id', 'x.bank_id')
    .where('x.grampanchayat_id', gpId);
const SELECT = ['x.*', 'e.name as employee_name', 'e.employee_no', 'p.name as post_name', 'fn.name as fund_name', 'f.label as f_label', 'ac.name as account_name', 'b.bank_name'];
const toSalary = (r) => ({
  id: r.id, financialYearId: r.financial_year_id, financialYear: r.f_label, fundId: r.fund_id, fund: r.fund_name, voucherNo: r.voucher_no, month: r.month, payDate: r.pay_date,
  employeeId: r.employee_id, employee: r.employee_name, employeeNo: r.employee_no, post: r.post_name, accountId: r.account_id, account: r.account_name,
  ...Object.fromEntries([...EARN, ...DED].map((k) => [camel(k), num(r[k])])), gross: num(r.gross), deductions: num(r.deductions), net: num(r.net),
  paymentMode: r.payment_mode, paymentModeLabel: MODES[r.payment_mode], bankId: r.bank_id, bank: r.bank_name, chequeNo: r.cheque_no, chequeDate: r.cheque_date, ref1: r.ref1, remarks: r.remarks,
  cancelled: Boolean(r.cancelled_at), cancelReason: r.cancel_reason,
});
const getOne = async (gpId, id) => {
  const r = await base(gpId).where('x.id', id).first(SELECT);
  if (!r) throw ApiError.notFound('पगार प्रमाणक सापडले नाही');
  return r;
};

router.get('/salaries', allow(PERM, 'list'), validate({ query: listQuerySchema.extend({ financialYearId: optionalId, fundId: optionalId, month: z.preprocess(blank, MONTH.optional()), employeeId: optionalId, state: z.enum(['valid', 'cancelled', 'all']).optional().default('valid') }) }), async (req, res) => {
  const q = req.valid.query;
  const { data, meta } = await runList(
    {
      base: () => base(req.gp.id), select: SELECT,
      searchColumns: ['e.name', 'ac.name', db.raw(textSql(db, 'x.voucher_no'))],
      sortMap: { id: 'x.id', voucherNo: 'x.voucher_no', month: 'x.month', employee: 'e.name', net: 'x.net' },
      defaultSort: 'x.id',
      statusColumn: db.raw('(x.cancelled_at is null)'),
      applyFilters: (qb) => {
        if (q.financialYearId) qb.where('x.financial_year_id', q.financialYearId);
        if (q.fundId) qb.where('x.fund_id', q.fundId);
        if (q.month) qb.where('x.month', q.month);
        if (q.employeeId) qb.where('x.employee_id', q.employeeId);
        if (q.state === 'valid') qb.whereNull('x.cancelled_at');
        if (q.state === 'cancelled') qb.whereNotNull('x.cancelled_at');
      },
      map: toSalary,
    },
    { ...q, status: 'all' },
  );
  ok(res, data, meta);
});
router.get('/salaries/:id', allow(PERM, 'view'), validate({ params: idParam }), async (req, res) => ok(res, toSalary(await getOne(req.gp.id, req.valid.params.id))));

const amt = z.preprocess(blank, z.coerce.number({ message: 'रक्कम योग्य नाही' }).min(0, 'रक्कम ऋण असू शकत नाही').max(99_999_999).multipleOf(0.01, 'जास्तीत जास्त २ दशांश').optional()).transform((v) => v ?? 0);
const schema = z
  .object({
    fundId: ID('योजनेचे नाव निवडा'),
    employeeId: ID('कर्मचारी निवडा'),
    month: MONTH,
    payDate: DATE('पगार दिनांक निवडा'),
    accountId: ID('खाते नाव निवडा'),
    basic: z.coerce.number({ message: 'मूळ वेतन लिहा' }).gt(0, 'मूळ वेतन ० पेक्षा जास्त हवे').max(99_999_999).multipleOf(0.01),
    da: amt, hra: amt, otherAllowance: amt,
    pf: amt, professionalTax: amt, incomeTax: amt, advanceRecovery: amt, otherDeduction: amt,
    paymentMode: z.enum(['cash', 'cheque', 'neft'], { message: 'अदा प्रकार निवडा' }),
    bankId: z.preprocess(blank, z.coerce.number().int().positive().optional()).transform((v) => v ?? null),
    chequeNo: z.preprocess(blank, z.string().trim().regex(/^\d{6}$/, 'चेक नंबर ६ अंकी').optional()).transform((v) => v ?? null),
    chequeDate: z.preprocess(blank, DATE('चेक दिनांक').optional()).transform((v) => v ?? null),
    ref1: z.preprocess(blank, z.string().trim().max(60).optional()).transform((v) => v ?? null),
    remarks: z.preprocess(blank, z.string().trim().max(255).optional()).transform((v) => v ?? null),
  })
  .superRefine((b, ctx) => {
    if (b.paymentMode !== 'cash' && !b.bankId) ctx.addIssue({ code: 'custom', path: ['bankId'], message: 'बँक निवडा' });
    if (b.paymentMode === 'cheque' && !b.chequeNo) ctx.addIssue({ code: 'custom', path: ['chequeNo'], message: 'चेक नंबर लिहा' });
    if (b.paymentMode === 'cheque' && !b.chequeDate) ctx.addIssue({ code: 'custom', path: ['chequeDate'], message: 'चेक दिनांक निवडा' });
    if (b.paymentMode === 'neft' && !b.ref1) ctx.addIssue({ code: 'custom', path: ['ref1'], message: 'NEFT/RTGS संदर्भ लिहा' });
  });

router.post('/salaries', allow(PERM, 'create'), validate({ body: schema }), async (req, res) => {
  const b = req.valid.body;
  const gpId = req.gp.id;
  const fy = await db('financial_years').where('start_date', '<=', `${b.month}-01`).where('end_date', '>=', `${b.month}-01`).first('id', 'label', 'end_date');
  if (!fy) throw ApiError.validation([{ field: 'month', message: 'या महिन्याचे आर्थिक वर्ष नोंदवलेले नाही' }]);
  if (b.payDate < `${b.month}-01` || b.payDate > String(fy.end_date).slice(0, 10)) throw ApiError.validation([{ field: 'payDate', message: `पगार दिनांक ${b.month} पासून आर्थिक वर्ष ${fy.label} अखेरपर्यंत हवा` }]);
  const emp = await db('n13_employees').where({ id: b.employeeId, grampanchayat_id: gpId }).whereNull('deleted_at').first('joining_date', 'is_active');
  if (!emp) throw ApiError.validation([{ field: 'employeeId', message: 'कर्मचारी सापडला नाही' }]);
  if (monthEnd(b.month) < String(emp.joining_date).slice(0, 10)) throw ApiError.validation([{ field: 'month', message: 'हा महिना कर्मचारी रुजू होण्यापूर्वीचा आहे' }]);
  if (!(await db('m_fund_names').where('id', b.fundId).whereNull('deleted_at').first('id'))) throw ApiError.validation([{ field: 'fundId', message: 'योजना सापडली नाही' }]);
  const acc = await db('m_up_lekhashirsh').where('id', b.accountId).whereNull('deleted_at').first('transaction_type');
  if (!acc) throw ApiError.validation([{ field: 'accountId', message: 'खाते सापडले नाही' }]);
  if (acc.transaction_type && acc.transaction_type !== 'kharch') throw ApiError.validation([{ field: 'accountId', message: 'खर्च प्रकारचे खाते निवडा' }]);
  if (b.bankId && !(await db('gp_banks').where({ id: b.bankId, grampanchayat_id: gpId }).whereNull('deleted_at').first('id'))) throw ApiError.validation([{ field: 'bankId', message: 'बँक सापडली नाही' }]);
  const gross = EARN.reduce((s, k) => s + P(b[camel(k)]), 0);
  const ded = DED.reduce((s, k) => s + P(b[camel(k)]), 0);
  if (ded > gross) throw ApiError.validation([{ field: 'otherDeduction', message: `कपात (₹${R(ded)}) एकूण वेतनापेक्षा (₹${R(gross)}) जास्त आहे` }]);
  const id = await db.transaction(async (trx) => {
    if (await trx('n21_salaries').where({ grampanchayat_id: gpId, employee_id: b.employeeId, month: b.month }).whereNull('cancelled_at').forUpdate().first('id')) {
      throw ApiError.conflict('या कर्मचाऱ्याचा या महिन्याचा पगार आधीच दिला आहे', [{ field: 'month', message: 'या कर्मचाऱ्याचा या महिन्याचा पगार आधीच दिला आहे' }]);
    }
    await serialLock(trx, `n21_salaries:${gpId}`);
    const last = await trx('n21_salaries').where({ grampanchayat_id: gpId, financial_year_id: fy.id, fund_id: b.fundId }).modify(forUpdateMysql).max('voucher_no as m').first();
    const newId = await insertId(trx('n21_salaries').insert({
      grampanchayat_id: gpId, financial_year_id: fy.id, fund_id: b.fundId, voucher_no: (last?.m || 0) + 1, month: b.month, pay_date: b.payDate, employee_id: b.employeeId, account_id: b.accountId,
      ...Object.fromEntries([...EARN, ...DED].map((k) => [k, b[camel(k)]])), gross: R(gross), deductions: R(ded), net: R(gross - ded),
      payment_mode: b.paymentMode, bank_id: b.paymentMode === 'cash' ? null : b.bankId, cheque_no: b.paymentMode === 'cheque' ? b.chequeNo : null, cheque_date: b.paymentMode === 'cheque' ? b.chequeDate : null,
      ref1: b.paymentMode === 'neft' ? b.ref1 : null, remarks: b.remarks, created_by: req.user.id, updated_by: req.user.id,
    }));
    return newId;
  });
  res.status(201);
  ok(res, toSalary(await getOne(gpId, id)));
});

router.post('/salaries/:id/cancel', allow(PERM, 'delete'), validate({ params: idParam, body: z.object({ reason: z.string({ message: 'कारण लिहा' }).trim().min(3, 'रद्द करण्याचे कारण लिहा').max(255) }) }), async (req, res) => {
  const r = await getOne(req.gp.id, req.valid.params.id);
  if (r.cancelled_at) throw ApiError.conflict('हे प्रमाणक आधीच रद्द आहे');
  await db('n21_salaries').where('id', r.id).update({ cancelled_at: new Date(), cancel_reason: req.valid.body.reason, cancelled_by: req.user.id, updated_by: req.user.id });
  ok(res, toSalary(await getOne(req.gp.id, r.id)));
});

/** कर्मचारी पगार अहवाल — salary register of a month for a fund. */
router.get('/register', allow(PERM, 'list'), validate({ query: z.object({ month: MONTH, fundId: ID('योजना निवडा') }) }), async (req, res) => {
  const { month, fundId } = req.valid.query;
  const rows = (await base(req.gp.id).where({ 'x.month': month, 'x.fund_id': fundId }).whereNull('x.cancelled_at').orderBy('e.employee_no').select(SELECT)).map(toSalary);
  const keys = [...EARN, ...DED].map(camel).concat(['gross', 'deductions', 'net']);
  ok(res, { gp: req.gp, month, rows, totals: Object.fromEntries(keys.map((k) => [k, R(rows.reduce((s, r) => s + P(r[k]), 0))])) });
});

module.exports = { router };
