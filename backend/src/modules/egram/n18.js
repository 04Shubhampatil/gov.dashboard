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
 * नमुना १८ — किरकोळ रोकड वही / खर्च प्रमाणक.
 *   /advances   issued नमुना १२ vouchers of a year and fund with what has been spent out of each (petty vouchers)
 *   /vouchers   petty vouchers (CRUD). 'advance' vouchers can't take an advance past what it paid and can't be
 *               dated before it was issued; 'cash' vouchers are direct petty cash.
 *   /summary    per advance: amount, spent, balance; and the cash total — for a year and fund.
 */
const router = Router({ mergeParams: true });
const PERM = C.PERM.n18;
const MODE = { advance: 'अग्रीम खर्च', cash: 'रोख खर्च' };
const blank = (v) => (v === '' || v === null ? undefined : v);
const ID = (msg) => z.coerce.number({ message: msg }).int().positive(msg);

/** Spent (paise) out of each advance voucher, optionally leaving one petty voucher out. */
async function spentByAdvance(gpId, ids, excludeId) {
  if (!ids.length) return {};
  const q = db('n18_vouchers').where('grampanchayat_id', gpId).whereIn('advance_voucher_id', ids).whereNull('deleted_at').groupBy('advance_voucher_id').select('advance_voucher_id', db.raw('sum(amount) as s'));
  if (excludeId) q.whereNot('id', excludeId);
  return Object.fromEntries((await q).map((r) => [r.advance_voucher_id, P(r.s)]));
}
const advanceBase = (gpId, financialYearId, fundId) =>
  db('n12_vouchers as v').where({ 'v.grampanchayat_id': gpId, 'v.financial_year_id': financialYearId, 'v.fund_id': fundId }).whereNull('v.cancelled_at').whereNotNull('v.issued_date');

router.get('/advances', allow(PERM, 'list'), validate({ query: z.object({ financialYearId: ID('आर्थिक वर्ष निवडा'), fundId: ID('योजना निवडा') }) }), async (req, res) => {
  const { financialYearId, fundId } = req.valid.query;
  const rows = await advanceBase(req.gp.id, financialYearId, fundId).orderBy('v.voucher_no').select('v.id', 'v.voucher_no', 'v.payee_name', 'v.purpose', 'v.paid_amount', 'v.issued_date');
  const spent = await spentByAdvance(req.gp.id, rows.map((r) => r.id));
  ok(res, rows.map((r) => {
    const amount = P(r.paid_amount);
    const used = spent[r.id] || 0;
    return { id: r.id, voucherNo: r.voucher_no, payee: r.payee_name, purpose: r.purpose, issuedDate: r.issued_date, amount: R(amount), spent: R(used), balance: R(amount - used) };
  }));
});

/* ------------------------------------------------------------------ */
/* petty vouchers                                                      */
/* ------------------------------------------------------------------ */

const base = (gpId) =>
  db('n18_vouchers as x')
    .join('financial_years as f', 'f.id', 'x.financial_year_id')
    .join('m_fund_names as fn', 'fn.id', 'x.fund_id')
    .join('m_up_lekhashirsh as a', 'a.id', 'x.account_id')
    .leftJoin('n12_vouchers as v', 'v.id', 'x.advance_voucher_id')
    .where('x.grampanchayat_id', gpId)
    .whereNull('x.deleted_at');
const SELECT = ['x.*', 'f.label as f_label', 'fn.name as fund_name', 'a.name as account_name', 'a.account_head_no', 'v.voucher_no as advance_no', 'v.payee_name as advance_payee'];
const toVoucher = (r) => ({
  id: r.id, financialYearId: r.financial_year_id, financialYear: r.f_label, fundId: r.fund_id, fund: r.fund_name, voucherNo: r.voucher_no, mode: r.mode, modeLabel: MODE[r.mode],
  advanceVoucherId: r.advance_voucher_id, advanceNo: r.advance_no, advancePayee: r.advance_payee, entryDate: r.entry_date,
  accountId: r.account_id, account: r.account_name, accountHeadNo: r.account_head_no, paidTo: r.paid_to, details: r.details, amount: num(r.amount),
});
async function getVoucher(gpId, id) {
  const r = await base(gpId).where('x.id', id).first(SELECT);
  if (!r) throw ApiError.notFound('खर्च प्रमाणक सापडले नाही');
  return r;
}

