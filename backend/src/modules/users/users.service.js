const bcrypt = require('bcryptjs');
const db = require('../../config/db');
const ApiError = require('../../utils/ApiError');
const { runList } = require('../../utils/list');
const { bool, num, isoOrNull } = require('../../utils/helpers');
const { ELECTED_ROLES, SUPER_ADMIN_SLUG, isAssignableRole } = require('../../config/modules');
const { insertId, countIf } = require('../../db/dialect');

/* ------------------------------------------------------------------ */
/* Column mapping                                                      */
/* ------------------------------------------------------------------ */

// camelCase API field -> DB column, for the plain (non-derived) user fields.
const FIELD_MAP = {
  email: 'email',
  mobile: 'mobile',
  fullName: 'full_name',
  firstName: 'first_name',
  middleName: 'middle_name',
  mothersName: 'mothers_name',
  gender: 'gender',
  maritalStatus: 'marital_status',
  dob: 'dob',
  bloodGroup: 'blood_group',
  permanentAddress: 'permanent_address',
  currentAddress: 'current_address',
  whatsapp: 'whatsapp',
  pan: 'pan',
  aadhaar: 'aadhaar',
  gpStatus: 'gp_status',
  lgdId: 'lgd_id',
  percentage: 'percentage',
  uniqueNo: 'unique_no',
  cscId: 'csc_id',
  cscCreatedOn: 'csc_created_on',
  cscActive: 'csc_active',
  csc2Id: 'csc2_id',
  len1: 'len1',
  len2: 'len2',
  bankName: 'bank_name',
  bankBranch: 'bank_branch',
  bankAccountNo: 'bank_account_no',
  ifsc: 'ifsc',
  pincode: 'pincode',
  state: 'state',
  districtName: 'district_name',
  taluka: 'taluka',
  officeName: 'office_name',
  address: 'address',
  username: 'username',
};

/** Fields only operators / gram sevaks have; cleared for elected roles (legacy `.operator-field`). */
const OPERATOR_FIELDS = ['lgdId', 'percentage', 'uniqueNo', 'cscId', 'cscCreatedOn', 'cscActive', 'csc2Id', 'len1', 'len2', 'bankName', 'bankBranch', 'bankAccountNo', 'ifsc'];
/** Not returned in list rows. */
const SENSITIVE_FIELDS = ['pan', 'aadhaar', 'bankAccountNo', 'ifsc', 'bankName', 'bankBranch'];

const SELECT = [
  'u.*',
  'r.slug as role_slug',
  'r.name as role_name',
  'r.name_mr as role_name_mr',
];

const base = () => db('users as u').join('roles as r', 'r.id', 'u.role_id').whereNull('u.deleted_at');

/* ------------------------------------------------------------------ */
/* Derived ("auto-calculate") fields — same rules as the legacy form   */
/* ------------------------------------------------------------------ */

function derive(u) {
  const pan = u.pan || '';
  const aadhaar = u.aadhaar || '';
  const csc = u.csc_id || '';
  const ifsc = u.ifsc || '';
  return {
    panLength: pan.length || null,
    panMid: pan.length >= 10 ? pan.substring(5, 9) : null,
    panLast: pan.length >= 10 ? pan.substring(9, 10) : null,
    aadhaarLength: aadhaar.length || null,
    cscLength: csc.length || null,
    cscMid: csc.length >= 8 ? csc.substring(4, 8) : null,
    ifscLength: ifsc.length || null,
    ifscLeft: ifsc ? (ifsc.length >= 5 ? ifsc.substring(0, 4) : ifsc) : null,
    ifscMid: ifsc.length >= 5 ? ifsc.substring(4) : null,
  };
}

/* ------------------------------------------------------------------ */
/* Read                                                                */
/* ------------------------------------------------------------------ */

