const { Router } = require('express');
const { z } = require('zod');
const db = require('../../config/db');
const ApiError = require('../../utils/ApiError');
const { removeUpload } = require('../../config/uploads');
const { validate } = require('../../middleware/validate');
const { ok, created } = require('../../utils/response');
const { listQuerySchema, idParam, runList } = require('../../utils/list');
const { allow } = require('./gpAccess');
const { collectedFor, P, R } = require('./n9');
const S = require('../mobile/shared');
const recs = require('../mobile/records');
const PF = require('./propertyFilters');

/**
 * Staff side of the mobile app, scoped to one village: /egram/:gpId/mobile/*
 *   dashboard                         numbers for the home screen
 *   verification/*                    property field verification (QR / GPS / photos / checklist)
 *   certificates/*                    दाखले requests: create, approve, reject
 *   grievances/*                      तक्रारी: list, resolve with remark + photo + GPS
 *   sabhas, notices, gp-profile       सभा, जाहिराती, village profile shown to citizens
 * Permissions: the `mobile-*` modules (Privileges page → मोबाईल अ‍ॅप).
 */
const router = Router();
const C_PERM_REGISTER = require('./constants').PERM.register;
const K = {
  verify: ['mobile-verification', 'legacy-45'],
  cert: ['mobile-certificates'],
  grv: ['mobile-grievances'],
  sabha: ['mobile-sabha'],
  notice: ['mobile-notices'],
  profile: ['mobile-gp-profile'],
  reg: ['mobile-registers'],
};
const blank = (v) => (v === '' || v === null ? undefined : v);
const optStr = (max) => z.preprocess(blank, z.string().trim().max(max).optional()).transform((v) => v ?? null);
const optNum = (min, max) => z.preprocess(blank, z.coerce.number().min(min).max(max).optional()).transform((v) => v ?? null);
const yesNo = z.preprocess((v) => (v === 'true' || v === true || v === '1' ? true : v === 'false' || v === false || v === '0' ? false : undefined), z.boolean().optional()).transform((v) => v ?? null);

async function currentFy() {
  return (await db('financial_years').where({ is_active: 1, is_current: 1 }).first('id', 'label', 'start_date', 'end_date')) || db('financial_years').where('is_active', 1).orderBy('start_date', 'desc').first('id', 'label', 'start_date', 'end_date');
}

router.get('/meta', (_req, res) =>
  ok(res, {
    certificateTypes: S.CERT_TYPES,
    officeCertificateTypes: [...S.CERT_TYPES, ...S.OFFICE_CERT_TYPES],
    grievanceTypes: S.GRIEVANCE_TYPES,
    sabhaTypes: S.SABHA_TYPES,
    conditions: [
      { value: 'good', label: 'चांगली' },
      { value: 'average', label: 'सामान्य' },
      { value: 'dilapidated', label: 'जीर्ण' },
      { value: 'incomplete', label: 'अपूर्ण बांधकाम' },
    ],
    constructionTypes: [
      { value: 'pakka', label: 'पक्के घर' },
      { value: 'semi_pakka', label: 'अर्धपक्के घर' },
      { value: 'kachcha', label: 'कच्चे घर' },
      { value: 'commercial', label: 'व्यावसायिक' },
    ],
  }),
);

/* ------------------------------------------------------------------ */
/* dashboard                                                           */
/* ------------------------------------------------------------------ */
router.get('/dashboard', async (req, res) => {
  const gpId = req.gp.id;
  const fy = await currentFy();
  const props = () => db('properties').where('grampanchayat_id', gpId).whereNull('deleted_at').where('is_active', 1);
  const verifiedIds = db('property_verifications').where('grampanchayat_id', gpId).distinct('property_id');
  const [total, unverified, fresh, demands, grv, cert, sabha, notices] = await Promise.all([
    props().count({ c: '*' }).first(),
    props().whereNotIn('id', verifiedIds).count({ c: '*' }).first(),
    fy ? props().where('created_at', '>=', fy.start_date).count({ c: '*' }).first() : { c: 0 },
    fy ? db('n9_demands').where({ grampanchayat_id: gpId, financial_year_id: fy.id }).select('id', 'total') : [],
    db('grievances').where('grampanchayat_id', gpId).select(db.raw('count(*) as total'), db.raw(`${countIf("status = 'pending'")} as pending`)).first(),
    db('certificate_requests').where('grampanchayat_id', gpId).select(db.raw('count(*) as total'), db.raw(`${countIf("status = 'pending'")} as pending`)).first(),
    db('sabhas').where('grampanchayat_id', gpId).where('status', 'scheduled').where('sabha_date', '>=', db.raw('CURRENT_DATE')).orderBy('sabha_date').select('*'),
    db('gp_notices').where({ grampanchayat_id: gpId, is_active: 1 }).orderBy('id', 'desc').limit(5),
  ]);
  const got = await collectedFor(demands.map((d) => d.id));
  // sums in paise, converted to rupees once
  const totalP = demands.reduce((s, d) => s + P(d.total), 0);
  const collectedP = demands.reduce((s, d) => s + (got[d.id]?.amount || 0), 0);
  const today = new Date().toISOString().slice(0, 10);
  const todays = await db('n10_receipts').where({ grampanchayat_id: gpId, receipt_date: today }).whereNull('cancelled_at').select(db.raw('count(*) as c'), db.raw('coalesce(sum(amount),0) as amt')).first();
  ok(res, {
    financialYear: fy ? { id: fy.id, label: fy.label } : null,
    properties: Number(total?.c || 0),
    unverified: Number(unverified?.c || 0),
    newProperties: Number(fresh?.c || 0),
    demand: { total: R(totalP), collected: R(collectedP), pending: R(totalP - collectedP), count: demands.length },
    today: { receipts: Number(todays?.c || 0), amount: R(P(todays?.amt)) },
    grievances: { total: Number(grv?.total || 0), pending: Number(grv?.pending || 0) },
    certificates: { total: Number(cert?.total || 0), pending: Number(cert?.pending || 0) },
    sabhas: { upcoming: sabha.length, next: sabha[0] ? S.toSabha(sabha[0]) : null },
    notices: notices.map(S.toNotice),
  });
});

