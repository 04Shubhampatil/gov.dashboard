const { Router } = require('express');
const { z } = require('zod');
const db = require('../../config/db');
const { validate } = require('../../middleware/validate');
const { ok } = require('../../utils/response');
const { num } = require('../../utils/helpers');
const { gpAccess, gpQuery, toGp, allow } = require('./gpAccess');
const { mountMasters, periodLabel } = require('./gpMasters');
const { pendingSummary, whereNotPending } = require('./appEntries');
const C = require('./constants');
const { numSql, likeOp } = require('../../db/dialect');

/**
 * e-Gram (gram panchayat) workspace API.
 *
 *   GET  /egram/gps                       gram panchayats assigned to the user
 *   GET  /egram/:gpId                     the gram panchayat (header)
 *   GET  /egram/:gpId/summary             village dashboard figures (from नमुना ८)
 *   *    /egram/:gpId/n8/<master>         village masters (periods, wards, roads, persons, rates)
 *   *    /egram/:gpId/n8/properties       नमुना ८ register
 *   GET  /egram/:gpId/n8/assessment-register
 */
const router = Router();

router.get('/gps', validate({ query: z.object({ search: z.string().trim().max(100).optional().default('') }) }), async (req, res) => {
  const q = gpQuery().where('g.is_active', 1).orderBy('g.name_en').limit(30);
  q.join('user_grampanchayats as ug', 'ug.grampanchayat_id', 'g.id').where('ug.user_id', req.user.id);
  const s = req.valid.query.search;
  if (s) q.where((w) => w.where('g.name_en', likeOp(db), `%${s}%`).orWhere('g.name_mr', likeOp(db), `%${s}%`).orWhere('g.lgd_code', likeOp(db), `${s}%`));
  ok(res, (await q).map(toGp));
});

const gp = Router({ mergeParams: true });
router.use('/:gpId', gpAccess, gp);

gp.get('/', (req, res) => ok(res, req.gp));

/** Village dashboard: every number is counted from this village's नमुना ८ data. */
gp.get('/summary', async (req, res) => {
  const gpId = req.gp.id;
  const live = (t) => db(t).where('grampanchayat_id', gpId).whereNull('deleted_at');
  const props = () => db('properties as x').where('x.grampanchayat_id', gpId).whereNull('x.deleted_at').where('x.is_active', 1);

  const [totals, counts, byWard, byType, recent, periods, pendingEntries] = await Promise.all([
    props()
      .first(
        db.raw('count(*) as properties'),
        db.raw('coalesce(sum(x.total_area_sqft),0) as area'),
        db.raw('coalesce(sum(x.valuation),0) as valuation'),
        db.raw('coalesce(sum(x.building_tax + x.open_land_tax),0) as property_tax'),
        db.raw('coalesce(sum(x.light_tax),0) as light_tax'),
        db.raw('coalesce(sum(x.health_tax),0) as health_tax'),
        db.raw('coalesce(sum(x.water_tax),0) as water_tax'),
        db.raw('coalesce(sum(x.exemption_amount),0) as exemption'),
        db.raw('coalesce(sum(x.total_tax),0) as total_tax'),
      ),
    Promise.all(
      ['gp_periods', 'gp_wards', 'gp_roads', 'gp_persons', 'gp_tax_rates', 'gp_rr_rates', 'gp_water_rates', 'gp_light_health_rates'].map((t) =>
        live(t).where('is_active', 1).count({ c: '*' }).first().then((r) => [t, Number(r.c)]),
      ),
    ),
    db('gp_wards as w')
      .leftJoin('properties as x', (j) => j.on('x.ward_id', 'w.id').andOnNull('x.deleted_at').andOnVal('x.is_active', 1))
      .where('w.grampanchayat_id', gpId)
      .whereNull('w.deleted_at')
      .modify((qb) => whereNotPending(qb, 'w'))
      .groupBy('w.id', 'w.ward_no', 'w.name')
      .orderBy('w.ward_no')
      .select('w.id', 'w.ward_no', 'w.name', db.raw('count(x.id) as properties'), db.raw('coalesce(sum(x.total_tax),0) as total_tax')),
    db('property_floors as f')
      .join('properties as x', 'x.id', 'f.property_id')
      .join('m_milkat_types as m', 'm.id', 'f.milkat_type_id')
      .where('x.grampanchayat_id', gpId)
      .whereNull('x.deleted_at')
      .where('x.is_active', 1)
      .groupBy('m.id', 'm.name')
      .orderBy('area', 'desc')
      .select('m.id', 'm.name', db.raw('count(*) as floors'), db.raw('sum(f.area_sqft) as area'), db.raw('sum(f.tax) as tax')),
    props()
      .join('gp_persons as o', 'o.id', 'x.owner_id')
      .join('gp_wards as w', 'w.id', 'x.ward_id')
      .orderBy('x.updated_at', 'desc')
      .limit(6)
      .select('x.id', 'x.property_no', 'x.total_tax', 'x.updated_at', 'x.created_at', 'o.name as owner', 'w.ward_no'),
    live('gp_periods').where({ is_active: 1, cause: 'namuna8' }).orderBy('from_date', 'desc').limit(1).select('from_date', 'to_date'),
    pendingSummary(gpId),
  ]);

  const c = Object.fromEntries(counts);
  ok(res, {
    gp: req.gp,
    currentPeriod: periods[0] ? periodLabel(periods[0]) : null,
    pendingEntries,
    totals: {
      properties: Number(totals.properties) || 0,
      areaSqft: num(totals.area),
      valuation: num(totals.valuation),
      propertyTax: num(totals.property_tax),
      lightTax: num(totals.light_tax),
      healthTax: num(totals.health_tax),
      waterTax: num(totals.water_tax),
      exemption: num(totals.exemption),
      totalTax: num(totals.total_tax),
    },
    setup: [
      { key: 'periods', label: 'कालावधी माहिती', count: c.gp_periods },
      { key: 'wards', label: 'वॉर्ड माहिती', count: c.gp_wards },
      { key: 'roads', label: 'रस्ते माहिती', count: c.gp_roads },
      { key: 'tax-rates', label: 'मिळकत कर दर', count: c.gp_tax_rates },
      { key: 'rr-rates', label: 'रेडीरेकनर दर', count: c.gp_rr_rates },
      { key: 'light-health-rates', label: 'आरोग्य व दिवाबत्ती कर', count: c.gp_light_health_rates },
      { key: 'water-rates', label: 'पाणीपट्टी दर', count: c.gp_water_rates },
      { key: 'persons', label: 'नाव नोंदणी', count: c.gp_persons },
    ],
    byWard: byWard.map((w) => ({ id: w.id, ward: `${w.ward_no} · ${w.name}`, properties: Number(w.properties), totalTax: num(w.total_tax) })),
    byType: byType.map((t) => ({ id: t.id, name: t.name, floors: Number(t.floors), areaSqft: num(t.area), tax: num(t.tax) })),
    recent: recent.map((r) => ({ id: r.id, propertyNo: r.property_no, owner: r.owner, ward: r.ward_no, totalTax: num(r.total_tax), updatedAt: r.updated_at, isNew: String(r.created_at) === String(r.updated_at) })),
  });
});

