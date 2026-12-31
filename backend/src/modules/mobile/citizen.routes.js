const { Router } = require('express');
const { z } = require('zod');
const db = require('../../config/db');
const ApiError = require('../../utils/ApiError');
const { validate } = require('../../middleware/validate');
const { ok, created } = require('../../utils/response');
const { idParam } = require('../../utils/list');
const { collectedFor, P, R } = require('../egram/n9');
const { sha256, photoUpload, savePhotos, publicVillage, gpInfo, toGpInfo, CERT_TYPES, GRIEVANCE_TYPES, num } = require('./shared');
const recs = require('./records');
const { toCitizen } = require('./public.routes');
const content = require('./content');
const { whereNotPending } = require('../egram/appEntries');
const { insertId } = require('../../db/dialect');

/**
 * Citizen API (/mobile/citizen/*). Signed in with a mobile OTP; the bearer token is an opaque `c.…` session token.
 * A citizen sees only their own village, their own requests, and properties whose owner / occupant
 * is registered (नाव नोंदणी) with the same mobile number.
 */
const router = Router();

async function citizenAuth(req, _res, next) {
  const [scheme, token] = (req.headers.authorization || '').split(' ');
  if (scheme !== 'Bearer' || !token || !token.startsWith('c.')) return next(ApiError.unauthorized());
  const s = await db('citizen_sessions as s')
    .join('citizens as c', 'c.id', 's.citizen_id')
    .where('s.token_hash', sha256(token))
    .whereNull('s.revoked_at')
    .where('s.expires_at', '>', new Date())
    .first('s.id as session_id', 'c.*');
  if (!s || !s.is_active) return next(ApiError.unauthorized('सत्र संपले — पुन्हा लॉगिन करा'));
  req.citizen = s;
  req.gpId = s.grampanchayat_id;
  return next();
}
router.use(citizenAuth);

/* ------------------------------------------------------------------ */
/* profile                                                             */
/* ------------------------------------------------------------------ */
router.get('/me', async (req, res) => ok(res, { citizen: toCitizen(req.citizen), village: await publicVillage(req.gpId) }));

const blank = (v) => (v === '' || v === null ? undefined : v);
router.put(
  '/me',
  validate({
    body: z.object({
      nameEn: z.string().trim().min(2, 'नाव आवश्यक').max(150),
      nameMr: z.preprocess(blank, z.string().trim().max(150).optional()).transform((v) => v ?? null),
      email: z.preprocess(blank, z.string().trim().email('ई-मेल चुकीचा आहे').max(150).optional()).transform((v) => v ?? null),
      address: z.preprocess(blank, z.string().trim().max(255).optional()).transform((v) => v ?? null),
    }),
  }),
  async (req, res) => {
    const b = req.valid.body;
    await db('citizens').where('id', req.citizen.id).update({ name_en: b.nameEn, name_mr: b.nameMr, email: b.email, address: b.address });
    ok(res, toCitizen(await db('citizens').where('id', req.citizen.id).first()), undefined, 'माहिती जतन केली');
  },
);

router.post('/logout', async (req, res) => {
  await db('citizen_sessions').where('id', req.citizen.session_id).update({ revoked_at: new Date() });
  ok(res, {}, undefined, 'लॉगआउट झाले');
});

router.get('/village', async (req, res) => ok(res, await publicVillage(req.gpId)));

/* ------------------------------------------------------------------ */
/* my properties                                                       */
/* ------------------------------------------------------------------ */
const myProps = (req) =>
  db('properties as x')
    .join('gp_persons as o', 'o.id', 'x.owner_id')
    .leftJoin('gp_persons as oc', 'oc.id', 'x.occupant_id')
    .join('gp_wards as w', 'w.id', 'x.ward_id')
    .join('gp_roads as rd', 'rd.id', 'x.road_id')
    .where('x.grampanchayat_id', req.gpId)
    .whereNull('x.deleted_at')
    .modify(whereNotPending) // an app entry is shown once the office has approved it
    .where((q) => q.where('o.mobile', req.citizen.mobile).orWhere('oc.mobile', req.citizen.mobile));

async function demandsOf(propertyIds) {
  if (!propertyIds.length) return [];
  const rows = await db('n9_demands as d')
    .join('financial_years as f', 'f.id', 'd.financial_year_id')
    .whereIn('d.property_id', propertyIds)
    .orderBy('f.start_date', 'desc')
    .select('d.*', 'f.label as fy_label');
  const got = await collectedFor(rows.map((r) => r.id));
  return rows.map((d) => ({
    id: d.id,
    propertyId: d.property_id,
    financialYear: d.fy_label,
    total: R(P(d.total)),
    collected: R(got[d.id]?.amount || 0),
    pending: R(P(d.total) - (got[d.id]?.amount || 0)),
  }));
}

router.get('/properties', async (req, res) => {
  const rows = await myProps(req).select('x.id', 'x.property_no', 'x.total_tax', 'x.total_area_sqft', 'o.name as owner', 'oc.name as occupant', 'w.ward_no', 'w.name as ward_name', 'rd.name as road');
  const demands = await demandsOf(rows.map((r) => r.id));
  ok(
    res,
    rows.map((r) => {
      const mine = demands.filter((d) => d.propertyId === r.id);
      return {
        id: r.id,
        propertyNo: r.property_no,
        owner: r.owner,
        occupant: r.occupant,
        ward: `${r.ward_no} · ${r.ward_name}`,
        road: r.road,
        areaSqft: num(r.total_area_sqft),
        annualTax: num(r.total_tax),
        pending: R(mine.reduce((s, d) => s + P(d.pending), 0)),
      };
    }),
  );
});

