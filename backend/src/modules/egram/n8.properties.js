const { Router } = require('express');
const { z } = require('zod');
const db = require('../../config/db');
const ApiError = require('../../utils/ApiError');
const { validate } = require('../../middleware/validate');
const { ok, created } = require('../../utils/response');
const { listQuerySchema, idParam, optionalId, runList } = require('../../utils/list');
const { bool, num } = require('../../utils/helpers');
const { allow } = require('./gpAccess');
const { mustExist, periodLabel, periodOptionLabel } = require('./gpMasters');
const { computeProperty } = require('./n8.tax');
const C = require('./constants');
const PF = require('./propertyFilters');
const AE = require('./appEntries');
const { insertId, numSql } = require('../../db/dialect');

/** मालमत्ता नोंदणी व कर आकारणी — the नमुना ८ register. */
const router = Router({ mergeParams: true });
const P = C.PERM.register;

const blank = (v) => (v === '' || v === null ? undefined : v);
const optStr = (max) => z.preprocess(blank, z.string().trim().max(max).optional()).transform((v) => v ?? null);
const optId = z.preprocess(blank, z.coerce.number().int().positive().optional()).transform((v) => v ?? null);
const reqId = (msg) => z.coerce.number({ message: msg }).int().positive(msg);
const optNum = z.preprocess(blank, z.coerce.number().min(0).max(9_999_999_999).optional()).transform((v) => v ?? null);

const floorSchema = z
  .object({
    floor: z.enum(C.values(C.FLOORS), { message: 'मजला निवडा' }),
    milkatTypeId: reqId('मिळकत प्रकार निवडा'),
    usageId: optId,
    rrRateId: optId,
    unit: z.enum(['ft', 'm']).default('ft'),
    length: z.coerce.number({ message: 'लांबी आवश्यक' }).positive('लांबी ० पेक्षा जास्त असावी').max(100000),
    width: z.coerce.number({ message: 'रुंदी आवश्यक' }).positive('रुंदी ० पेक्षा जास्त असावी').max(100000),
    constructionYear: z.preprocess(blank, z.coerce.number().int().min(1800).max(new Date().getFullYear()).optional()).transform((v) => v ?? null),
    age: z.preprocess(blank, z.coerce.number().int().min(0).max(500).optional()).transform((v) => v ?? null),
  });

/** Draft used by both /calc (lenient) and save (strict). */
const draftShape = {
  periodId: optId,
  rrRateId: optId,
  usageId: optId,
  exemptionId: optId,
  formula: z.coerce.number().int().min(1).max(2).default(1),
  applyWater: z.boolean().default(false),
  applyLight: z.boolean().default(true),
  applyHealth: z.boolean().default(true),
  waterType: z.preprocess(blank, z.enum(C.values(C.WATER_TYPES)).optional()).transform((v) => v ?? null),
  nalCount: z.preprocess(blank, z.coerce.number().int().min(0).max(50).optional()).transform((v) => v ?? null),
  nalSize: z.preprocess(blank, z.enum(C.values(C.NAL_SIZES)).optional()).transform((v) => v ?? null),
  manualLight: z.boolean().default(false),
  manualHealth: z.boolean().default(false),
  manualWater: z.boolean().default(false),
  lightTax: optNum,
  healthTax: optNum,
  waterTax: optNum,
  floors: z.array(floorSchema).max(50).default([]),
};

const calcSchema = z.object(draftShape);