/* ------------------------------------------------------------------ */
/* verification                                                        */
/* ------------------------------------------------------------------ */
const lastVerification = db.raw('(select max(v.id) from property_verifications v where v.property_id = x.id)');
const propBase = (gpId) =>
  db('properties as x')
    .join('gp_persons as o', 'o.id', 'x.owner_id')
    .join('gp_wards as w', 'w.id', 'x.ward_id')
    .join('gp_roads as rd', 'rd.id', 'x.road_id')
    .leftJoin('gp_persons as oc', 'oc.id', 'x.occupant_id')
    .leftJoin('property_verifications as pv', 'pv.id', lastVerification)
    .leftJoin('users as vu', 'vu.id', 'pv.verified_by')
    .where('x.grampanchayat_id', gpId)
    .whereNull('x.deleted_at');
const PROP_SELECT = [
  'x.id', 'x.property_no', 'x.total_tax', 'x.total_area_sqft', 'x.created_at', 'x.updated_at', 'x.has_toilet',
  'o.name as owner', 'o.mobile as owner_mobile', 'oc.name as occupant', 'w.ward_no', 'w.name as ward_name', 'rd.name as road',
  'pv.id as v_id', 'pv.created_at as v_at', 'vu.full_name as v_by',
];
const toPropRow = (r) => ({
  id: r.id,
  propertyNo: r.property_no,
  owner: r.owner,
  ownerMobile: r.owner_mobile,
  occupant: r.occupant,
  ward: `${r.ward_no} · ${r.ward_name}`,
  wardNo: r.ward_no,
  road: r.road,
  areaSqft: S.num(r.total_area_sqft),
  totalTax: S.num(r.total_tax),
  verified: Boolean(r.v_id),
  verifiedAt: r.v_at,
  verifiedBy: r.v_by,
  createdAt: r.created_at,
  /** text to encode in the property QR label */
  qr: `EGRAM:${r.id}:${r.property_no}`,
});

router.get(
  '/verification',
  allow(K.verify, 'list'),
  // + optional filters from propertyFilters.js: verification, taxStatus, financialYearId, roadId, milkatTypeId, usageId, hasToilet
  validate({ query: listQuerySchema.extend({ ...PF.filterShape, state: z.enum(['pending', 'verified', 'all']).optional().default('all'), wardId: z.coerce.number().int().positive().optional() }) }),
  async (req, res) => {
    const q = req.valid.query;
    const { data, meta } = await runList(
      {
        base: () => propBase(req.gp.id),
        select: PROP_SELECT,
        searchColumns: ['x.property_no', 'o.name', 'o.mobile'],
        sortMap: { id: 'x.id', propertyNo: db.raw(numSql(db, 'x.property_no')), owner: 'o.name', verifiedAt: 'pv.created_at' },
        naturalSort: 'x.id',
        statusColumn: 'x.is_active',
        applyFilters: (qb) => {
          if (q.state === 'pending') qb.whereNull('pv.id');
          if (q.state === 'verified') qb.whereNotNull('pv.id');
          if (q.wardId) qb.where('x.ward_id', q.wardId);
          PF.applyPropertyFilters(qb, { ...q, wardId: undefined });
        },
        // rows also carry: hasToilet, milkatType, usage, totalDues, taxStatus
        mapRows: async (rows) => {
          const ex = await PF.propertyExtras(rows.map((r) => r.id), q.financialYearId);
          return rows.map((r) => {
            const { verified: _v, verifiedAt: _a, ...rest } = ex[r.id] || {};
            return { ...toPropRow(r), ...rest };
          });
        },
      },
      { ...q, status: 'active' },
    );
    ok(res, data, meta);
  },
);

/** Option lists for the property-list filter sheet (verification, tax status, years, wards, roads, types, uses, toilet). */
router.get('/property-filters', allow([...K.verify, ...C_PERM_REGISTER], 'list'), async (req, res) => ok(res, await PF.filterOptions(req.gp.id)));

/** QR text "EGRAM:<id>:<no>" or a plain property number → property. */
router.get('/verification/lookup', allow(K.verify, 'list'), validate({ query: z.object({ code: z.string().trim().min(1).max(120) }) }), async (req, res) => {
  const code = req.valid.query.code;
  const m = code.match(/^EGRAM:(\d+):/i);
  const qb = propBase(req.gp.id);
  if (m) qb.where('x.id', Number(m[1]));
  else qb.where('x.property_no', code);
  const r = await qb.first(PROP_SELECT);
  if (!r) throw ApiError.notFound(`या ग्रामपंचायतीत "${code}" मालमत्ता सापडली नाही`);
  ok(res, toPropRow(r));
});

const toVerification = (v, photos = {}) => ({
  id: v.id,
  condition: v.condition,
  constructionType: v.construction_type,
  hasWater: S.bool(v.has_water),
  hasToilet: S.bool(v.has_toilet),
  hasElectricity: S.bool(v.has_electricity),
  hasDrainage: S.bool(v.has_drainage),
  remarks: v.remarks,
  latitude: S.num(v.latitude),
  longitude: S.num(v.longitude),
  altitude: S.num(v.altitude),
  accuracy: S.num(v.accuracy),
  qrScanned: Boolean(v.qr_scanned),
  verifiedBy: v.verified_by_name,
  createdAt: v.created_at,
  photos: photos[v.id] || [],
});

router.get('/verification/property/:id', allow(K.verify, 'view'), validate({ params: idParam }), async (req, res) => {
  const r = await propBase(req.gp.id).where('x.id', req.valid.params.id).first([...PROP_SELECT, 'x.boundary_east', 'x.boundary_west', 'x.boundary_south', 'x.boundary_north']);
  if (!r) throw ApiError.notFound('मालमत्ता सापडली नाही');
  const [floors, history] = await Promise.all([
    db('property_floors as f').join('m_milkat_types as m', 'm.id', 'f.milkat_type_id').where('f.property_id', r.id).orderBy('f.sort_order').select('m.name'),
    db('property_verifications as v').leftJoin('users as u', 'u.id', 'v.verified_by').where('v.property_id', r.id).orderBy('v.id', 'desc').limit(10).select('v.*', 'u.full_name as verified_by_name'),
  ]);
  const photos = await S.photosFor('verification', history.map((h) => h.id));
  ok(res, {
    ...toPropRow(r),
    description: [...new Set(floors.map((f) => f.name))].join(', ') || null,
    boundaries: { east: r.boundary_east, west: r.boundary_west, south: r.boundary_south, north: r.boundary_north },
    history: history.map((h) => toVerification(h, photos)),
  });
});

