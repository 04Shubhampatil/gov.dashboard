const { Router } = require('express');
const { z } = require('zod');
const db = require('../../config/db');
const ApiError = require('../../utils/ApiError');
const { validate } = require('../../middleware/validate');
const { ok } = require('../../utils/response');
const { allow } = require('./gpAccess');
const { DEFS } = require('./gpMasters');
const { computeProperty, loadContext } = require('./n8.tax');
const { saveSchema, checkRefs, requireMasters, masterStatus, propertyCols, floorCols } = require('./n8.properties');
const C = require('./constants');
const { insertId } = require('../../db/dialect');

/**
 * नमुना ८ माहिती Excel मधून आयात. The browser reads the sheet and sends its rows by column key; every row goes through
 * the same rules as the form, one by one, so a bad row is reported and the rest are still saved.
 * Dropdown values are written as they appear in the form (नाव, कालावधी "2023-2027" …) and matched here.
 */
const router = Router({ mergeParams: true });

const DIGITS = '०१२३४५६७८९';
const plain = (v) => String(v ?? '').replace(/[०-९]/g, (d) => DIGITS.indexOf(d)).trim();
const norm = (v) => plain(v).toLowerCase().replace(/\s+/g, ' ');
const isBlank = (v) => v === null || v === undefined || String(v).trim() === '';
const fail = (field, message) => ApiError.validation([{ field, message }]);

/** Finds the one entry with this name; an unknown or repeated name is an error on that row. */
function pick(list, value, field, label) {
  if (isBlank(value)) return null;
  const hits = list.filter((x) => x.names.some((n) => norm(n) === norm(value)));
  if (!hits.length) throw fail(field, `${label} "${value}" सापडले नाही`);
  if (hits.length > 1) throw fail(field, `${label} "${value}" एकापेक्षा जास्त वेळा नोंदवलेले आहे — फॉर्ममधून भरा`);
  return hits[0].id;
}
const fromList = (list) => list.map((x) => ({ id: x.value, names: [x.label, x.value, ...x.label.split(' / ')] }));

/** dd/mm/yyyy, dd-mm-yyyy or yyyy-mm-dd → yyyy-mm-dd (anything else is left for the form rule to refuse). */
function isoDate(v) {
  const s = plain(v);
  const m = /^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})$/.exec(s);
  return m ? `${m[3]}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}` : s.slice(0, 10);
}

async function lookups(gpId) {
  const live = (t) => db(t).where({ grampanchayat_id: gpId, is_active: 1 }).whereNull('deleted_at');
  const master = (t) => db(t).whereNull('deleted_at').where('is_active', 1);
  const [periods, wards, roads, milkat, usage, years, parts, rr] = await Promise.all([
    live('gp_periods').select('id', 'cause', 'from_date', 'to_date'), live('gp_wards').select('id', 'ward_no', 'name'), live('gp_roads').select('id', 'name'),
    master('m_milkat_types').select('id', 'name'), master('m_malmatta_wapar').select('id', 'name'), db('financial_years').select('id', 'label'), master('m_readyreckoner_part_types').select('id', 'name'),
    db('gp_rr_rates as x').join('financial_years as f', 'f.id', 'x.financial_year_id').leftJoin('m_readyreckoner_part_types as p', 'p.id', 'x.part_type_id').where({ 'x.grampanchayat_id': gpId, 'x.is_active': 1 }).whereNull('x.deleted_at').select('x.id', 'x.land_type', 'f.label', db.raw('COALESCE(x.label, p.name) as name')),
  ]);
  const periodNames = (p) => [`${String(p.from_date).slice(0, 4)}-${String(p.to_date).slice(0, 4)}`];
  const byName = (l) => l.map((x) => ({ id: x.id, names: [x.name] }));
  return {
    period: (causes) => periods.filter((p) => causes.includes(p.cause)).map((p) => ({ id: p.id, names: periodNames(p) })),
    ward: wards.map((w) => ({ id: w.id, names: [w.ward_no, `${w.ward_no} · ${w.name}`] })), road: byName(roads), milkat: byName(milkat), usage: byName(usage), part: byName(parts),
    year: years.map((y) => ({ id: y.id, names: [y.label] })),
    // "2026-27 / गावठाण", with the जमीन प्रकार in between when the same भाग has more than one rate
    rr: rr.map((r) => ({ id: r.id, names: [`${r.label} / ${r.name}`, `${r.label} / ${C.labelOf(C.LAND_TYPES, r.land_type)} / ${r.name}`] })),
  };
}