const saveSchema = z.object({
  ...draftShape,
  periodId: reqId('कालावधी निवडा'),
  wardId: reqId('वॉर्ड निवडा'),
  roadId: reqId('रस्ता निवडा'),
  propertyNo: z.string({ message: 'मालमत्ता क्रमांक आवश्यक' }).trim().min(1, 'मालमत्ता क्रमांक आवश्यक').max(30).regex(/^[0-9A-Za-z/\-.]+$/, 'फक्त अंक, अक्षरे, / - . चालतील'),
  citySurveyNo: optStr(50),
  gatNo: optStr(50),
  hasToilet: z.preprocess((v) => (v === '' || v === null || v === undefined ? undefined : v === true || v === 'yes'), z.boolean().optional()).transform((v) => v ?? null),
  ownerId: reqId('मालमत्ता धारकाचे नाव निवडा'),
  spouseId: optId,
  occupantId: reqId('भोगवटा धारकाचे नाव निवडा'),
  milkatTypeId: optId,
  otherInfo: optStr(255),
  boundaryEast: optStr(150),
  boundaryWest: optStr(150),
  boundarySouth: optStr(150),
  boundaryNorth: optStr(150),
  partTypeId: optId,
  nalHolderId: optId,
  remarks: optStr(2000),
  floors: z.array(floorSchema).min(1, 'किमान एक मजला / जागा जोडा').max(50),
});

/* ------------------------------------------------------------------ */
/* read helpers                                                        */
/* ------------------------------------------------------------------ */
const base = (gpId) =>
  db('properties as x')
    .join('gp_wards as w', 'w.id', 'x.ward_id')
    .join('gp_roads as rd', 'rd.id', 'x.road_id')
    .join('gp_persons as o', 'o.id', 'x.owner_id')
    .join('gp_persons as oc', 'oc.id', 'x.occupant_id')
    .join('gp_periods as p', 'p.id', 'x.period_id')
    .where('x.grampanchayat_id', gpId)
    .whereNull('x.deleted_at');

const SELECT = [
  'x.*', 'w.ward_no', 'w.name as ward_name', 'rd.name as road_name', 'o.name as owner_name', 'oc.name as occupant_name',
  'p.from_date as p_from', 'p.to_date as p_to',
  db.raw('(select count(*) from property_floors pf where pf.property_id = x.id) as floor_count'),
];

const toRow = (r) => ({
  id: r.id,
  propertyNo: r.property_no,
  periodId: r.period_id,
  period: periodLabel({ from_date: r.p_from, to_date: r.p_to }),
  wardId: r.ward_id,
  ward: `${r.ward_no} · ${r.ward_name}`,
  roadId: r.road_id,
  road: r.road_name,
  ownerId: r.owner_id,
  owner: r.owner_name,
  occupantId: r.occupant_id,
  occupant: r.occupant_name,
  floorCount: Number(r.floor_count) || 0,
  totalAreaSqft: num(r.total_area_sqft),
  valuation: num(r.valuation),
  totalTax: num(r.total_tax),
  isActive: bool(r.is_active),
  createdVia: r.created_via,
  pending: AE.isPending(r),
  updatedAt: r.updated_at,
});

const toFloor = (f) => ({
  id: f.id,
  floor: f.floor,
  floorLabel: C.labelOf(C.FLOORS, f.floor),
  milkatTypeId: f.milkat_type_id,
  milkatType: f.milkat_name,
  usageId: f.usage_id,
  usage: f.usage_name,
  rrRateId: f.rr_rate_id,
  unit: f.unit,
  length: num(f.length),
  width: num(f.width),
  areaSqft: num(f.area_sqft),
  constructionYear: f.construction_year,
  age: f.age,
  landRate: num(f.land_rate),
  constructionRate: num(f.construction_rate),
  taxRate: num(f.tax_rate),
  depreciationPct: num(f.depreciation_pct),
  usageFactor: num(f.usage_factor),
  valuation: num(f.valuation),
  tax: num(f.tax),
});