const verifySchema = z.object({
  condition: z.preprocess(blank, z.enum(['good', 'average', 'dilapidated', 'incomplete']).optional()).transform((v) => v ?? null),
  constructionType: z.preprocess(blank, z.enum(['pakka', 'semi_pakka', 'kachcha', 'commercial']).optional()).transform((v) => v ?? null),
  hasWater: yesNo,
  hasToilet: yesNo,
  hasElectricity: yesNo,
  hasDrainage: yesNo,
  remarks: optStr(500),
  latitude: optNum(-90, 90),
  longitude: optNum(-180, 180),
  altitude: optNum(-1000, 10000),
  accuracy: optNum(0, 100000),
  qrScanned: yesNo,
  labels: z.preprocess((v) => (v === undefined ? [] : Array.isArray(v) ? v : [v]), z.array(z.string().max(50)).max(6)),
});

router.post('/verification/property/:id', allow(K.verify, 'create'), S.photoUpload.array('photos', 6), validate({ params: idParam, body: verifySchema }), async (req, res) => {
  const b = req.valid.body;
  const gpId = req.gp.id;
  const prop = await db('properties').where({ id: req.valid.params.id, grampanchayat_id: gpId }).whereNull('deleted_at').first('id');
  if (!prop) throw ApiError.notFound('मालमत्ता सापडली नाही');
  const files = req.files || [];
  if (files.length < 2) throw ApiError.validation([{ field: 'photos', message: 'किमान २ फोटो आवश्यक' }]);
  if (b.latitude === null || b.longitude === null) throw ApiError.validation([{ field: 'latitude', message: 'GPS स्थान आवश्यक' }]);
  const vid = await db.transaction(async (trx) => {
    const id = await insertId(trx('property_verifications').insert({
      grampanchayat_id: gpId,
      property_id: prop.id,
      condition: b.condition,
      construction_type: b.constructionType,
      has_water: b.hasWater,
      has_toilet: b.hasToilet,
      has_electricity: b.hasElectricity,
      has_drainage: b.hasDrainage,
      remarks: b.remarks,
      latitude: b.latitude,
      longitude: b.longitude,
      altitude: b.altitude,
      accuracy: b.accuracy,
      qr_scanned: Boolean(b.qrScanned),
      verified_by: req.user.id,
    }));
    await S.savePhotos(trx, gpId, 'verification', id, files, b.labels);
    return id;
  });
  const v = await db('property_verifications as v').leftJoin('users as u', 'u.id', 'v.verified_by').where('v.id', vid).first('v.*', 'u.full_name as verified_by_name');
  created(res, toVerification(v, await S.photosFor('verification', [vid])), 'पडताळणी सादर केली');
});

/* ------------------------------------------------------------------ */
/* certificates                                                        */
/* ------------------------------------------------------------------ */
const stateQuery = listQuerySchema.extend({ state: z.enum(['pending', 'approved', 'rejected', 'resolved', 'all']).optional().default('all') });

router.get('/certificates', allow(K.cert, 'list'), validate({ query: stateQuery }), async (req, res) => {
  const q = req.valid.query;
  const { data, meta } = await runList(
    {
      base: () => recs.certBase(req.gp.id),
      select: recs.CERT_SELECT,
      searchColumns: ['c.applicant_name_en', 'c.applicant_name_mr', 'c.mobile', 'x.property_no', 'c.certificate_no'],
      sortMap: { id: 'c.id', createdAt: 'c.created_at' },
      naturalSort: 'c.id',
      statusColumn: db.raw('1'),
      applyFilters: (qb) => {
        if (['pending', 'approved', 'rejected'].includes(q.state)) qb.where('c.status', q.state);
      },
      map: recs.toCert,
    },
    { ...q, status: 'all' },
  );
  ok(res, data, meta);
});

router.get('/certificates/:id', allow(K.cert, 'view'), validate({ params: idParam }), async (req, res) => ok(res, await recs.getCert(req.gp.id, req.valid.params.id)));

router.post('/certificates', allow(K.cert, 'create'), validate({ body: recs.officeCertSchema }), async (req, res) => {
  const id = await recs.createCert(req.gp.id, req.valid.body, { userId: req.user.id });
  created(res, await recs.getCert(req.gp.id, id), 'दाखला अर्ज नोंदवला');
});

const decide = (status) => async (req, res) => {
  const gpId = req.gp.id;
  const { remark } = req.valid.body;
  if (status === 'rejected' && !remark) throw ApiError.validation([{ field: 'remark', message: 'नाकारण्याचे कारण लिहा' }]);
  await db.transaction(async (trx) => {
    const c = await trx('certificate_requests').where({ id: req.valid.params.id, grampanchayat_id: gpId }).forUpdate().first();
    if (!c) throw ApiError.notFound('दाखला सापडला नाही');
    if (c.status !== 'pending') throw ApiError.conflict('हा अर्ज आधीच निकाली काढला आहे');
    await trx('certificate_requests')
      .where('id', c.id)
      .update({
        status,
        remark: remark || null,
        decided_by: req.user.id,
        decided_at: new Date(),
        certificate_no: status === 'approved' ? await recs.nextCertNo(trx, gpId, c.type) : null,
      });
  });
  ok(res, await recs.getCert(gpId, req.valid.params.id), undefined, status === 'approved' ? 'दाखला प्रमाणित केला' : 'अर्ज नाकारला');
};
const decideBody = z.object({ remark: optStr(500) });
router.post('/certificates/:id/approve', allow(K.cert, 'edit'), validate({ params: idParam, body: decideBody }), decide('approved'));
router.post('/certificates/:id/reject', allow(K.cert, 'edit'), validate({ params: idParam, body: decideBody }), decide('rejected'));