const listQuery = listQuerySchema.extend({ financialYearId: optionalId, fundId: optionalId, mode: z.preprocess(blank, z.enum(['advance', 'cash']).optional()), advanceVoucherId: optionalId });
router.get('/vouchers', allow(PERM, 'list'), validate({ query: listQuery }), async (req, res) => {
  const q = req.valid.query;
  const { data, meta } = await runList(
    {
      base: () => base(req.gp.id),
      select: SELECT,
      searchColumns: ['x.paid_to', 'x.details', 'a.name', db.raw(textSql(db, 'x.voucher_no'))],
      sortMap: { id: 'x.id', voucherNo: 'x.voucher_no', entryDate: 'x.entry_date', amount: 'x.amount', paidTo: 'x.paid_to' },
      defaultSort: 'x.voucher_no',
      statusColumn: db.raw('(x.deleted_at is null)'),
      applyFilters: (qb) => {
        if (q.financialYearId) qb.where('x.financial_year_id', q.financialYearId);
        if (q.fundId) qb.where('x.fund_id', q.fundId);
        if (q.mode) qb.where('x.mode', q.mode);
        if (q.advanceVoucherId) qb.where('x.advance_voucher_id', q.advanceVoucherId);
      },
      map: toVoucher,
    },
    { ...q, status: 'all' },
  );
  ok(res, data, meta);
});
router.get('/vouchers/:id', allow(PERM, 'view'), validate({ params: idParam }), async (req, res) => ok(res, toVoucher(await getVoucher(req.gp.id, req.valid.params.id))));

const schema = z
  .object({
    financialYearId: ID('आर्थिक वर्ष निवडा'),
    fundId: ID('योजनेचे नाव निवडा'),
    mode: z.enum(['advance', 'cash'], { message: 'अग्रीम खर्च / रोख खर्च निवडा' }),
    advanceVoucherId: z.preprocess(blank, z.coerce.number().int().positive().optional()).transform((v) => v ?? null),
    entryDate: z.string({ message: 'दिनांक निवडा' }).regex(/^\d{4}-\d{2}-\d{2}$/, 'दिनांक निवडा'),
    accountId: ID('खाते नाव निवडा'),
    paidTo: z.string({ message: 'कोणास रक्कम दिली ते लिहा' }).trim().min(1, 'कोणास रक्कम दिली ते लिहा').max(150),
    details: z.string({ message: 'तपशील लिहा' }).trim().min(1, 'तपशील लिहा').max(255),
    amount: z.coerce.number({ message: 'रक्कम लिहा' }).gt(0, 'रक्कम ० पेक्षा जास्त हवी').max(9_999_999_999).multipleOf(0.01, 'जास्तीत जास्त २ दशांश'),
  })
  .superRefine((b, ctx) => {
    if (b.mode === 'advance' && !b.advanceVoucherId) ctx.addIssue({ code: 'custom', path: ['advanceVoucherId'], message: 'अग्रीम प्रमाणक निवडा' });
  });

async function check(gpId, b, previous) {
  const fy = await db('financial_years').where('id', b.financialYearId).first('start_date', 'end_date', 'label');
  if (!fy) throw ApiError.validation([{ field: 'financialYearId', message: 'आर्थिक वर्ष अस्तित्वात नाही' }]);
  if (b.entryDate < String(fy.start_date).slice(0, 10) || b.entryDate > String(fy.end_date).slice(0, 10)) throw ApiError.validation([{ field: 'entryDate', message: `दिनांक आर्थिक वर्ष ${fy.label} मधील हवा` }]);
  if (!(await db('m_fund_names').where('id', b.fundId).whereNull('deleted_at').first('id'))) throw ApiError.validation([{ field: 'fundId', message: 'योजना सापडली नाही' }]);
  const acc = await db('m_up_lekhashirsh').where('id', b.accountId).whereNull('deleted_at').first('transaction_type');
  if (!acc) throw ApiError.validation([{ field: 'accountId', message: 'खाते सापडले नाही' }]);
  if (acc.transaction_type && acc.transaction_type !== 'kharch') throw ApiError.validation([{ field: 'accountId', message: 'खर्च प्रकारचे खाते निवडा' }]);
  if (b.mode === 'advance') {
    const adv = await advanceBase(gpId, b.financialYearId, b.fundId).where('v.id', b.advanceVoucherId).first('v.id', 'v.paid_amount', 'v.issued_date');
    if (!adv) throw ApiError.validation([{ field: 'advanceVoucherId', message: 'या वर्षाचे व योजनेचे दिलेले प्रमाणक निवडा' }]);
    if (b.entryDate < String(adv.issued_date).slice(0, 10)) throw ApiError.validation([{ field: 'entryDate', message: 'दिनांक अग्रीम दिल्यानंतरचा हवा' }]);
    const spent = (await spentByAdvance(gpId, [adv.id], previous?.id))[adv.id] || 0;
    const left = P(adv.paid_amount) - spent;
    if (P(b.amount) > left) throw ApiError.validation([{ field: 'amount', message: `या अग्रिमातून फक्त ₹${R(left).toLocaleString('en-IN')} शिल्लक आहे` }]);
  }
}
const cols = (b) => ({
  financial_year_id: b.financialYearId, fund_id: b.fundId, mode: b.mode, advance_voucher_id: b.mode === 'advance' ? b.advanceVoucherId : null,
  entry_date: b.entryDate, account_id: b.accountId, paid_to: b.paidTo, details: b.details, amount: b.amount,
});