async function getProperty(gpId, propId) {
  const r = await base(gpId).where('x.id', propId).first(SELECT);
  if (!r) throw ApiError.notFound('मालमत्ता सापडली नाही');
  const floors = await db('property_floors as f')
    .join('m_milkat_types as m', 'm.id', 'f.milkat_type_id')
    .leftJoin('m_malmatta_wapar as u', 'u.id', 'f.usage_id')
    .where('f.property_id', propId)
    .orderBy('f.sort_order')
    .select('f.*', 'm.name as milkat_name', 'u.name as usage_name');
  const persons = await db('gp_persons').whereIn('id', [r.spouse_id, r.nal_holder_id].filter(Boolean)).select('id', 'name');
  const nameOf = (pid) => persons.find((x) => x.id === pid)?.name ?? null;
  return {
    ...toRow(r),
    citySurveyNo: r.city_survey_no,
    gatNo: r.gat_no,
    hasToilet: r.has_toilet === null ? null : bool(r.has_toilet),
    spouseId: r.spouse_id,
    spouse: nameOf(r.spouse_id),
    milkatTypeId: r.milkat_type_id,
    otherInfo: r.other_info,
    boundaryEast: r.boundary_east,
    boundaryWest: r.boundary_west,
    boundarySouth: r.boundary_south,
    boundaryNorth: r.boundary_north,
    exemptionId: r.exemption_id,
    usageId: r.usage_id,
    rrRateId: r.rr_rate_id,
    partTypeId: r.part_type_id,
    formula: r.formula,
    applyWater: bool(r.apply_water),
    applyLight: bool(r.apply_light),
    applyHealth: bool(r.apply_health),
    waterType: r.water_type,
    nalCount: r.nal_count,
    nalSize: r.nal_size,
    nalHolderId: r.nal_holder_id,
    nalHolder: nameOf(r.nal_holder_id),
    remarks: r.remarks,
    boja: r.boja,
    certifiedAt: r.certified_at,
    manualLight: bool(r.manual_light),
    manualHealth: bool(r.manual_health),
    manualWater: bool(r.manual_water),
    totals: {
      totalAreaSqft: num(r.total_area_sqft),
      valuation: num(r.valuation),
      buildingTax: num(r.building_tax),
      openLandTax: num(r.open_land_tax),
      lightTax: num(r.light_tax),
      healthTax: num(r.health_tax),
      waterTax: num(r.water_tax),
      exemptionAmount: num(r.exemption_amount),
      totalTax: num(r.total_tax),
    },
    floors: floors.map(toFloor),
  };
}

/* ------------------------------------------------------------------ */
/* validation + persistence                                            */
/* ------------------------------------------------------------------ */
async function checkRefs(gpId, b, excludeId) {
  const gp = (table, idv, field, msg) => mustExist(table, gpId, idv, field, msg);
  const global = (table, idv, field, msg) => mustExist(table, null, idv, field, msg);
  await gp('gp_periods', b.periodId, 'periodId', 'कालावधी अस्तित्वात नाही');
  await gp('gp_wards', b.wardId, 'wardId', 'वॉर्ड अस्तित्वात नाही');
  await gp('gp_roads', b.roadId, 'roadId', 'रस्ता अस्तित्वात नाही');
  await gp('gp_persons', b.ownerId, 'ownerId', 'व्यक्ती अस्तित्वात नाही');
  await gp('gp_persons', b.occupantId, 'occupantId', 'व्यक्ती अस्तित्वात नाही');
  await gp('gp_persons', b.spouseId, 'spouseId', 'व्यक्ती अस्तित्वात नाही');
  await gp('gp_persons', b.nalHolderId, 'nalHolderId', 'व्यक्ती अस्तित्वात नाही');
  await gp('gp_rr_rates', b.rrRateId, 'rrRateId', 'रेडीरेकनर दर अस्तित्वात नाही');
  await global('m_milkat_types', b.milkatTypeId, 'milkatTypeId', 'मिळकत प्रकार अस्तित्वात नाही');
  await global('m_malmatta_wapar', b.usageId, 'usageId', 'मालमत्ता वापर अस्तित्वात नाही');
  await global('m_kar_exempted_buildings', b.exemptionId, 'exemptionId', 'पर्याय अस्तित्वात नाही');
  await global('m_readyreckoner_part_types', b.partTypeId, 'partTypeId', 'भाग/उपविभाग अस्तित्वात नाही');
  for (const [i, f] of b.floors.entries()) {
    await global('m_milkat_types', f.milkatTypeId, `floors.${i}.milkatTypeId`, 'मिळकत प्रकार अस्तित्वात नाही');
    await global('m_malmatta_wapar', f.usageId, `floors.${i}.usageId`, 'मालमत्ता वापर अस्तित्वात नाही');
    await gp('gp_rr_rates', f.rrRateId, `floors.${i}.rrRateId`, 'रेडीरेकनर दर अस्तित्वात नाही');
  }
  const dup = db('properties').where({ property_key: `${gpId}:${b.propertyNo}` });
  if (excludeId) dup.whereNot('id', excludeId);
  if (await dup.first('id')) throw ApiError.conflict('Property exists', [{ field: 'propertyNo', message: 'हा मालमत्ता क्रमांक आधीच नोंदवलेला आहे' }]);
}