router.get('/properties/:id', validate({ params: idParam }), async (req, res) => {
  const r = await myProps(req)
    .where('x.id', req.valid.params.id)
    .first('x.*', 'o.name as owner', 'oc.name as occupant', 'w.ward_no', 'w.name as ward_name', 'rd.name as road');
  if (!r) throw ApiError.notFound('मालमत्ता सापडली नाही');
  const [demands, receipts] = await Promise.all([
    demandsOf([r.id]),
    db('n10_receipts as rc')
      .join('gp_receipt_books as b', 'b.id', 'rc.book_id')
      .where('rc.property_id', r.id)
      .whereNull('rc.cancelled_at')
      .orderBy('rc.receipt_date', 'desc')
      .limit(20)
      .select('rc.id', 'rc.receipt_no', 'rc.receipt_date', 'rc.amount', 'rc.payment_mode', 'b.book_no'),
  ]);
  ok(res, {
    id: r.id,
    propertyNo: r.property_no,
    owner: r.owner,
    occupant: r.occupant,
    ward: `${r.ward_no} · ${r.ward_name}`,
    road: r.road,
    areaSqft: num(r.total_area_sqft),
    valuation: num(r.valuation),
    taxes: {
      building: num(r.building_tax),
      openLand: num(r.open_land_tax),
      light: num(r.light_tax),
      health: num(r.health_tax),
      water: num(r.water_tax),
      total: num(r.total_tax),
    },
    demands,
    receipts: receipts.map((x) => ({ id: x.id, bookNo: x.book_no, receiptNo: x.receipt_no, date: x.receipt_date, amount: num(x.amount), paymentMode: x.payment_mode })),
  });
});

/* ------------------------------------------------------------------ */
/* home screen (old app's CitizenDashboard)                            */
/* ------------------------------------------------------------------ */
/**
 * GET /mobile/citizen/dashboard
 * { citizen, gpOverview, quickStats: { linkedProperties, pendingTaxes }, events, banners, places, ticker }
 */
router.get('/dashboard', async (req, res) => {
  const g = toGpInfo(await gpInfo(req.gpId));
  const [overview, home, props] = await Promise.all([content.gpOverview(req.gpId, g), content.homeContent(req.gpId, req), myProps(req).select('x.id')]);
  const demands = await demandsOf(props.map((p) => p.id));
  ok(res, {
    citizen: toCitizen(req.citizen),
    gpOverview: overview,
    quickStats: {
      linkedProperties: props.length,
      pendingTaxes: R(demands.reduce((s, d) => s + Math.max(0, P(d.pending)), 0)),
    },
    ...home,
  });
});

/* ------------------------------------------------------------------ */
/* certificates                                                        */
/* ------------------------------------------------------------------ */
router.get('/certificates/types', (_req, res) => ok(res, CERT_TYPES));

router.get('/certificates', async (req, res) => {
  const rows = await recs.certBase(req.gpId).where('c.citizen_id', req.citizen.id).orderBy('c.id', 'desc').select(recs.CERT_SELECT);
  ok(res, rows.map(recs.toCert));
});

router.get('/certificates/:id', validate({ params: idParam }), async (req, res) =>
  ok(res, await recs.getCert(req.gpId, req.valid.params.id, (q) => q.where('c.citizen_id', req.citizen.id))),
);

router.post('/certificates', validate({ body: recs.certSchema }), async (req, res) => {
  const b = req.valid.body;
  if (b.propertyId && !(await myProps(req).where('x.id', b.propertyId).first('x.id'))) {
    throw ApiError.validation([{ field: 'propertyId', message: 'ही मालमत्ता तुमच्या मोबाइल नंबरशी जोडलेली नाही' }]);
  }
  const newId = await recs.createCert(req.gpId, { ...b, mobile: b.mobile || req.citizen.mobile }, { citizenId: req.citizen.id });
  created(res, await recs.getCert(req.gpId, newId), 'अर्ज सादर केला');
});

/* ------------------------------------------------------------------ */
/* grievances                                                          */
/* ------------------------------------------------------------------ */
router.get('/grievances/types', (_req, res) => ok(res, GRIEVANCE_TYPES));

router.get('/grievances', async (req, res) => {
  const rows = await recs.grvBase(req.gpId).where('g.citizen_id', req.citizen.id).orderBy('g.id', 'desc').select(recs.GRV_SELECT);
  ok(res, await recs.shapeGrievances(rows));
});

router.get('/grievances/:id', validate({ params: idParam }), async (req, res) =>
  ok(res, await recs.getGrievance(req.gpId, req.valid.params.id, (q) => q.where('g.citizen_id', req.citizen.id))),
);

router.post('/grievances', photoUpload.array('photos', 4), validate({ body: recs.grievanceSchema }), async (req, res) => {
  const b = req.valid.body;
  const newId = await db.transaction(async (trx) => {
    const gid = await insertId(trx('grievances').insert({
      grampanchayat_id: req.gpId,
      citizen_id: req.citizen.id,
      name_en: b.nameEn,
      name_mr: b.nameMr,
      address: b.address,
      mobile: b.mobile || req.citizen.mobile,
      email: b.email,
      category: b.category,
      description: b.description,
      latitude: b.latitude,
      longitude: b.longitude,
    }));
    await savePhotos(trx, req.gpId, 'grievance', gid, req.files || []);
    return gid;
  });
  created(res, await recs.getGrievance(req.gpId, newId), 'तक्रार नोंदवली');
});

module.exports = { router };
