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
const { insertId, serialLock, forUpdateMysql } = require('../../db/dialect');

/**
 * नमुना २० — कामाचे देयक (२०) ख and the work abstract (२०) ख-१. Masters, estimates, tenders and the
 * measurement book are village masters (gpMasters.js, n20-*).
 *
 *   /bills       running / final bills of a work. gross = value measured up to the bill date − earlier bills;
 *                deductions (security %, income tax, GST TDS, royalty, labour cess, other) → net. Nothing after
 *                a final bill; only the latest bill can be deleted. A bill can point at the नमुना १२ voucher
 *                ("कामाचे देयक") that paid it.
 *   /position    one work's figures for the bill form (measured to date, billed, last bill date…)
 *   /abstract    per work: estimate, sanction, tender, measured, billed, net paid, balance
 */
const router = Router({ mergeParams: true });
const PERM = C.PERM.n20;
const KIND = { running: 'चालू देयक', final: 'अंतिम देयक' };
const blank = (v) => (v === '' || v === null ? undefined : v);
const ID = (msg) => z.coerce.number({ message: msg }).int().positive(msg);

async function position(gpId, workId, uptoDate, excludeBillId) {
  const w = await db('n20_works').where({ id: workId, grampanchayat_id: gpId }).whereNull('deleted_at').first('id', 'sr_no', 'name');
  if (!w) throw ApiError.validation([{ field: 'workId', message: 'काम सापडले नाही' }]);
  const [est, tender, mb, bills] = await Promise.all([
    db('n20_estimates').where({ work_id: workId }).whereNull('deleted_at').first('amount', 'estimate_date', 'fund_id', 'financial_year_id'),
    db('n20_tenders as t').leftJoin('n20_contractors as c', 'c.id', 't.contractor_id').where({ 't.work_id': workId, 't.status': 'awarded' }).whereNull('t.deleted_at').first('t.accepted_amount', 'c.name as contractor'),
    db('n20_measurements').where('work_id', workId).whereNull('deleted_at').modify((q) => uptoDate && q.where('entry_date', '<=', uptoDate)).first(db.raw('coalesce(sum(amount),0) as a'), db.raw('max(entry_date) as last')),
    db('n20_bills').where('work_id', workId).whereNull('deleted_at').modify((q) => excludeBillId && q.whereNot('id', excludeBillId)).orderBy('bill_no').select('id', 'bill_no', 'bill_date', 'kind', 'gross', 'net'),
  ]);
  const billed = bills.reduce((s, b) => s + P(b.gross), 0);
  return {
    work: w, estimate: est ? num(est.amount) : null, estimateRow: est, contractor: tender?.contractor || null, accepted: tender?.accepted_amount ? num(tender.accepted_amount) : null,
    measured: num(mb.a), lastMeasured: mb.last ? String(mb.last).slice(0, 10) : null, billed: R(billed), bills,
    lastBill: bills.length ? bills[bills.length - 1] : null, finalised: bills.some((b) => b.kind === 'final'),
  };
}

router.get('/position', allow(PERM, 'list'), validate({ query: z.object({ workId: ID('काम निवडा'), date: z.preprocess(blank, z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional()) }) }), async (req, res) => {
  const p = await position(req.gp.id, req.valid.query.workId, req.valid.query.date);
  ok(res, { estimate: p.estimate, accepted: p.accepted, contractor: p.contractor, measured: p.measured, lastMeasured: p.lastMeasured, billed: p.billed, available: R(P(p.measured) - P(p.billed)), finalised: p.finalised, lastBillDate: p.lastBill ? String(p.lastBill.bill_date).slice(0, 10) : null, nextBillNo: (p.lastBill?.bill_no || 0) + 1 });
});

/* ---- bills ---- */
const base = (gpId) =>
  db('n20_bills as x').join('n20_works as w', 'w.id', 'x.work_id').leftJoin('n12_vouchers as v', 'v.id', 'x.voucher_id')
    .where('x.grampanchayat_id', gpId).whereNull('x.deleted_at');