/* ------------------------------------------------------------------ */
/* grievances                                                          */
/* ------------------------------------------------------------------ */
router.get('/grievances', allow(K.grv, 'list'), validate({ query: stateQuery }), async (req, res) => {
  const q = req.valid.query;
  const { data, meta } = await runList(
    {
      base: () => recs.grvBase(req.gp.id),
      select: recs.GRV_SELECT,
      searchColumns: ['g.name_en', 'g.name_mr', 'g.mobile', 'g.description'],
      sortMap: { id: 'g.id', createdAt: 'g.created_at' },
      naturalSort: 'g.id',
      statusColumn: db.raw('1'),
      applyFilters: (qb) => {
        if (q.state === 'pending') qb.where('g.status', 'pending');
        if (q.state === 'resolved') qb.where('g.status', 'resolved');
      },
      mapRows: recs.shapeGrievances,
    },
    { ...q, status: 'all' },
  );
  ok(res, data, meta);
});

router.get('/grievances/:id', allow(K.grv, 'view'), validate({ params: idParam }), async (req, res) => ok(res, await recs.getGrievance(req.gp.id, req.valid.params.id)));

router.post('/grievances', allow(K.grv, 'create'), S.photoUpload.array('photos', 4), validate({ body: recs.grievanceSchema }), async (req, res) => {
  const b = req.valid.body;
  const id = await db.transaction(async (trx) => {
    const gid = await insertId(trx('grievances').insert({
      grampanchayat_id: req.gp.id,
      name_en: b.nameEn,
      name_mr: b.nameMr,
      address: b.address,
      mobile: b.mobile,
      email: b.email,
      category: b.category,
      description: b.description,
      latitude: b.latitude,
      longitude: b.longitude,
    }));
    await S.savePhotos(trx, req.gp.id, 'grievance', gid, req.files || []);
    return gid;
  });
  created(res, await recs.getGrievance(req.gp.id, id), 'तक्रार नोंदवली');
});

router.post(
  '/grievances/:id/resolve',
  allow(K.grv, 'edit'),
  S.photoUpload.array('photos', 4),
  validate({ params: idParam, body: z.object({ remark: z.string({ message: 'निराकरणाचा तपशील लिहा' }).trim().min(3, 'निराकरणाचा तपशील लिहा').max(1000), latitude: optNum(-90, 90), longitude: optNum(-180, 180) }) }),
  async (req, res) => {
    const gpId = req.gp.id;
    const b = req.valid.body;
    await db.transaction(async (trx) => {
      const g = await trx('grievances').where({ id: req.valid.params.id, grampanchayat_id: gpId }).forUpdate().first();
      if (!g) throw ApiError.notFound('तक्रार सापडली नाही');
      if (g.status === 'resolved') throw ApiError.conflict('ही तक्रार आधीच निराकरण झाली आहे');
      await trx('grievances').where('id', g.id).update({
        status: 'resolved',
        resolution_remark: b.remark,
        resolution_latitude: b.latitude,
        resolution_longitude: b.longitude,
        resolved_by: req.user.id,
        resolved_at: new Date(),
      });
      await S.savePhotos(trx, gpId, 'grievance_resolution', g.id, req.files || []);
    });
    ok(res, await recs.getGrievance(gpId, req.valid.params.id), undefined, 'तक्रार निराकरण झाली');
  },
);

/* ------------------------------------------------------------------ */
/* sabha + notices + village profile                                   */
/* ------------------------------------------------------------------ */
router.get('/sabhas', allow(K.sabha, 'list'), async (req, res) => {
  const rows = await db('sabhas').where('grampanchayat_id', req.gp.id).orderBy('sabha_date', 'desc').orderBy('id', 'desc');
  ok(res, rows.map(S.toSabha));
});

const sabhaSchema = z.object({
  type: z.enum(S.SABHA_TYPES.map((t) => t.value), { message: 'सभेचा प्रकार निवडा' }),
  title: z.string({ message: 'विषय आवश्यक' }).trim().min(2, 'विषय आवश्यक').max(200),
  date: z.string({ message: 'दिनांक आवश्यक' }).regex(/^\d{4}-\d{2}-\d{2}$/, 'दिनांक YYYY-MM-DD'),
  time: z.preprocess(blank, z.string().regex(/^\d{2}:\d{2}$/, 'वेळ HH:MM').optional()).transform((v) => v ?? null),
  venue: optStr(200),
  agenda: optStr(5000),
  status: z.enum(['scheduled', 'completed', 'cancelled']).optional().default('scheduled'),
  presentCount: z.preprocess(blank, z.coerce.number().int().min(0).max(100000).optional()).transform((v) => v ?? null),
  minutes: optStr(10000),
});
const sabhaRow = (b) => ({ type: b.type, title: b.title, sabha_date: b.date, sabha_time: b.time, venue: b.venue, agenda: b.agenda, status: b.status, present_count: b.presentCount, minutes: b.minutes });

router.post('/sabhas', allow(K.sabha, 'create'), validate({ body: sabhaSchema }), async (req, res) => {
  const id = await insertId(db('sabhas').insert({ ...sabhaRow(req.valid.body), grampanchayat_id: req.gp.id, created_by: req.user.id }));
  created(res, S.toSabha(await db('sabhas').where('id', id).first()), 'सभा नोंदवली');
});

router.put('/sabhas/:id', allow(K.sabha, 'edit'), validate({ params: idParam, body: sabhaSchema }), async (req, res) => {
  const n = await db('sabhas').where({ id: req.valid.params.id, grampanchayat_id: req.gp.id }).update(sabhaRow(req.valid.body));
  if (!n) throw ApiError.notFound('सभा सापडली नाही');
  ok(res, S.toSabha(await db('sabhas').where('id', req.valid.params.id).first()), undefined, 'सभा अद्ययावत केली');
});

router.get('/notices', allow(K.notice, 'list'), async (req, res) => {
  const rows = await db('gp_notices').where('grampanchayat_id', req.gp.id).orderBy('id', 'desc');
  ok(res, rows.map(S.toNotice));
});

router.post('/notices', allow(K.notice, 'create'), validate({ body: z.object({ title: z.string().trim().min(3, 'सूचना लिहा').max(300), body: optStr(5000) }) }), async (req, res) => {
  const id = await insertId(db('gp_notices').insert({ grampanchayat_id: req.gp.id, title: req.valid.body.title, body: req.valid.body.body, created_by: req.user.id }));
  created(res, S.toNotice(await db('gp_notices').where('id', id).first()), 'सूचना प्रसिद्ध केली');
});

