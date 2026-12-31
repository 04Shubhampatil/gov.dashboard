const { Router } = require('express');
const { z } = require('zod');
const db = require('../../config/db');
const ApiError = require('../../utils/ApiError');
const { validate } = require('../../middleware/validate');
const { ok, created } = require('../../utils/response');
const { listQuerySchema, idParam, optionalId, runList } = require('../../utils/list');
const { num } = require('../../utils/helpers');
const { allow } = require('./gpAccess');
const { mustExist, periodLabel } = require('./gpMasters');
const { FILE_NAME } = require('./gpRegisters');
const { computeProperty, loadContext } = require('./n8.tax');
const { getProperty, propertyCols, floorCols, UNCERTIFIED } = require('./n8.properties');
const C = require('./constants');
const { insertId, numSql } = require('../../db/dialect');

/**
 * नमुना ८ work on properties that are already registered:
 *   /ferfar         मालमत्ता फेरफार — अर्ज, then मंजूर / नाकारा / स्थगित; approval changes the property itself
 *   /boja           बोजा नोंद / कमी करणे
 *   /property-no    मालमत्ता क्रमांक बदल
 *   /recalc         मिळकत कर आकारणी — compute the tax again for many properties (preview, then apply)
 *   /certify        मालमत्ता माहिती प्रमाणीकरण
 *   /summary        असेसमेंट रजिस्टर गोषवारा and its प्रमाणीकरण
 *   /changes        history (बोजा, क्रमांक, कर) used by the फेरफार / कमी-जादा reports
 *   /diff           नमुना ८-९ मधील फरक
 * A नमुना ९ demand already raised never changes here; the difference shows in /diff.
 */
const router = Router({ mergeParams: true });
const P = C.PERM;

const blank = (v) => (v === '' || v === null ? undefined : v);
const optStr = (max) => z.preprocess(blank, z.string().trim().max(max).optional()).transform((v) => v ?? null);
const optId = z.preprocess(blank, z.coerce.number().int().positive().optional()).transform((v) => v ?? null);
const reqId = (msg) => z.coerce.number({ message: msg }).int().positive(msg);
const isoDate = (msg) => z.string({ message: msg }).regex(/^\d{4}-\d{2}-\d{2}$/, msg);
const optDate = z.preprocess(blank, isoDate('दिनांक योग्य नाही').optional()).transform((v) => v ?? null);
const invalid = (field, message) => ApiError.validation([{ field, message }]);
const paise = (v) => Math.round(Number(v || 0) * 100);
const today = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};
const ids = z.array(z.coerce.number().int().positive()).min(1, 'किमान एक मालमत्ता निवडा').max(2000);

/** Stored property → the body computeProperty() and propertyCols() expect. */
const toBody = (p) => ({ ...p, lightTax: p.totals.lightTax, healthTax: p.totals.healthTax, waterTax: p.totals.waterTax });

/** Live, active property of this village (locked inside a transaction). */
async function lockProperty(trx, gpId, id) {
  const p = await trx('properties').where({ id, grampanchayat_id: gpId }).whereNull('deleted_at').forUpdate().first();
  if (!p) throw ApiError.notFound('मालमत्ता सापडली नाही');
  if (!p.is_active) throw ApiError.conflict('मालमत्ता सक्रिय नाही — आधी ती सक्रिय करा');
  return p;
}
const history = (trx, req, row) => trx('property_changes').insert({ ...row, grampanchayat_id: req.gp.id, created_by: req.user.id, updated_by: req.user.id });

/* ------------------------------------------------------------------ */
/* मालमत्ता फेरफार                                                       */
/* ------------------------------------------------------------------ */
const TRANSFER_TYPES = [
  { value: 'owner', label: 'नवीन धारकाचे नाव लावणे' },
  { value: 'owner_remove', label: 'मालमत्ता धारकाचे नाव कमी करणे' },
  { value: 'occupant', label: 'भोगवटा धारकाचे नाव लावणे' },
  { value: 'occupant_remove', label: 'भोगवटा धारकाचे नाव कमी करणे' },
  { value: 'milkat_type', label: 'मिळकत प्रकार बदल' },
];
const TRANSFER_STATUS = [
  { value: 'pending', label: 'प्रलंबित' },
  { value: 'hold', label: 'स्थगित' },
  { value: 'approved', label: 'मंजूर' },
  { value: 'rejected', label: 'नाकारला' },
];

const PEOPLE = ['old_owner', 'new_owner', 'old_spouse', 'new_spouse', 'old_occupant', 'new_occupant'];
const transferBase = (gpId) => {
  const qb = db('property_transfers as x')
    .join('properties as p', 'p.id', 'x.property_id')
    .join('gp_wards as w', 'w.id', 'p.ward_id')
    .join('gp_persons as po', 'po.id', 'p.owner_id')
    .leftJoin('users as u', 'u.id', 'x.decided_by')
    .leftJoin('m_milkat_types as mo', 'mo.id', 'x.old_milkat_type_id')
    .leftJoin('m_milkat_types as mn', 'mn.id', 'x.new_milkat_type_id')
    .where('x.grampanchayat_id', gpId)
    .whereNull('x.deleted_at');
  for (const k of PEOPLE) qb.leftJoin(`gp_persons as ${k}`, `${k}.id`, `x.${k}_id`);
  return qb;
};
const TRANSFER_SELECT = ['x.*', 'p.property_no', 'w.ward_no', 'w.name as ward_name', 'po.name as owner_now', 'u.full_name as decided_by_name', 'mo.name as old_type', 'mn.name as new_type', ...PEOPLE.map((k) => `${k}.name as ${k}_name`)];