const GENDERS = [{ id: 'male', names: ['पुरुष', 'male', 'm'] }, { id: 'female', names: ['स्त्री', 'महिला', 'female', 'f'] }, { id: 'other', names: ['इतर', 'other'] }];
const N8 = ['namuna8'];

/** Sheet row → form body, for the masters that share the engine in gpMasters.js. The import on a rate's own page sends ids (periodId, milkatTypeId …). */
const SHEETS = {
  periods: (r) => ({ cause: pick(fromList(C.PERIOD_CAUSES), r.cause, 'cause', 'कालावधी कारण'), causeText: r.causeText, fromDate: isoDate(r.fromDate), toDate: isoDate(r.toDate), durationText: r.durationText }),
  wards: (r) => ({ wardNo: plain(r.wardNo), name: plain(r.name) }),
  roads: (r) => ({ name: plain(r.name) }),
  persons: (r) => ({ ...r, name: plain(r.name), mobile: plain(r.mobile), aadhaar: plain(r.aadhaar).replace(/\s/g, ''), spouseAadhaar: plain(r.spouseAadhaar).replace(/\s/g, ''), gender: pick(GENDERS, r.gender, 'gender', 'लिंग') }),
  'tax-rates': (r, L) => ({ periodId: r.periodId || pick(L.period(N8), r.period, 'periodId', 'कालावधी'), milkatTypeId: r.milkatTypeId || (r.label ? null : pick(L.milkat, r.milkatType, 'milkatTypeId', 'मिळकत प्रकार')), label: plain(r.label), rate: plain(r.rate), constructionRate: plain(r.constructionRate), minRate: plain(r.minRate), maxRate: plain(r.maxRate) }),
  'water-rates': (r, L) => ({ periodId: r.periodId || pick(L.period([...N8, 'panipatti']), r.period, 'periodId', 'कालावधी'), waterType: pick(fromList(C.WATER_TYPES), r.waterType, 'waterType', 'पाणीपट्टी प्रकार'), nalSize: pick(fromList(C.NAL_SIZES), r.nalSize, 'nalSize', 'नळ व्यास'), minRate: plain(r.minRate), rate: plain(r.rate), resolutionNo: plain(r.resolutionNo), resolutionDate: isBlank(r.resolutionDate) ? '' : isoDate(r.resolutionDate) }),
  'rr-rates': (r, L) => ({ financialYearId: r.financialYearId || pick(L.year, r.financialYear, 'financialYearId', 'आर्थिक वर्ष'), partTypeId: r.partTypeId || (r.label ? null : pick(L.part, r.partType, 'partTypeId', 'भाग / उपविभाग')), label: plain(r.label), landType: pick(fromList(C.LAND_TYPES), r.landType, 'landType', 'जमिनीचा प्रकार'), annualRate: plain(r.annualRate), minRate: plain(r.minRate), maxRate: plain(r.maxRate), gpRate: plain(r.gpRate) }),
  'light-health-rates': (r, L) => ({ periodId: r.periodId || pick(L.period(N8), r.period, 'periodId', 'कालावधी'), taxType: pick(fromList(C.TAX_TYPES), r.taxType, 'taxType', 'कर प्रकार'), fromSqft: plain(r.fromSqft), toSqft: plain(r.toSqft), minRate: plain(r.minRate), maxRate: plain(r.maxRate), rate: plain(r.rate), resolutionNo: plain(r.resolutionNo), resolutionDate: isBlank(r.resolutionDate) ? '' : isoDate(r.resolutionDate) }),
};
const defOf = (path) => DEFS.find((d) => d.path === path);

async function importMaster(req, path, row, L) {
  const def = defOf(path);
  const raw = Object.fromEntries(Object.entries(SHEETS[path](row, L)).map(([k, v]) => [k, isBlank(v) ? null : v]));
  const parsed = def.body.safeParse(raw);
  if (!parsed.success) throw ApiError.validation(parsed.error.issues.map((i) => ({ field: i.path.join('.'), message: i.message })));
  // the form allows these to repeat; a file uploaded twice must not double the whole list
  const d = parsed.data;
  const same = { persons: () => ({ name: d.name, mobile: d.mobile ?? null }), roads: () => ({ name: d.name }), periods: () => ({ cause: d.cause, from_date: d.fromDate, to_date: d.toDate }) }[path];
  if (same && (await db(def.table).where({ grampanchayat_id: req.gp.id, ...same() }).whereNull('deleted_at').first('id'))) throw ApiError.conflict('ही नोंद आधीच आहे');
  if (def.unique) await def.unique(req.gp.id, parsed.data);
  if (def.check) await def.check(req.gp.id, parsed.data);
  await insertId(db(def.table).insert({ ...def.cols(parsed.data), grampanchayat_id: req.gp.id, created_by: req.user.id, updated_by: req.user.id }));
}

