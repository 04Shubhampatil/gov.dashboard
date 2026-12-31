const { Router } = require('express');
const { z } = require('zod');
const db = require('../../config/db');
const ApiError = require('../../utils/ApiError');
const { validate } = require('../../middleware/validate');
const { ok } = require('../../utils/response');
const { idParam } = require('../../utils/list');
const { num } = require('../../utils/helpers');
const { allow } = require('./gpAccess');
const { live, paise } = require('./gpRegisters');
const C = require('./constants');

/**
 * पाणी मीटर reports. Rates, meters, bills and receipts themselves are registers (gpRegisters.js: meter-rates, meters,
 * meter-bills, meter-receipts). A meter's receipts first clear the arrears, then the year's bills.
 */
const router = Router({ mergeParams: true });
const P = C.PERM.waterMeter;
const day = (v) => String(v).slice(0, 10);

const meterRows = (gpId) =>
  db('meters as m').join('gp_persons as h', 'h.id', 'm.holder_id').join('properties as x', 'x.id', 'm.property_id').join('gp_wards as w', 'w.id', 'x.ward_id').join('meter_rates as r', 'r.id', 'm.rate_id')
    .where('m.grampanchayat_id', gpId).whereNull('m.deleted_at').orderBy('m.id')
    .select('m.*', 'h.name as holder', 'x.property_no', 'w.ward_no', 'w.name as ward_name', 'r.water_type', 'r.nal_size', 'r.rate');
const toMeter = (m) => ({ id: m.id, connectionNo: m.connection_no, meterNo: m.meter_no, holder: m.holder, propertyNo: m.property_no, ward: `${m.ward_no} · ${m.ward_name}`, use: C.labelOf(C.WATER_TYPES, m.water_type), nalSize: C.labelOf(C.NAL_SIZES, m.nal_size), rate: num(m.rate), isActive: Boolean(m.is_active) });

/** नळ जोडणी वसूल रजिस्टर of a financial year: arrears, this year's bills, receipts and balance per meter. */
router.get('/ledger', allow(P, 'list'), validate({ query: z.object({ financialYearId: z.coerce.number({ message: 'आर्थिक वर्ष निवडा' }).int().positive('आर्थिक वर्ष निवडा') }) }), async (req, res) => {
  const gpId = req.gp.id;
  const fy = await db('financial_years').where('id', req.valid.query.financialYearId).first('start_date', 'end_date', 'label');
  if (!fy) throw ApiError.validation([{ field: 'financialYearId', message: 'आर्थिक वर्ष अस्तित्वात नाही' }]);
  const [from, to] = [day(fy.start_date), day(fy.end_date)];
  const [meters, bills, receipts] = await Promise.all([meterRows(gpId), live('meter_bills', gpId).where('reading_date', '<=', to), live('meter_receipts', gpId).where('receipt_date', '<=', to)]);
  const rows = meters.map((m) => {
    const b = bills.filter((x) => x.meter_id === m.id);
    const r = receipts.filter((x) => x.meter_id === m.id);
    const inYear = (d) => day(d) >= from;
    const sum = (l, k) => l.reduce((s, x) => s + paise(x[k]), 0);
    const [now, past] = [b.filter((x) => inYear(x.reading_date)), b.filter((x) => !inYear(x.reading_date))];
    const [got, gotPast] = [r.filter((x) => inYear(x.receipt_date)), r.filter((x) => !inYear(x.receipt_date))];
    const old = paise(m.opening_due) + sum(past, 'total') - sum(gotPast, 'amount');
    const collected = sum(got, 'amount');
    const collectedOld = Math.min(collected, Math.max(0, old));
    const demand = old + sum(now, 'total');
    const v = (p) => p / 100;
    return {
      ...toMeter(m), units: v(now.reduce((s, x) => s + paise(x.units), 0)), old: v(old), current: v(sum(now, 'water_charge')), penalty: v(sum(now, 'penalty')), discount: v(sum(now, 'discount')), demand: v(demand),
      collectedOld: v(collectedOld), collectedCurrent: v(collected - collectedOld), collected: v(collected), pending: v(demand - collected), receipts: got.map((x) => `${day(x.receipt_date).split('-').reverse().join('/')} · ${x.book_no}/${x.receipt_no}`),
    };
  });
  const keys = ['units', 'old', 'current', 'penalty', 'discount', 'demand', 'collectedOld', 'collectedCurrent', 'collected', 'pending'];
  ok(res, { gp: req.gp, financialYear: fy.label, rows, totals: Object.fromEntries(keys.map((k) => [k, rows.reduce((s, r) => s + paise(r[k]), 0) / 100])) });
});

/** Reading a new bill starts from, and what is due (shown while filling the bill / receipt form). */
router.get('/meters/:id/state', allow(P, 'list'), validate({ params: idParam }), async (req, res) => {
  const gpId = req.gp.id;
  const m = await meterRows(gpId).where('m.id', req.valid.params.id).first();
  if (!m) throw ApiError.notFound('मीटर सापडला नाही');
  const last = await live('meter_bills', gpId).where('meter_id', m.id).orderBy('reading_date', 'desc').orderBy('id', 'desc').first();
  const due = await require('./gpRegisters').meterDueP(gpId, m.id);
  ok(res, { ...toMeter(m), previousReading: num(last ? last.current_reading : m.opening_reading), previousDate: day(last ? last.reading_date : m.connection_date), due: due / 100 });
});

/** One bill to print, with what was already due before it. */
router.get('/bills/:id', allow(P, 'view'), validate({ params: idParam }), async (req, res) => {
  const gpId = req.gp.id;
  const b = await live('meter_bills', gpId).where('id', req.valid.params.id).first();
  if (!b) throw ApiError.notFound('बिल सापडले नाही');
  const m = await meterRows(gpId).where('m.id', b.meter_id).first();
  const [bills, receipts] = await Promise.all([live('meter_bills', gpId).where('meter_id', m.id).where('reading_date', '<', b.reading_date), live('meter_receipts', gpId).where('meter_id', m.id).where('receipt_date', '<=', b.reading_date)]);
  const due = paise(m.opening_due) + bills.reduce((s, x) => s + paise(x.total), 0) - receipts.reduce((s, x) => s + paise(x.amount), 0);
  ok(res, { gp: req.gp, meter: toMeter(m), billNo: b.id, readingDate: day(b.reading_date), previousDate: day(b.previous_date), previousReading: num(b.previous_reading), currentReading: num(b.current_reading), units: num(b.units), rate: num(b.rate), waterCharge: num(b.water_charge), penalty: num(b.penalty), discount: num(b.discount), total: num(b.total), previousDue: due / 100, payable: (due + paise(b.total)) / 100 });
});

module.exports = router;
