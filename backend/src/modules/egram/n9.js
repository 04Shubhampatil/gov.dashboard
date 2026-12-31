const { Router } = require('express');
const { z } = require('zod');
const db = require('../../config/db');
const ApiError = require('../../utils/ApiError');
const { validate } = require('../../middleware/validate');
const { ok, created } = require('../../utils/response');
const { listQuerySchema, idParam, optionalId, runList } = require('../../utils/list');
const { num } = require('../../utils/helpers');
const { allow } = require('./gpAccess');
const C = require('./constants');
const { numSql } = require('../../db/dialect');

/**
 * नमुना ९ — वार्षिक कर मागणी (annual tax demand) of each नमुना ८ property.
 *
 * Generation (Auto generation request) for a financial year, per active property without a demand:
 *   current  = नमुना ८ assessed tax per head (building, health, light, water, open plot), each net of the exemption
 *   arrears  = last year's demand per head minus what was collected on it (नमुना १०)
 *   penalty  = last year's unpaid penalty + notice fee carried as arrears penalty
 * Penalty, notice fee and discount of the year are then set by the gram sevak (as in the legacy form).
 */
const router = Router({ mergeParams: true });
const H = C.HEADS.map((h) => h.key);
const P = (v) => Math.round((Number(v) || 0) * 100); // rupees → paise
const R = (p) => Math.round(p) / 100; // paise → rupees

/* ---- shared money helpers (also used by n10) ---- */
const EXTRA = ['penalty_old', 'penalty_current', 'notice_fee'];

/** Sum of the payable columns of a demand row, in paise. */
const demandTotalP = (d) => H.reduce((s, h) => s + P(d[`${h}_old`]) + P(d[`${h}_current`]), 0) + EXTRA.reduce((s, k) => s + P(d[k]), 0) - P(d.discount);

/** Collected per column (paise) for the given demand ids, from receipts that are not cancelled. */
async function collectedFor(demandIds, trx = db) {
  if (!demandIds.length) return {};
  const cols = [...H.flatMap((h) => [`${h}_old`, `${h}_current`]), ...EXTRA, 'discount', 'amount'];
  const rows = await trx('n10_receipts')
    .whereIn('demand_id', demandIds)
    .whereNull('cancelled_at')
    .groupBy('demand_id')
    .select('demand_id', ...cols.map((c) => db.raw('coalesce(sum(??),0) as ??', [c, c])));
  return Object.fromEntries(rows.map((r) => [r.demand_id, Object.fromEntries(cols.map((c) => [c, P(r[c])]))]));
}

/** API shape of a demand with collected / pending per head. */
function shapeDemand(d, got = {}) {
  const g = (c) => got[c] || 0;
  const heads = C.HEADS.map(({ key, label }) => {
    const old = P(d[`${key}_old`]);
    const cur = P(d[`${key}_current`]);
    return {
      key,
      label,
      old: R(old),
      current: R(cur),
      total: R(old + cur),
      collectedOld: R(g(`${key}_old`)),
      collectedCurrent: R(g(`${key}_current`)),
      pendingOld: R(old - g(`${key}_old`)),
      pendingCurrent: R(cur - g(`${key}_current`)),
      pending: R(old + cur - g(`${key}_old`) - g(`${key}_current`)),
    };
  });
  const extra = Object.fromEntries(EXTRA.map((k) => [k, { amount: R(P(d[k])), collected: R(g(k)), pending: R(P(d[k]) - g(k)) }]));
  const totalP = P(d.total);
  const collectedP = g('amount');
  return {
    id: d.id,
    propertyId: d.property_id,
    propertyNo: d.property_no,
    financialYearId: d.financial_year_id,
    financialYear: d.fy_label,
    ward: d.ward_no ? `${d.ward_no} · ${d.ward_name}` : undefined,
    wardId: d.ward_id,
    road: d.road_name,
    owner: d.owner_name,
    occupant: d.occupant_name,
    ownerId: d.owner_id,
    heads,
    penaltyOld: extra.penalty_old,
    penaltyCurrent: extra.penalty_current,
    noticeFee: extra.notice_fee,
    discount: { amount: R(P(d.discount)), used: R(g('discount')), pending: R(P(d.discount) - g('discount')) },
    totalOld: R(H.reduce((s, h) => s + P(d[`${h}_old`]), 0) + P(d.penalty_old)),
    totalCurrent: R(H.reduce((s, h) => s + P(d[`${h}_current`]), 0) + P(d.penalty_current) + P(d.notice_fee) - P(d.discount)),
    total: R(totalP),
    collected: R(collectedP),
    pending: R(totalP - collectedP),
    remarks: d.remarks,
    updatedAt: d.updated_at,
  };
}