async function gpsFor(userIds) {
  if (!userIds.length) return {};
  const rows = await db('user_grampanchayats as ug')
    .join('grampanchayats as g', 'g.id', 'ug.grampanchayat_id')
    .join('blocks as b', 'b.id', 'g.block_id')
    .join('districts as d', 'd.id', 'b.district_id')
    .join('divisions as v', 'v.id', 'd.division_id')
    .whereIn('ug.user_id', userIds)
    .whereNull('g.deleted_at')
    .orderBy('g.name_en')
    .select(
      'ug.user_id', 'g.id', 'g.name_en', 'g.name_mr', 'g.lgd_code', 'g.block_id',
      'b.name_en as block_name_en', 'b.name_mr as block_name_mr', 'b.district_id',
      'd.name_en as district_name_en', 'd.name_mr as district_name_mr', 'd.division_id',
      'v.name_mr as division_name_mr',
    );
  const out = {};
  for (const r of rows) {
    (out[r.user_id] ||= []).push({
      id: r.id,
      nameEn: r.name_en,
      nameMr: r.name_mr,
      lgdCode: r.lgd_code,
      blockId: r.block_id,
      blockNameEn: r.block_name_en,
      blockNameMr: r.block_name_mr,
      districtId: r.district_id,
      districtNameEn: r.district_name_en,
      districtNameMr: r.district_name_mr,
      divisionId: r.division_id,
      divisionNameMr: r.division_name_mr,
    });
  }
  return out;
}

const profileUrl = (file) => (file ? `${require('../../config/env').apiPrefix}/uploads/${file}` : null);

function toUser(r, gps = [], { full = true } = {}) {
  const u = {
    id: r.id,
    roleId: r.role_id,
    role: { id: r.role_id, slug: r.role_slug, name: r.role_name, nameMr: r.role_name_mr },
    isElected: ELECTED_ROLES.includes(r.role_slug),
  };
  for (const [field, col] of Object.entries(FIELD_MAP)) {
    if (!full && SENSITIVE_FIELDS.includes(field)) continue;
    let v = r[col];
    if (field === 'percentage') v = num(v);
    if (field === 'cscActive') v = v === null || v === undefined ? null : bool(v);
    u[field] = v ?? null;
  }
  Object.assign(u, {
    grampanchayatIds: gps.map((g) => g.id),
    grampanchayats: gps,
    profilePicUrl: profileUrl(r.profile_pic),
    fullNameMr: r.full_name_mr ?? null,
    isActive: bool(r.is_active),
    isVerified: bool(r.is_verified),
    mustChangePassword: bool(r.must_change_password),
    lastLoginAt: isoOrNull(r.last_login_at),
    createdAt: isoOrNull(r.created_at),
  });
  if (full) u.derived = derive(r);
  return u;
}

async function listUsers(q) {
  return runList(
    {
      // The super admin is not a GP user: exclude it from the totals too, not only from the rows.
      base: () => base().whereNot('r.slug', SUPER_ADMIN_SLUG),
      select: SELECT,
      searchColumns: ['u.full_name', 'u.email', 'u.mobile', 'u.username', 'u.csc_id', 'r.name', 'r.name_mr'],
      sortMap: { id: 'u.id', fullName: 'u.full_name', email: 'u.email', mobile: 'u.mobile', role: 'r.name', createdAt: 'u.created_at' },
      defaultSort: 'u.id',
      statusColumn: 'u.is_active',
      applyFilters: (qb) => applyUserFilters(qb, q),
      mapRows: async (rows) => {
        const gps = await gpsFor(rows.map((r) => r.id));
        return rows.map((r) => toUser(r, gps[r.id], { full: false }));
      },
    },
    q,
  );
}

function applyUserFilters(qb, q) {
  // The super admin account is not a GP user and is never listed or managed here.
  qb.whereNot('r.slug', SUPER_ADMIN_SLUG);
  if (q.roleId) qb.where('u.role_id', q.roleId);
  if (q.verification) qb.where('u.is_verified', q.verification === 'verified' ? 1 : 0);
  if (q.grampanchayatId) {
    qb.whereExists(db('user_grampanchayats as ug').whereRaw('ug.user_id = u.id').where('ug.grampanchayat_id', q.grampanchayatId));
  }
}

async function stats(q) {
  const qb = base();
  applyUserFilters(qb, q);
  const r = await qb
    .clearSelect()
    .first(
      db.raw('COUNT(*) as total'),
      db.raw(`${countIf('u.is_active = 1')} as active`),
      db.raw(`${countIf('u.is_active = 0')} as inactive`),
      db.raw(`${countIf('u.is_verified = 0')} as pending`),
    );
  return { total: Number(r.total || 0), active: Number(r.active || 0), inactive: Number(r.inactive || 0), verificationPending: Number(r.pending || 0) };
}

async function getUserById(id) {
  const row = await base().where('u.id', id).first(SELECT);
  if (!row) throw ApiError.notFound('User not found');
  const gps = await gpsFor([id]);
  return toUser(row, gps[id]);
}

