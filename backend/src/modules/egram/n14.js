const { Router } = require('express');
const { z } = require('zod');
const db = require('../../config/db');
const ApiError = require('../../utils/ApiError');
const { validate } = require('../../middleware/validate');
const { ok } = require('../../utils/response');
const { num } = require('../../utils/helpers');
const { idParam } = require('../../utils/list');
const { allow } = require('./gpAccess');
const { P, R } = require('./n9');
const C = require('./constants');
const { insertId } = require('../../db/dialect');

/**
 * नमुना १४ — मुद्रांक हिशेब नोंदवही.
 *
 *   /entries   stamps received (in) and used (out); amount = quantity × the kind's face value at entry time.
 *              A kind's stock may never go negative on any date — checked for the whole history whenever an
 *              entry is added, changed or removed.
 *   /ledger    one year: opening stock (everything before the year), entries with running balance, closing,
 *              and a per-kind stock summary.
 *   /vouchers  issued नमुना १२ vouchers of type "मुद्रांक हिशोब" in the year, to link a purchase to.
 */
const router = Router({ mergeParams: true });
const PERM = C.PERM.n14;
const DIR = { in: 'प्राप्त', out: 'वापर' };
const blank = (v) => (v === '' || v === null ? undefined : v);
const optStr = (max) => z.preprocess(blank, z.string().trim().max(max).optional()).transform((v) => v ?? null);

const entrySchema = z
  .object({
    entryDate: z.string({ message: 'दिनांक निवडा' }).regex(/^\d{4}-\d{2}-\d{2}$/, 'दिनांक निवडा'),
    direction: z.enum(['in', 'out'], { message: 'प्राप्त / वापर निवडा' }),
    stampTypeId: z.coerce.number({ message: 'तिकीट प्रकार निवडा' }).int().positive('तिकीट प्रकार निवडा'),
    quantity: z.coerce.number({ message: 'संख्या लिहा' }).int('संख्या पूर्णांक हवी').min(1, 'संख्या किमान १').max(100000, 'संख्या खूप मोठी आहे'),
    voucherId: z.preprocess(blank, z.coerce.number().int().positive().optional()).transform((v) => v ?? null),
    letterNo: optStr(60),
    party: optStr(150),
    remarks: optStr(255),
  })
  .superRefine((b, ctx) => {
    if (b.direction === 'out' && !b.party) ctx.addIssue({ code: 'custom', path: ['party'], message: 'कोणास पाठविले ते लिहा' });
    if (b.direction === 'out' && b.voucherId) ctx.addIssue({ code: 'custom', path: ['voucherId'], message: 'प्रमाणक फक्त प्राप्त नोंदीसाठी' });
  });

const base = (gpId) =>
  db('n14_entries as e')
    .join('n14_stamp_types as t', 't.id', 'e.stamp_type_id')
    .leftJoin('n12_vouchers as v', 'v.id', 'e.voucher_id')
    .where('e.grampanchayat_id', gpId)
    .whereNull('e.deleted_at');
const SELECT = ['e.*', 't.name as type_name', 'v.voucher_no', 'v.payee_name as voucher_payee'];
const toEntry = (r) => ({
  id: r.id, financialYearId: r.financial_year_id, entryDate: r.entry_date, direction: r.direction, directionLabel: DIR[r.direction],
  stampTypeId: r.stamp_type_id, stampType: r.type_name, quantity: r.quantity, rate: num(r.rate), amount: num(r.amount),
  voucherId: r.voucher_id, voucherNo: r.voucher_no, voucherPayee: r.voucher_payee, letterNo: r.letter_no, party: r.party, remarks: r.remarks,
});
async function getEntry(gpId, id) {
  const r = await base(gpId).where('e.id', id).first(SELECT);
  if (!r) throw ApiError.notFound('मुद्रांक नोंद सापडली नाही');
  return r;
}

async function fyForDate(date) {
  const fy = await db('financial_years').where('start_date', '<=', date).where('end_date', '>=', date).first('id', 'label');
  if (!fy) throw ApiError.validation([{ field: 'entryDate', message: 'या दिनांकाचे आर्थिक वर्ष नोंदवलेले नाही' }]);
  return fy;
}

/**
 * Walks a stamp kind's whole history (with `change` applied) in date order and fails if the stock would go
 * negative anywhere. `change` = { removeId, add: { id?, entry_date, direction, quantity } }.
 */