/** Masters that must be filled before a property can be added on the website; rates are needed for the chosen period. */
const MASTERS = [
  { key: 'periods', table: 'gp_periods', label: 'कालावधी माहिती' },
  { key: 'wards', table: 'gp_wards', label: 'वार्ड माहिती' },
  { key: 'roads', table: 'gp_roads', label: 'रस्ते माहिती' },
  { key: 'light-health-rates', table: 'gp_light_health_rates', label: 'आरोग्य व दिवाबत्ती कर माहिती', byPeriod: true },
  { key: 'tax-rates', table: 'gp_tax_rates', label: 'मिळकत कर दर माहिती', byPeriod: true },
  { key: 'water-rates', table: 'gp_water_rates', label: 'पाणीपट्टी कर', byPeriod: true },
  { key: 'rr-rates', table: 'gp_rr_rates', label: 'रेडिरेकनर दर माहिती' },
];

/** [{ key, label, byPeriod, ready }] — ready = at least one active record. */
const masterStatus = (gpId, periodId) =>
  Promise.all(
    MASTERS.map(async ({ key, table, label, byPeriod = false }) => {
      const where = { grampanchayat_id: gpId, is_active: 1, ...(byPeriod ? { period_id: periodId } : {}) };
      const ready = byPeriod && !periodId ? false : Boolean(await db(table).where(where).whereNull('deleted_at').first('id'));
      return { key, label, byPeriod, ready };
    }),
  );

/** Refuses a new property while a master is empty or a rate it needs is missing. `status` = masterStatus() of the period, when many properties are checked. */
async function requireMasters(gpId, b, calc, status) {
  const errors = [];
  const missing = (status || (await masterStatus(gpId, b.periodId))).filter((m) => !m.ready).map((m) => m.label);
  if (missing.length) errors.push({ field: 'masters', message: `आधी हे मास्टर्स भरा: ${missing.join(', ')}` });
  else if (calc.warnings.length) errors.push({ field: 'masters', message: calc.warnings.join('; ') });
  if (!b.rrRateId) errors.push({ field: 'rrRateId', message: 'रेडीरेकनर दर निवडा' });
  if (b.applyWater && !b.manualWater) {
    if (!b.waterType) errors.push({ field: 'waterType', message: 'पाणीवापर प्रकार निवडा' });
    if (b.waterType !== 'none' && !b.nalSize) errors.push({ field: 'nalSize', message: 'नळ व्यास निवडा' });
  }
  if (errors.length) throw ApiError.validation(errors, errors[0].message);
}

