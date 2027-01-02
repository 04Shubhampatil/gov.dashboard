const { Router } = require('express');
const { z } = require('zod');
const db = require('../../config/db');
const ApiError = require('../../utils/ApiError');
const { validate } = require('../../middleware/validate');
const { ok, created } = require('../../utils/response');
const { listQuerySchema, idParam, optionalId, runList } = require('../../utils/list');
const { bool, num } = require('../../utils/helpers');
const { allow } = require('./gpAccess');
const { collectedFor, getDemand, P, R, EXTRA } = require('./n9');
const C = require('./constants');
const { checkFyDate, optRealDate } = require('./fyDate');
const { insertId, numSql, textSql } = require('../../db/dialect');

/**
 * नमुना १० — कर व फी पावती (property-tax collection receipts).
 * Each receipt takes money against one नमुना ९ demand, head by head (arrears and current),
 * from a numbered receipt book. Amounts can never exceed what is still outstanding; the demand
 * row is locked while a receipt is written so two receipts cannot over-collect.
 * A receipt is never deleted — it is cancelled with a reason (जमा पावती रद्द करणे).
 */
const router = Router({ mergeParams: true });
const H = C.HEADS.map((h) => h.key);
const COLS = [...H.flatMap((h) => [`${h}_old`, `${h}_current`]), ...EXTRA];

const blank = (v) => (v === '' || v === null ? undefined : v);
const amt = z.coerce.number().min(0, 'रक्कम ० किंवा जास्त').max(99_999_999);
const optStr = (max) => z.preprocess(blank, z.string().trim().max(max).optional()).transform((v) => v ?? null);
const optDate = z.preprocess(blank, z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional()).transform((v) => v ?? null);

const receiptSchema = z
  .object({
    demandId: z.coerce.number({ message: 'मालमत्ता निवडा' }).int().positive('मालमत्ता निवडा'),
    bookId: z.coerce.number({ message: 'पुस्तक क्रमांक निवडा' }).int().positive('पुस्तक क्रमांक निवडा'),
    receiptNo: z.coerce.number({ message: 'पावती क्रमांक आवश्यक' }).int().positive('पावती क्रमांक आवश्यक'),
    receiptDate: z.string({ message: 'वसूल दिनांक आवश्यक' }).regex(/^\d{4}-\d{2}-\d{2}$/, 'वसूल दिनांक आवश्यक'),
    payerName: z.string({ message: 'रक्कम भरणाऱ्याचे नाव आवश्यक' }).trim().min(1, 'रक्कम भरणाऱ्याचे नाव आवश्यक').max(150),
    heads: z.object(Object.fromEntries(H.map((h) => [h, z.object({ old: amt, current: amt })]))),
    penaltyOld: amt,
    penaltyCurrent: amt,
    noticeFee: amt,
    discount: amt,
    paymentMode: z.enum(C.values(C.PAYMENT_MODES), { message: 'वसूल प्रकार निवडा' }),
    bankId: z.preprocess(blank, z.coerce.number().int().positive().optional()).transform((v) => v ?? null),
    draweeBank: optStr(150),
    chequeNo: z.preprocess(blank, z.string().trim().regex(/^\d{6}$/, 'चेक नंबर ६ अंकी').optional()).transform((v) => v ?? null),
    chequeDate: optRealDate,
    ref1: optStr(60),
    ref2: optStr(60),
  })
  .superRefine((b, ctx) => {
    if (b.paymentMode === 'cash') return;
    if (!b.bankId) ctx.addIssue({ code: 'custom', path: ['bankId'], message: 'जमा बँक निवडा' });
    if (b.paymentMode === 'cheque') {
      if (!b.chequeNo) ctx.addIssue({ code: 'custom', path: ['chequeNo'], message: 'चेक नंबर आवश्यक' });
      if (!b.chequeDate) ctx.addIssue({ code: 'custom', path: ['chequeDate'], message: 'चेक दिनांक आवश्यक' });
      if (!b.draweeBank) ctx.addIssue({ code: 'custom', path: ['draweeBank'], message: 'खातेदार बँकेचे नाव आवश्यक' });
    } else if (!b.ref1) {
      ctx.addIssue({ code: 'custom', path: ['ref1'], message: 'व्यवहार संदर्भ क्रमांक आवश्यक' });
    }
  });