async function checkStock(gpId, stampTypeId, change) {
  const rows = await db('n14_entries').where({ grampanchayat_id: gpId, stamp_type_id: stampTypeId }).whereNull('deleted_at').select('id', 'entry_date', 'direction', 'quantity');
  const list = rows.filter((r) => r.id !== change.removeId);
  // (id last: an undefined id in change.add must not overwrite the placeholder of a new entry)
  if (change.add) list.push({ ...change.add, id: change.add.id ?? Number.MAX_SAFE_INTEGER });
  // receipts of a day count before that day's use
  list.sort((a, b) => (a.entry_date < b.entry_date ? -1 : a.entry_date > b.entry_date ? 1 : a.direction === b.direction ? a.id - b.id : a.direction === 'in' ? -1 : 1));
  let stock = 0;
  for (const r of list) {
    const before = stock;
    stock += r.direction === 'in' ? r.quantity : -r.quantity;
    if (stock < 0) {
      const mine = change.add && r.id === (change.add.id ?? Number.MAX_SAFE_INTEGER);
      throw ApiError.validation([{ field: mine ? 'quantity' : 'stampTypeId', message: mine ? `${String(r.entry_date).slice(0, 10)} रोजी या प्रकारची फक्त ${before} तिकिटे शिल्लक आहेत` : `हा बदल केल्यास ${String(r.entry_date).slice(0, 10)} रोजीच्या वापरासाठी तिकिटे कमी पडतील` }]);
    }
  }
}

async function checkEntry(gpId, b, previous) {
  const fy = await fyForDate(b.entryDate);
  const type = await db('n14_stamp_types').where({ id: b.stampTypeId, grampanchayat_id: gpId }).whereNull('deleted_at').first('id', 'denomination', 'is_active');
  if (!type) throw ApiError.validation([{ field: 'stampTypeId', message: 'तिकीट प्रकार सापडला नाही' }]);
  if (b.voucherId) {
    const v = await db('n12_vouchers').where({ id: b.voucherId, grampanchayat_id: gpId, expense_type: 'mudrank' }).whereNull('cancelled_at').whereNotNull('issued_date').first('id');
    if (!v) throw ApiError.validation([{ field: 'voucherId', message: 'मुद्रांक हिशोब प्रकारचे दिलेले प्रमाणक निवडा' }]);
  }
  const add = { id: previous?.id, entry_date: b.entryDate, direction: b.direction, quantity: b.quantity };
  await checkStock(gpId, b.stampTypeId, { removeId: previous?.id, add });
  // moving an entry to another kind takes it out of the old kind's history too
  if (previous && previous.stamp_type_id !== b.stampTypeId) await checkStock(gpId, previous.stamp_type_id, { removeId: previous.id });
  // keep the face value an existing entry was made at, unless the kind changes
  const rate = previous && previous.stamp_type_id === b.stampTypeId ? num(previous.rate) : num(type.denomination);
  return { fy, rate };
}

const cols = (b, fy, rate) => ({
  financial_year_id: fy.id, entry_date: b.entryDate, direction: b.direction, stamp_type_id: b.stampTypeId, quantity: b.quantity,
  rate, amount: R(P(rate) * b.quantity), voucher_id: b.direction === 'in' ? b.voucherId : null, letter_no: b.letterNo, party: b.party, remarks: b.remarks,
});

router.get('/entries/:id', allow(PERM, 'view'), validate({ params: idParam }), async (req, res) => ok(res, toEntry(await getEntry(req.gp.id, req.valid.params.id))));

router.post('/entries', allow(PERM, 'create'), validate({ body: entrySchema }), async (req, res) => {
  const b = req.valid.body;
  const { fy, rate } = await checkEntry(req.gp.id, b);
  const id = await insertId(db('n14_entries').insert({ grampanchayat_id: req.gp.id, ...cols(b, fy, rate), created_by: req.user.id, updated_by: req.user.id }));
  res.status(201);
  ok(res, toEntry(await getEntry(req.gp.id, id)));
});

router.put('/entries/:id', allow(PERM, 'edit'), validate({ params: idParam, body: entrySchema }), async (req, res) => {
  const previous = await getEntry(req.gp.id, req.valid.params.id);
  const b = req.valid.body;
  const { fy, rate } = await checkEntry(req.gp.id, b, previous);
  await db('n14_entries').where({ id: previous.id }).update({ ...cols(b, fy, rate), updated_by: req.user.id });
  ok(res, toEntry(await getEntry(req.gp.id, previous.id)));
});