mountMasters(gp);
gp.use('/n8/properties', require('./n8.properties'));
gp.use('/n8', require('./n8.changes'));
gp.use('/water-meter', require('./waterMeter'));
gp.use('/import', require('./importData'));
gp.use('/files', require('./files'));
gp.use('/mobile/content', require('./mobileContent'));
gp.use('/mobile/users', require('./mobileUsers'));
gp.use('/mobile', require('./mobile').router);
gp.use('/n9', require('./n9').router);
gp.use('/n10', require('./n10').router);
gp.use('/n11', require('./n11').router);
gp.use('/n7', require('./n7').router);
gp.use('/n12', require('./n12').router);
gp.use('/n1', require('./n1').router);
gp.use('/n5', require('./n5').router);
gp.use('/n3', require('./n3').router);
gp.use('/n4', require('./n4').router);
gp.use('/n6', require('./n6').router);
gp.use('/n2', require('./n2').router);
gp.use('/n13', require('./n13').router);
gp.use('/n14', require('./n14').router);
gp.use('/n16', require('./n16').router);
gp.use('/n18', require('./n18').router);
gp.use('/n19', require('./n19').router);
gp.use('/n20', require('./n20').router);
gp.use('/n21', require('./n21').router);
gp.use('/n28', require('./n28').router);
gp.use('/n29', require('./n29').router);
gp.use('/n26', require('./n26').router);
gp.use('/progress', require('./progress'));

/**
 * असेसमेंट रजिस्टर — the printed नमुना ८ register, optionally by ward / road.
 * One row per property with its floors described, capital value and each tax.
 */