function toTransfer(r) {
  const list = [];
  const add = (label, from, to) => { if ((from || '') !== (to || '')) list.push({ label, from: from || '—', to: to || '—' }); };
  if (r.type.startsWith('owner')) {
    add('मालमत्ता धारक', r.old_owner_name || r.owner_now, r.new_owner_name);
    if (r.old_spouse_name || r.new_spouse_name) add('पत्नी / वारस', r.old_spouse_name, r.new_spouse_name);
  }
  if (r.new_occupant_name || r.type.startsWith('occupant')) add('भोगवटादार', r.old_occupant_name, r.new_occupant_name || (r.type === 'occupant_remove' ? 'मालमत्ता धारक (खुद्द)' : ''));
  if (r.type === 'milkat_type') add('मिळकत प्रकार', r.old_type, r.new_type);
  return {
    id: r.id, propertyId: r.property_id, propertyNo: r.property_no, ward: `${r.ward_no} · ${r.ward_name}`, owner: r.owner_now,
    type: r.type, typeLabel: C.labelOf(TRANSFER_TYPES, r.type), applicantName: r.applicant_name, applicantMobile: r.applicant_mobile, applicationDate: r.application_date, reason: r.reason, docFile: r.doc_file,
    newOwnerId: r.new_owner_id, newSpouseId: r.new_spouse_id, newOccupantId: r.new_occupant_id, newMilkatTypeId: r.new_milkat_type_id,
    changes: list, oldTax: num(r.old_tax), newTax: num(r.new_tax),
    status: r.status, statusLabel: C.labelOf(TRANSFER_STATUS, r.status), resolutionNo: r.resolution_no, resolutionDate: r.resolution_date, comment: r.comment, decidedBy: r.decided_by_name, decidedAt: r.decided_at, createdAt: r.created_at,
  };
}
async function getTransfer(gpId, id) {
  const r = await transferBase(gpId).where('x.id', id).first(TRANSFER_SELECT);
  if (!r) throw ApiError.notFound('फेरफार अर्ज सापडला नाही');
  return toTransfer(r);
}

router.get(
  '/ferfar',
  allow([...P.n8Transfer, ...P.n8TransferReport], 'list'),
  validate({ query: listQuerySchema.extend({ state: z.enum(['open', 'all', ...C.values(TRANSFER_STATUS)]).optional().default('all'), type: z.preprocess(blank, z.enum(C.values(TRANSFER_TYPES)).optional()), from: optDate, to: optDate }) }),
  async (req, res) => {
    const q = req.valid.query;
    const { data, meta } = await runList(
      {
        base: () => transferBase(req.gp.id), select: TRANSFER_SELECT, searchColumns: ['p.property_no', 'x.applicant_name', 'po.name', 'x.resolution_no'],
        sortMap: { id: 'x.id', applicationDate: 'x.application_date' }, defaultSort: 'x.id', statusColumn: 'x.is_active',
        applyFilters: (qb) => {
          if (q.state === 'open') qb.whereIn('x.status', ['pending', 'hold']);
          else if (q.state !== 'all') qb.where('x.status', q.state);
          if (q.type) qb.where('x.type', q.type);
          if (q.from) qb.where('x.resolution_date', '>=', q.from);
          if (q.to) qb.where('x.resolution_date', '<=', q.to);
        },
        map: toTransfer,
      },
      q,
    );
    ok(res, data, meta);
  },
);
router.get('/ferfar/:id', allow([...P.n8Transfer, ...P.n8TransferReport], 'view'), validate({ params: idParam }), async (req, res) => ok(res, await getTransfer(req.gp.id, req.valid.params.id)));

const transferSchema = z.object({
  propertyId: reqId('मालमत्ता निवडा'),
  type: z.enum(C.values(TRANSFER_TYPES), { message: 'फेरफार प्रकार निवडा' }),
  newOwnerId: optId, newSpouseId: optId, newOccupantId: optId, newMilkatTypeId: optId,
  applicantName: z.string({ message: 'अर्जदाराचे नाव आवश्यक' }).trim().min(1, 'अर्जदाराचे नाव आवश्यक').max(150),
  applicantMobile: z.preprocess(blank, z.string().trim().regex(/^[6-9]\d{9}$/, 'मोबाईल क्रमांक १० अंकी (6-9 ने सुरू)').optional()).transform((v) => v ?? null),
  applicationDate: isoDate('अर्ज दिनांक निवडा'),
  reason: optStr(500),
  docFile: z.preprocess(blank, z.string().regex(FILE_NAME, 'फाईल पुन्हा निवडा').optional()).transform((v) => v ?? null),
});

