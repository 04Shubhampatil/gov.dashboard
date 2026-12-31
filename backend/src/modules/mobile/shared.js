const crypto = require('crypto');
const multer = require('multer');
const db = require('../../config/db');
const env = require('../../config/env');
const ApiError = require('../../utils/ApiError');
const { uploadStorage } = require('../../config/uploads');

/** Shared pieces of the mobile-app API (staff + citizen). */

const IMAGE_TYPES = { 'image/jpeg': '.jpg', 'image/jpg': '.jpg', 'image/png': '.png', 'image/webp': '.webp' };

/** Up to 6 photos, 6 MB each, saved under a random name. */
const photoUpload = multer({
  storage: uploadStorage((_req, file) => `m-${crypto.randomBytes(12).toString('hex')}${IMAGE_TYPES[file.mimetype] || '.jpg'}`),
  limits: { fileSize: 6 * 1024 * 1024, files: 6 },
  fileFilter: (_req, file, cb) =>
    IMAGE_TYPES[file.mimetype] ? cb(null, true) : cb(ApiError.badRequest('फोटो JPG / PNG / WebP असावा (Photo must be JPG, PNG or WebP)')),
});

const photoUrl = (file) => (file ? `${env.apiPrefix}/uploads/${file}` : null);

async function savePhotos(trx, gpId, ownerType, ownerId, files = [], labels = []) {
  if (!files.length) return;
  await trx('mobile_photos').insert(
    files.map((f, i) => ({ grampanchayat_id: gpId, owner_type: ownerType, owner_id: ownerId, file_name: f.filename, label: labels[i] ? String(labels[i]).slice(0, 50) : null })),
  );
}

async function photosFor(ownerType, ids) {
  if (!ids.length) return {};
  const rows = await db('mobile_photos').where('owner_type', ownerType).whereIn('owner_id', ids).orderBy('id');
  const out = {};
  for (const r of rows) (out[r.owner_id] ||= []).push({ id: r.id, url: photoUrl(r.file_name), label: r.label });
  return out;
}

const sha256 = (s) => crypto.createHash('sha256').update(String(s)).digest('hex');
const num = (v) => (v === null || v === undefined ? null : Number(v));
const bool = (v) => (v === null || v === undefined ? null : Boolean(v));
const mobileOk = (m) => /^[6-9]\d{9}$/.test(String(m || ''));

const CERT_TYPES = [
  { value: 'birth', label: 'जन्म दाखला', icon: 'medal' },
  { value: 'death', label: 'मृत्यू प्रमाणपत्र', icon: 'document-text' },
  { value: 'marriage', label: 'विवाह प्रमाणपत्र', icon: 'heart' },
  { value: 'no_dues', label: 'थकबाकी नसल्याचे प्रमाणपत्र', icon: 'checkmark-done' },
  { value: 'property', label: 'मालमत्ता प्रमाणपत्र', icon: 'home' },
];
/** Given out by the office on the website only; the app's application form shows CERT_TYPES. */
const OFFICE_CERT_TYPES = [
  { value: 'bpl', label: 'दारिद्र्यरेषेखालील असल्याचा दाखला' },
  { value: 'niradhar', label: 'निराधार योजना (वय) दाखला' },
];
const GRIEVANCE_TYPES = [
  { value: 'road', label: 'रस्ता' },
  { value: 'water', label: 'पाणी पुरवठा' },
  { value: 'garbage', label: 'कचरा / स्वच्छता' },
  { value: 'electricity', label: 'वीज / दिवाबत्ती' },
  { value: 'drainage', label: 'नाली / गटार' },
  { value: 'other', label: 'इतर' },
];
const SABHA_TYPES = [
  { value: 'gram_sabha', label: 'ग्रामसभा' },
  { value: 'masik', label: 'मासिक सभा' },
  { value: 'vishesh', label: 'विशेष सभा' },
  { value: 'mahila', label: 'महिला सभा' },
];
const labelOf = (list, v) => list.find((x) => x.value === v)?.label || v;

/** Village with its block / district names (public view). */
async function gpInfo(gpId) {
  return db('grampanchayats as g')
    .join('blocks as b', 'b.id', 'g.block_id')
    .join('districts as d', 'd.id', 'b.district_id')
    .where('g.id', gpId)
    .whereNull('g.deleted_at')
    .first('g.id', 'g.name_en', 'g.name_mr', 'g.lgd_code', 'g.is_active', 'b.name_en as block_en', 'b.name_mr as block_mr', 'd.name_en as district_en', 'd.name_mr as district_mr');
}
const toGpInfo = (g) =>
  g && { id: g.id, nameEn: g.name_en, nameMr: g.name_mr, lgdCode: g.lgd_code, blockEn: g.block_en, blockMr: g.block_mr, districtEn: g.district_en, districtMr: g.district_mr };

/** Village profile + notices + upcoming sabhas — what citizens and guests see. */
async function publicVillage(gpId) {
  const g = await gpInfo(gpId);
  if (!g || !g.is_active) throw ApiError.notFound('ग्रामपंचायत सापडली नाही');
  const [p, notices, sabhas, props] = await Promise.all([
    db('gp_profiles').where('grampanchayat_id', gpId).first(),
    db('gp_notices').where({ grampanchayat_id: gpId, is_active: 1 }).orderBy('id', 'desc').limit(10),
    db('sabhas').where('grampanchayat_id', gpId).whereNot('status', 'cancelled').orderBy('sabha_date', 'desc').limit(10),
    db('properties').where('grampanchayat_id', gpId).whereNull('deleted_at').where('is_active', 1).count({ c: '*' }).first(),
  ]);
  const male = p?.population_male ?? null;
  const female = p?.population_female ?? null;
  let facilities = [];
  try {
    facilities = p?.facilities ? (typeof p.facilities === 'string' ? JSON.parse(p.facilities) : p.facilities) : [];
  } catch {
    facilities = [];
  }
  return {
    gp: toGpInfo(g),
    profile: {
      populationMale: male,
      populationFemale: female,
      populationTotal: male === null && female === null ? null : (male || 0) + (female || 0),
      households: p?.households ?? null,
      areaSqKm: p?.area_sq_km === null || p?.area_sq_km === undefined ? null : Number(p.area_sq_km),
      facilities,
      about: p?.about || null,
      officePhone: p?.office_phone || null,
      officeHours: p?.office_hours || null,
      properties: Number(props?.c || 0),
    },
    notices: notices.map(toNotice),
    sabhas: sabhas.map(toSabha),
  };
}

const toNotice = (n) => ({ id: n.id, title: n.title, body: n.body, isActive: Boolean(n.is_active), createdAt: n.created_at });
const toSabha = (s) => ({
  id: s.id,
  type: s.type,
  typeLabel: labelOf(SABHA_TYPES, s.type),
  title: s.title,
  date: s.sabha_date instanceof Date ? s.sabha_date.toISOString().slice(0, 10) : String(s.sabha_date).slice(0, 10),
  time: s.sabha_time,
  venue: s.venue,
  agenda: s.agenda,
  status: s.status,
  presentCount: s.present_count,
  minutes: s.minutes,
});

module.exports = {
  photoUpload,
  photoUrl,
  savePhotos,
  photosFor,
  sha256,
  num,
  bool,
  mobileOk,
  CERT_TYPES,
  OFFICE_CERT_TYPES,
  GRIEVANCE_TYPES,
  SABHA_TYPES,
  labelOf,
  gpInfo,
  toGpInfo,
  publicVillage,
  toNotice,
  toSabha,
};