const base = (gpId) =>
  db('n9_demands as d')
    .join('properties as x', 'x.id', 'd.property_id')
    .join('gp_wards as w', 'w.id', 'x.ward_id')
    .join('gp_roads as rd', 'rd.id', 'x.road_id')
    .join('gp_persons as o', 'o.id', 'x.owner_id')
    .join('gp_persons as oc', 'oc.id', 'x.occupant_id')
    .join('financial_years as f', 'f.id', 'd.financial_year_id')
    .where('d.grampanchayat_id', gpId);

const SELECT = [
  'd.*', 'x.property_no', 'x.ward_id', 'x.owner_id', 'w.ward_no', 'w.name as ward_name', 'rd.name as road_name',
  'o.name as owner_name', 'oc.name as occupant_name', 'f.label as fy_label',
];

async function getDemand(gpId, id, trx = db) {
  const d = await base(gpId).where('d.id', id).first(SELECT);
  if (!d) throw ApiError.notFound('कर मागणी सापडली नाही');
  const got = (await collectedFor([d.id], trx))[d.id];
  return shapeDemand(d, got);
}

/** Demand rows (with collection) for reports; filters: financialYearId, wardId, roadId, propertyId. */
async function reportRows(gpId, q) {
  const rows = await base(gpId)
    .modify((qb) => {
      qb.where('d.financial_year_id', q.financialYearId);
      if (q.wardId) qb.where('x.ward_id', q.wardId);
      if (q.roadId) qb.where('x.road_id', q.roadId);
      if (q.propertyId) qb.where('d.property_id', q.propertyId);
    })
    .orderBy('w.ward_no')
    .orderByRaw(`${numSql(db, 'x.property_no')}, x.property_no`)
    .select(SELECT);
  const got = await collectedFor(rows.map((r) => r.id));
  return rows.map((r) => shapeDemand(r, got[r.id]));
}

/* ------------------------------------------------------------------ */
/* routes                                                              */
/* ------------------------------------------------------------------ */
const fyQuery = z.object({
  financialYearId: z.coerce.number({ message: 'आर्थिक वर्ष निवडा' }).int().positive('आर्थिक वर्ष निवडा'),
  wardId: optionalId,
  roadId: optionalId,
  propertyId: optionalId,
});

/** How many active properties still need a demand for the year (shown before generating). */
router.get('/generate/preview', allow(C.PERM.n9Generate, 'list'), validate({ query: z.object({ financialYearId: fyQuery.shape.financialYearId }) }), async (req, res) => {
  const fy = req.valid.query.financialYearId;
  const [{ c: props }] = await db('properties').where({ grampanchayat_id: req.gp.id, is_active: 1 }).whereNull('deleted_at').count({ c: '*' });
  const [{ c: done }] = await db('n9_demands').where({ grampanchayat_id: req.gp.id, financial_year_id: fy }).count({ c: '*' });
  ok(res, { properties: Number(props), existing: Number(done) });
});

/**
 * Current tax per head (paise) from a नमुना ८ property. The करातून सूट is taken off every head in proportion,
 * as नमुना ८ takes it off the whole tax, so the heads always add up to the property's total tax.
 */
function currentHeads(p) {
  const heads = { building: P(p.building_tax), health: P(p.health_tax), light: P(p.light_tax), water: P(p.water_tax), open_land: P(p.open_land_tax) };
  let gross = Object.values(heads).reduce((s, x) => s + x, 0);
  let cut = Math.min(P(p.exemption_amount), gross);
  for (const h of Object.keys(heads)) {
    const amount = heads[h];
    const off = gross ? Math.round((cut * amount) / gross) : 0;
    heads[h] = amount - off;
    gross -= amount;
    cut -= off;
  }
  return heads;
}