router.patch('/notices/:id', allow(K.notice, 'toggle'), validate({ params: idParam, body: z.object({ isActive: z.boolean() }) }), async (req, res) => {
  const n = await db('gp_notices').where({ id: req.valid.params.id, grampanchayat_id: req.gp.id }).update({ is_active: req.valid.body.isActive });
  if (!n) throw ApiError.notFound('सूचना सापडली नाही');
  ok(res, S.toNotice(await db('gp_notices').where('id', req.valid.params.id).first()));
});

router.get('/gp-profile', async (req, res) => ok(res, await S.publicVillage(req.gp.id)));

router.put(
  '/gp-profile',
  allow(K.profile, 'edit'),
  validate({
    body: z.object({
      populationMale: z.preprocess(blank, z.coerce.number().int().min(0).optional()).transform((v) => v ?? null),
      populationFemale: z.preprocess(blank, z.coerce.number().int().min(0).optional()).transform((v) => v ?? null),
      households: z.preprocess(blank, z.coerce.number().int().min(0).optional()).transform((v) => v ?? null),
      /** absent → unchanged; '' / null → cleared */
      areaSqKm: z.preprocess((v) => (v === '' ? null : v), z.union([z.null(), z.coerce.number().min(0).max(1000000)]).optional()),
      facilities: z.array(z.string().trim().min(1).max(100)).max(40).optional().default([]),
      about: optStr(5000),
      officePhone: optStr(20),
      officeHours: optStr(100),
    }),
  }),
  async (req, res) => {
    const b = req.valid.body;
    const row = {
      population_male: b.populationMale,
      population_female: b.populationFemale,
      households: b.households,
      facilities: JSON.stringify(b.facilities),
      about: b.about,
      office_phone: b.officePhone,
      office_hours: b.officeHours,
      updated_by: req.user.id,
    };
    // optional; only changed when the client sends it (older clients don't know this field)
    if (b.areaSqKm !== undefined) row.area_sq_km = b.areaSqKm;
    const has = await db('gp_profiles').where('grampanchayat_id', req.gp.id).first('grampanchayat_id');
    if (has) await db('gp_profiles').where('grampanchayat_id', req.gp.id).update(row);
    else await db('gp_profiles').insert({ ...row, grampanchayat_id: req.gp.id });
    ok(res, await S.publicVillage(req.gp.id), undefined, 'माहिती जतन केली');
  },
);

/* ------------------------------------------------------------------ */
/* जन्म / मृत्यू / विवाह नोंदवही (registers)                             */
/* ------------------------------------------------------------------ */
const REG_TYPES = [
  { value: 'birth', label: 'जन्म नोंद' },
  { value: 'death', label: 'मृत्यू नोंद' },
  { value: 'marriage', label: 'विवाह नोंद' },
];
/** fields of `data`; [key, label, required] — primary/secondary names and event date come from these */
const REG_FIELDS = {
  birth: [['childName', 'बाळाचे नाव', true], ['gender', 'लिंग', true], ['dateOfBirth', 'जन्म दिनांक', true], ['birthPlace', 'जन्म ठिकाण', true], ['fatherName', 'वडिलांचे नाव', true], ['motherName', 'आईचे नाव', true], ['address', 'पत्ता', false], ['informant', 'माहिती देणारा', false]],
  death: [['deceasedName', 'मृत व्यक्तीचे नाव', true], ['gender', 'लिंग', true], ['age', 'वय', true], ['dateOfDeath', 'मृत्यू दिनांक', true], ['placeOfDeath', 'मृत्यू ठिकाण', true], ['fatherOrHusbandName', 'वडिलांचे / पतीचे नाव', true], ['motherName', 'आईचे नाव', false], ['cause', 'मृत्यूचे कारण', false], ['address', 'पत्ता', false]],
  marriage: [['husbandName', 'पतीचे नाव', true], ['husbandAge', 'पतीचे वय', true], ['husbandMobile', 'पतीचा मोबाइल', false], ['wifeName', 'पत्नीचे नाव', true], ['wifeAge', 'पत्नीचे वय', true], ['weddingDate', 'विवाह दिनांक', true], ['venue', 'विवाह ठिकाण', true], ['priestName', 'पुरोहित / काझी', false], ['witness1', 'साक्षीदार १', false], ['witness2', 'साक्षीदार २', false], ['witness3', 'साक्षीदार ३', false]],
};
const REG_KEYS = { birth: ['childName', 'fatherName', 'dateOfBirth'], death: ['deceasedName', 'fatherOrHusbandName', 'dateOfDeath'], marriage: ['husbandName', 'wifeName', 'weddingDate'] };
const isoDate = (v) => (v instanceof Date ? v.toISOString().slice(0, 10) : v ? String(v).slice(0, 10) : null);

const regBase = (gpId) => db('civil_registers as r').leftJoin('users as vu', 'vu.id', 'r.verified_by').where('r.grampanchayat_id', gpId);
const toRegister = (r, photos = {}) => {
  let data = {};
  try {
    data = typeof r.data === 'string' ? JSON.parse(r.data) : r.data || {};
  } catch {
    data = {};
  }
  return {
    id: r.id,
    type: r.type,
    typeLabel: S.labelOf(REG_TYPES, r.type),
    registerNo: r.register_no,
    registrationYear: r.registration_year,
    registrationDate: isoDate(r.registration_date),
    primaryName: r.primary_name,
    secondaryName: r.secondary_name,
    eventDate: isoDate(r.event_date),
    data,
    status: r.status,
    statusLabel: r.status === 'verified' ? 'पडताळणी झाली' : 'प्रलंबित',
    verifiedBy: r.verified_by_name || null,
    verifiedAt: r.verified_at,
    photos: photos[r.id] || [],
    createdAt: r.created_at,
  };
};

async function nextRegisterNo(gpId, type, year) {
  const rows = await db('civil_registers').where({ grampanchayat_id: gpId, type, registration_year: year }).pluck('register_no');
  const max = rows.reduce((m, x) => Math.max(m, Number(x) || 0), 0);
  return String(max + 1);
}