const SELECT = ['x.*', 'w.sr_no as work_sr', 'w.name as work_name', 'v.voucher_no'];
const DED = ['security', 'income_tax', 'gst_tds', 'royalty', 'labour_cess', 'other_deduction'];
const toBill = (r) => ({
  id: r.id, workId: r.work_id, work: `${r.work_sr}. ${r.work_name}`, billNo: r.bill_no, billDate: r.bill_date, kind: r.kind, kindLabel: KIND[r.kind],
  measuredUpto: num(r.measured_upto), previousBilled: num(r.previous_billed), gross: num(r.gross), securityPct: num(r.security_pct),
  security: num(r.security), incomeTax: num(r.income_tax), gstTds: num(r.gst_tds), royalty: num(r.royalty), labourCess: num(r.labour_cess), otherDeduction: num(r.other_deduction),
  deductions: R(DED.reduce((s, k) => s + P(r[k]), 0)), net: num(r.net), voucherId: r.voucher_id, voucherNo: r.voucher_no, remarks: r.remarks,
});

router.get('/bills', allow(PERM, 'list'), validate({ query: listQuerySchema.extend({ workId: optionalId }) }), async (req, res) => {
  const q = req.valid.query;
  const { data, meta } = await runList(
    {
      base: () => base(req.gp.id), select: SELECT,
      searchColumns: ['w.name', 'x.remarks'],
      sortMap: { id: 'x.id', billDate: 'x.bill_date', work: 'w.name', net: 'x.net' },
      defaultSort: 'x.bill_date',
      statusColumn: db.raw('(x.deleted_at is null)'),
      applyFilters: (qb) => { if (q.workId) qb.where('x.work_id', q.workId); },
      map: toBill,
    },
    { ...q, status: 'all' },
  );
  ok(res, data, meta);
});

const amt = z.preprocess(blank, z.coerce.number().min(0, 'रक्कम ऋण असू शकत नाही').max(9_999_999_999).multipleOf(0.01).optional()).transform((v) => v ?? 0);
const billSchema = z.object({
  workId: ID('काम निवडा'),
  billDate: z.string({ message: 'देयक दिनांक निवडा' }).regex(/^\d{4}-\d{2}-\d{2}$/, 'देयक दिनांक निवडा'),
  kind: z.enum(['running', 'final'], { message: 'देयक प्रकार निवडा' }),
  securityPct: z.preprocess(blank, z.coerce.number().min(0).max(20, 'अनामत २०% पेक्षा जास्त नसावी').optional()).transform((v) => v ?? 0),
  incomeTax: amt, gstTds: amt, royalty: amt, labourCess: amt, otherDeduction: amt,
  voucherId: z.preprocess(blank, z.coerce.number().int().positive().optional()).transform((v) => v ?? null),
  remarks: z.preprocess(blank, z.string().trim().max(255).optional()).transform((v) => v ?? null),
});