async function checkAvailability({ email, mobile, excludeId }) {
  const q = (col, val) => {
    const b = db('users').whereNull('deleted_at').where(col, val);
    if (excludeId) b.whereNot('id', excludeId);
    return b.first('id');
  };
  return {
    emailTaken: email ? !!(await q('email_key', email.trim().toLowerCase())) : false,
    mobileTaken: mobile ? !!(await q('mobile', mobile.trim())) : false,
  };
}

/* ------------------------------------------------------------------ */
/* Write                                                               */
/* ------------------------------------------------------------------ */

/** Applies the legacy role rules and returns the normalised body. Throws field-level 422s. */
async function applyRules(trx, body) {
  const role = await trx('roles').where('id', body.roleId).first('id', 'slug', 'is_active');
  if (!isAssignableRole(role)) {
    throw ApiError.validation([{ field: 'roleId', message: 'सक्रिय भूमिका निवडा (Select an active role)' }]);
  }
  const b = { ...body };
  const elected = ELECTED_ROLES.includes(role.slug);
  const details = [];

  if (elected) {
    // Elected members: forced Single, one GP, operator block hidden & cleared.
    b.gpStatus = 'single';
    for (const f of OPERATOR_FIELDS) b[f] = null;
  }
  // CSC ID is required by the main users form (client-side, as in the legacy panel) but not by the
  // per-GP "Add New User" form or CSV import, so the API accepts operators without one.

  const ids = [...new Set(b.grampanchayatIds || [])];
  if (!ids.length) details.push({ field: 'grampanchayatIds', message: 'कृपया ग्रामपंचायत निवडा (Please select Gram Panchayat)' });
  else if (b.gpStatus === 'single' && ids.length > 1) {
    details.push({ field: 'grampanchayatIds', message: elected ? 'Elected members can be mapped to only one Gram Panchayat' : 'Single GP status allows only one Gram Panchayat; choose Cluster for more' });
  }
  if (ids.length) {
    const found = await trx('grampanchayats').whereIn('id', ids).whereNull('deleted_at').pluck('id');
    const missing = ids.filter((g) => !found.includes(g));
    if (missing.length) details.push({ field: 'grampanchayatIds', message: `Unknown Gram Panchayat id(s): ${missing.join(', ')}` });
  }
  if (details.length) throw ApiError.validation(details);

  if (!b.fullName) b.fullName = [b.firstName, b.middleName].filter(Boolean).join(' ');
  b.grampanchayatIds = ids;
  return b;
}

async function assertUnique(trx, b, excludeId) {
  const details = [];
  const emailQ = trx('users').where('email_key', b.email);
  if (excludeId) emailQ.whereNot('id', excludeId);
  if (await emailQ.first('id')) details.push({ field: 'email', message: 'Email Already register (हा ईमेल आधीच नोंदणीकृत आहे)' });
  if (b.username) {
    const uq = trx('users').whereNull('deleted_at').where('username', b.username);
    if (excludeId) uq.whereNot('id', excludeId);
    if (await uq.first('id')) details.push({ field: 'username', message: 'Username is already taken' });
  }
  if (details.length) throw ApiError.conflict('Duplicate user', details);
}

function columnsFrom(b) {
  const row = {};
  for (const [field, col] of Object.entries(FIELD_MAP)) {
    if (b[field] !== undefined) row[col] = b[field] ?? null;
  }
  row.role_id = b.roleId;
  row.email_key = b.email;
  if (b.username !== undefined) row.username_key = b.username ? b.username.toLowerCase() : null;
  return row;
}

async function syncGps(trx, userId, ids, { replace = true } = {}) {
  if (replace) await trx('user_grampanchayats').where('user_id', userId).del();
  const existing = replace ? [] : await trx('user_grampanchayats').where('user_id', userId).pluck('grampanchayat_id');
  const toAdd = ids.filter((g) => !existing.includes(g));
  if (toAdd.length) await trx('user_grampanchayats').insert(toAdd.map((g) => ({ user_id: userId, grampanchayat_id: g })));
}

async function createUser(body, actorId, trxIn) {
  const run = async (trx) => {
    const b = await applyRules(trx, body);
    await assertUnique(trx, b);
    const id = await insertId(trx('users').insert({
      ...columnsFrom(b),
      password_hash: await bcrypt.hash(b.password, 10),
      must_change_password: !!b.mustChangePassword,
      created_by: actorId,
      updated_by: actorId,
    }));
    await syncGps(trx, id, b.grampanchayatIds);
    return id;
  };
  const id = trxIn ? await run(trxIn) : await db.transaction(run);
  return trxIn ? id : getUserById(id);
}