/** नवीन फेरफार अर्ज: nothing on the property changes until it is approved. */
router.post('/ferfar', allow(P.n8Transfer, 'create'), validate({ body: transferSchema }), async (req, res) => {
  const b = req.valid.body;
  const gpId = req.gp.id;
  if (b.applicationDate > today()) throw invalid('applicationDate', 'अर्ज दिनांक पुढचा नको');
  await mustExist('gp_persons', gpId, b.newOwnerId, 'newOwnerId', 'व्यक्ती अस्तित्वात नाही');
  await mustExist('gp_persons', gpId, b.newSpouseId, 'newSpouseId', 'व्यक्ती अस्तित्वात नाही');
  await mustExist('gp_persons', gpId, b.newOccupantId, 'newOccupantId', 'व्यक्ती अस्तित्वात नाही');
  await mustExist('m_milkat_types', null, b.newMilkatTypeId, 'newMilkatTypeId', 'मिळकत प्रकार अस्तित्वात नाही');
  const newId = await db.transaction(async (trx) => {
    const p = await lockProperty(trx, gpId, b.propertyId);
    if (await trx('property_transfers').where({ property_id: p.id }).whereIn('status', ['pending', 'hold']).whereNull('deleted_at').first('id')) throw invalid('propertyId', 'या मालमत्तेचा एक फेरफार अर्ज आधीच प्रलंबित आहे');
    const row = { new_owner_id: null, new_spouse_id: null, new_occupant_id: null, new_milkat_type_id: null };
    if (b.type.startsWith('owner')) {
      if (!b.newOwnerId) throw invalid('newOwnerId', b.type === 'owner' ? 'नवीन धारकाचे नाव निवडा' : 'नाव कमी केल्यानंतर राहणारा धारक निवडा');
      if (b.newOwnerId === p.owner_id) throw invalid('newOwnerId', 'ही व्यक्ती आधीच मालमत्ता धारक आहे');
      if (b.newSpouseId === b.newOwnerId) throw invalid('newSpouseId', 'धारक व वारस वेगळे हवेत');
      Object.assign(row, { new_owner_id: b.newOwnerId, new_spouse_id: b.newSpouseId, new_occupant_id: b.newOccupantId });
    } else if (b.type === 'occupant') {
      if (!b.newOccupantId) throw invalid('newOccupantId', 'नवीन भोगवटादार निवडा');
      if (b.newOccupantId === p.occupant_id) throw invalid('newOccupantId', 'ही व्यक्ती आधीच भोगवटादार आहे');
      row.new_occupant_id = b.newOccupantId;
    } else if (b.type === 'occupant_remove') {
      if (p.occupant_id === p.owner_id) throw invalid('type', 'या मालमत्तेचा वेगळा भोगवटादार नाही');
    } else {
      if (!b.newMilkatTypeId) throw invalid('newMilkatTypeId', 'नवीन मिळकत प्रकार निवडा');
      const t = await trx('m_milkat_types').where('id', b.newMilkatTypeId).first('is_open_land');
      if (t.is_open_land) throw invalid('newMilkatTypeId', 'बांधकामासाठी खुली जागा हा प्रकार निवडता येत नाही');
      row.new_milkat_type_id = b.newMilkatTypeId;
    }
    return insertId(trx('property_transfers').insert({
      ...row, grampanchayat_id: gpId, property_id: p.id, type: b.type, applicant_name: b.applicantName, applicant_mobile: b.applicantMobile, application_date: b.applicationDate, reason: b.reason, doc_file: b.docFile,
      created_by: req.user.id, updated_by: req.user.id,
    }));
  });
  created(res, await getTransfer(gpId, newId), 'फेरफार अर्ज नोंदवला');
});

const decideSchema = z.object({
  status: z.enum(['approved', 'rejected', 'hold'], { message: 'निर्णय निवडा' }),
  resolutionNo: optStr(60), resolutionDate: optDate, comment: optStr(500),
});