router.post('/bills', allow(PERM, 'create'), validate({ body: billSchema }), async (req, res) => {
  const b = req.valid.body;
  const gpId = req.gp.id;
  const p = await position(gpId, b.workId, b.billDate);
  if (!p.estimateRow) throw ApiError.validation([{ field: 'workId', message: 'या कामाचा अंदाज नाही' }]);
  if (p.finalised) throw ApiError.validation([{ field: 'workId', message: 'या कामाचे अंतिम देयक झाले आहे — नवीन देयक करता येत नाही' }]);
  if (p.lastBill && b.billDate <= String(p.lastBill.bill_date).slice(0, 10)) throw ApiError.validation([{ field: 'billDate', message: 'देयक दिनांक मागील देयकानंतरचा हवा' }]);
  // measurements made after the bill date would silently drop out — refuse instead
  const later = await db('n20_measurements').where('work_id', b.workId).whereNull('deleted_at').where('entry_date', '>', b.billDate).first('id');
  if (later) throw ApiError.validation([{ field: 'billDate', message: 'या दिनांकानंतरचे मोजमाप आहे — देयक दिनांक शेवटच्या मोजमापानंतरचा हवा' }]);
  const gross = P(p.measured) - P(p.billed);
  if (gross <= 0) throw ApiError.validation([{ field: 'billDate', message: 'मागील देयकानंतर नवीन मोजमाप नाही — देयक करण्यासारखी रक्कम नाही' }]);
  const security = Math.round((gross * b.securityPct) / 100);
  const ded = security + P(b.incomeTax) + P(b.gstTds) + P(b.royalty) + P(b.labourCess) + P(b.otherDeduction);
  if (ded > gross) throw ApiError.validation([{ field: 'otherDeduction', message: `कपात देयकाच्या रकमेपेक्षा (₹${R(gross)}) जास्त आहे` }]);
  if (b.voucherId) {
    const v = await db('n12_vouchers').where({ id: b.voucherId, grampanchayat_id: gpId }).whereNull('cancelled_at').first('id');
    if (!v) throw ApiError.validation([{ field: 'voucherId', message: 'प्रमाणक सापडले नाही' }]);
  }
  const id = await db.transaction(async (trx) => {
    await serialLock(trx, `n20_bills:${b.workId}`);
    const last = await trx('n20_bills').where('work_id', b.workId).whereNull('deleted_at').modify(forUpdateMysql).max('bill_no as m').first();
    const newId = await insertId(trx('n20_bills').insert({
      grampanchayat_id: gpId, work_id: b.workId, bill_no: (last?.m || 0) + 1, bill_date: b.billDate, kind: b.kind,
      measured_upto: p.measured, previous_billed: p.billed, gross: R(gross), security_pct: b.securityPct, security: R(security),
      income_tax: b.incomeTax, gst_tds: b.gstTds, royalty: b.royalty, labour_cess: b.labourCess, other_deduction: b.otherDeduction, net: R(gross - ded),
      voucher_id: b.voucherId, remarks: b.remarks, created_by: req.user.id, updated_by: req.user.id,
    }));
    return newId;
  });
  res.status(201);
  ok(res, toBill(await base(gpId).where('x.id', id).first(SELECT)));
});

/** Link (or unlink) the नमुना १२ voucher that paid a bill. */
router.patch('/bills/:id/voucher', allow(PERM, 'edit'), validate({ params: idParam, body: z.object({ voucherId: z.preprocess(blank, z.coerce.number().int().positive().optional()).transform((v) => v ?? null) }) }), async (req, res) => {
  const bill = await base(req.gp.id).where('x.id', req.valid.params.id).first('x.id');
  if (!bill) throw ApiError.notFound('देयक सापडले नाही');
  const vid = req.valid.body.voucherId;
  if (vid && !(await db('n12_vouchers').where({ id: vid, grampanchayat_id: req.gp.id }).whereNull('cancelled_at').first('id'))) throw ApiError.validation([{ field: 'voucherId', message: 'प्रमाणक सापडले नाही' }]);
  await db('n20_bills').where('id', bill.id).update({ voucher_id: vid, updated_by: req.user.id });
  ok(res, toBill(await base(req.gp.id).where('x.id', bill.id).first(SELECT)));
});

router.delete('/bills/:id', allow(PERM, 'delete'), validate({ params: idParam }), async (req, res) => {
  const bill = await base(req.gp.id).where('x.id', req.valid.params.id).first('x.id', 'x.work_id', 'x.bill_no');
  if (!bill) throw ApiError.notFound('देयक सापडले नाही');
  const last = await db('n20_bills').where('work_id', bill.work_id).whereNull('deleted_at').max('bill_no as m').first();
  if (last.m !== bill.bill_no) throw ApiError.conflict(`फक्त शेवटचे देयक (क्र. ${last.m}) हटवता येते`);
  await db('n20_bills').where('id', bill.id).update({ deleted_at: new Date(), updated_by: req.user.id });
  ok(res, { id: bill.id });
});

