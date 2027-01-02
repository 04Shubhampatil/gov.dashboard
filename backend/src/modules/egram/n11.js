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
 * नमुना ११ — किरकोळ मागणी: yearly demand per demandant (मागील बाकी + चालू रक्कम) and its collection.
 * Outstanding = demand − receipts not cancelled (computed). Receipts use नमुना ७ receipt books.
 */
const router = Router({ mergeParams: true });
const PERM = C.PERM.n11;

const blank = (v) => (v === '' || v === null ? undefined : v);
const amt = z.coerce.number().min(0, 'रक्कम ० किंवा जास्त').max(99_999_999);
const optStr = (max) => z.preprocess(blank, z.string().trim().max(max).optional()).transform((v) => v ?? null);
const optDate = z.preprocess(blank, z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional()).transform((v) => v ?? null);
const optId = z.preprocess(blank, z.coerce.number().int().positive().optional()).transform((v) => v ?? null);

/* ---- demands ---- */
async function collected(demandIds, trx = db) {
  if (!demandIds.length) return {};
  const rows = await trx('n11_receipts')
    .whereIn('demand_id', demandIds)
    .whereNull('cancelled_at')
    .groupBy('demand_id')
    .select('demand_id', db.raw('coalesce(sum(old_paid),0) as old_paid'), db.raw('coalesce(sum(current_paid),0) as current_paid'), db.raw('coalesce(sum(amount),0) as amount'));
  return Object.fromEntries(rows.map((r) => [r.demand_id, { old: P(r.old_paid), current: P(r.current_paid), amount: P(r.amount) }]));
}

const base = (gpId) =>
  db('n11_demands as d')
    .join('n11_demandants as m', 'm.id', 'd.demandant_id')
    .join('gp_persons as p', 'p.id', 'm.person_id')
    .join('n11_types as t', 't.id', 'm.type_id')
    .join('financial_years as f', 'f.id', 'd.financial_year_id')
    .where('d.grampanchayat_id', gpId);
const SELECT = ['d.*', 'm.demandant_no', 'm.demand_no', 'm.village', 'p.name as person_name', 't.name as type_name', 't.type_no', 'f.label as fy_label'];

const shape = (d, g = { old: 0, current: 0, amount: 0 }) => ({
  id: d.id,
  demandantId: d.demandant_id,
  demandantNo: d.demandant_no,
  demandNo: d.demand_no,
  name: d.person_name,
  type: d.type_name,
  typeNo: d.type_no,
  village: d.village,
  financialYearId: d.financial_year_id,
  financialYear: d.fy_label,
  authority: d.authority,
  old: num(d.old_amount),
  current: num(d.current_amount),
  total: num(d.total),
  collectedOld: R(g.old),
  collectedCurrent: R(g.current),
  collected: R(g.amount),
  pendingOld: R(P(d.old_amount) - g.old),
  pendingCurrent: R(P(d.current_amount) - g.current),
  pending: R(P(d.total) - g.amount),
  remarks: d.remarks,
  updatedAt: d.updated_at,
});

async function getDemand(gpId, id, trx = db) {
  const d = await base(gpId).where('d.id', id).first(SELECT);
  if (!d) throw ApiError.notFound('किरकोळ मागणी सापडली नाही');
  return shape(d, (await collected([id], trx))[id]);
}

const demandSchema = z.object({
  demandantId: z.coerce.number({ message: 'मागणीदार निवडा' }).int().positive('मागणीदार निवडा'),
  financialYearId: z.coerce.number({ message: 'आर्थिक वर्ष निवडा' }).int().positive('आर्थिक वर्ष निवडा'),
  authority: optStr(150),
  old: amt,
  current: amt,
  remarks: optStr(500),
});