/** मंजूर / नाकारा / स्थगित. Approval changes the property and keeps the old values on the application. */
router.post('/ferfar/:id/decision', allow(P.n8TransferDecide, 'edit'), validate({ params: idParam, body: decideSchema }), async (req, res) => {
  const b = req.valid.body;
  const gpId = req.gp.id;
  if (b.status === 'approved') {
    if (!b.resolutionNo) throw invalid('resolutionNo', 'ठराव क्रमांक लिहा');
    if (!b.resolutionDate) throw invalid('resolutionDate', 'ठराव दिनांक निवडा');
    if (b.resolutionDate > today()) throw invalid('resolutionDate', 'ठराव दिनांक पुढचा नको');
  } else if (!b.comment) throw invalid('comment', 'कारण लिहा');

  await db.transaction(async (trx) => {
    const t = await trx('property_transfers').where({ id: req.valid.params.id, grampanchayat_id: gpId }).whereNull('deleted_at').forUpdate().first();
    if (!t) throw ApiError.notFound('फेरफार अर्ज सापडला नाही');
    if (!['pending', 'hold'].includes(t.status)) throw ApiError.conflict('या अर्जावर निर्णय झालेला आहे');
    const row = { status: b.status, resolution_no: b.resolutionNo, resolution_date: b.resolutionDate, comment: b.comment, decided_by: req.user.id, decided_at: new Date(), updated_by: req.user.id };
    if (b.status === 'approved') {
      if (b.resolutionDate < String(t.application_date).slice(0, 10)) throw invalid('resolutionDate', 'ठराव अर्ज दिनांकानंतरचा हवा');
      const p = await lockProperty(trx, gpId, t.property_id);
      Object.assign(row, { old_owner_id: p.owner_id, old_spouse_id: p.spouse_id, old_occupant_id: p.occupant_id, old_tax: p.total_tax, new_tax: p.total_tax });
      const set = { ...UNCERTIFIED, updated_by: req.user.id };
      if (t.type.startsWith('owner')) {
        // an owner living in the property is also its भोगवटादार / नळ धारक, so those follow the new owner
        const self = p.occupant_id === p.owner_id;
        Object.assign(set, { owner_id: t.new_owner_id, spouse_id: t.new_spouse_id, occupant_id: t.new_occupant_id || (self ? t.new_owner_id : p.occupant_id) });
        if (p.nal_holder_id === p.owner_id) set.nal_holder_id = t.new_owner_id;
      } else if (t.type === 'occupant') set.occupant_id = t.new_occupant_id;
      else if (t.type === 'occupant_remove') set.occupant_id = p.owner_id;
      else {
        const body = toBody(await getProperty(gpId, p.id));
        body.milkatTypeId = t.new_milkat_type_id;
        const built = body.floors.filter((f) => f.floor !== 'open');
        if (!built.length) throw ApiError.conflict('या मालमत्तेत बांधकाम नाही; मिळकत प्रकार बदलता येणार नाही');
        built.forEach((f) => { f.milkatTypeId = t.new_milkat_type_id; });
        const calc = await computeProperty(req.gp, body);
        if (calc.warnings.length) throw ApiError.conflict(`कर आकारणी करता येत नाही: ${calc.warnings.join('; ')}`);
        const { property_key: _k, ...cols } = propertyCols(body, calc);
        Object.assign(set, cols);
        row.old_milkat_type_id = p.milkat_type_id || (await trx('property_floors').where('property_id', p.id).whereNot('floor', 'open').orderBy('sort_order').first('milkat_type_id')).milkat_type_id;
        row.new_tax = calc.totals.totalTax;
        await trx('property_floors').where('property_id', p.id).del();
        await trx('property_floors').insert(floorCols(p.id, calc));
      }
      if (set.occupant_id && set.occupant_id !== p.occupant_id) row.new_occupant_id = set.occupant_id;
      await trx('properties').where('id', p.id).update(set);
    }
    await trx('property_transfers').where('id', t.id).update(row);
  });
  ok(res, await getTransfer(gpId, req.valid.params.id), undefined, { approved: 'फेरफार मंजूर केला; मालमत्ता अद्ययावत झाली', rejected: 'अर्ज नाकारला', hold: 'अर्ज स्थगित ठेवला' }[b.status]);
});

router.delete('/ferfar/:id', allow(P.n8Transfer, 'delete'), validate({ params: idParam }), async (req, res) => {
  const t = await getTransfer(req.gp.id, req.valid.params.id);
  if (t.status === 'approved') throw ApiError.conflict('मंजूर झालेला फेरफार हटवता येत नाही; गरज असल्यास नवीन अर्ज करा');
  await db('property_transfers').where('id', t.id).update({ deleted_at: new Date(), updated_by: req.user.id });
  ok(res, {}, undefined, 'Deleted');
});

/* ------------------------------------------------------------------ */
/* property list for बोजा / क्रमांक बदल / प्रमाणीकरण                          */
/* ------------------------------------------------------------------ */
const stateBase = (gpId) =>
  db('properties as x').join('gp_wards as w', 'w.id', 'x.ward_id').join('gp_persons as o', 'o.id', 'x.owner_id').join('gp_persons as oc', 'oc.id', 'x.occupant_id').leftJoin('users as u', 'u.id', 'x.certified_by')
    .where('x.grampanchayat_id', gpId).whereNull('x.deleted_at').where('x.is_active', 1);
const toState = (r) => ({
  id: r.id, propertyNo: r.property_no, ward: `${r.ward_no} · ${r.ward_name}`, owner: r.owner, occupant: r.occupant, totalAreaSqft: num(r.total_area_sqft), totalTax: num(r.total_tax),
  remarks: r.remarks, boja: r.boja, certifiedAt: r.certified_at, certifiedBy: r.certified_by_name, updatedAt: r.updated_at, isActive: true,
});

router.get(
  '/property-state',
  allow([...P.n8Boja, ...P.n8NumberChange, ...P.n8Certify], 'list'),
  validate({ query: listQuerySchema.extend({ wardId: optionalId, boja: z.enum(['yes', 'no']).optional(), certified: z.enum(['yes', 'no']).optional() }) }),
  async (req, res) => {
    const q = req.valid.query;
    const { data, meta } = await runList(
      {
        base: () => stateBase(req.gp.id), select: ['x.*', 'w.ward_no', 'w.name as ward_name', 'o.name as owner', 'oc.name as occupant', 'u.full_name as certified_by_name'], searchColumns: ['x.property_no', 'o.name', 'oc.name'],
        sortMap: { id: 'x.id', propertyNo: db.raw(numSql(db, 'x.property_no')), owner: 'o.name', totalTax: 'x.total_tax' }, defaultSort: 'x.id', statusColumn: 'x.is_active', map: toState,
        applyFilters: (qb) => {
          if (q.wardId) qb.where('x.ward_id', q.wardId);
          if (q.boja === 'yes') qb.whereNotNull('x.boja');
          if (q.boja === 'no') qb.whereNull('x.boja');
          if (q.certified === 'yes') qb.whereNotNull('x.certified_at');
          if (q.certified === 'no') qb.whereNull('x.certified_at');
        },
      },
      q,
    );
    const certified = Number((await stateBase(req.gp.id).whereNotNull('x.certified_at').count({ c: '*' }).first()).c);
    ok(res, data, { ...meta, certified });
  },
);