/** Auto generation: raise this year's demand for every active property that has none yet. */
router.post('/generate', allow(C.PERM.n9Generate, 'create'), validate({ body: z.object({ financialYearId: fyQuery.shape.financialYearId }) }), async (req, res) => {
  const gpId = req.gp.id;
  const fyId = req.valid.body.financialYearId;
  const fy = await db('financial_years').where('id', fyId).first('id', 'start_date', 'label');
  if (!fy) throw ApiError.validation([{ field: 'financialYearId', message: 'आर्थिक वर्ष अस्तित्वात नाही' }]);
  const prevFy = await db('financial_years').where('start_date', '<', fy.start_date).orderBy('start_date', 'desc').first('id');

  const result = await db.transaction(async (trx) => {
    const props = await trx('properties')
      .where({ grampanchayat_id: gpId, is_active: 1 })
      .whereNull('deleted_at')
      .whereNotExists(trx('n9_demands as d').whereRaw('d.property_id = properties.id').where('d.financial_year_id', fyId))
      .select('id', 'building_tax', 'exemption_amount', 'health_tax', 'light_tax', 'water_tax', 'open_land_tax');
    if (!props.length) return { created: 0 };

    // last year's demands and collections → arrears
    const prev = prevFy ? await trx('n9_demands').where({ grampanchayat_id: gpId, financial_year_id: prevFy.id }).whereIn('property_id', props.map((p) => p.id)) : [];
    const prevGot = await collectedFor(prev.map((d) => d.id), trx);
    const prevBy = Object.fromEntries(prev.map((d) => [d.property_id, d]));

    const rows = props.map((p) => {
      const row = { grampanchayat_id: gpId, property_id: p.id, financial_year_id: fyId, created_by: req.user.id, updated_by: req.user.id };
      const current = currentHeads(p);
      const pd = prevBy[p.id];
      const g = (pd && prevGot[pd.id]) || {};
      for (const h of H) {
        const owed = pd ? P(pd[`${h}_old`]) + P(pd[`${h}_current`]) - (g[`${h}_old`] || 0) - (g[`${h}_current`] || 0) : 0;
        row[`${h}_old`] = R(Math.max(0, owed));
        row[`${h}_current`] = R(current[h]);
      }
      const penaltyOwed = pd ? EXTRA.reduce((s, k) => s + P(pd[k]) - (g[k] || 0), 0) : 0;
      row.penalty_old = R(Math.max(0, penaltyOwed));
      row.total = R(demandTotalP(row));
      return row;
    });
    await trx('n9_demands').insert(rows);
    return { created: rows.length };
  });
  created(res, { ...result, financialYear: fy.label }, `${result.created} मालमत्तांची कर मागणी तयार झाली`);
});

const listQuery = listQuerySchema.extend({
  financialYearId: optionalId,
  wardId: optionalId,
  roadId: optionalId,
  balance: z.enum(['all', 'pending', 'paid']).optional().default('all'),
});

router.get('/demands', allow(C.PERM.n9Demand, 'list'), validate({ query: listQuery }), async (req, res) => {
  const q = req.valid.query;
  const paid = db.raw('(select coalesce(sum(r.amount),0) from n10_receipts r where r.demand_id = d.id and r.cancelled_at is null)');
  const { data, meta } = await runList(
    {
      base: () => base(req.gp.id),
      select: SELECT,
      searchColumns: ['x.property_no', 'o.name', 'oc.name'],
      sortMap: { id: 'd.id', propertyNo: db.raw(numSql(db, 'x.property_no')), owner: 'o.name', total: 'd.total', ward: 'w.ward_no' },
      defaultSort: 'd.id',
      statusColumn: 'x.is_active',
      applyFilters: (qb) => {
        if (q.financialYearId) qb.where('d.financial_year_id', q.financialYearId);
        if (q.wardId) qb.where('x.ward_id', q.wardId);
        if (q.roadId) qb.where('x.road_id', q.roadId);
        if (q.balance === 'pending') qb.where('d.total', '>', paid);
        if (q.balance === 'paid') qb.where('d.total', '<=', paid);
      },
      mapRows: async (rows) => {
        const got = await collectedFor(rows.map((r) => r.id));
        return rows.map((r) => shapeDemand(r, got[r.id]));
      },
    },
    q,
  );
  ok(res, data, meta);
});

router.get('/demands/:id', allow(C.PERM.n9Demand, 'view'), validate({ params: idParam }), async (req, res) => ok(res, await getDemand(req.gp.id, req.valid.params.id)));

const amt = z.coerce.number({ message: 'रक्कम भरा' }).min(0, 'रक्कम ० किंवा जास्त').max(99_999_999);
const editSchema = z.object({
  heads: z.object(Object.fromEntries(H.map((h) => [h, z.object({ old: amt, current: amt })]))),
  penaltyOld: amt,
  penaltyCurrent: amt,
  noticeFee: amt,
  discount: amt,
  remarks: z.preprocess((v) => (v === '' ? undefined : v), z.string().trim().max(500).optional()).transform((v) => v ?? null),
});