/** Suggested figures for a new demand: this year's rate of the demandant's type, and last year's unpaid balance. */
router.get('/suggest', allow(PERM, 'list'), validate({ query: z.object({ demandantId: z.coerce.number().int().positive(), financialYearId: z.coerce.number().int().positive() }) }), async (req, res) => {
  const { demandantId, financialYearId } = req.valid.query;
  const m = await db('n11_demandants').where({ id: demandantId, grampanchayat_id: req.gp.id }).whereNull('deleted_at').first('type_id');
  if (!m) throw ApiError.notFound('मागणीदार सापडला नाही');
  const rate = await db('n11_rates').where({ grampanchayat_id: req.gp.id, financial_year_id: financialYearId, type_id: m.type_id, is_active: 1 }).whereNull('deleted_at').first('rate');
  const fy = await db('financial_years').where('id', financialYearId).first('start_date');
  const prevFy = fy ? await db('financial_years').where('start_date', '<', fy.start_date).orderBy('start_date', 'desc').first('id') : null;
  let old = 0;
  if (prevFy) {
    const prev = await db('n11_demands').where({ demandant_id: demandantId, financial_year_id: prevFy.id }).first('id', 'total');
    if (prev) old = R(P(prev.total) - ((await collected([prev.id]))[prev.id]?.amount || 0));
  }
  ok(res, { current: rate ? num(rate.rate) : null, old: Math.max(0, old), rateFound: Boolean(rate) });
});

router.get('/demands', allow(PERM, 'list'), validate({ query: listQuerySchema.extend({ financialYearId: optionalId, typeId: optionalId, balance: z.enum(['all', 'pending', 'paid']).optional().default('all') }) }), async (req, res) => {
  const q = req.valid.query;
  const paid = db.raw('(select coalesce(sum(r.amount),0) from n11_receipts r where r.demand_id = d.id and r.cancelled_at is null)');
  const { data, meta } = await runList(
    {
      base: () => base(req.gp.id),
      select: SELECT,
      searchColumns: ['p.name', 'm.demandant_no', 'm.demand_no', 't.name'],
      sortMap: { id: 'd.id', name: 'p.name', total: 'd.total', demandantNo: 'm.demandant_no', type: 't.name' },
      defaultSort: 'd.id',
      statusColumn: 'm.is_active',
      applyFilters: (qb) => {
        if (q.financialYearId) qb.where('d.financial_year_id', q.financialYearId);
        if (q.typeId) qb.where('m.type_id', q.typeId);
        if (q.balance === 'pending') qb.where('d.total', '>', paid);
        if (q.balance === 'paid') qb.where('d.total', '<=', paid);
      },
      mapRows: async (rows) => {
        const g = await collected(rows.map((r) => r.id));
        return rows.map((r) => shape(r, g[r.id]));
      },
    },
    q,
  );
  ok(res, data, meta);
});

router.get('/demands/:id', allow(PERM, 'view'), validate({ params: idParam }), async (req, res) => ok(res, await getDemand(req.gp.id, req.valid.params.id)));

async function checkDemand(gpId, b, excludeId) {
  if (!(await db('n11_demandants').where({ id: b.demandantId, grampanchayat_id: gpId }).whereNull('deleted_at').first('id'))) throw ApiError.validation([{ field: 'demandantId', message: 'मागणीदार अस्तित्वात नाही' }]);
  if (!(await db('financial_years').where('id', b.financialYearId).first('id'))) throw ApiError.validation([{ field: 'financialYearId', message: 'आर्थिक वर्ष अस्तित्वात नाही' }]);
  const dup = db('n11_demands').where({ demandant_id: b.demandantId, financial_year_id: b.financialYearId });
  if (excludeId) dup.whereNot('id', excludeId);
  if (await dup.first('id')) throw ApiError.conflict('Exists', [{ field: 'financialYearId', message: 'या मागणीदाराची या वर्षाची मागणी आधीच आहे' }]);
}
const cols = (b) => ({ demandant_id: b.demandantId, financial_year_id: b.financialYearId, authority: b.authority, old_amount: b.old, current_amount: b.current, total: R(P(b.old) + P(b.current)), remarks: b.remarks });

router.post('/demands', allow(PERM, 'create'), validate({ body: demandSchema }), async (req, res) => {
  const b = req.valid.body;
  await checkDemand(req.gp.id, b);
  const id = await insertId(db('n11_demands').insert({ ...cols(b), grampanchayat_id: req.gp.id, created_by: req.user.id, updated_by: req.user.id }));
  created(res, await getDemand(req.gp.id, id), 'किरकोळ मागणी नोंदवली');
});