/** Active properties for dropdowns, for every role whose forms point at a property. */
router.get('/property-options', allow([...P.register, ...P.works, ...P.registers, ...P.waterMeter, ...P.n8Transfer, ...P.n8Info, 'legacy-32', ...P.sabha], 'list'), async (req, res) => {
  const rows = await stateBase(req.gp.id).orderByRaw(`${numSql(db, 'x.property_no')}, x.property_no`).limit(20000).select('x.id', 'x.property_no', 'o.name as owner');
  ok(res, rows.map((r) => ({ id: r.id, label: `${r.property_no} · ${r.owner}` })));
});

/** बोजा नोंद करणे / कमी करणे (empty text removes it). */
router.put('/boja/:id', allow(P.n8Boja, 'edit'), validate({ params: idParam, body: z.object({ boja: optStr(500), note: optStr(255) }) }), async (req, res) => {
  const { boja, note } = req.valid.body;
  await db.transaction(async (trx) => {
    const p = await lockProperty(trx, req.gp.id, req.valid.params.id);
    if ((p.boja || null) === boja) throw invalid('boja', boja ? 'बोजा आधी हाच आहे' : 'या मालमत्तेवर बोजा नाही');
    await trx('properties').where('id', p.id).update({ boja, ...UNCERTIFIED, updated_by: req.user.id });
    await history(trx, req, { property_id: p.id, kind: 'boja', old_value: p.boja, new_value: boja, note });
  });
  ok(res, {}, undefined, boja ? 'बोजा नोंदवला' : 'बोजा कमी केला');
});

/** मालमत्ता अ.क्र. बदला. */
router.put(
  '/property-no/:id',
  allow(P.n8NumberChange, 'edit'),
  validate({ params: idParam, body: z.object({ propertyNo: z.string({ message: 'नवीन क्रमांक आवश्यक' }).trim().min(1, 'नवीन क्रमांक आवश्यक').max(30).regex(/^[0-9A-Za-z/\-.]+$/, 'फक्त अंक, इंग्रजी अक्षरे, / - .'), note: optStr(255) }) }),
  async (req, res) => {
    const { propertyNo, note } = req.valid.body;
    await db.transaction(async (trx) => {
      const p = await lockProperty(trx, req.gp.id, req.valid.params.id);
      if (p.property_no === propertyNo) throw invalid('propertyNo', 'क्रमांक आधी हाच आहे');
      const key = `${req.gp.id}:${propertyNo}`;
      if (await trx('properties').where('property_key', key).first('id')) throw ApiError.conflict('Exists', [{ field: 'propertyNo', message: 'हा मालमत्ता क्रमांक आधीच वापरात आहे' }]);
      await trx('properties').where('id', p.id).update({ property_no: propertyNo, property_key: key, ...UNCERTIFIED, updated_by: req.user.id });
      await history(trx, req, { property_id: p.id, kind: 'number', old_value: p.property_no, new_value: propertyNo, note });
    });
    ok(res, {}, undefined, 'मालमत्ता क्रमांक बदलला');
  },
);

/** मालमत्ता माहिती प्रमाणीकरण; any later change of the property removes it. */
router.post('/certify', allow(P.n8Certify, 'edit'), validate({ body: z.object({ ids, certified: z.boolean() }) }), async (req, res) => {
  const b = req.valid.body;
  const n = await db('properties').where({ grampanchayat_id: req.gp.id, is_active: 1 }).whereNull('deleted_at').whereIn('id', b.ids).update(b.certified ? { certified_at: new Date(), certified_by: req.user.id } : UNCERTIFIED);
  ok(res, { count: n }, undefined, b.certified ? `${n} मालमत्ता प्रमाणित केल्या` : `${n} मालमत्तांचे प्रमाणीकरण काढले`);
});