router.delete('/entries/:id', allow(PERM, 'delete'), validate({ params: idParam }), async (req, res) => {
  const previous = await getEntry(req.gp.id, req.valid.params.id);
  if (previous.direction === 'in') await checkStock(req.gp.id, previous.stamp_type_id, { removeId: previous.id });
  await db('n14_entries').where({ id: previous.id }).update({ deleted_at: new Date(), updated_by: req.user.id });
  ok(res, { id: previous.id });
});

/** मुद्रांक हिशोब vouchers of the year (for linking a purchase). */
router.get('/vouchers', allow(PERM, 'list'), validate({ query: z.object({ financialYearId: z.coerce.number().int().positive() }) }), async (req, res) => {
  const rows = await db('n12_vouchers').where({ grampanchayat_id: req.gp.id, financial_year_id: req.valid.query.financialYearId, expense_type: 'mudrank' }).whereNull('cancelled_at').whereNotNull('issued_date').orderBy('voucher_no').select('id', 'voucher_no', 'payee_name', 'paid_amount', 'issued_date');
  ok(res, rows.map((v) => ({ value: v.id, label: `व्हा. ${v.voucher_no} — ${v.payee_name} — ₹${num(v.paid_amount)}`, amount: num(v.paid_amount) })));
});

router.get('/ledger', allow(PERM, 'list'), validate({ query: z.object({ financialYearId: z.coerce.number({ message: 'आर्थिक वर्ष निवडा' }).int().positive() }) }), async (req, res) => {
  const gpId = req.gp.id;
  const fy = await db('financial_years').where('id', req.valid.query.financialYearId).first('id', 'label', 'start_date', 'end_date');
  if (!fy) throw ApiError.validation([{ field: 'financialYearId', message: 'आर्थिक वर्ष अस्तित्वात नाही' }]);
  const start = String(fy.start_date).slice(0, 10);
  const end = String(fy.end_date).slice(0, 10);
  const [before, rows, types] = await Promise.all([
    db('n14_entries').where('grampanchayat_id', gpId).whereNull('deleted_at').where('entry_date', '<', start).groupBy('stamp_type_id', 'direction').select('stamp_type_id', 'direction', db.raw('sum(quantity) as q'), db.raw('sum(amount) as a')),
    base(gpId).where('e.entry_date', '>=', start).where('e.entry_date', '<=', end).orderBy('e.entry_date').orderByRaw("e.direction = 'out'").orderBy('e.id').select(SELECT),
    db('n14_stamp_types').where('grampanchayat_id', gpId).whereNull('deleted_at').orderBy('denomination').select('id', 'name', 'denomination', 'is_active'),
  ]);
  const sign = (d) => (d === 'in' ? 1 : -1);
  const kinds = new Map(types.map((t) => [t.id, { id: t.id, name: t.name, denomination: num(t.denomination), openingQty: 0, openingP: 0, inQty: 0, inP: 0, outQty: 0, outP: 0 }]));
  for (const b of before) {
    const k = kinds.get(b.stamp_type_id);
    if (!k) continue;
    k.openingQty += sign(b.direction) * Number(b.q);
    k.openingP += sign(b.direction) * P(b.a);
  }
  let balP = [...kinds.values()].reduce((s, k) => s + k.openingP, 0);
  const openingP = balP;
  const entries = rows.map((r) => {
    const k = kinds.get(r.stamp_type_id);
    if (k) {
      if (r.direction === 'in') { k.inQty += r.quantity; k.inP += P(r.amount); } else { k.outQty += r.quantity; k.outP += P(r.amount); }
    }
    balP += sign(r.direction) * P(r.amount);
    return { ...toEntry(r), balance: R(balP) };
  });
  const summary = [...kinds.values()]
    .filter((k) => k.openingQty || k.inQty || k.outQty)
    .map((k) => ({ id: k.id, name: k.name, denomination: k.denomination, openingQty: k.openingQty, opening: R(k.openingP), inQty: k.inQty, in: R(k.inP), outQty: k.outQty, out: R(k.outP), closingQty: k.openingQty + k.inQty - k.outQty, closing: R(k.openingP + k.inP - k.outP) }));
  const tot = (key) => R(summary.reduce((s, k) => s + P(k[key]), 0));
  ok(res, {
    gp: req.gp, financialYear: fy.label, from: start, to: end,
    opening: R(openingP), entries, summary,
    totals: { opening: tot('opening'), in: tot('in'), out: tot('out'), closing: tot('closing') },
  });
});

module.exports = { router };