const propertyCols = (b, calc) => ({
  period_id: b.periodId,
  ward_id: b.wardId,
  road_id: b.roadId,
  property_no: b.propertyNo,
  property_key: null, // set by caller
  city_survey_no: b.citySurveyNo,
  gat_no: b.gatNo,
  has_toilet: b.hasToilet,
  owner_id: b.ownerId,
  spouse_id: b.spouseId,
  occupant_id: b.occupantId,
  milkat_type_id: b.milkatTypeId,
  other_info: b.otherInfo,
  boundary_east: b.boundaryEast,
  boundary_west: b.boundaryWest,
  boundary_south: b.boundarySouth,
  boundary_north: b.boundaryNorth,
  exemption_id: b.exemptionId,
  usage_id: b.usageId,
  rr_rate_id: b.rrRateId,
  part_type_id: b.partTypeId,
  formula: b.formula,
  apply_water: b.applyWater,
  apply_light: b.applyLight,
  apply_health: b.applyHealth,
  water_type: b.waterType,
  nal_count: b.nalCount,
  nal_size: b.nalSize,
  nal_holder_id: b.nalHolderId,
  remarks: b.remarks,
  manual_light: b.manualLight,
  manual_health: b.manualHealth,
  manual_water: b.manualWater,
  total_area_sqft: calc.totals.totalAreaSqft,
  valuation: calc.totals.valuation,
  building_tax: calc.totals.buildingTax,
  open_land_tax: calc.totals.openLandTax,
  light_tax: calc.totals.lightTax,
  health_tax: calc.totals.healthTax,
  water_tax: calc.totals.waterTax,
  exemption_amount: calc.totals.exemptionAmount,
  total_tax: calc.totals.totalTax,
});

/** A changed property has to be certified again (मालमत्ता माहिती प्रमाणीकरण). */
const UNCERTIFIED = { certified_at: null, certified_by: null };

const floorCols = (propertyId, calc) =>
  calc.floors.map((f, i) => ({
    property_id: propertyId,
    sort_order: i,
    floor: f.floor,
    milkat_type_id: f.milkatTypeId,
    usage_id: f.usageId,
    rr_rate_id: f.rrRateId,
    unit: f.unit,
    length: f.length,
    width: f.width,
    area_sqft: f.areaSqft,
    construction_year: f.constructionYear,
    age: f.age,
    land_rate: f.landRate,
    construction_rate: f.constructionRate,
    tax_rate: f.taxRate,
    depreciation_pct: f.depreciationPct,
    usage_factor: f.usageFactor,
    valuation: f.valuation,
    tax: f.tax,
  }));

/* ------------------------------------------------------------------ */
/* routes                                                              */
/* ------------------------------------------------------------------ */

/** Everything the property form needs in one call. */
router.get('/options', allow(P, 'list'), async (req, res) => {
  const gpId = req.gp.id;
  const live = (table) => db(table).where({ grampanchayat_id: gpId, is_active: 1 }).whereNull('deleted_at');
  const master = (table) => db(table).whereNull('deleted_at').where('is_active', 1).orderBy('sort_order').orderBy('name');
  const [periods, wards, roads, persons, rr, milkatTypes, usages, exemptions, partTypes] = await Promise.all([
    live('gp_periods').orderBy('from_date', 'desc').orderBy('id').select('id', 'cause', 'from_date', 'to_date'),
    live('gp_wards').orderBy('ward_no').select('id', 'ward_no', 'name'),
    live('gp_roads').orderBy('name').orderBy('id').select('id', 'name'),
    live('gp_persons').orderBy('name').orderBy('id').select('id', 'name', 'mobile'),
    db('gp_rr_rates as x')
      .join('financial_years as f', 'f.id', 'x.financial_year_id')
      .leftJoin('m_readyreckoner_part_types as pt', 'pt.id', 'x.part_type_id')
      .where({ 'x.grampanchayat_id': gpId, 'x.is_active': 1 })
      .whereNull('x.deleted_at')
      .orderBy('f.label', 'desc')
      .select('x.id', 'x.land_type', 'x.annual_rate', 'x.part_type_id', 'f.label', db.raw('COALESCE(x.label, pt.name) as pt_name')),
    master('m_milkat_types').select('id', 'name', 'is_open_land'),
    master('m_malmatta_wapar').select('id', 'name', 'weightage'),
    master('m_kar_exempted_buildings').select('id', 'name', 'exempt_percentage'),
    master('m_readyreckoner_part_types').select('id', 'name'),
  ]);
  ok(res, {
    periods: periods.map((p, i, all) => ({ value: p.id, label: periodOptionLabel(p, i, all), cause: p.cause })),
    wards: wards.map((w) => ({ value: w.id, label: `${w.ward_no} · ${w.name}` })),
    roads: roads.map((r) => ({ value: r.id, label: r.name })),
    persons: persons.map((p) => ({ value: p.id, label: p.mobile ? `${p.name} (${p.mobile})` : p.name })),
    rrRates: rr.map((r) => ({ value: r.id, label: `${r.label} ${C.labelOf(C.LAND_TYPES, r.land_type)} — ${r.pt_name}`, annualRate: num(r.annual_rate), partTypeId: r.part_type_id })),
    milkatTypes: milkatTypes.map((m) => ({ value: m.id, label: m.name, isOpenLand: bool(m.is_open_land) })),
    usages: usages.map((u) => ({ value: u.id, label: u.name, weightage: num(u.weightage) })),
    exemptions: exemptions.map((e) => ({ value: e.id, label: e.name, exemptPercentage: num(e.exempt_percentage) })),
    partTypes: partTypes.map((p) => ({ value: p.id, label: p.name })),
    floors: C.FLOORS,
    waterTypes: C.WATER_TYPES,
    nalSizes: C.NAL_SIZES,
  });
});