const KINDS = ['boja', 'number', 'tax'];
router.get(
  '/changes',
  allow([...P.n8Boja, ...P.n8NumberChange, ...P.n8Recalc, ...P.n8TransferReport], 'list'),
  validate({ query: listQuerySchema.extend({ kind: z.enum(KINDS).optional(), propertyId: optionalId, from: optDate, to: optDate }) }),
  async (req, res) => {
    const q = req.valid.query;
    const { data, meta } = await runList(
      {
        base: () => db('property_changes as x').join('properties as p', 'p.id', 'x.property_id').join('gp_persons as o', 'o.id', 'p.owner_id').join('gp_wards as w', 'w.id', 'p.ward_id').leftJoin('users as u', 'u.id', 'x.created_by').where('x.grampanchayat_id', req.gp.id).whereNull('x.deleted_at'),
        select: ['x.*', 'p.property_no', 'o.name as owner', 'w.ward_no', 'w.name as ward_name', 'u.full_name as by_name'], searchColumns: ['p.property_no', 'o.name', 'x.old_value', 'x.new_value'], sortMap: { id: 'x.id', createdAt: 'x.created_at' }, defaultSort: 'x.id', statusColumn: 'x.is_active',
        applyFilters: (qb) => {
          if (q.kind) qb.where('x.kind', q.kind);
          if (q.propertyId) qb.where('x.property_id', q.propertyId);
          if (q.from) qb.where('x.created_at', '>=', `${q.from} 00:00:00`);
          if (q.to) qb.where('x.created_at', '<=', `${q.to} 23:59:59`);
        },
        map: (r) => ({ id: r.id, kind: r.kind, propertyId: r.property_id, propertyNo: r.property_no, owner: r.owner, ward: `${r.ward_no} · ${r.ward_name}`, oldValue: r.old_value, newValue: r.new_value, oldTax: num(r.old_tax), newTax: num(r.new_tax), diff: r.new_tax === null ? null : (paise(r.new_tax) - paise(r.old_tax)) / 100, note: r.note, by: r.by_name, createdAt: r.created_at }),
      },
      q,
    );
    ok(res, data, meta);
  },
);

/* ------------------------------------------------------------------ */
/* मिळकत कर आकारणी (पुन्हा)                                              */
/* ------------------------------------------------------------------ */
const recalcShape = { targetPeriodId: optId, formula: z.preprocess(blank, z.coerce.number().int().min(1).max(2).optional()).transform((v) => v ?? null), latestRr: z.boolean().default(false) };

/** Latest active ready-reckoner rate for the same भाग and जमीन प्रकार as each older one: { oldId: newId }. */
async function latestRrRates(gpId) {
  const rows = await db('gp_rr_rates as x').join('financial_years as f', 'f.id', 'x.financial_year_id').where({ 'x.grampanchayat_id': gpId }).whereNull('x.deleted_at').orderBy('f.start_date').select('x.id', 'x.part_type_id', 'x.label', 'x.land_type', 'x.is_active');
  const key = (r) => `${r.part_type_id ?? r.label}|${r.land_type}`;
  const last = {};
  for (const r of rows) if (r.is_active) last[key(r)] = r.id;
  return Object.fromEntries(rows.map((r) => [r.id, last[key(r)] || r.id]));
}

/** Properties with their tax computed again from today's masters. Nothing is saved. */
async function recompute(gp, propertyRows, opt) {
  const rr = opt.latestRr ? await latestRrRates(gp.id) : {};
  const floors = propertyRows.length ? await db('property_floors').whereIn('property_id', propertyRows.map((p) => p.id)).orderBy('sort_order') : [];
  const contexts = {};
  const out = [];
  for (const p of propertyRows) {
    const periodId = opt.targetPeriodId || p.period_id;
    contexts[periodId] ||= await loadContext(gp, periodId);
    const rrOf = (id) => (id ? rr[id] || id : null);
    const body = {
      periodId, formula: opt.formula || p.formula, rrRateId: rrOf(p.rr_rate_id), usageId: p.usage_id, exemptionId: p.exemption_id,
      applyWater: Boolean(p.apply_water), applyLight: Boolean(p.apply_light), applyHealth: Boolean(p.apply_health), waterType: p.water_type, nalCount: p.nal_count, nalSize: p.nal_size,
      manualLight: Boolean(p.manual_light), manualHealth: Boolean(p.manual_health), manualWater: Boolean(p.manual_water), lightTax: num(p.light_tax), healthTax: num(p.health_tax), waterTax: num(p.water_tax),
      floors: floors.filter((f) => f.property_id === p.id).map((f) => ({ floor: f.floor, milkatTypeId: f.milkat_type_id, usageId: f.usage_id, rrRateId: rrOf(f.rr_rate_id), unit: f.unit, length: num(f.length), width: num(f.width), constructionYear: f.construction_year, age: f.age })),
    };
    const calc = await computeProperty(gp, body, contexts[periodId]);
    out.push({ p, body, calc, changed: paise(calc.totals.totalTax) !== paise(p.total_tax) || paise(calc.totals.valuation) !== paise(p.valuation) || periodId !== p.period_id || body.formula !== p.formula || body.rrRateId !== p.rr_rate_id });
  }
  return out;
}
const taxRows = (gpId) => stateBase(gpId).orderBy('w.ward_no').orderByRaw(`${numSql(db, 'x.property_no')}, x.property_no`).select('x.*', 'w.ward_no', 'w.name as ward_name', 'o.name as owner');

router.post('/recalc/preview', allow(P.n8Recalc, 'list'), validate({ body: z.object({ ...recalcShape, wardId: optId, roadId: optId, periodId: optId }) }), async (req, res) => {
  const b = req.valid.body;
  await mustExist('gp_periods', req.gp.id, b.targetPeriodId, 'targetPeriodId', 'कालावधी अस्तित्वात नाही');
  const props = await taxRows(req.gp.id).modify((qb) => {
    if (b.wardId) qb.where('x.ward_id', b.wardId);
    if (b.roadId) qb.where('x.road_id', b.roadId);
    if (b.periodId) qb.where('x.period_id', b.periodId);
  });
  const rows = (await recompute(req.gp, props, b)).map(({ p, calc, changed }) => ({
    id: p.id, propertyNo: p.property_no, ward: `${p.ward_no} · ${p.ward_name}`, owner: p.owner, oldValuation: num(p.valuation), newValuation: calc.totals.valuation,
    oldTax: num(p.total_tax), newTax: calc.totals.totalTax, diff: (paise(calc.totals.totalTax) - paise(p.total_tax)) / 100, changed, warnings: calc.warnings,
  }));
  ok(res, { rows, totals: { oldTax: rows.reduce((s, r) => s + paise(r.oldTax), 0) / 100, newTax: rows.reduce((s, r) => s + paise(r.newTax), 0) / 100, changed: rows.filter((r) => r.changed).length, blocked: rows.filter((r) => r.warnings.length).length } });
});