/** Correct a demand (arrears carried in from paper records, penalty, notice fee, discount). */
router.put('/demands/:id', allow(C.PERM.n9Demand, 'edit'), validate({ params: idParam, body: editSchema }), async (req, res) => {
  const id = req.valid.params.id;
  const b = req.valid.body;
  await db.transaction(async (trx) => {
    const d = await trx('n9_demands').where({ id, grampanchayat_id: req.gp.id }).forUpdate().first();
    if (!d) throw ApiError.notFound('कर मागणी सापडली नाही');
    const got = (await collectedFor([id], trx))[id] || {};
    const row = { remarks: b.remarks, updated_by: req.user.id };
    const errs = [];
    for (const h of H) {
      row[`${h}_old`] = b.heads[h].old;
      row[`${h}_current`] = b.heads[h].current;
      if (P(b.heads[h].old) < (got[`${h}_old`] || 0)) errs.push({ field: `heads.${h}.old`, message: `वसूल झालेल्या रकमेपेक्षा (${R(got[`${h}_old`])}) कमी करता येणार नाही` });
      if (P(b.heads[h].current) < (got[`${h}_current`] || 0)) errs.push({ field: `heads.${h}.current`, message: `वसूल झालेल्या रकमेपेक्षा (${R(got[`${h}_current`])}) कमी करता येणार नाही` });
    }
    Object.assign(row, { penalty_old: b.penaltyOld, penalty_current: b.penaltyCurrent, notice_fee: b.noticeFee, discount: b.discount });
    for (const [k, f] of [['penalty_old', 'penaltyOld'], ['penalty_current', 'penaltyCurrent'], ['notice_fee', 'noticeFee'], ['discount', 'discount']]) {
      if (P(row[k]) < (got[k] || 0)) errs.push({ field: f, message: `पावत्यांमध्ये वापरलेल्या रकमेपेक्षा (${R(got[k])}) कमी करता येणार नाही` });
    }
    const currentP = H.reduce((s, h) => s + P(row[`${h}_current`]), 0);
    if (P(row.discount) > currentP) errs.push({ field: 'discount', message: 'सूट चालू करापेक्षा जास्त नसावी' });
    if (errs.length) throw ApiError.validation(errs);
    row.total = R(demandTotalP(row));
    await trx('n9_demands').where('id', id).update(row);
  });
  ok(res, await getDemand(req.gp.id, id), undefined, 'कर मागणी अद्ययावत केली');
});

router.delete('/demands/:id', allow(C.PERM.n9Demand, 'delete'), validate({ params: idParam }), async (req, res) => {
  const id = req.valid.params.id;
  const d = await db('n9_demands').where({ id, grampanchayat_id: req.gp.id }).first('id');
  if (!d) throw ApiError.notFound('कर मागणी सापडली नाही');
  if (await db('n10_receipts').where('demand_id', id).first('id')) throw ApiError.conflict('या मागणीवर पावत्या आहेत; हटवता येणार नाही');
  if (await db('n9_notice_items').where('demand_id', id).first('id')) throw ApiError.conflict('या मागणीवर नोटीस / जप्ती अधिपत्र काढलेले आहे; आधी ते हटवा');
  await db('n9_demands').where('id', id).del();
  ok(res, {}, undefined, 'Deleted');
});

/** वार्षिक कर मागणी व वसुली यादी (and, with ?arrearsOnly, the कर थकबाकी यादी). */
router.get(
  '/register',
  (req, res, next) => allow(req.query.arrearsOnly === 'true' ? [...C.PERM.n9Arrears, ...C.PERM.n9Register] : C.PERM.n9Register, 'list')(req, res, next),
  validate({ query: fyQuery.extend({ arrearsOnly: z.enum(['true', 'false']).optional() }) }),
  async (req, res) => {
    let rows = await reportRows(req.gp.id, req.valid.query);
    if (req.valid.query.arrearsOnly === 'true') rows = rows.filter((r) => r.pending > 0);
    const sum = (f) => R(rows.reduce((s, r) => s + P(f(r)), 0));
    const totals = {
      heads: C.HEADS.map(({ key, label }) => {
        const pick = (k) => sum((r) => r.heads.find((x) => x.key === key)[k]);
        return { key, label, old: pick('old'), current: pick('current'), total: pick('total'), collectedOld: pick('collectedOld'), collectedCurrent: pick('collectedCurrent'), pending: pick('pending') };
      }),
      penalty: sum((r) => r.penaltyOld.amount + r.penaltyCurrent.amount),
      noticeFee: sum((r) => r.noticeFee.amount),
      discount: sum((r) => r.discount.amount),
      total: sum((r) => r.total),
      collected: sum((r) => r.collected),
      pending: sum((r) => r.pending),
    };
    ok(res, { gp: req.gp, rows, totals });
  },
);

/** कर मागणी बिल (नमुना ९ क) — demand rows to print, one bill per property. */
router.get('/bills', allow(C.PERM.n9Bill, 'list'), validate({ query: fyQuery }), async (req, res) => {
  ok(res, { gp: req.gp, rows: await reportRows(req.gp.id, req.valid.query) });
});

router.use('/notices', require('./n9.notices')({ reportRows, collectedFor, demandTotalP }));

module.exports = { router, collectedFor, shapeDemand, demandTotalP, P, R, EXTRA, getDemand };