async function updateUser(id, body, actorId, { trx: trxIn, mergeGps = false } = {}) {
  const run = async (trx) => {
    const existing = await trx('users as u').join('roles as r', 'r.id', 'u.role_id').where('u.id', id).whereNull('u.deleted_at').first('u.id', 'r.slug');
    if (!existing) throw ApiError.notFound('User not found');
    if (existing.slug === SUPER_ADMIN_SLUG) throw ApiError.forbidden('The super admin account is managed from the profile page');
    const b = await applyRules(trx, body);
    await assertUnique(trx, b, id);
    const patch = { ...columnsFrom(b), updated_by: actorId };
    if (b.password) {
      patch.password_hash = await bcrypt.hash(b.password, 10);
      patch.must_change_password = !!b.mustChangePassword;
      patch.token_version = db.raw('token_version + 1');
      await trx('refresh_tokens').where('user_id', id).whereNull('revoked_at').update({ revoked_at: new Date() });
    }
    await trx('users').where('id', id).update(patch);
    await syncGps(trx, id, b.grampanchayatIds, { replace: !mergeGps });
  };
  if (trxIn) return run(trxIn);
  await db.transaction(run);
  return getUserById(id);
}

/** Another user may not switch off, verify, re-picture or delete the super admin. */
async function notSuperAdmin(id, actorId) {
  if (id === actorId) return;
  const u = await db('users as u').join('roles as r', 'r.id', 'u.role_id').where('u.id', id).whereNull('u.deleted_at').first('r.slug');
  if (u?.slug === SUPER_ADMIN_SLUG) throw ApiError.forbidden('Super admin चे खाते इतरांना बदलता किंवा हटवता येत नाही');
}

async function setStatus(id, isActive, actorId) {
  if (id === actorId && !isActive) throw ApiError.badRequest('You cannot deactivate your own account');
  await notSuperAdmin(id, actorId);
  const patch = { is_active: isActive, updated_by: actorId };
  if (!isActive) patch.token_version = db.raw('token_version + 1');
  const n = await db('users').where('id', id).whereNull('deleted_at').update(patch);
  if (!n) throw ApiError.notFound('User not found');
  if (!isActive) await db('refresh_tokens').where('user_id', id).whereNull('revoked_at').update({ revoked_at: new Date() });
  return getUserById(id);
}

async function setVerification(id, isVerified, actorId) {
  await notSuperAdmin(id, actorId);
  const n = await db('users').where('id', id).whereNull('deleted_at').update({ is_verified: isVerified, updated_by: actorId });
  if (!n) throw ApiError.notFound('User not found');
  return getUserById(id);
}

async function setProfilePic(id, filename, actorId) {
  await notSuperAdmin(id, actorId);
  const user = await db('users').where('id', id).whereNull('deleted_at').first('profile_pic');
  if (!user) throw ApiError.notFound('User not found');
  await db('users').where('id', id).update({ profile_pic: filename, updated_by: actorId });
  return { previous: user.profile_pic, profilePicUrl: profileUrl(filename) };
}

async function removeUser(id, actorId) {
  if (id === actorId) throw ApiError.badRequest('You cannot delete your own account');
  await notSuperAdmin(id, actorId);
  const n = await db('users').where('id', id).whereNull('deleted_at').update({
    deleted_at: new Date(), email_key: null, username_key: null, is_active: false, token_version: db.raw('token_version + 1'), updated_by: actorId,
  });
  if (!n) throw ApiError.notFound('User not found');
  await db('refresh_tokens').where('user_id', id).whereNull('revoked_at').update({ revoked_at: new Date() });
}

/** Profile view for any account (incl. super admin) — used by /auth/me. */
async function getSessionUser(id) {
  const row = await db('users as u').join('roles as r', 'r.id', 'u.role_id').whereNull('u.deleted_at').where('u.id', id).first(SELECT);
  if (!row) throw ApiError.notFound('User not found');
  const gps = await gpsFor([id]);
  return toUser(row, gps[id]);
}

module.exports = {
  listUsers, stats, getUserById, getSessionUser, checkAvailability,
  createUser, updateUser, setStatus, setVerification, setProfilePic, removeUser, toUser, derive,
};
