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
 * नमुना १९ — रोजंदारीवरील मजुरांची हजेरी व खर्च पावती.
 *   /attendance  हजेरी: one record per worker and month (days 1..n present)
 *   /vouchers    wage vouchers: days from the attendance, rate from the मजुरी master (worker's post),
 *                gross − penalty = net; one live voucher per worker and month; cancelled, never deleted
 *   /muster      the month's wage register for a fund (report)
 */
const router = Router({ mergeParams: true });
const PERM = C.PERM.n19;
const MODES = { cash: 'रोख', cheque: 'चेक', neft: 'NEFT / RTGS' };
const blank = (v) => (v === '' || v === null ? undefined : v);
const ID = (msg) => z.coerce.number({ message: msg }).int().positive(msg);
const MONTH = z.string({ message: 'महिना निवडा' }).regex(/^\d{4}-(0[1-9]|1[0-2])$/, 'महिना निवडा');
const DATE = (msg) => z.string({ message: msg }).regex(/^\d{4}-\d{2}-\d{2}$/, msg);
const optStr = (max) => z.preprocess(blank, z.string().trim().max(max).optional()).transform((v) => v ?? null);
const daysIn = (month) => { const [y, m] = month.split('-').map(Number); return new Date(Date.UTC(y, m, 0)).getUTCDate(); };

/** The financial year a month belongs to (must be registered). */
async function fyOfMonth(month, field = 'month') {
  const fy = await db('financial_years').where('start_date', '<=', `${month}-01`).where('end_date', '>=', `${month}-01`).first('id', 'label', 'start_date', 'end_date');
  if (!fy) throw ApiError.validation([{ field, message: 'या महिन्याचे आर्थिक वर्ष नोंदवलेले नाही' }]);
  return fy;
}

/* ------------------------------------------------------------------ */
/* हजेरी                                                               */
/* ------------------------------------------------------------------ */

const attBase = (gpId) =>
  db('n19_attendance as a')
    .join('n19_workers as w', 'w.id', 'a.worker_id')
    .join('n13_posts as p', 'p.id', 'w.post_id')
    .join('financial_years as f', 'f.id', 'a.financial_year_id')
    .where('a.grampanchayat_id', gpId)
    .whereNull('a.deleted_at');
const ATT_SELECT = ['a.*', 'w.name as worker_name', 'w.gender', 'w.address', 'p.name as post_name', 'f.label as f_label',
  db.raw('(select v.voucher_no from n19_vouchers v where v.attendance_id = a.id and v.cancelled_at is null limit 1) as paid_voucher')];
const toAtt = (r) => ({
  id: r.id, workerId: r.worker_id, worker: r.worker_name, post: r.post_name, gender: r.gender, address: r.address, financialYearId: r.financial_year_id, financialYear: r.f_label,
  month: r.month, work: r.work, days: [...r.days].map((c, i) => (c === '1' ? i + 1 : null)).filter(Boolean), present: r.present, paidVoucher: r.paid_voucher || null,
});
async function getAtt(gpId, id) {
  const r = await attBase(gpId).where('a.id', id).first(ATT_SELECT);
  if (!r) throw ApiError.notFound('हजेरी नोंद सापडली नाही');
  return r;
}

const attSchema = z.object({
  workerId: ID('मजुराचे नाव निवडा'),
  month: MONTH,
  work: z.string({ message: 'कामाचे वर्णन लिहा' }).trim().min(1, 'कामाचे वर्णन लिहा').max(255),
  days: z.array(z.coerce.number().int().min(1).max(31)).min(1, 'किमान एक हजर दिवस निवडा').max(31),
});

router.get('/attendance', allow(PERM, 'list'), validate({ query: listQuerySchema.extend({ month: z.preprocess(blank, MONTH.optional()), workerId: optionalId }) }), async (req, res) => {
  const q = req.valid.query;
  const { data, meta } = await runList(
    {
      base: () => attBase(req.gp.id),
      select: ATT_SELECT,
      searchColumns: ['w.name', 'a.work'],
      sortMap: { id: 'a.id', month: 'a.month', worker: 'w.name', present: 'a.present' },
      defaultSort: 'a.month',
      statusColumn: db.raw('(a.deleted_at is null)'),
      applyFilters: (qb) => {
        if (q.month) qb.where('a.month', q.month);
        if (q.workerId) qb.where('a.worker_id', q.workerId);
      },
      map: toAtt,
    },
    { ...q, status: 'all' },
  );
  ok(res, data, meta);
});
router.get('/attendance/:id', allow(PERM, 'view'), validate({ params: idParam }), async (req, res) => ok(res, toAtt(await getAtt(req.gp.id, req.valid.params.id))));

async function checkAtt(gpId, b, excludeId) {
  const fy = await fyOfMonth(b.month);
  const worker = await db('n19_workers').where({ id: b.workerId, grampanchayat_id: gpId }).whereNull('deleted_at').first('id');
  if (!worker) throw ApiError.validation([{ field: 'workerId', message: 'मजूर सापडला नाही' }]);
  const n = daysIn(b.month);
  const bad = b.days.find((d) => d > n);
  if (bad) throw ApiError.validation([{ field: 'days', message: `या महिन्यात फक्त ${n} दिवस आहेत` }]);
  const dup = db('n19_attendance').where({ grampanchayat_id: gpId, worker_id: b.workerId, month: b.month }).whereNull('deleted_at');
  if (excludeId) dup.whereNot('id', excludeId);
  if (await dup.first('id')) throw ApiError.conflict('या मजुराची या महिन्याची हजेरी आधीच आहे', [{ field: 'month', message: 'या मजुराची या महिन्याची हजेरी आधीच आहे — ती बदला' }]);
  const set = new Set(b.days);
  return { fy, days: Array.from({ length: 31 }, (_, i) => (set.has(i + 1) ? '1' : '0')).join(''), present: set.size };
}

router.post('/attendance', allow(PERM, 'create'), validate({ body: attSchema }), async (req, res) => {
  const b = req.valid.body;
  const { fy, days, present } = await checkAtt(req.gp.id, b);
  const id = await insertId(db('n19_attendance').insert({ grampanchayat_id: req.gp.id, worker_id: b.workerId, financial_year_id: fy.id, month: b.month, work: b.work, days, present, created_by: req.user.id, updated_by: req.user.id }));
  res.status(201);
  ok(res, toAtt(await getAtt(req.gp.id, id)));
});

router.put('/attendance/:id', allow(PERM, 'edit'), validate({ params: idParam, body: attSchema }), async (req, res) => {
  const cur = await getAtt(req.gp.id, req.valid.params.id);
  if (cur.paid_voucher) throw ApiError.conflict('या हजेरीचा पगार दिला आहे', [{ field: 'days', message: `या हजेरीवर व्हा. ${cur.paid_voucher} ने पगार दिला आहे — आधी ते प्रमाणक रद्द करा` }]);
  const b = req.valid.body;
  const { fy, days, present } = await checkAtt(req.gp.id, b, cur.id);
  await db('n19_attendance').where({ id: cur.id }).update({ worker_id: b.workerId, financial_year_id: fy.id, month: b.month, work: b.work, days, present, updated_by: req.user.id });
  ok(res, toAtt(await getAtt(req.gp.id, cur.id)));
});

router.delete('/attendance/:id', allow(PERM, 'delete'), validate({ params: idParam }), async (req, res) => {
  const cur = await getAtt(req.gp.id, req.valid.params.id);
  if (await db('n19_vouchers').where('attendance_id', cur.id).first('id')) throw ApiError.conflict('या हजेरीवर खर्च पावती आहे; हटवता येणार नाही');
  await db('n19_attendance').where({ id: cur.id }).update({ deleted_at: new Date(), updated_by: req.user.id });
  ok(res, { id: cur.id });
});

/** Unpaid attendance of a month (for the voucher form), with the worker's daily wage. */
router.get('/payable', allow(PERM, 'list'), validate({ query: z.object({ month: MONTH }) }), async (req, res) => {
  const rows = await attBase(req.gp.id).where('a.month', req.valid.query.month)
    .leftJoin('n19_wages as wg', (j) => j.on('wg.post_id', '=', 'w.post_id').andOnNull('wg.deleted_at').andOn('wg.is_active', '=', db.raw('1')))
    .whereNotExists(db('n19_vouchers as v').whereRaw('v.attendance_id = a.id').whereNull('v.cancelled_at'))
    .orderBy('w.name').select(ATT_SELECT.concat(['wg.daily_wage']));
  ok(res, rows.map((r) => ({ ...toAtt(r), dailyWage: r.daily_wage === null ? null : num(r.daily_wage) })));
});

/* ------------------------------------------------------------------ */
/* खर्च पावती (व्हाउचर)                                                */
/* ------------------------------------------------------------------ */

const vBase = (gpId) =>
  db('n19_vouchers as x')
    .join('n19_workers as w', 'w.id', 'x.worker_id')
    .join('n13_posts as p', 'p.id', 'w.post_id')
    .join('m_fund_names as fn', 'fn.id', 'x.fund_id')
    .join('financial_years as f', 'f.id', 'x.financial_year_id')
    .join('m_up_lekhashirsh as ac', 'ac.id', 'x.account_id')
    .leftJoin('gp_banks as b', 'b.id', 'x.bank_id')
    .where('x.grampanchayat_id', gpId);
const V_SELECT = ['x.*', 'w.name as worker_name', 'w.gender', 'w.address', 'p.name as post_name', 'fn.name as fund_name', 'f.label as f_label', 'ac.name as account_name', 'b.bank_name'];
const toVoucher = (r) => ({
  id: r.id, financialYearId: r.financial_year_id, financialYear: r.f_label, fundId: r.fund_id, fund: r.fund_name, voucherNo: r.voucher_no, month: r.month, payDate: r.pay_date,
  attendanceId: r.attendance_id, workerId: r.worker_id, worker: r.worker_name, gender: r.gender, post: r.post_name, address: r.address, work: r.work, accountId: r.account_id, account: r.account_name,
  dailyRate: num(r.daily_rate), days: r.days, gross: num(r.gross), penalty: num(r.penalty), net: num(r.net),
  paymentMode: r.payment_mode, paymentModeLabel: MODES[r.payment_mode], bankId: r.bank_id, bank: r.bank_name, chequeNo: r.cheque_no, chequeDate: r.cheque_date, ref1: r.ref1, ref2: r.ref2,
  cancelled: Boolean(r.cancelled_at), cancelledAt: r.cancelled_at, cancelReason: r.cancel_reason,
});
async function getV(gpId, id) {
  const r = await vBase(gpId).where('x.id', id).first(V_SELECT);
  if (!r) throw ApiError.notFound('खर्च पावती सापडली नाही');
  return r;
}

router.get('/vouchers', allow(PERM, 'list'), validate({ query: listQuerySchema.extend({ financialYearId: optionalId, fundId: optionalId, month: z.preprocess(blank, MONTH.optional()), state: z.enum(['valid', 'cancelled', 'all']).optional().default('valid') }) }), async (req, res) => {
  const q = req.valid.query;
  const { data, meta } = await runList(
    {
      base: () => vBase(req.gp.id),
      select: V_SELECT,
      searchColumns: ['w.name', 'x.work', 'ac.name', db.raw(textSql(db, 'x.voucher_no'))],
      sortMap: { id: 'x.id', voucherNo: 'x.voucher_no', payDate: 'x.pay_date', worker: 'w.name', net: 'x.net' },
      defaultSort: 'x.id',
      statusColumn: db.raw('(x.cancelled_at is null)'),
      applyFilters: (qb) => {
        if (q.financialYearId) qb.where('x.financial_year_id', q.financialYearId);
        if (q.fundId) qb.where('x.fund_id', q.fundId);
        if (q.month) qb.where('x.month', q.month);
        if (q.state === 'valid') qb.whereNull('x.cancelled_at');
        if (q.state === 'cancelled') qb.whereNotNull('x.cancelled_at');
      },
      map: toVoucher,
    },
    { ...q, status: 'all' },
  );
  ok(res, data, meta);
});
router.get('/vouchers/:id', allow(PERM, 'view'), validate({ params: idParam }), async (req, res) => ok(res, toVoucher(await getV(req.gp.id, req.valid.params.id))));

const vSchema = z
  .object({
    fundId: ID('योजनेचे नाव निवडा'),
    attendanceId: ID('कर्मचाऱ्याची हजेरी निवडा'),
    payDate: DATE('पगार तारीख निवडा'),
    work: z.string({ message: 'कामाचे नाव लिहा' }).trim().min(1, 'कामाचे नाव लिहा').max(255),
    accountId: ID('खाते नाव निवडा'),
    penalty: z.preprocess(blank, z.coerce.number().min(0, 'दंड ऋण असू शकत नाही').max(9_999_999_999).multipleOf(0.01).optional()).transform((v) => v ?? 0),
    paymentMode: z.enum(['cash', 'cheque', 'neft'], { message: 'अदा प्रकार निवडा' }),
    bankId: z.preprocess(blank, z.coerce.number().int().positive().optional()).transform((v) => v ?? null),
    chequeNo: z.preprocess(blank, z.string().trim().regex(/^\d{6}$/, 'चेक नंबर ६ अंकी').optional()).transform((v) => v ?? null),
    chequeDate: z.preprocess(blank, DATE('चेक दिनांक').optional()).transform((v) => v ?? null),
    ref1: optStr(60),
    ref2: optStr(60),
  })
  .superRefine((b, ctx) => {
    if (b.paymentMode !== 'cash' && !b.bankId) ctx.addIssue({ code: 'custom', path: ['bankId'], message: 'बँक निवडा' });
    if (b.paymentMode === 'cheque' && !b.chequeNo) ctx.addIssue({ code: 'custom', path: ['chequeNo'], message: 'चेक नंबर लिहा' });
    if (b.paymentMode === 'cheque' && !b.chequeDate) ctx.addIssue({ code: 'custom', path: ['chequeDate'], message: 'चेक दिनांक निवडा' });
    if (b.paymentMode === 'neft' && !b.ref1) ctx.addIssue({ code: 'custom', path: ['ref1'], message: 'NEFT/RTGS संदर्भ लिहा' });
  });

router.post('/vouchers', allow(PERM, 'create'), validate({ body: vSchema }), async (req, res) => {
  const b = req.valid.body;
  const gpId = req.gp.id;
  const att = await db('n19_attendance as a').join('n19_workers as w', 'w.id', 'a.worker_id').where({ 'a.id': b.attendanceId, 'a.grampanchayat_id': gpId }).whereNull('a.deleted_at').first('a.*', 'w.post_id');
  if (!att) throw ApiError.validation([{ field: 'attendanceId', message: 'हजेरी नोंद सापडली नाही' }]);
  const fy = await fyOfMonth(att.month, 'attendanceId');
  if (b.payDate < `${att.month}-01` || b.payDate > String(fy.end_date).slice(0, 10)) throw ApiError.validation([{ field: 'payDate', message: `पगार तारीख ${att.month} पासून आर्थिक वर्ष ${fy.label} अखेरपर्यंत हवी` }]);
  const wage = await db('n19_wages').where({ grampanchayat_id: gpId, post_id: att.post_id, is_active: 1 }).whereNull('deleted_at').first('daily_wage');
  if (!wage) throw ApiError.validation([{ field: 'attendanceId', message: 'या मजुराच्या हुद्द्याची मजुरी ठरवलेली नाही — आधी "मजुरी" भरा' }]);
  if (!(await db('m_fund_names').where('id', b.fundId).whereNull('deleted_at').first('id'))) throw ApiError.validation([{ field: 'fundId', message: 'योजना सापडली नाही' }]);
  const acc = await db('m_up_lekhashirsh').where('id', b.accountId).whereNull('deleted_at').first('transaction_type');
  if (!acc) throw ApiError.validation([{ field: 'accountId', message: 'खाते सापडले नाही' }]);
  if (acc.transaction_type && acc.transaction_type !== 'kharch') throw ApiError.validation([{ field: 'accountId', message: 'खर्च प्रकारचे खाते निवडा' }]);
  if (b.bankId && !(await db('gp_banks').where({ id: b.bankId, grampanchayat_id: gpId }).whereNull('deleted_at').first('id'))) throw ApiError.validation([{ field: 'bankId', message: 'बँक सापडली नाही' }]);
  const gross = P(wage.daily_wage) * att.present;
  if (P(b.penalty) > gross) throw ApiError.validation([{ field: 'penalty', message: `दंड एकूण रकमेपेक्षा (₹${R(gross)}) जास्त असू शकत नाही` }]);
  const id = await db.transaction(async (trx) => {
    // one live voucher per attendance (worker × month)
    if (await trx('n19_vouchers').where('attendance_id', att.id).whereNull('cancelled_at').forUpdate().first('id')) throw ApiError.conflict('या हजेरीचा पगार आधीच दिला आहे', [{ field: 'attendanceId', message: 'या मजुराच्या या महिन्याचा पगार आधीच दिला आहे' }]);
    await serialLock(trx, `n19_vouchers:${gpId}`);
    const last = await trx('n19_vouchers').where({ grampanchayat_id: gpId, financial_year_id: fy.id, fund_id: b.fundId }).modify(forUpdateMysql).max('voucher_no as m').first();
    const newId = await insertId(trx('n19_vouchers').insert({
      grampanchayat_id: gpId, financial_year_id: fy.id, fund_id: b.fundId, voucher_no: (last?.m || 0) + 1, month: att.month, pay_date: b.payDate, attendance_id: att.id, worker_id: att.worker_id,
      work: b.work, account_id: b.accountId, daily_rate: wage.daily_wage, days: att.present, gross: R(gross), penalty: b.penalty, net: R(gross - P(b.penalty)),
      payment_mode: b.paymentMode, bank_id: b.paymentMode === 'cash' ? null : b.bankId, cheque_no: b.paymentMode === 'cheque' ? b.chequeNo : null, cheque_date: b.paymentMode === 'cheque' ? b.chequeDate : null,
      ref1: b.paymentMode === 'neft' ? b.ref1 : null, ref2: b.paymentMode === 'neft' ? b.ref2 : null, created_by: req.user.id, updated_by: req.user.id,
    }));
    return newId;
  });
  res.status(201);
  ok(res, toVoucher(await getV(gpId, id)));
});

router.post('/vouchers/:id/cancel', allow(PERM, 'delete'), validate({ params: idParam, body: z.object({ reason: z.string({ message: 'कारण लिहा' }).trim().min(3, 'रद्द करण्याचे कारण लिहा').max(255) }) }), async (req, res) => {
  const v = await getV(req.gp.id, req.valid.params.id);
  if (v.cancelled_at) throw ApiError.conflict('हे प्रमाणक आधीच रद्द आहे');
  await db('n19_vouchers').where({ id: v.id }).update({ cancelled_at: new Date(), cancel_reason: req.valid.body.reason, cancelled_by: req.user.id, updated_by: req.user.id });
  ok(res, toVoucher(await getV(req.gp.id, v.id)));
});

/** मासिक मजुरी पत्रक — a fund's wage vouchers of a month, with attendance days. */
router.get('/muster', allow(PERM, 'list'), validate({ query: z.object({ month: MONTH, fundId: ID('योजना निवडा') }) }), async (req, res) => {
  const { month, fundId } = req.valid.query;
  const rows = await vBase(req.gp.id).join('n19_attendance as a', 'a.id', 'x.attendance_id').where({ 'x.month': month, 'x.fund_id': fundId }).whereNull('x.cancelled_at').orderBy('x.voucher_no').select(V_SELECT.concat(['a.days as att_days']));
  const list = rows.map((r) => ({ ...toVoucher(r), attendance: [...r.att_days].slice(0, daysIn(month)).map((c) => c === '1') }));
  const sum = (k) => R(list.reduce((s, v) => s + P(v[k]), 0));
  ok(res, { gp: req.gp, month, daysInMonth: daysIn(month), rows: list, totals: { workers: list.length, days: list.reduce((s, v) => s + v.days, 0), gross: sum('gross'), penalty: sum('penalty'), net: sum('net') } });
});

module.exports = { router };