router.put('/demands/:id', allow(PERM, 'edit'), validate({ params: idParam, body: demandSchema }), async (req, res) => {
  const id = req.valid.params.id;
  const b = req.valid.body;
  await db.transaction(async (trx) => {
    const d = await trx('n11_demands').where({ id, grampanchayat_id: req.gp.id }).forUpdate().first();
    if (!d) throw ApiError.notFound('किरकोळ मागणी सापडली नाही');
    await checkDemand(req.gp.id, b, id);
    const g = (await collected([id], trx))[id] || { old: 0, current: 0 };
    const errs = [];
    if (P(b.old) < g.old) errs.push({ field: 'old', message: `वसूल झालेल्या रकमेपेक्षा (${R(g.old)}) कमी करता येणार नाही` });
    if (P(b.current) < g.current) errs.push({ field: 'current', message: `वसूल झालेल्या रकमेपेक्षा (${R(g.current)}) कमी करता येणार नाही` });
    if (errs.length) throw ApiError.validation(errs);
    await trx('n11_demands').where('id', id).update({ ...cols(b), updated_by: req.user.id });
  });
  ok(res, await getDemand(req.gp.id, id), undefined, 'किरकोळ मागणी अद्ययावत केली');
});

router.delete('/demands/:id', allow(PERM, 'delete'), validate({ params: idParam }), async (req, res) => {
  const id = req.valid.params.id;
  if (!(await db('n11_demands').where({ id, grampanchayat_id: req.gp.id }).first('id'))) throw ApiError.notFound('किरकोळ मागणी सापडली नाही');
  if (await db('n11_receipts').where('demand_id', id).first('id')) throw ApiError.conflict('या मागणीवर पावत्या आहेत; हटवता येणार नाही');
  await db('n11_demands').where('id', id).del();
  ok(res, {}, undefined, 'Deleted');
});

/* ---- receipts ---- */
const rBase = (gpId) =>
  db('n11_receipts as r')
    .join('n11_demands as d', 'd.id', 'r.demand_id')
    .join('n11_demandants as m', 'm.id', 'd.demandant_id')
    .join('gp_persons as p', 'p.id', 'm.person_id')
    .join('n11_types as t', 't.id', 'm.type_id')
    .join('gp_receipt_books as b', 'b.id', 'r.book_id')
    .join('financial_years as f', 'f.id', 'r.financial_year_id')
    .leftJoin('gp_banks as bk', 'bk.id', 'r.bank_id')
    .leftJoin('m_fund_names as fd', 'fd.id', 'r.fund_id')
    .where('r.grampanchayat_id', gpId);
const R_SELECT = ['r.*', 'm.demandant_no', 'm.demand_no', 'p.name as person_name', 't.name as type_name', 'b.book_no', 'f.label as fy_label', 'bk.bank_name', 'bk.account_no as bank_account', 'fd.name as fund_name'];
const toReceipt = (r) => ({
  id: r.id,
  demandId: r.demand_id,
  demandantNo: r.demandant_no,
  demandNo: r.demand_no,
  name: r.person_name,
  type: r.type_name,
  financialYearId: r.financial_year_id,
  financialYear: r.fy_label,
  bookId: r.book_id,
  bookNo: r.book_no,
  receiptNo: r.receipt_no,
  receiptDate: r.receipt_date,
  fund: r.fund_name,
  oldPaid: num(r.old_paid),
  currentPaid: num(r.current_paid),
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
});
async function getReceipt(gpId, id) {
  const r = await rBase(gpId).where('r.id', id).first(R_SELECT);
  if (!r) throw ApiError.notFound('पावती सापडली नाही');
  return toReceipt(r);
}

const receiptSchema = z
  .object({
    demandId: z.coerce.number({ message: 'मागणी निवडा' }).int().positive('मागणी निवडा'),
    bookId: z.coerce.number({ message: 'पावती पुस्तक निवडा' }).int().positive('पावती पुस्तक निवडा'),
    receiptNo: z.coerce.number({ message: 'पावती नंबर आवश्यक' }).int().positive('पावती नंबर आवश्यक'),
    receiptDate: z.string({ message: 'वसूल दिनांक आवश्यक' }).regex(/^\d{4}-\d{2}-\d{2}$/, 'वसूल दिनांक आवश्यक'),
    fundId: optId,
    oldPaid: amt,
    currentPaid: amt,
    paymentMode: z.enum(C.values(C.PAYMENT_MODES), { message: 'वसूल प्रकार निवडा' }),
    bankId: optId,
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
    } else if (!b.ref1) ctx.addIssue({ code: 'custom', path: ['ref1'], message: 'व्यवहार संदर्भ क्रमांक आवश्यक' });
  });

