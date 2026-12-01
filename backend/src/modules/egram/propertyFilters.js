const { z } = require('zod');
const db = require('../../config/db');
const { num } = require('../../utils/helpers');

/**
 * Extra filters + row fields for property lists (old app's "मालमत्ता यादी" filter sheet).
 * Used by GET /egram/:gpId/n8/properties and GET /egram/:gpId/mobile/verification; every param is
 * optional and absent params change nothing. The property table must be aliased `x`.
 *
 *   verification   verified | pending | all      verified = at least one field verification (property_verifications)
 *   taxStatus      paid | due | all              due = outstanding dues > 0; paid = has a demand and nothing outstanding
 *   financialYearId                              scope dues / taxStatus to that year's नमुना ९ demand
 *   roadId, wardId, milkatTypeId, usageId        (milkatTypeId: property's own type or any floor of that type)
 *   hasToilet      yes | no                      property's शौचालय flag, else the latest verification's
 */
const optId = z.preprocess((v) => (v === '' || v === null || v === 'null' ? undefined : v), z.coerce.number().int().positive().optional());
const lower = (v) => (typeof v === 'string' ? v.trim().toLowerCase() : v);
const filterShape = {
  verification: z.preprocess(lower, z.enum(['verified', 'pending', 'all']).optional().default('all')),
  taxStatus: z.preprocess(lower, z.enum(['paid', 'due', 'all']).optional().default('all')),
  financialYearId: optId,
  roadId: optId,
  wardId: optId,
  milkatTypeId: optId,
  usageId: optId,
  hasToilet: z.preprocess((v) => {
    const s = lower(v);
    if (s === '' || s === null || s === undefined || s === 'all' || s === 'null') return undefined;
    if (s === true || s === 'true' || s === '1' || s === 1) return 'yes';
    if (s === false || s === 'false' || s === '0' || s === 0) return 'no';
    return s;
  }, z.enum(['yes', 'no']).optional()),
};

/** SQL (rupees) for what is still to be paid on a property's demands, optionally for one financial year. */
function duesSql(fyId) {
  const fy = fyId ? ' and d.financial_year_id = ?' : '';
  const fy2 = fyId ? ' and d2.financial_year_id = ?' : '';
  const binds = fyId ? [fyId, fyId] : [];
  return db.raw(
    `((select coalesce(sum(d.total),0) from n9_demands d where d.property_id = x.id${fy}) - (select coalesce(sum(rc.amount),0) from n10_receipts rc join n9_demands d2 on d2.id = rc.demand_id where d2.property_id = x.id and rc.cancelled_at is null${fy2}))`,
    binds,
  );
}
const hasDemandSql = (fyId) => db.raw(`exists (select 1 from n9_demands d3 where d3.property_id = x.id${fyId ? ' and d3.financial_year_id = ?' : ''})`, fyId ? [fyId] : []);
const toiletSql = db.raw('coalesce(x.has_toilet, (select v.has_toilet from property_verifications v where v.property_id = x.id order by v.id desc limit 1))');

function applyPropertyFilters(qb, q) {
  if (q.verification === 'verified') qb.whereExists(db('property_verifications as pvf').whereRaw('pvf.property_id = x.id'));
  if (q.verification === 'pending') qb.whereNotExists(db('property_verifications as pvf').whereRaw('pvf.property_id = x.id'));
  if (q.taxStatus === 'due') qb.whereRaw('? > 0.004', [duesSql(q.financialYearId)]);
  if (q.taxStatus === 'paid') qb.whereRaw('?', [hasDemandSql(q.financialYearId)]).whereRaw('? <= 0.004', [duesSql(q.financialYearId)]);
  if (q.roadId) qb.where('x.road_id', q.roadId);
  if (q.wardId) qb.where('x.ward_id', q.wardId);
  if (q.usageId) qb.where((w) => w.where('x.usage_id', q.usageId).orWhereExists(db('property_floors as pfu').whereRaw('pfu.property_id = x.id').where('pfu.usage_id', q.usageId)));
  if (q.milkatTypeId) qb.where((w) => w.where('x.milkat_type_id', q.milkatTypeId).orWhereExists(db('property_floors as pft').whereRaw('pft.property_id = x.id').where('pft.milkat_type_id', q.milkatTypeId)));
  if (q.hasToilet === 'yes') qb.whereRaw('? = 1', [toiletSql]);
  if (q.hasToilet === 'no') qb.whereRaw('? = 0', [toiletSql]);
}