/** Id of the person with this name; added to नाव नोंदणी when new. The same name noted twice with one mobile is one person. */
async function personId(trx, req, name, field) {
  const n = plain(name);
  if (n.length > 150) throw fail(field, 'नाव फार मोठे आहे');
  const hits = await trx('gp_persons').where({ grampanchayat_id: req.gp.id, name: n, is_active: 1 }).whereNull('deleted_at').orderBy('id').select('id', 'mobile');
  if (hits.length > 1 && !(hits[0].mobile && hits.every((h) => h.mobile === hits[0].mobile))) throw fail(field, `"${n}" या नावाच्या एकापेक्षा जास्त व्यक्ती आहेत — ही मालमत्ता फॉर्ममधून भरा`);
  if (hits.length) return hits[0].id;
  return insertId(trx('gp_persons').insert({ grampanchayat_id: req.gp.id, name: n, created_by: req.user.id, updated_by: req.user.id }));
}

/**
 * One property = every sheet row with its number; each row is one floor, and the first row gives the property's details.
 * Rows come with names (Excel आयात page) or with ids already chosen in the browser (register sheet on the property list).
 */
function propertyDraft(rows, L, people) {
  const [r] = rows;
  const yes = (v) => ['yes', 'आहे', 'होय', 'हो', 'y', '1'].includes(norm(v));
  const rr = r.rrRateId || pick(L.rr, r.rrRate, 'rrRateId', 'रेडीरेकनर दर');
  const water = pick(fromList(C.WATER_TYPES), r.waterType, 'waterType', 'पाणीवापर प्रकार');
  const manualWater = !water && Number(r.waterTax) > 0; // an amount that is none of the village's water rates
  const parsed = saveSchema.safeParse({
    periodId: r.periodId || pick(L.period(N8), r.period, 'periodId', 'कालावधी'), wardId: r.wardId || pick(L.ward, r.wardNo, 'wardId', 'वॉर्ड'), roadId: r.roadId || pick(L.road, r.road, 'roadId', 'रस्ता'), propertyNo: plain(r.propertyNo),
    citySurveyNo: plain(r.citySurveyNo), gatNo: plain(r.gatNo), hasToilet: isBlank(r.toilet) ? null : yes(r.toilet) ? 'yes' : 'no', ...people, rrRateId: rr, formula: plain(r.formula) || 1,
    applyWater: manualWater || Boolean(water && water !== 'none'), manualWater, waterTax: manualWater ? r.waterTax : null, waterType: water, nalSize: pick(fromList(C.NAL_SIZES), r.nalSize, 'nalSize', 'नळ व्यास'), nalCount: water && water !== 'none' ? 1 : null,
    otherInfo: plain(r.otherInfo), remarks: plain(r.remarks),
    floors: rows.map((f) => ({ floor: pick(fromList(C.FLOORS), f.floor, 'floor', 'मजला'), milkatTypeId: f.milkatTypeId || pick(L.milkat, f.milkatType, 'milkatTypeId', 'मिळकत प्रकार'), usageId: f.usageId || pick(L.usage, f.usage, 'usageId', 'मालमत्ता वापर'), rrRateId: f.rrRateId || rr, unit: ['m', 'मीटर'].includes(norm(f.unit)) ? 'm' : 'ft', length: plain(f.length), width: plain(f.width), constructionYear: plain(f.constructionYear), age: plain(f.age) })),
  });
  if (!parsed.success) throw ApiError.validation(parsed.error.issues.map((i) => ({ field: i.path.join('.'), message: i.message })));
  return parsed.data;
}

/** Rates and filled masters of each period, read once per request. */
function periodCache(gp) {
  const seen = new Map();
  return (periodId) => {
    if (!seen.has(periodId)) seen.set(periodId, Promise.all([loadContext(gp, periodId), masterStatus(gp.id, periodId)]));
    return seen.get(periodId);
  };
}

/** Calculates the property and refuses it while a master or rate is missing. */
async function assess(req, b, cache) {
  const [ctx, status] = await cache(b.periodId);
  const calc = await computeProperty(req.gp, b, ctx);
  await requireMasters(req.gp.id, b, calc, status);
  return calc;
}