/** Saves the new assessment of the chosen properties; ones with a missing rate are left as they are. */
router.post('/recalc/apply', allow(P.n8Recalc, 'edit'), validate({ body: z.object({ ...recalcShape, ids, note: optStr(255) }) }), async (req, res) => {
  const b = req.valid.body;
  await mustExist('gp_periods', req.gp.id, b.targetPeriodId, 'targetPeriodId', 'कालावधी अस्तित्वात नाही');
  const done = await recompute(req.gp, await taxRows(req.gp.id).whereIn('x.id', b.ids), b);
  const periods = Object.fromEntries((await db('gp_periods').where('grampanchayat_id', req.gp.id).select('id', 'from_date', 'to_date')).map((p) => [p.id, periodLabel(p)]));
  const rows = done.filter((r) => r.changed && !r.calc.warnings.length);
  await db.transaction(async (trx) => {
    for (const { p, body, calc } of rows) {
      const t = calc.totals;
      const was = await lockProperty(trx, req.gp.id, p.id);
      if (String(was.updated_at) !== String(p.updated_at)) throw ApiError.conflict(`मालमत्ता ${p.property_no} नुकतीच बदलली आहे — पुन्हा तपासा`);
      await trx('properties').where('id', p.id).update({
        period_id: body.periodId, formula: body.formula, rr_rate_id: body.rrRateId, total_area_sqft: t.totalAreaSqft, valuation: t.valuation, building_tax: t.buildingTax, open_land_tax: t.openLandTax,
        light_tax: t.lightTax, health_tax: t.healthTax, water_tax: t.waterTax, exemption_amount: t.exemptionAmount, total_tax: t.totalTax, ...UNCERTIFIED, updated_by: req.user.id,
      });
      await trx('property_floors').where('property_id', p.id).del();
      await trx('property_floors').insert(floorCols(p.id, calc));
      const text = (periodId, formula, valuation) => `कालावधी ${periods[periodId]}, सूत्र ${formula}, मूल्य ₹${valuation}`;
      await history(trx, req, { property_id: p.id, kind: 'tax', old_value: text(p.period_id, p.formula, num(p.valuation)), new_value: text(body.periodId, body.formula, t.valuation), old_tax: p.total_tax, new_tax: t.totalTax, note: b.note });
    }
  });
  ok(res, { updated: rows.length, skipped: b.ids.length - rows.length }, undefined, `${rows.length} मालमत्तांची नवीन आकारणी साठवली`);
});

/* ------------------------------------------------------------------ */
/* गोषवारा व प्रमाणीकरण                                                    */
/* ------------------------------------------------------------------ */
const SUMS = { buildingTax: 'building_tax', openLandTax: 'open_land_tax', lightTax: 'light_tax', healthTax: 'health_tax', waterTax: 'water_tax', exemption: 'exemption_amount', totalTax: 'total_tax', areaSqft: 'total_area_sqft', valuation: 'valuation' };

async function summaryOf(gpId, periodId) {
  const rows = await db('properties as x').join('gp_wards as w', 'w.id', 'x.ward_id').where({ 'x.grampanchayat_id': gpId, 'x.period_id': periodId, 'x.is_active': 1 }).whereNull('x.deleted_at')
    .groupBy('w.id', 'w.ward_no', 'w.name').orderBy('w.ward_no')
    .select('w.id', 'w.ward_no', 'w.name', db.raw('count(*) as properties'), db.raw('count(x.certified_at) as certified'), ...Object.entries(SUMS).map(([k, c]) => db.raw('sum(??) as ??', [`x.${c}`, k])));
  const wards = rows.map((r) => ({ wardId: r.id, ward: `${r.ward_no} · ${r.name}`, properties: Number(r.properties), certified: Number(r.certified), ...Object.fromEntries(Object.keys(SUMS).map((k) => [k, num(r[k]) || 0])) }));
  const totals = Object.fromEntries(['properties', 'certified', ...Object.keys(SUMS)].map((k) => [k, wards.reduce((s, w) => s + paise(w[k]), 0) / 100]));
  return { wards, totals };
}

