const { z } = require('zod');
const db = require('../../config/db');
const ApiError = require('../../utils/ApiError');
const { CERT_TYPES, OFFICE_CERT_TYPES, GRIEVANCE_TYPES, labelOf, photosFor, num } = require('./shared');
const { insertId, likeOp } = require('../../db/dialect');

/** Certificate requests and grievances — read/write helpers shared by the staff and citizen APIs. */

const blank = (v) => (v === '' || v === null ? undefined : v);
const optStr = (max) => z.preprocess(blank, z.string().trim().max(max).optional()).transform((v) => v ?? null);

const certSchema = z.object({
  type: z.enum(CERT_TYPES.map((c) => c.value), { message: 'दाखला प्रकार निवडा' }),
  propertyId: z.preprocess(blank, z.coerce.number().int().positive().optional()).transform((v) => v ?? null),
  financialYearId: z.preprocess(blank, z.coerce.number().int().positive().optional()).transform((v) => v ?? null),
  registrationNo: optStr(30),
  registrationYear: optStr(10),
  applicantNameEn: z.string({ message: 'अर्जदाराचे नाव आवश्यक' }).trim().min(2, 'अर्जदाराचे नाव आवश्यक').max(150),
  applicantNameMr: optStr(150),
  fatherName: optStr(150),
  mobile: z.preprocess(blank, z.string().trim().regex(/^[6-9]\d{9}$/, 'मोबाइल नंबर १० अंकी असावा').optional()).transform((v) => v ?? null),
  email: z.preprocess(blank, z.string().trim().email('ई-मेल चुकीचा आहे').max(150).optional()).transform((v) => v ?? null),
  aadhaar: z.preprocess(blank, z.string().trim().regex(/^\d{12}$/, 'आधार क्रमांक १२ अंकी असावा').optional()).transform((v) => v ?? null),
  details: z.record(z.string(), z.union([z.string().max(300), z.number(), z.boolean(), z.null()])).optional().default({}),
});

/** Same form for the office, with the extra types it may give out. */
const ALL_CERT_TYPES = [...CERT_TYPES, ...OFFICE_CERT_TYPES];
const officeCertSchema = certSchema.extend({ type: z.enum(ALL_CERT_TYPES.map((c) => c.value), { message: 'दाखला प्रकार निवडा' }) });

const grievanceSchema = z.object({
  nameEn: z.string({ message: 'नाव आवश्यक' }).trim().min(2, 'नाव आवश्यक').max(150),
  nameMr: optStr(150),
  address: optStr(255),
  mobile: z.preprocess(blank, z.string().trim().regex(/^[6-9]\d{9}$/, 'मोबाइल नंबर १० अंकी असावा').optional()).transform((v) => v ?? null),
  email: z.preprocess(blank, z.string().trim().email('ई-मेल चुकीचा आहे').max(150).optional()).transform((v) => v ?? null),
  category: z.enum(GRIEVANCE_TYPES.map((g) => g.value), { message: 'तक्रारीचा प्रकार निवडा' }),
  description: z.string({ message: 'तक्रार लिहा' }).trim().min(3, 'तक्रार लिहा').max(1000),
  latitude: z.preprocess(blank, z.coerce.number().min(-90).max(90).optional()).transform((v) => v ?? null),
  longitude: z.preprocess(blank, z.coerce.number().min(-180).max(180).optional()).transform((v) => v ?? null),
});

/* ------------------------------------------------------------------ */
/* certificates                                                        */
/* ------------------------------------------------------------------ */
const certBase = (gpId) =>
  db('certificate_requests as c')
    .leftJoin('properties as x', 'x.id', 'c.property_id')
    .leftJoin('financial_years as f', 'f.id', 'c.financial_year_id')
    .leftJoin('users as u', 'u.id', 'c.decided_by')
    .where('c.grampanchayat_id', gpId);
const CERT_SELECT = ['c.*', 'x.property_no', 'f.label as fy_label', 'u.full_name as decided_by_name'];

const parseJson = (v) => {
  if (!v) return {};
  if (typeof v === 'object') return v;
  try {
    return JSON.parse(v);
  } catch {
    return {};
  }
};

const toCert = (r) => ({
  id: r.id,
  type: r.type,
  typeLabel: labelOf(ALL_CERT_TYPES, r.type),
  propertyId: r.property_id,
  propertyNo: r.property_no,
  financialYearId: r.financial_year_id,
  financialYear: r.fy_label,
  registrationNo: r.registration_no,
  registrationYear: r.registration_year,
  applicantNameEn: r.applicant_name_en,
  applicantNameMr: r.applicant_name_mr,
  fatherName: r.father_name,
  mobile: r.mobile,
  email: r.email,
  aadhaarLast4: r.aadhaar ? String(r.aadhaar).slice(-4) : null,
  details: parseJson(r.details),
  fee: num(r.fee),
  status: r.status,
  statusLabel: { pending: 'प्रलंबित', approved: 'प्रमाणित', rejected: 'नाकारले' }[r.status] || r.status,
  certificateNo: r.certificate_no,
  remark: r.remark,
  decidedBy: r.decided_by_name,
  decidedAt: r.decided_at,
  byCitizen: Boolean(r.citizen_id),
  createdAt: r.created_at,
});