router.post('/vouchers', allow(PERM, 'create'), validate({ body: schema }), async (req, res) => {
  const b = req.valid.body;
  const gpId = req.gp.id;
  await check(gpId, b);
  const id = await db.transaction(async (trx) => {
    await serialLock(trx, `n18_vouchers:${gpId}`);
    const last = await trx('n18_vouchers').where({ grampanchayat_id: gpId, financial_year_id: b.financialYearId, fund_id: b.fundId }).modify(forUpdateMysql).max('voucher_no as m').first();
    const newId = await insertId(trx('n18_vouchers').insert({ grampanchayat_id: gpId, voucher_no: (last?.m || 0) + 1, ...cols(b), created_by: req.user.id, updated_by: req.user.id }));
    return newId;
  });
  res.status(201);
  ok(res, toVoucher(await getVoucher(gpId, id)));
});

router.put('/vouchers/:id', allow(PERM, 'edit'), validate({ params: idParam, body: schema }), async (req, res) => {
  const previous = await getVoucher(req.gp.id, req.valid.params.id);
  const b = req.valid.body;
  if (b.financialYearId !== previous.financial_year_id || b.fundId !== previous.fund_id) throw ApiError.validation([{ field: 'fundId', message: 'प्रमाणकाचे वर्ष / योजना बदलता येत नाही — नवीन प्रमाणक करा' }]);
  await check(req.gp.id, b, previous);
  await db('n18_vouchers').where({ id: previous.id }).update({ ...cols(b), updated_by: req.user.id });
  ok(res, toVoucher(await getVoucher(req.gp.id, previous.id)));
});

router.delete('/vouchers/:id', allow(PERM, 'delete'), validate({ params: idParam }), async (req, res) => {
  const previous = await getVoucher(req.gp.id, req.valid.params.id);
  await db('n18_vouchers').where({ id: previous.id }).update({ deleted_at: new Date(), updated_by: req.user.id });
  ok(res, { id: previous.id });
});

router.get('/summary', allow(PERM, 'list'), validate({ query: z.object({ financialYearId: ID('आर्थिक वर्ष निवडा'), fundId: ID('योजना निवडा') }) }), async (req, res) => {
  const { financialYearId, fundId } = req.valid.query;
  const gpId = req.gp.id;
  const used = await db('n18_vouchers').where({ grampanchayat_id: gpId, financial_year_id: financialYearId, fund_id: fundId, mode: 'advance' }).whereNull('deleted_at').distinct('advance_voucher_id').pluck('advance_voucher_id');
  const advRows = used.length ? await db('n12_vouchers').whereIn('id', used).select('id', 'voucher_no', 'payee_name', 'paid_amount', 'issued_date') : [];
  const spent = await spentByAdvance(gpId, advRows.map((r) => r.id));
  const advances = advRows.map((r) => ({ id: r.id, voucherNo: r.voucher_no, payee: r.payee_name, issuedDate: r.issued_date, amount: num(r.paid_amount), spent: R(spent[r.id] || 0), balance: R(P(r.paid_amount) - (spent[r.id] || 0)) })).sort((a, b) => a.voucherNo - b.voucherNo);
  const cash = await db('n18_vouchers').where({ grampanchayat_id: gpId, financial_year_id: financialYearId, fund_id: fundId, mode: 'cash' }).whereNull('deleted_at').first(db.raw('coalesce(sum(amount),0) as s'), db.raw('count(*) as n'));
  const tot = (k) => R(advances.reduce((s, a) => s + P(a[k]), 0));
  ok(res, { advances, totals: { advance: tot('amount'), spent: tot('spent'), balance: tot('balance') }, cash: { count: Number(cash.n), amount: num(cash.s) } });
});

module.exports = { router };