/** Demands with something outstanding (collection form dropdown). */
router.get('/payable', allow(PERM, 'list'), validate({ query: z.object({ financialYearId: z.coerce.number().int().positive() }) }), async (req, res) => {
  const rows = await base(req.gp.id).where('d.financial_year_id', req.valid.query.financialYearId).where('m.is_active', 1).orderBy('m.demandant_no').select(SELECT);
  const g = await collected(rows.map((r) => r.id));
  ok(res, rows.map((r) => shape(r, g[r.id])).filter((r) => r.pending > 0).map((r) => ({ value: r.id, label: `${r.demandantNo} · ${r.name} — ${r.type}`, pending: r.pending })));
});

/** नमुना ७ receipt books with next free number (shared with सामान्य पावती). */
router.get('/books', allow(PERM, 'list'), validate({ query: z.object({ financialYearId: optionalId }) }), async (req, res) => {
  const q = db('gp_receipt_books').where({ grampanchayat_id: req.gp.id, namuna: '7', is_active: 1 }).whereNull('deleted_at').orderBy('book_no');
  if (req.valid.query.financialYearId) q.where('financial_year_id', req.valid.query.financialYearId);
  const out = [];
  for (const b of await q) {
    // नमुना ७ books are shared with सामान्य पावती
    const used = new Set([...(await db('n11_receipts').where('book_id', b.id).pluck('receipt_no')), ...(await db('n7_receipts').where('book_id', b.id).pluck('receipt_no'))]);
    let next = null;
    for (let n = b.from_no; n <= b.to_no; n += 1) if (!used.has(n)) { next = n; break; }
    out.push({ value: b.id, label: `${b.book_no} (${b.from_no}–${b.to_no})`, nextNo: next, full: next === null });
  }
  ok(res, out);
});