router.get('/registers/meta', allow(K.reg, 'list'), async (req, res) => {
  const year = String(new Date().getFullYear());
  const next = {};
  for (const t of REG_TYPES) next[t.value] = await nextRegisterNo(req.gp.id, t.value, year);
  ok(res, { types: REG_TYPES, fields: REG_FIELDS, nextNo: next, year });
});

router.get(
  '/registers',
  allow(K.reg, 'list'),
  validate({ query: listQuerySchema.extend({ type: z.enum(['birth', 'death', 'marriage', 'all']).optional().default('all'), state: z.enum(['draft', 'verified', 'all']).optional().default('all') }) }),
  async (req, res) => {
    const q = req.valid.query;
    const { data, meta } = await runList(
      {
        base: () => regBase(req.gp.id),
        select: ['r.*', 'vu.full_name as verified_by_name'],
        searchColumns: ['r.primary_name', 'r.secondary_name', 'r.register_no'],
        sortMap: { id: 'r.id', registrationDate: 'r.registration_date', eventDate: 'r.event_date' },
        naturalSort: 'r.id',
        statusColumn: db.raw('1'),
        applyFilters: (qb) => {
          if (q.type !== 'all') qb.where('r.type', q.type);
          if (q.state !== 'all') qb.where('r.status', q.state);
        },
        mapRows: async (rows) => {
          const photos = await S.photosFor('register', rows.map((r) => r.id));
          return rows.map((r) => toRegister(r, photos));
        },
      },
      { ...q, status: 'all' },
    );
    ok(res, data, meta);
  },
);

async function getRegister(gpId, id) {
  const r = await regBase(gpId).where('r.id', id).first('r.*', 'vu.full_name as verified_by_name');
  if (!r) throw ApiError.notFound('नोंद सापडली नाही');
  return toRegister(r, await S.photosFor('register', [r.id]));
}

router.get('/registers/:id', allow(K.reg, 'view'), validate({ params: idParam }), async (req, res) => ok(res, await getRegister(req.gp.id, req.valid.params.id)));

const regSchema = z.object({
  type: z.enum(['birth', 'death', 'marriage'], { message: 'नोंद प्रकार निवडा' }),
  registerNo: z.preprocess(blank, z.string().trim().regex(/^[0-9A-Za-z/-]{1,30}$/, 'नोंदणी क्रमांक चुकीचा').optional()).transform((v) => v ?? null),
  registrationDate: z.string({ message: 'नोंदणी दिनांक आवश्यक' }).regex(/^\d{4}-\d{2}-\d{2}$/, 'नोंदणी दिनांक YYYY-MM-DD'),
  data: z.preprocess((v) => {
    if (typeof v !== 'string') return v;
    try {
      return JSON.parse(v);
    } catch {
      return v;
    }
  }, z.record(z.string(), z.preprocess((x) => (x === null || x === undefined ? '' : String(x)), z.string().trim().max(300)))),
  labels: z.preprocess((v) => (v === undefined ? [] : Array.isArray(v) ? v : [v]), z.array(z.string().max(50)).max(6)),
});

router.post('/registers', allow(K.reg, 'create'), S.photoUpload.array('photos', 6), validate({ body: regSchema }), async (req, res) => {
  const b = req.valid.body;
  const gpId = req.gp.id;
  const fields = REG_FIELDS[b.type];
  const data = Object.fromEntries(fields.map(([k]) => [k, b.data[k] || '']).filter(([, v]) => v !== ''));
  const missing = fields.filter(([k, , reqd]) => reqd && !data[k]).map(([k, label]) => ({ field: `data.${k}`, message: `${label} आवश्यक` }));
  for (const [k, label] of fields) {
    if (/date|Date/.test(k) && data[k] && !/^\d{4}-\d{2}-\d{2}$/.test(data[k])) missing.push({ field: `data.${k}`, message: `${label} YYYY-MM-DD` });
  }
  if (missing.length) throw ApiError.validation(missing);
  const year = b.registrationDate.slice(0, 4);
  const no = b.registerNo || (await nextRegisterNo(gpId, b.type, year));
  const dup = await db('civil_registers').where({ grampanchayat_id: gpId, type: b.type, registration_year: year, register_no: no }).first('id');
  if (dup) throw ApiError.validation([{ field: 'registerNo', message: `नोंदणी क्रमांक ${no}/${year} आधीच वापरला आहे` }]);
  const [pk, sk, ek] = REG_KEYS[b.type];
  const id = await db.transaction(async (trx) => {
    const rid = await insertId(trx('civil_registers').insert({
      grampanchayat_id: gpId,
      type: b.type,
      register_no: no,
      registration_year: year,
      registration_date: b.registrationDate,
      primary_name: data[pk],
      secondary_name: data[sk] || null,
      event_date: data[ek] || null,
      data: JSON.stringify(data),
      created_by: req.user.id,
    }));
    await S.savePhotos(trx, gpId, 'register', rid, req.files || [], b.labels);
    return rid;
  });
  created(res, await getRegister(gpId, id), 'नोंद जतन केली');
});

router.post('/registers/:id/verify', allow(K.reg, 'edit'), validate({ params: idParam }), async (req, res) => {
  const n = await db('civil_registers').where({ id: req.valid.params.id, grampanchayat_id: req.gp.id, status: 'draft' }).update({ status: 'verified', verified_by: req.user.id, verified_at: new Date() });
  if (!n) throw ApiError.conflict('नोंद आधीच पडताळली आहे किंवा सापडली नाही');
  ok(res, await getRegister(req.gp.id, req.valid.params.id), undefined, 'नोंद पडताळली');
});