gp.get(
  '/n8/assessment-register',
  allow([...C.PERM.assessment, ...C.PERM.n8Info, 'legacy-32'], 'list'),
  validate({ query: z.object({ periodId: z.coerce.number().int().positive().optional(), wardId: z.coerce.number().int().positive().optional(), roadId: z.coerce.number().int().positive().optional(), propertyId: z.coerce.number().int().positive().optional() }) }),
  async (req, res) => {
    const q = req.valid.query;
    const rows = await db('properties as x')
      .join('gp_wards as w', 'w.id', 'x.ward_id')
      .join('gp_roads as rd', 'rd.id', 'x.road_id')
      .join('gp_persons as o', 'o.id', 'x.owner_id')
      .join('gp_persons as oc', 'oc.id', 'x.occupant_id')
      .leftJoin('gp_persons as sp', 'sp.id', 'x.spouse_id')
      .where('x.grampanchayat_id', req.gp.id)
      .whereNull('x.deleted_at')
      .where('x.is_active', 1)
      .modify((qb) => {
        if (q.periodId) qb.where('x.period_id', q.periodId);
        if (q.wardId) qb.where('x.ward_id', q.wardId);
        if (q.roadId) qb.where('x.road_id', q.roadId);
        if (q.propertyId) qb.where('x.id', q.propertyId);
      })
      .orderBy('w.ward_no')
      .orderByRaw(`${numSql(db, 'x.property_no')}, x.property_no`)
      .select('x.*', 'w.ward_no', 'w.name as ward_name', 'rd.name as road_name', 'o.name as owner', 'oc.name as occupant', 'sp.name as spouse');

    const floors = rows.length
      ? await db('property_floors as f')
          .join('m_milkat_types as m', 'm.id', 'f.milkat_type_id')
          .whereIn('f.property_id', rows.map((r) => r.id))
          .orderBy('f.sort_order')
          .select('f.*', 'm.name as milkat', 'm.is_open_land')
      : [];
    const floorsOf = (pid) => floors.filter((f) => f.property_id === pid);
    const periods = rows.length ? await db('gp_periods').whereIn('id', [...new Set(rows.map((r) => r.period_id))]).select('from_date', 'to_date') : [];
    const day = (d) => String(d).slice(0, 10);

    const data = rows.map((r, i) => {
      const fl = floorsOf(r.id);
      return {
        srNo: i + 1,
        id: r.id,
        propertyNo: r.property_no,
        ward: `${r.ward_no} · ${r.ward_name}`,
        road: r.road_name,
        owner: r.owner,
        occupant: r.occupant,
        description: fl.map((f) => `${C.labelOf(C.FLOORS, f.floor)?.split(' / ')[0]}: ${f.milkat} ${num(f.area_sqft)} चौ.फू.${f.age ? `, ${f.age} वर्षे` : ''}`),
        taxRates: [...new Set(fl.map((f) => num(f.tax_rate)))],
        areaSqft: num(r.total_area_sqft),
        areaSqm: Math.round((num(r.total_area_sqft) / 10.7639) * 100) / 100,
        valuation: num(r.valuation),
        buildingTax: num(r.building_tax),
        openLandTax: num(r.open_land_tax),
        lightTax: num(r.light_tax),
        healthTax: num(r.health_tax),
        waterTax: num(r.water_tax),
        exemption: num(r.exemption_amount),
        totalTax: num(r.total_tax),
        remarks: [r.remarks, r.boja ? `बोजा: ${r.boja}` : null].filter(Boolean).join('; ') || null,
        // printed नमुना ८ only
        spouse: r.spouse,
        occupantIsOwner: r.occupant_id === r.owner_id,
        hasToilet: Boolean(r.has_toilet),
        gatNo: r.gat_no,
        citySurveyNo: r.city_survey_no,
        // माहिती अहवाल filters
        waterType: r.water_type,
        hasBoja: Boolean(r.boja),
        certified: Boolean(r.certified_at),
        milkatTypeIds: [...new Set(fl.map((f) => f.milkat_type_id))],
        floors: fl.map((f) => ({
          floor: C.labelOf(C.FLOORS, f.floor),
          milkat: f.milkat,
          isOpenLand: Boolean(f.is_open_land) || f.floor === 'open',
          unit: f.unit,
          length: num(f.length),
          width: num(f.width),
          areaSqft: num(f.area_sqft),
          constructionYear: f.construction_year,
          age: f.age,
          landRate: num(f.land_rate),
          constructionRate: num(f.construction_rate),
          depreciationPct: num(f.depreciation_pct),
          usageFactor: num(f.usage_factor),
          valuation: num(f.valuation),
          taxRate: num(f.tax_rate),
        })),
      };
    });
    const sum = (k) => Math.round(data.reduce((s, r) => s + (r[k] || 0), 0) * 100) / 100;
    ok(res, {
      gp: req.gp,
      period: periods.length ? { fromDate: periods.map((p) => day(p.from_date)).sort()[0], toDate: periods.map((p) => day(p.to_date)).sort().pop() } : null,
      rows: data,
      totals: Object.fromEntries(['areaSqft', 'valuation', 'buildingTax', 'openLandTax', 'lightTax', 'healthTax', 'waterTax', 'exemption', 'totalTax'].map((k) => [k, sum(k)])),
    });
  },
);

module.exports = router;