const base = (gpId) =>
  db('n10_receipts as r')
    .join('properties as x', 'x.id', 'r.property_id')
    .join('gp_wards as w', 'w.id', 'x.ward_id')
    .join('gp_roads as rd', 'rd.id', 'x.road_id')
    .join('gp_receipt_books as b', 'b.id', 'r.book_id')
    .join('financial_years as f', 'f.id', 'r.financial_year_id')
    .leftJoin('gp_banks as bk', 'bk.id', 'r.bank_id')
    .where('r.grampanchayat_id', gpId);
const SELECT = ['r.*', 'x.property_no', 'w.ward_no', 'w.name as ward_name', 'rd.name as road_name', 'b.book_no', 'f.label as fy_label', 'bk.bank_name', 'bk.account_no as bank_account'];

const toReceipt = (r) => ({
  id: r.id,
  demandId: r.demand_id,
  propertyId: r.property_id,
  propertyNo: r.property_no,
  ward: `${r.ward_no} · ${r.ward_name}`,
  road: r.road_name,
  financialYearId: r.financial_year_id,
  financialYear: r.fy_label,
  bookId: r.book_id,
  bookNo: r.book_no,
  receiptNo: r.receipt_no,
  receiptDate: r.receipt_date,
  payerName: r.payer_name,
  heads: C.HEADS.map(({ key, label }) => ({ key, label, old: num(r[`${key}_old`]), current: num(r[`${key}_current`]), total: R(P(r[`${key}_old`]) + P(r[`${key}_current`])) })),
  penaltyOld: num(r.penalty_old),
  penaltyCurrent: num(r.penalty_current),
  noticeFee: num(r.notice_fee),
  discount: num(r.discount),
  amount: num(r.amount),
  paymentMode: r.payment_mode,
  paymentModeLabel: C.labelOf(C.PAYMENT_MODES, r.payment_mode),
  bank: r.bank_name ? `${r.bank_name} (****${String(r.bank_account).slice(-4)})` : null,
  draweeBank: r.drawee_bank,
  chequeNo: r.cheque_no,
  chequeDate: r.cheque_date,
  ref1: r.ref1,
  ref2: r.ref2,
  isCancelled: Boolean(r.cancelled_at),
  cancelledAt: r.cancelled_at,
  cancelReason: r.cancel_reason,
  createdAt: r.created_at,
});

async function getReceipt(gpId, id) {
  const r = await base(gpId).where('r.id', id).first(SELECT);
  if (!r) throw ApiError.notFound('पावती सापडली नाही');
  return toReceipt(r);
}

/** Lowest unused receipt number of a book, or null when the book is full. */
async function nextNo(book, trx = db) {
  const used = new Set(await trx('n10_receipts').where('book_id', book.id).pluck('receipt_no'));
  for (let n = book.from_no; n <= book.to_no; n += 1) if (!used.has(n)) return n;
  return null;
}

/* ------------------------------------------------------------------ */
/* routes                                                              */
/* ------------------------------------------------------------------ */

/** Demands of a year with something outstanding — the property dropdown of the collection form. */
router.get('/payable', allow(C.PERM.n10Collect, 'list'), validate({ query: z.object({ financialYearId: z.coerce.number().int().positive() }) }), async (req, res) => {
  const rows = await db('n9_demands as d')
    .join('properties as x', 'x.id', 'd.property_id')
    .join('gp_persons as o', 'o.id', 'x.owner_id')
    .join('gp_wards as w', 'w.id', 'x.ward_id')
    .where({ 'd.grampanchayat_id': req.gp.id, 'd.financial_year_id': req.valid.query.financialYearId })
    .whereNull('x.deleted_at')
    .orderByRaw(`${numSql(db, 'x.property_no')}, x.property_no`)
    .select('d.id', 'd.total', 'x.property_no', 'o.name as owner', 'w.ward_no');
  const got = await collectedFor(rows.map((r) => r.id));
  ok(
    res,
    rows
      .map((r) => ({ value: r.id, propertyNo: r.property_no, owner: r.owner, pending: R(P(r.total) - (got[r.id]?.amount || 0)), label: `${r.property_no} · ${r.owner} (वॉर्ड ${r.ward_no})` }))
      .filter((r) => r.pending > 0),
  );
});