/** Issue the matching certificate (जन्म / मृत्यू / विवाह दाखला) from a verified register entry. */
router.post('/registers/:id/certificate', allow(K.cert, 'create'), validate({ params: idParam }), async (req, res) => {
  const gpId = req.gp.id;
  const r = await getRegister(gpId, req.valid.params.id);
  if (r.status !== 'verified') throw ApiError.validation([{ field: 'status', message: 'आधी नोंदीची पडताळणी करा' }]);
  // one certificate per register entry: a repeat request returns the one already issued
  const had = await db('certificate_requests').where({ grampanchayat_id: gpId, type: r.type, registration_no: r.registerNo, registration_year: r.registrationYear, status: 'approved' }).first('id');
  if (had) return ok(res, await recs.getCert(gpId, had.id), undefined, 'दाखला आधीच तयार आहे');
  const d = r.data;
  const details =
    r.type === 'birth'
      ? { childName: d.childName, dateOfBirth: d.dateOfBirth, placeOfBirth: d.birthPlace, gender: d.gender, motherName: d.motherName }
      : r.type === 'death'
        ? { deceasedName: d.deceasedName, dateOfDeath: d.dateOfDeath, placeOfDeath: d.placeOfDeath, age: d.age }
        : { husbandName: d.husbandName, wifeName: d.wifeName, marriageDate: d.weddingDate, venue: d.venue };
  const certId = await recs.createCert(
    gpId,
    {
      type: r.type,
      propertyId: null,
      financialYearId: null,
      registrationNo: r.registerNo,
      registrationYear: r.registrationYear,
      applicantNameEn: r.type === 'marriage' ? d.husbandName : r.type === 'death' ? d.fatherOrHusbandName : d.fatherName || d.childName,
      applicantNameMr: null,
      fatherName: r.type === 'birth' ? d.fatherName : r.type === 'death' ? d.fatherOrHusbandName : null,
      mobile: d.husbandMobile && /^[6-9]\d{9}$/.test(d.husbandMobile) ? d.husbandMobile : null,
      email: null,
      aadhaar: null,
      details,
    },
    { userId: req.user.id },
  );
  await db.transaction(async (trx) => {
    await trx('certificate_requests')
      .where('id', certId)
      .update({ status: 'approved', decided_by: req.user.id, decided_at: new Date(), certificate_no: await recs.nextCertNo(trx, gpId, r.type) });
  });
  created(res, await recs.getCert(gpId, certId), 'दाखला तयार केला');
});

/* ------------------------------------------------------------------ */
/* सभा: details, attendance, ठराव                                      */
/* ------------------------------------------------------------------ */
const toResolution = (t) => ({
  id: t.id,
  tharavNo: t.tharav_no,
  subject: t.subject,
  description: t.description,
  proposer: t.proposer,
  seconder: t.seconder,
  votesFor: t.votes_for,
  votesAgainst: t.votes_against,
  status: t.status,
  statusLabel: { proposed: 'प्रस्तावित', approved: 'मंजूर', rejected: 'नामंजूर' }[t.status] || t.status,
  decidedBy: t.decided_by_name || null,
  decidedAt: t.decided_at,
});

async function sabhaDetail(gpId, id) {
  const m = await db('sabhas').where({ id, grampanchayat_id: gpId }).first();
  if (!m) throw ApiError.notFound('सभा सापडली नाही');
  const [att, res, members, elected] = await Promise.all([
    db('sabha_attendance').where('sabha_id', id).orderBy('sort_order').orderBy('id'),
    db('sabha_resolutions as t').leftJoin('users as u', 'u.id', 't.decided_by').where('t.sabha_id', id).orderBy('t.id').select('t.*', 'u.full_name as decided_by_name'),
    db('users as u')
      .join('roles as r', 'r.id', 'u.role_id')
      .join('user_grampanchayats as ug', 'ug.user_id', 'u.id')
      .where('ug.grampanchayat_id', gpId)
      .where('u.is_active', 1)
      .whereNull('u.deleted_at')
      .whereIn('r.slug', ['sarpanch', 'deputy-sarpanch', 'member', 'gram-sevak'])
      .orderBy('r.id')
      .select('u.full_name as name', 'r.name_mr as designation'),
    // सदस्य माहिती: members in office on the day of the meeting
    db('gp_members').where({ grampanchayat_id: gpId, is_active: 1 }).whereNull('deleted_at').where('from_date', '<=', m.sabha_date).where((w) => w.whereNull('to_date').orWhere('to_date', '>=', m.sabha_date)).orderBy('id').select('name', 'designation'),
  ]);
  const POSTS = { sarpanch: 'सरपंच', upsarpanch: 'उपसरपंच', member: 'सदस्य' };
  const everyone = [...elected.map((x) => ({ name: x.name, designation: POSTS[x.designation] })), ...members.filter((x) => x.name)];
  const present = att.filter((a) => a.is_present).length;
  return {
    ...S.toSabha(m),
    attendance: att.map((a) => ({ id: a.id, name: a.name, designation: a.designation, isPresent: Boolean(a.is_present) })),
    attendanceSummary: { total: att.length, present, absent: att.length - present },
    resolutions: res.map(toResolution),
    suggestedMembers: everyone.filter((x, i) => everyone.findIndex((y) => y.name === x.name) === i),
  };
}

router.get('/sabhas/:id', allow(K.sabha, 'view'), validate({ params: idParam }), async (req, res) => ok(res, await sabhaDetail(req.gp.id, req.valid.params.id)));

router.put(
  '/sabhas/:id/attendance',
  allow(K.sabha, 'edit'),
  validate({
    params: idParam,
    body: z.object({
      rows: z.array(z.object({ name: z.string().trim().min(1, 'नाव आवश्यक').max(150), designation: optStr(80), isPresent: z.boolean() })).max(500),
    }),
  }),
  async (req, res) => {
    const id = req.valid.params.id;
    const m = await db('sabhas').where({ id, grampanchayat_id: req.gp.id }).first('id');
    if (!m) throw ApiError.notFound('सभा सापडली नाही');
    await db.transaction(async (trx) => {
      await trx('sabha_attendance').where('sabha_id', id).del();
      const rows = req.valid.body.rows.map((r, i) => ({ sabha_id: id, name: r.name, designation: r.designation, is_present: r.isPresent, sort_order: i }));
      if (rows.length) await trx('sabha_attendance').insert(rows);
      await trx('sabhas').where('id', id).update({ present_count: rows.filter((r) => r.is_present).length });
    });
    ok(res, await sabhaDetail(req.gp.id, id), undefined, 'उपस्थिती जतन केली');
  },
);