router.get('/summary', allow(P.n8Summary, 'list'), validate({ query: z.object({ periodId: reqId('कालावधी निवडा') }) }), async (req, res) => {
  const { periodId } = req.valid.query;
  await mustExist('gp_periods', req.gp.id, periodId, 'periodId', 'कालावधी अस्तित्वात नाही');
  const now = await summaryOf(req.gp.id, periodId);
  const saved = await db('n8_summaries as x').leftJoin('users as u', 'u.id', 'x.created_by').where({ 'x.grampanchayat_id': req.gp.id, 'x.period_id': periodId }).whereNull('x.deleted_at').orderBy('x.id', 'desc').select('x.*', 'u.full_name as by_name');
  ok(res, {
    gp: req.gp, period: periodLabel(await db('gp_periods').where('id', periodId).first('from_date', 'to_date')), ...now,
    certificates: saved.map((r) => ({ id: r.id, resolutionNo: r.resolution_no, certifiedDate: r.certified_date, remarks: r.remarks, properties: r.properties, totalTax: num(r.total_tax), by: r.by_name, matches: r.properties === now.totals.properties && paise(r.total_tax) === paise(now.totals.totalTax) })),
  });
});

router.post('/summary', allow(P.n8Summary, 'create'), validate({ body: z.object({ periodId: reqId('कालावधी निवडा'), resolutionNo: z.string({ message: 'ठराव क्रमांक आवश्यक' }).trim().min(1, 'ठराव क्रमांक आवश्यक').max(60), certifiedDate: isoDate('प्रमाणीकरण दिनांक निवडा'), remarks: optStr(255) }) }), async (req, res) => {
  const b = req.valid.body;
  if (b.certifiedDate > today()) throw invalid('certifiedDate', 'दिनांक पुढचा नको');
  await mustExist('gp_periods', req.gp.id, b.periodId, 'periodId', 'कालावधी अस्तित्वात नाही');
  const s = await summaryOf(req.gp.id, b.periodId);
  if (!s.totals.properties) throw invalid('periodId', 'या कालावधीत एकही मालमत्ता नाही');
  await db('n8_summaries').insert({ grampanchayat_id: req.gp.id, period_id: b.periodId, resolution_no: b.resolutionNo, certified_date: b.certifiedDate, remarks: b.remarks, properties: s.totals.properties, total_tax: s.totals.totalTax, totals: JSON.stringify(s), created_by: req.user.id, updated_by: req.user.id });
  created(res, {}, 'गोषवारा प्रमाणित केला');
});

router.delete('/summary/:id', allow(P.n8Summary, 'delete'), validate({ params: idParam }), async (req, res) => {
  const n = await db('n8_summaries').where({ id: req.valid.params.id, grampanchayat_id: req.gp.id }).whereNull('deleted_at').update({ deleted_at: new Date(), updated_by: req.user.id });
  if (!n) throw ApiError.notFound('नोंद सापडली नाही');
  ok(res, {}, undefined, 'Deleted');
});

/* ------------------------------------------------------------------ */
/* नमुना ८-९ मधील फरक                                                    */
/* ------------------------------------------------------------------ */
/** Paise by which the heads, each rounded on its own, may miss the property's rounded total. */
const ROUNDING = 5;
router.get('/diff', allow(P.n8Diff, 'list'), validate({ query: z.object({ financialYearId: reqId('आर्थिक वर्ष निवडा') }) }), async (req, res) => {
  const gpId = req.gp.id;
  const cols = ['x.id', 'x.property_no', 'x.is_active', 'x.deleted_at', 'x.total_tax', 'o.name as owner', 'w.ward_no', 'w.name as ward_name'];
  const joined = (qb) => qb.join('gp_persons as o', 'o.id', 'x.owner_id').join('gp_wards as w', 'w.id', 'x.ward_id').select(cols);
  const [props, demands] = await Promise.all([
    joined(db('properties as x').where({ 'x.grampanchayat_id': gpId, 'x.is_active': 1 }).whereNull('x.deleted_at')),
    joined(db('n9_demands as d').join('properties as x', 'x.id', 'd.property_id').where({ 'd.grampanchayat_id': gpId, 'd.financial_year_id': req.valid.query.financialYearId })).select(...C.HEADS.map((h) => `d.${h.key}_current`)),
  ]);
  const byId = new Map(props.map((p) => [p.id, { p, n8: paise(p.total_tax), n9: null }]));
  for (const d of demands) {
    const row = byId.get(d.id) || { p: d, n8: null };
    row.n9 = C.HEADS.reduce((s, h) => s + paise(d[`${h.key}_current`]), 0);
    byId.set(d.id, row);
  }
  const rows = [...byId.values()].map(({ p, n8, n9 }) => ({
    id: p.id, propertyNo: p.property_no, ward: `${p.ward_no} · ${p.ward_name}`, owner: p.owner, n8: n8 === null ? null : n8 / 100, n9: n9 === null ? null : n9 / 100, diff: ((n8 || 0) - (n9 || 0)) / 100,
    reason: n8 === null ? 'मालमत्ता नमुना ८ मध्ये सक्रिय नाही' : n9 === null ? 'नमुना ९ मागणी तयार नाही' : Math.abs(n8 - n9) > ROUNDING ? 'रक्कम वेगळी' : null,
  })).sort((a, b) => a.propertyNo.localeCompare(b.propertyNo, 'en', { numeric: true }));
  const bad = rows.filter((r) => r.reason);
  const sum = (k, l = rows) => l.reduce((s, r) => s + paise(r[k]), 0) / 100;
  ok(res, { gp: req.gp, rows, totals: { n8Count: props.length, n8Amount: sum('n8'), n9Count: demands.length, n9Amount: sum('n9'), diffCount: bad.length, diffAmount: sum('diff') } });
});

module.exports = router;