/** Which masters are still empty (checklist on the new-property form). */
router.get('/masters', allow(P, 'list'), validate({ query: z.object({ periodId: optionalId }) }), async (req, res) => {
  ok(res, await masterStatus(req.gp.id, req.valid.query.periodId));
});

/** Live preview of the tax for a draft; nothing is saved. */
router.post('/calc', allow(P, 'list'), validate({ body: calcSchema }), async (req, res) => {
  ok(res, await computeProperty(req.gp, req.valid.body));
});

router.get('/check-no', allow(P, 'list'), validate({ query: z.object({ no: z.string().trim().min(1).max(30), excludeId: optionalId }) }), async (req, res) => {
  const q = db('properties').where({ property_key: `${req.gp.id}:${req.valid.query.no}` });
  if (req.valid.query.excludeId) q.whereNot('id', req.valid.query.excludeId);
  ok(res, { available: !(await q.first('id')) });
});

// verification / taxStatus / financialYearId / usageId / hasToilet: see propertyFilters.js (all optional)
const { wardId: _w, roadId: _r, milkatTypeId: _m, ...extraFilters } = PF.filterShape;
const listQuery = listQuerySchema.extend({ wardId: optionalId, roadId: optionalId, milkatTypeId: optionalId, periodId: optionalId, ...extraFilters, status: z.enum(['active', 'inactive', 'pending', 'all']).optional().default('all') });

router.get('/', allow(P, 'list'), validate({ query: listQuery }), async (req, res) => {
  const q = req.valid.query;
  const { data, meta } = await runList(
    {
      base: () => base(req.gp.id),
      select: SELECT,
      searchColumns: ['x.property_no', 'o.name', 'oc.name', 'x.city_survey_no', 'x.gat_no'],
      sortMap: { id: 'x.id', propertyNo: db.raw(numSql(db, 'x.property_no')), ward: 'w.ward_no', owner: 'o.name', totalTax: 'x.total_tax', valuation: 'x.valuation', totalAreaSqft: 'x.total_area_sqft' },
      defaultSort: 'x.id',
      statusColumn: 'x.is_active',
      applyFilters: (qb) => {
        if (q.status === 'pending') AE.wherePending(qb);
        if (q.wardId) qb.where('x.ward_id', q.wardId);
        if (q.roadId) qb.where('x.road_id', q.roadId);
        if (q.periodId) qb.where('x.period_id', q.periodId);
        if (q.milkatTypeId) qb.whereExists(db('property_floors as pf').whereRaw('pf.property_id = x.id').where('pf.milkat_type_id', q.milkatTypeId));
        PF.applyPropertyFilters(qb, { verification: q.verification, taxStatus: q.taxStatus, financialYearId: q.financialYearId, usageId: q.usageId, hasToilet: q.hasToilet });
      },
      // rows also carry: wardNo, verified, verifiedAt, hasToilet, milkatType, usage, totalDues, taxStatus
      mapRows: async (rows) => {
        const ex = await PF.propertyExtras(rows.map((r) => r.id), q.financialYearId);
        return rows.map((r) => ({ ...toRow(r), wardNo: r.ward_no, ...ex[r.id] }));
      },
    },
    q,
  );
  ok(res, data, { ...meta, pending: await AE.countPending('properties', req.gp.id) });
});