/**
 * Batch-loads, per property id: verification flag, toilet, type / use names, dues (all years or one).
 * Returns { [id]: { verified, verifiedAt, hasToilet, milkatType, usage, totalDues, taxStatus } }.
 */
async function propertyExtras(ids, fyId) {
  if (!ids.length) return {};
  const [rows, floorTypes] = await Promise.all([
    db('properties as x')
      .leftJoin('m_milkat_types as mt', 'mt.id', 'x.milkat_type_id')
      .leftJoin('m_malmatta_wapar as mu', 'mu.id', 'x.usage_id')
      .whereIn('x.id', ids)
      .select(
        'x.id',
        'mt.name as milkat_type',
        'mu.name as usage_name',
        db.raw('? as toilet', [toiletSql]),
        db.raw('? as dues', [duesSql(fyId)]),
        db.raw('? as has_demand', [hasDemandSql(fyId)]),
        db.raw('(select max(v.created_at) from property_verifications v where v.property_id = x.id) as verified_at'),
      ),
    db('property_floors as f')
      .join('m_milkat_types as m', 'm.id', 'f.milkat_type_id')
      .leftJoin('m_malmatta_wapar as u', 'u.id', 'f.usage_id')
      .whereIn('f.property_id', ids)
      .orderBy('f.sort_order')
      .select('f.property_id', 'm.name as milkat', 'u.name as usage_name'),
  ]);
  const uniq = (a) => [...new Set(a.filter(Boolean))];
  const out = {};
  for (const r of rows) {
    const fl = floorTypes.filter((f) => f.property_id === r.id);
    const dues = Math.round((num(r.dues) || 0) * 100) / 100;
    out[r.id] = {
      verified: Boolean(r.verified_at),
      verifiedAt: r.verified_at || null,
      hasToilet: r.toilet === null || r.toilet === undefined ? null : Boolean(Number(r.toilet)),
      milkatType: r.milkat_type || uniq(fl.map((f) => f.milkat)).join(', ') || null,
      usage: r.usage_name || uniq(fl.map((f) => f.usage_name)).join(', ') || null,
      totalDues: dues,
      taxStatus: dues > 0.004 ? 'due' : Number(r.has_demand) ? 'paid' : 'none',
    };
  }
  return out;
}

const VERIFICATION_OPTIONS = [
  { value: 'all', label: 'सर्व' },
  { value: 'verified', label: 'प्रमाणित' },
  { value: 'pending', label: 'प्रलंबित' },
];
const TAX_STATUS_OPTIONS = [
  { value: 'all', label: 'सर्व' },
  { value: 'paid', label: 'कर भरला' },
  { value: 'due', label: 'थकबाकी' },
];
const TOILET_OPTIONS = [
  { value: 'yes', label: 'शौचालय आहे' },
  { value: 'no', label: 'शौचालय नाही' },
];

/** Option lists for the filter sheet of one village. */
async function filterOptions(gpId) {
  const live = (t) => db(t).where({ grampanchayat_id: gpId, is_active: 1 }).whereNull('deleted_at');
  const master = (t) => db(t).whereNull('deleted_at').where('is_active', 1).orderBy('sort_order').orderBy('name');
  const [fys, wards, roads, types, usages] = await Promise.all([
    db('financial_years').where('is_active', 1).orderBy('start_date', 'desc').select('id', 'label', 'is_current'),
    live('gp_wards').orderBy('ward_no').select('id', 'ward_no', 'name'),
    live('gp_roads').orderBy('name').orderBy('id').select('id', 'name'),
    master('m_milkat_types').select('id', 'name'),
    master('m_malmatta_wapar').select('id', 'name'),
  ]);
  return {
    verificationStatus: VERIFICATION_OPTIONS,
    taxStatus: TAX_STATUS_OPTIONS,
    hasToilet: TOILET_OPTIONS,
    financialYears: fys.map((f) => ({ value: f.id, label: f.label, isCurrent: Boolean(f.is_current) })),
    wards: wards.map((w) => ({ value: w.id, label: `${w.ward_no} · ${w.name}` })),
    roads: roads.map((r) => ({ value: r.id, label: r.name })),
    propertyTypes: types.map((t) => ({ value: t.id, label: t.name })),
    usages: usages.map((u) => ({ value: u.id, label: u.name })),
  };
}

module.exports = { filterShape, applyPropertyFilters, propertyExtras, filterOptions, duesSql };