router.post(
  '/sabhas/:id/resolutions',
  allow(K.sabha, 'create'),
  validate({
    params: idParam,
    body: z.object({
      tharavNo: z.preprocess(blank, z.string().trim().max(20).optional()).transform((v) => v ?? null),
      subject: z.string({ message: 'विषय आवश्यक' }).trim().min(3, 'विषय आवश्यक').max(300),
      description: optStr(5000),
      proposer: optStr(150),
      seconder: optStr(150),
    }),
  }),
  async (req, res) => {
    const id = req.valid.params.id;
    const m = await db('sabhas').where({ id, grampanchayat_id: req.gp.id }).first('id');
    if (!m) throw ApiError.notFound('सभा सापडली नाही');
    const b = req.valid.body;
    const count = await db('sabha_resolutions').where('sabha_id', id).count({ c: '*' }).first();
    await db('sabha_resolutions').insert({ sabha_id: id, tharav_no: b.tharavNo || String(Number(count.c) + 1), subject: b.subject, description: b.description, proposer: b.proposer, seconder: b.seconder });
    created(res, await sabhaDetail(req.gp.id, id), 'ठराव नोंदवला');
  },
);

const decideTharav = (status) => async (req, res) => {
  const t = await db('sabha_resolutions as t').join('sabhas as m', 'm.id', 't.sabha_id').where('t.id', req.valid.params.id).where('m.grampanchayat_id', req.gp.id).first('t.id', 't.sabha_id', 't.status');
  if (!t) throw ApiError.notFound('ठराव सापडला नाही');
  if (t.status !== 'proposed') throw ApiError.conflict('हा ठराव आधीच निकाली काढला आहे');
  await db('sabha_resolutions').where('id', t.id).update({ status, votes_for: req.valid.body.votesFor, votes_against: req.valid.body.votesAgainst, decided_by: req.user.id, decided_at: new Date() });
  ok(res, await sabhaDetail(req.gp.id, t.sabha_id), undefined, status === 'approved' ? 'ठराव मंजूर' : 'ठराव नामंजूर');
};
const votes = z.object({
  votesFor: z.preprocess(blank, z.coerce.number().int().min(0).max(100000).optional()).transform((v) => v ?? null),
  votesAgainst: z.preprocess(blank, z.coerce.number().int().min(0).max(100000).optional()).transform((v) => v ?? null),
});
router.post('/resolutions/:id/approve', allow(K.sabha, 'edit'), validate({ params: idParam, body: votes }), decideTharav('approved'));
router.post('/resolutions/:id/reject', allow(K.sabha, 'edit'), validate({ params: idParam, body: votes }), decideTharav('rejected'));

router.post('/sabhas/:id/complete', allow(K.sabha, 'edit'), validate({ params: idParam, body: z.object({ minutes: optStr(10000) }) }), async (req, res) => {
  const id = req.valid.params.id;
  const n = await db('sabhas').where({ id, grampanchayat_id: req.gp.id }).update({ status: 'completed', minutes: req.valid.body.minutes });
  if (!n) throw ApiError.notFound('सभा सापडली नाही');
  ok(res, await sabhaDetail(req.gp.id, id), undefined, 'सभा पूर्ण झाली');
});

/* ------------------------------------------------------------------ */
/* own profile (old app's EditProfile)                                 */
/* ------------------------------------------------------------------ */
/**
 * GET /me → same user object as /auth/me (`user`). PUT /me updates ONLY the signed-in officer's own
 * display details — never role, mobile (login), username, password or village links. Multipart when a
 * `photo` file is sent, otherwise JSON. Fields left out stay unchanged; '' clears an optional field.
 */
const usersSvc = require('../users/users.service');
const { insertId, numSql, countIf } = require('../../db/dialect');
router.get('/me', async (req, res) => ok(res, await usersSvc.getSessionUser(req.user.id)));

const keep = (schema) => z.preprocess((v) => (v === '' ? null : v), z.union([z.null(), schema]).optional());
const meSchema = z.object({
  fullName: z.preprocess((v) => (typeof v === 'string' ? v.trim() : v), z.string({ message: 'नाव आवश्यक' }).min(2, 'नाव आवश्यक').max(150).optional()),
  fullNameMr: keep(z.string().trim().max(150)),
  firstName: keep(z.string().trim().max(60)),
  middleName: keep(z.string().trim().max(60)),
  email: keep(z.string().trim().toLowerCase().email('ई-मेल चुकीचा आहे').max(150)),
  address: keep(z.string().trim().max(500)),
  pincode: keep(z.string().trim().regex(/^\d{6}$/, 'पिनकोड ६ अंकी असावा')),
});
const ME_COLS = { fullName: 'full_name', fullNameMr: 'full_name_mr', firstName: 'first_name', middleName: 'middle_name', email: 'email', address: 'address', pincode: 'pincode' };

router.put('/me', S.photoUpload.single('photo'), async (req, res) => {
  const dropFile = () => req.file && removeUpload(req.file.filename);
  const parsed = meSchema.safeParse(req.body || {});
  if (!parsed.success) {
    dropFile();
    throw ApiError.validation(parsed.error.issues.map((i) => ({ field: i.path.join('.') || '_', message: i.message })));
  }
  const b = parsed.data;
  const row = {};
  for (const [k, col] of Object.entries(ME_COLS)) if (b[k] !== undefined) row[col] = b[k];
  if (b.email !== undefined) {
    row.email_key = b.email;
    if (b.email) {
      const taken = await db('users').where('email_key', b.email).whereNot('id', req.user.id).whereNull('deleted_at').first('id');
      if (taken) {
        dropFile();
        throw ApiError.validation([{ field: 'email', message: 'हा ई-मेल दुसऱ्या खात्यावर वापरला आहे' }]);
      }
    }
  }
  const me = await db('users').where('id', req.user.id).whereNull('deleted_at').first('id', 'profile_pic');
  if (!me) {
    dropFile();
    throw ApiError.notFound('खाते सापडले नाही');
  }
  if (req.file) row.profile_pic = req.file.filename;
  if (!Object.keys(row).length) throw ApiError.validation([{ field: '_', message: 'बदलण्यासाठी माहिती पाठवा' }]);
  row.updated_by = req.user.id;
  await db('users').where('id', req.user.id).update(row);
  if (req.file && me.profile_pic) removeUpload(me.profile_pic);
  ok(res, await usersSvc.getSessionUser(req.user.id), undefined, 'प्रोफाइल अद्ययावत केले');
});

module.exports = { router };