/** Receipt books of नमुना १० with the next free number. */
router.get('/books', allow(C.PERM.n10Collect, 'list'), validate({ query: z.object({ financialYearId: optionalId }) }), async (req, res) => {
  const q = db('gp_receipt_books').where({ grampanchayat_id: req.gp.id, namuna: '10', is_active: 1 }).whereNull('deleted_at').orderBy('book_no');
  if (req.valid.query.financialYearId) q.where('financial_year_id', req.valid.query.financialYearId);
  const books = await q;
  const out = [];
  for (const b of books) {
    const next = await nextNo(b);
    out.push({ value: b.id, label: `${b.book_no} (${b.from_no}–${b.to_no})`, bookNo: b.book_no, nextNo: next, full: next === null, financialYearId: b.financial_year_id });
  }
  ok(res, out);
});

router.get('/receipts', allow(C.PERM.n10Register, 'list'), validate({
  query: listQuerySchema.extend({
    financialYearId: optionalId,
    bookId: optionalId,
    propertyId: optionalId,
    from: optDate,
    to: optDate,
    state: z.enum(['valid', 'cancelled', 'all']).optional().default('valid'),
  }),
}), async (req, res) => {
  const q = req.valid.query;
  const { data, meta } = await runList(
    {
      base: () => base(req.gp.id),
      select: SELECT,
      searchColumns: ['x.property_no', 'r.payer_name', 'b.book_no', db.raw(textSql(db, 'r.receipt_no'))],
      sortMap: { id: 'r.id', receiptNo: 'r.receipt_no', receiptDate: 'r.receipt_date', amount: 'r.amount', propertyNo: db.raw(numSql(db, 'x.property_no')) },
      defaultSort: 'r.id',
      statusColumn: db.raw('(r.cancelled_at is null)'),
      applyFilters: (qb) => {
        if (q.financialYearId) qb.where('r.financial_year_id', q.financialYearId);
        if (q.bookId) qb.where('r.book_id', q.bookId);
        if (q.propertyId) qb.where('r.property_id', q.propertyId);
        if (q.from) qb.where('r.receipt_date', '>=', q.from);
        if (q.to) qb.where('r.receipt_date', '<=', q.to);
        if (q.state === 'valid') qb.whereNull('r.cancelled_at');
        if (q.state === 'cancelled') qb.whereNotNull('r.cancelled_at');
      },
      map: toReceipt,
    },
    { ...q, status: 'all' },
  );
  ok(res, data, meta);
});

router.get('/receipts/:id', allow(C.PERM.n10Receipt, 'view'), validate({ params: idParam }), async (req, res) => ok(res, await getReceipt(req.gp.id, req.valid.params.id)));