async function getCert(gpId, id, extra) {
  const q = certBase(gpId).where('c.id', id);
  if (extra) extra(q);
  const r = await q.first(CERT_SELECT);
  if (!r) throw ApiError.notFound('दाखला सापडला नाही');
  return toCert(r);
}

async function createCert(gpId, b, { citizenId = null, userId = null } = {}) {
  if (b.propertyId) {
    const p = await db('properties').where({ id: b.propertyId, grampanchayat_id: gpId }).whereNull('deleted_at').first('id');
    if (!p) throw ApiError.validation([{ field: 'propertyId', message: 'मालमत्ता सापडली नाही' }]);
  }
  if ((b.type === 'no_dues' || b.type === 'property') && !b.propertyId) {
    throw ApiError.validation([{ field: 'propertyId', message: 'मालमत्ता निवडा' }]);
  }
  const id = await insertId(db('certificate_requests').insert({
    grampanchayat_id: gpId,
    citizen_id: citizenId,
    type: b.type,
    property_id: b.propertyId,
    financial_year_id: b.financialYearId,
    registration_no: b.registrationNo,
    registration_year: b.registrationYear,
    applicant_name_en: b.applicantNameEn,
    applicant_name_mr: b.applicantNameMr,
    father_name: b.fatherName,
    mobile: b.mobile,
    email: b.email,
    aadhaar: b.aadhaar,
    details: JSON.stringify(b.details || {}),
    created_by: userId,
  }));
  return id;
}

/** Next certificate number for the village: <type>/<year>/<n>. */
async function nextCertNo(trx, gpId, type) {
  const year = new Date().getFullYear();
  const prefix = `${type.toUpperCase().replace('_', '')}/${year}/`;
  const last = await trx('certificate_requests').where({ grampanchayat_id: gpId }).where('certificate_no', likeOp(db), `${prefix}%`).orderBy('id', 'desc').first('certificate_no');
  const n = last ? Number(String(last.certificate_no).split('/').pop()) + 1 : 1;
  return `${prefix}${String(n).padStart(4, '0')}`;
}

/* ------------------------------------------------------------------ */
/* grievances                                                          */
/* ------------------------------------------------------------------ */
const grvBase = (gpId) => db('grievances as g').leftJoin('users as u', 'u.id', 'g.resolved_by').where('g.grampanchayat_id', gpId);
const GRV_SELECT = ['g.*', 'u.full_name as resolved_by_name'];

const toGrievance = (r, photos = {}, resPhotos = {}) => ({
  id: r.id,
  nameEn: r.name_en,
  nameMr: r.name_mr,
  address: r.address,
  mobile: r.mobile,
  email: r.email,
  category: r.category,
  categoryLabel: labelOf(GRIEVANCE_TYPES, r.category),
  description: r.description,
  latitude: num(r.latitude),
  longitude: num(r.longitude),
  status: r.status,
  statusLabel: r.status === 'resolved' ? 'निराकरण' : 'प्रलंबित',
  resolutionRemark: r.resolution_remark,
  resolvedBy: r.resolved_by_name,
  resolvedAt: r.resolved_at,
  byCitizen: Boolean(r.citizen_id),
  photos: photos[r.id] || [],
  resolutionPhotos: resPhotos[r.id] || [],
  createdAt: r.created_at,
});

async function shapeGrievances(rows) {
  const ids = rows.map((r) => r.id);
  const [p, rp] = await Promise.all([photosFor('grievance', ids), photosFor('grievance_resolution', ids)]);
  return rows.map((r) => toGrievance(r, p, rp));
}

async function getGrievance(gpId, id, extra) {
  const q = grvBase(gpId).where('g.id', id);
  if (extra) extra(q);
  const r = await q.first(GRV_SELECT);
  if (!r) throw ApiError.notFound('तक्रार सापडली नाही');
  return (await shapeGrievances([r]))[0];
}

module.exports = {
  certSchema,
  officeCertSchema,
  grievanceSchema,
  certBase,
  CERT_SELECT,
  toCert,
  getCert,
  createCert,
  nextCertNo,
  grvBase,
  GRV_SELECT,
  shapeGrievances,
  getGrievance,
};