async function importProperty(req, rows, L, cache) {
  const [r] = rows;
  if (isBlank(r.owner)) throw fail('ownerId', 'मालमत्ता धारकाचे नाव आवश्यक');
  await db.transaction(async (trx) => {
    const ownerId = await personId(trx, req, r.owner, 'ownerId');
    const spouseId = isBlank(r.spouse) ? null : await personId(trx, req, r.spouse, 'spouseId');
    const occupantId = isBlank(r.occupant) || ['खुद्द', 'स्वतः'].includes(plain(r.occupant)) ? ownerId : await personId(trx, req, r.occupant, 'occupantId');
    const b = propertyDraft(rows, L, { ownerId, spouseId, occupantId });
    // people added a moment ago are not visible outside this transaction, so they are left out of the reference check
    await checkRefs(req.gp.id, { ...b, ownerId: null, spouseId: null, occupantId: null });
    const calc = await assess(req, b, cache);
    const id = await insertId(trx('properties').insert({ ...propertyCols(b, calc), property_key: `${req.gp.id}:${b.propertyNo}`, grampanchayat_id: req.gp.id, created_by: req.user.id, updated_by: req.user.id }));
    await trx('property_floors').insert(floorCols(id, calc));
  });
}

/** Rows of a properties sheet by मालमत्ता क्र.: [[index, …], …]. */
function byProperty(rows) {
  const groups = new Map();
  rows.forEach((r, i) => {
    const key = plain(r.propertyNo) || `row-${i}`;
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(i);
  });
  return [...groups.values()];
}

const reasonOf = (e) => (e.details?.length ? e.details.map((d) => d.message).join('; ') : e.message);
const body = z.object({ rows: z.array(z.record(z.string().max(40), z.union([z.string().max(500), z.number(), z.null()]))).min(1, 'शीटमध्ये माहिती नाही').max(200) });

/** क्षेत्रफळ and कर of the sheet's properties, before saving: [{ rows, floors, totals } | { rows, message }]. Nothing is saved. */
router.post('/properties/preview', allow(C.PERM.register, 'create'), validate({ body }), async (req, res) => {
  const { rows } = req.valid.body;
  const L = await lookups(req.gp.id);
  const cache = periodCache(req.gp);
  const taken = new Set(await db('properties').whereIn('property_key', rows.map((r) => `${req.gp.id}:${plain(r.propertyNo)}`)).pluck('property_key'));
  const out = [];
  for (const idx of byProperty(rows)) {
    try {
      if (isBlank(rows[idx[0]].owner)) throw fail('ownerId', 'मालमत्ता धारकाचे नाव आवश्यक');
      const b = propertyDraft(idx.map((i) => rows[i]), L, { ownerId: 1, occupantId: 1 }); // people are looked up when saving
      if (taken.has(`${req.gp.id}:${b.propertyNo}`)) throw fail('propertyNo', 'हा मालमत्ता क्रमांक आधीच नोंदवलेला आहे');
      const { floors, totals } = await assess(req, b, cache);
      out.push({ rows: idx, floors, totals });
    } catch (e) {
      if (!(e instanceof ApiError)) throw e;
      out.push({ rows: idx, message: reasonOf(e) });
    }
  }
  ok(res, out);
});

router.post('/:sheet', (req, res, next) => {
  const def = req.params.sheet === 'properties' ? { perm: C.PERM.register } : SHEETS[req.params.sheet] && defOf(req.params.sheet);
  return def ? allow(def.perm, 'create')(req, res, next) : next(ApiError.notFound('हा शीट प्रकार नाही'));
}, validate({ body }), async (req, res) => {
  const { sheet } = req.params;
  const { rows } = req.valid.body;
  const L = await lookups(req.gp.id);
  // [row numbers in the request, work]
  const jobs = [];
  if (sheet === 'properties') {
    const cache = periodCache(req.gp);
    for (const idx of byProperty(rows)) jobs.push([idx, () => importProperty(req, idx.map((i) => rows[i]), L, cache)]);
  } else rows.forEach((r, i) => jobs.push([[i], () => importMaster(req, sheet, r, L)]));

  const errors = [];
  let saved = 0;
  for (const [idx, run] of jobs) {
    try {
      await run();
      saved += idx.length;
    } catch (e) {
      if (!(e instanceof ApiError)) throw e;
      errors.push({ rows: idx, message: reasonOf(e) });
    }
  }
  ok(res, { saved, errors });
});

module.exports = router;