router.get('/:id', allow(P, 'view'), validate({ params: idParam }), async (req, res) => ok(res, await getProperty(req.gp.id, req.valid.params.id)));

router.post('/', allow(P, 'create'), validate({ body: saveSchema }), async (req, res) => {
  const b = req.valid.body;
  await checkRefs(req.gp.id, b);
  const calc = await computeProperty(req.gp, b);
  if (!AE.isApp(req)) await requireMasters(req.gp.id, b, calc);
  const newId = await db.transaction(async (trx) => {
    const pid = await insertId(trx('properties').insert({
      ...propertyCols(b, calc),
      property_key: `${req.gp.id}:${b.propertyNo}`,
      ...AE.createdCols(req),
      grampanchayat_id: req.gp.id,
      created_by: req.user.id,
      updated_by: req.user.id,
    }));
    await trx('property_floors').insert(floorCols(pid, calc));
    return pid;
  });
  created(res, await getProperty(req.gp.id, newId), 'मालमत्ता नोंदवली');
});

router.put('/:id', allow(P, 'edit'), validate({ params: idParam, body: saveSchema }), async (req, res) => {
  const propId = req.valid.params.id;
  await getProperty(req.gp.id, propId);
  const b = req.valid.body;
  await checkRefs(req.gp.id, b, propId);
  const calc = await computeProperty(req.gp, b);
  await db.transaction(async (trx) => {
    await trx('properties').where('id', propId).update({ ...propertyCols(b, calc), property_key: `${req.gp.id}:${b.propertyNo}`, ...UNCERTIFIED, updated_by: req.user.id });
    await trx('property_floors').where('property_id', propId).del();
    await trx('property_floors').insert(floorCols(propId, calc));
  });
  ok(res, await getProperty(req.gp.id, propId), undefined, 'मालमत्ता अद्ययावत केली');
});

router.patch('/:id/status', allow(P, 'toggle'), validate({ params: idParam, body: z.object({ isActive: z.boolean() }) }), async (req, res) => {
  await getProperty(req.gp.id, req.valid.params.id);
  await db('properties').where('id', req.valid.params.id).update({ is_active: req.valid.body.isActive, ...AE.statusCols(req), updated_by: req.user.id });
  ok(res, await getProperty(req.gp.id, req.valid.params.id), undefined, 'Status updated');
});

router.delete('/:id', allow(P, 'delete'), validate({ params: idParam }), async (req, res) => {
  const propId = req.valid.params.id;
  await getProperty(req.gp.id, propId);
  // every नमुना १० receipt hangs on a नमुना ९ demand, so the demand check covers both
  if (await db('n9_demands').where('property_id', propId).first('id')) {
    throw ApiError.conflict('या मालमत्तेची कर मागणी / पावती नोंदवलेली आहे; हटवता येणार नाही. निष्क्रिय करा.');
  }
  // property_key cleared so the number can be reused
  await db('properties').where('id', propId).update({ deleted_at: new Date(), property_key: null, updated_by: req.user.id });
  ok(res, {}, undefined, 'Deleted');
});

module.exports = router;
Object.assign(module.exports, { getProperty, propertyCols, floorCols, UNCERTIFIED, saveSchema, checkRefs, requireMasters, masterStatus });