/** घरपट्टी कर वसुली — write a receipt against a demand. */
router.post('/receipts', allow(C.PERM.n10Collect, 'create'), validate({ body: receiptSchema }), async (req, res) => {
  const b = req.valid.body;
  const gpId = req.gp.id;
  const newId = await db.transaction(async (trx) => {
    const d = await trx('n9_demands').where({ id: b.demandId, grampanchayat_id: gpId }).forUpdate().first();
    if (!d) throw ApiError.validation([{ field: 'demandId', message: 'कर मागणी सापडली नाही' }]);
    await checkFyDate(trx, d.financial_year_id, b.receiptDate, 'receiptDate', 'वसूल दिनांक');
    const book = await trx('gp_receipt_books').where({ id: b.bookId, grampanchayat_id: gpId, namuna: '10', is_active: 1 }).whereNull('deleted_at').forUpdate().first();
    if (!book) throw ApiError.validation([{ field: 'bookId', message: 'पावती बुक सापडले नाही' }]);
    if (b.receiptNo < book.from_no || b.receiptNo > book.to_no) {
      throw ApiError.validation([{ field: 'receiptNo', message: `या बुकमध्ये पावती क्र. ${book.from_no} ते ${book.to_no}` }]);
    }
    if (await trx('n10_receipts').where({ book_id: book.id, receipt_no: b.receiptNo }).first('id')) {
      throw ApiError.conflict('Receipt used', [{ field: 'receiptNo', message: 'हा पावती क्रमांक आधीच वापरला आहे' }]);
    }
    if (b.bankId && !(await trx('gp_banks').where({ id: b.bankId, grampanchayat_id: gpId }).whereNull('deleted_at').first('id'))) {
      throw ApiError.validation([{ field: 'bankId', message: 'बँक सापडली नाही' }]);
    }

    // never collect more than is outstanding, head by head
    const got = (await collectedFor([d.id], trx))[d.id] || {};
    const row = {};
    const errs = [];
    for (const h of H) {
      for (const part of ['old', 'current']) {
        const col = `${h}_${part}`;
        const v = P(b.heads[h][part]);
        const left = P(d[col]) - (got[col] || 0);
        if (v > left) errs.push({ field: `heads.${h}.${part}`, message: `बाकी फक्त ₹${R(left)}` });
        row[col] = R(v);
      }
    }
    for (const [col, f] of [['penalty_old', 'penaltyOld'], ['penalty_current', 'penaltyCurrent'], ['notice_fee', 'noticeFee']]) {
      const v = P(b[f]);
      const left = P(d[col]) - (got[col] || 0);
      if (v > left) errs.push({ field: f, message: `बाकी फक्त ₹${R(left)}` });
      row[col] = R(v);
    }
    const discountLeft = P(d.discount) - (got.discount || 0);
    if (P(b.discount) > discountLeft) errs.push({ field: 'discount', message: `सूट फक्त ₹${R(discountLeft)} शिल्लक` });
    const currentPaidP = H.reduce((s, h) => s + P(b.heads[h].current), 0);
    if (P(b.discount) > currentPaidP) errs.push({ field: 'discount', message: 'सूट वसूल केलेल्या चालू करापेक्षा जास्त नसावी' });
    if (errs.length) throw ApiError.validation(errs);

    const amountP = COLS.reduce((s, c) => s + P(row[c]), 0) - P(b.discount);
    if (amountP <= 0) throw ApiError.validation([{ field: 'amount', message: 'वसूल रक्कम ० पेक्षा जास्त असावी' }]);

    const id = await insertId(trx('n10_receipts').insert({
      ...row,
      grampanchayat_id: gpId,
      demand_id: d.id,
      property_id: d.property_id,
      financial_year_id: d.financial_year_id,
      book_id: book.id,
      receipt_no: b.receiptNo,
      receipt_date: b.receiptDate,
      payer_name: b.payerName,
      discount: b.discount,
      amount: R(amountP),
      payment_mode: b.paymentMode,
      bank_id: b.paymentMode === 'cash' ? null : b.bankId,
      drawee_bank: b.paymentMode === 'cheque' ? b.draweeBank : null,
      cheque_no: b.paymentMode === 'cheque' ? b.chequeNo : null,
      cheque_date: b.paymentMode === 'cheque' ? b.chequeDate : null,
      ref1: b.paymentMode === 'cheque' || b.paymentMode === 'cash' ? null : b.ref1,
      ref2: b.paymentMode === 'cheque' || b.paymentMode === 'cash' ? null : b.ref2,
      created_by: req.user.id,
      updated_by: req.user.id,
    }));
    return id;
  });
  created(res, await getReceipt(gpId, newId), 'पावती तयार झाली');
});

/** जमा पावती रद्द करणे — the amount goes back to outstanding; the number stays used. */
router.post(
  '/receipts/:id/cancel',
  allow(C.PERM.n10Cancel, 'edit'),
  validate({ params: idParam, body: z.object({ reason: z.string({ message: 'कारण आवश्यक' }).trim().min(3, 'रद्द करण्याचे कारण लिहा').max(255) }) }),
  async (req, res) => {
    const id = req.valid.params.id;
    const r = await db('n10_receipts').where({ id, grampanchayat_id: req.gp.id }).first('id', 'cancelled_at');
    if (!r) throw ApiError.notFound('पावती सापडली नाही');
    if (r.cancelled_at) throw ApiError.conflict('ही पावती आधीच रद्द केली आहे');
    // the condition is repeated in the update, so of several requests at the same moment only one succeeds
    const done = await db('n10_receipts').where('id', id).whereNull('cancelled_at').update({ cancelled_at: new Date(), cancel_reason: req.valid.body.reason, cancelled_by: req.user.id, updated_by: req.user.id });
    if (!done) throw ApiError.conflict('ही पावती आधीच रद्द केली आहे');
    ok(res, await getReceipt(req.gp.id, id), undefined, 'पावती रद्द केली');
  },
);

/** The demand with what is still outstanding — fills the collection form. */
router.get('/demand/:id', allow(C.PERM.n10Collect, 'list'), validate({ params: idParam }), async (req, res) => ok(res, await getDemand(req.gp.id, req.valid.params.id)));

module.exports = { router };