router.get('/receipts', allow(PERM, 'list'), validate({ query: listQuerySchema.extend({ financialYearId: optionalId, from: optDate, to: optDate, state: z.enum(['valid', 'cancelled', 'all']).optional().default('valid') }) }), async (req, res) => {
  const q = req.valid.query;
  const { data, meta } = await runList(
    {
      base: () => rBase(req.gp.id),
      select: R_SELECT,
      searchColumns: ['p.name', 'm.demandant_no', 'b.book_no', db.raw(textSql(db, 'r.receipt_no'))],
      sortMap: { id: 'r.id', receiptNo: 'r.receipt_no', receiptDate: 'r.receipt_date', amount: 'r.amount', name: 'p.name' },
      defaultSort: 'r.id',
      statusColumn: db.raw('(r.cancelled_at is null)'),
      applyFilters: (qb) => {
        if (q.financialYearId) qb.where('r.financial_year_id', q.financialYearId);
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

router.post('/receipts', allow(PERM, 'create'), validate({ body: receiptSchema }), async (req, res) => {
  const b = req.valid.body;
  const gpId = req.gp.id;
  const newId = await db.transaction(async (trx) => {
    const d = await trx('n11_demands').where({ id: b.demandId, grampanchayat_id: gpId }).forUpdate().first();
    if (!d) throw ApiError.validation([{ field: 'demandId', message: 'मागणी सापडली नाही' }]);
    await checkFyDate(trx, d.financial_year_id, b.receiptDate, 'receiptDate', 'वसूल दिनांक');
    const book = await trx('gp_receipt_books').where({ id: b.bookId, grampanchayat_id: gpId, namuna: '7', is_active: 1 }).whereNull('deleted_at').forUpdate().first();
    if (!book) throw ApiError.validation([{ field: 'bookId', message: 'पावती पुस्तक सापडले नाही' }]);
    if (b.receiptNo < book.from_no || b.receiptNo > book.to_no) throw ApiError.validation([{ field: 'receiptNo', message: `या पुस्तकात पावती क्र. ${book.from_no} ते ${book.to_no}` }]);
    const usedN11 = await trx('n11_receipts').where({ book_id: book.id, receipt_no: b.receiptNo }).first('id');
    const usedN7 = await trx('n7_receipts').where({ book_id: book.id, receipt_no: b.receiptNo }).first('id');
    if (usedN11 || usedN7) throw ApiError.conflict('Used', [{ field: 'receiptNo', message: 'हा पावती क्रमांक आधीच वापरला आहे' }]);
    if (b.bankId && !(await trx('gp_banks').where({ id: b.bankId, grampanchayat_id: gpId }).whereNull('deleted_at').first('id'))) throw ApiError.validation([{ field: 'bankId', message: 'बँक सापडली नाही' }]);
    if (b.fundId && !(await trx('m_fund_names').where('id', b.fundId).whereNull('deleted_at').first('id'))) throw ApiError.validation([{ field: 'fundId', message: 'खाते (फंड) सापडले नाही' }]);
    const g = (await collected([d.id], trx))[d.id] || { old: 0, current: 0 };
    const errs = [];
    if (P(b.oldPaid) > P(d.old_amount) - g.old) errs.push({ field: 'oldPaid', message: `मागील बाकी फक्त ₹${R(P(d.old_amount) - g.old)}` });
    if (P(b.currentPaid) > P(d.current_amount) - g.current) errs.push({ field: 'currentPaid', message: `चालू बाकी फक्त ₹${R(P(d.current_amount) - g.current)}` });
    if (errs.length) throw ApiError.validation(errs);
    const amountP = P(b.oldPaid) + P(b.currentPaid);
    if (amountP <= 0) throw ApiError.validation([{ field: 'amount', message: 'वसूल रक्कम ० पेक्षा जास्त असावी' }]);
    const cash = b.paymentMode === 'cash';
    const chq = b.paymentMode === 'cheque';
    const id = await insertId(trx('n11_receipts').insert({
      grampanchayat_id: gpId, demand_id: d.id, financial_year_id: d.financial_year_id, book_id: book.id, receipt_no: b.receiptNo, receipt_date: b.receiptDate, fund_id: b.fundId,
      old_paid: b.oldPaid, current_paid: b.currentPaid, amount: R(amountP), payment_mode: b.paymentMode,
      bank_id: cash ? null : b.bankId, drawee_bank: chq ? b.draweeBank : null, cheque_no: chq ? b.chequeNo : null, cheque_date: chq ? b.chequeDate : null,
      ref1: cash || chq ? null : b.ref1, ref2: cash || chq ? null : b.ref2, created_by: req.user.id, updated_by: req.user.id,
    }));
    return id;
  });
  created(res, await getReceipt(gpId, newId), 'पावती तयार झाली');
});

router.post('/receipts/:id/cancel', allow(PERM, 'edit'), validate({ params: idParam, body: z.object({ reason: z.string({ message: 'कारण आवश्यक' }).trim().min(3, 'रद्द करण्याचे कारण लिहा').max(255) }) }), async (req, res) => {
  const id = req.valid.params.id;
  const r = await db('n11_receipts').where({ id, grampanchayat_id: req.gp.id }).first('id', 'cancelled_at');
  if (!r) throw ApiError.notFound('पावती सापडली नाही');
  if (r.cancelled_at) throw ApiError.conflict('ही पावती आधीच रद्द केली आहे');
  // the condition is repeated in the update, so of several requests at the same moment only one succeeds
  const done = await db('n11_receipts').where('id', id).whereNull('cancelled_at').update({ cancelled_at: new Date(), cancel_reason: req.valid.body.reason, cancelled_by: req.user.id, updated_by: req.user.id });
  if (!done) throw ApiError.conflict('ही पावती आधीच रद्द केली आहे');
  ok(res, await getReceipt(req.gp.id, id), undefined, 'पावती रद्द केली');
});

/** वार्षिक किरकोळ मागणी अहवाल — every demand of the year with collection and balance. */
router.get('/report', allow(PERM, 'list'), validate({ query: z.object({ financialYearId: z.coerce.number({ message: 'आर्थिक वर्ष निवडा' }).int().positive(), typeId: optionalId }) }), async (req, res) => {
  const q = req.valid.query;
  const rows = await base(req.gp.id)
    .where('d.financial_year_id', q.financialYearId)
    .modify((qb) => q.typeId && qb.where('m.type_id', q.typeId))
    .orderBy('t.type_no')
    .orderBy('m.demandant_no')
    .select(SELECT);
  const g = await collected(rows.map((r) => r.id));
  const data = rows.map((r) => shape(r, g[r.id]));
  const sum = (k) => R(data.reduce((s, r) => s + P(r[k]), 0));
  ok(res, { gp: req.gp, rows: data, totals: { old: sum('old'), current: sum('current'), total: sum('total'), collected: sum('collected'), pending: sum('pending') } });
});

module.exports = { router };