/** "कामाचे देयक" vouchers of नमुना १२ (to link a bill to its payment). */
router.get('/vouchers', allow(PERM, 'list'), async (req, res) => {
  const rows = await db('n12_vouchers as v').join('financial_years as f', 'f.id', 'v.financial_year_id').where({ 'v.grampanchayat_id': req.gp.id, 'v.expense_type': 'kamache_deyak' }).whereNull('v.cancelled_at').orderBy('v.id', 'desc').limit(500)
    .select('v.id', 'v.voucher_no', 'v.payee_name', 'v.paid_amount', 'f.label as fy');
  ok(res, rows.map((v) => ({ id: v.id, label: `${v.fy} · व्हा. ${v.voucher_no} — ${v.payee_name} — ₹${num(v.paid_amount)}` })));
});

/* ---- (२०) ख-१ — कामांचा गोषवारा ---- */
router.get('/abstract', allow(PERM, 'list'), async (req, res) => {
  const gpId = req.gp.id;
  const works = await db('n20_works').where({ grampanchayat_id: gpId }).whereNull('deleted_at').orderBy('sr_no').select('id', 'sr_no', 'name', 'category', 'is_active');
  const ids = works.map((w) => w.id);
  const grp = (t, sel) => (ids.length ? db(t).whereIn('work_id', ids).whereNull('deleted_at').groupBy('work_id').select('work_id', ...sel) : []);
  const [ests, tenders, mbs, bills] = await Promise.all([
    ids.length ? db('n20_estimates').whereIn('work_id', ids).whereNull('deleted_at').select('work_id', 'amount', 'ts_no', 'as_no') : [],
    ids.length ? db('n20_tenders as t').leftJoin('n20_contractors as c', 'c.id', 't.contractor_id').whereIn('t.work_id', ids).whereNull('t.deleted_at').whereNot('t.status', 'cancelled').select('t.work_id', 't.status', 't.accepted_amount', 'c.name as contractor', 't.work_order_date') : [],
    grp('n20_measurements', [db.raw('sum(amount) as a')]),
    grp('n20_bills', [db.raw('sum(gross) as g'), db.raw('sum(net) as n'), db.raw('count(*) as c'), db.raw("max(case when kind = 'final' then 1 else 0 end) as fin"), db.raw('sum(case when voucher_id is not null then net else 0 end) as paid')]),
  ]);
  const by = (list) => Object.fromEntries(list.map((r) => [r.work_id, r]));
  const E = by(ests); const T = by(tenders); const M = by(mbs); const B = by(bills);
  const rows = works.map((w) => {
    const e = E[w.id]; const t = T[w.id]; const b = B[w.id];
    const estimate = e ? num(e.amount) : null;
    const measured = M[w.id] ? num(M[w.id].a) : 0;
    const billed = b ? num(b.g) : 0;
    const stage = b && Number(b.fin) ? 'पूर्ण (अंतिम देयक)' : b ? 'चालू (देयके)' : measured ? 'काम चालू' : t?.status === 'awarded' ? 'कार्यारंभ' : t ? 'निविदा प्रक्रियेत' : e ? 'अंदाज मंजूर' : 'नोंद';
    return {
      id: w.id, srNo: w.sr_no, name: w.name, estimate, sanctioned: Boolean(e && e.ts_no && e.as_no), contractor: t?.contractor || null, accepted: t?.accepted_amount ? num(t.accepted_amount) : null,
      workOrderDate: t?.work_order_date || null, measured, billed, net: b ? num(b.n) : 0, paid: b ? num(b.paid) : 0, bills: b ? Number(b.c) : 0,
      unbilled: R(P(measured) - P(billed)), balance: estimate === null ? null : R(P(t?.accepted_amount ? num(t.accepted_amount) : estimate) - P(billed)), stage,
    };
  });
  const sum = (k) => R(rows.reduce((s, r) => s + P(r[k] || 0), 0));
  ok(res, { gp: req.gp, rows, totals: { estimate: sum('estimate'), accepted: sum('accepted'), measured: sum('measured'), billed: sum('billed'), net: sum('net'), paid: sum('paid') } });
});

module.exports = { router };
