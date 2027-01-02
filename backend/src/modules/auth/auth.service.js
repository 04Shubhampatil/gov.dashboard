const crypto = require('crypto');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const db = require('../../config/db');
const env = require('../../config/env');
const ApiError = require('../../utils/ApiError');
const { permissionsForUser } = require('../roles/permissions.service');
const { getSessionUser } = require('../users/users.service');
const { portalOfRole } = require('../../config/modules');
const { insertId } = require('../../db/dialect');
const { sweepExpired } = require('../../utils/sweep');

const PORTAL_MSG = {
  admin: 'हे खाते ग्रामपंचायत पोर्टलचे आहे. प्रशासन पॅनेलवर लॉगिन करता येणार नाही.',
  gp: 'हे खाते प्रशासन (Admin) पॅनेलचे आहे. ग्रामपंचायत पोर्टलवर लॉगिन करता येणार नाही.',
};

const DUMMY_HASH = bcrypt.hashSync(crypto.randomBytes(16).toString('hex'), 10);
/** Two tabs of one browser can send the same refresh token at the same moment; for this long the second one is not taken for a thief. */
const REUSE_GRACE_MS = 30_000;
const sha256 = (s) => crypto.createHash('sha256').update(s).digest('hex');

function signAccessToken(user, portal) {
  return jwt.sign({ sub: user.id, rid: user.role_id, tv: user.token_version, prt: portal }, env.jwt.accessSecret, {
    expiresIn: env.jwt.accessExpiresIn,
  });
}

/** A token replaced just now, whose replacement has not been ended by a logout, password change or deactivation. */
async function justRotated(trx, row) {
  if (!row.replaced_by || Date.now() - new Date(row.revoked_at).getTime() > REUSE_GRACE_MS) return false;
  const next = await trx('refresh_tokens').where('id', row.replaced_by).first('revoked_at', 'replaced_by');
  return Boolean(next) && (!next.revoked_at || Boolean(next.replaced_by));
}

async function issueRefreshToken(trx, userId, ctx) {
  const token = crypto.randomBytes(48).toString('base64url');
  const expiresAt = new Date(Date.now() + env.jwt.refreshTtlDays * 864e5);
  const id = await insertId(trx('refresh_tokens').insert({
    user_id: userId,
    token_hash: sha256(token),
    device_name: ctx.deviceName?.slice(0, 100) || null,
    portal: ctx.portal,
    user_agent: ctx.userAgent?.slice(0, 255) || null,
    ip: ctx.ip?.slice(0, 45) || null,
    expires_at: expiresAt,
  }));
  return { token, id };
}

async function buildTokens(trx, user, ctx) {
  const accessToken = signAccessToken(user, ctx.portal);
  const { token: refreshToken, id } = await issueRefreshToken(trx, user.id, ctx);
  const { exp } = jwt.decode(accessToken);
  return { tokens: { accessToken, refreshToken, expiresIn: exp - Math.floor(Date.now() / 1000), tokenType: 'Bearer' }, refreshId: id };
}

async function sessionPayload(userId, portal = 'admin') {
  const user = await getSessionUser(userId);
  const permissions = await permissionsForUser({ roleId: user.roleId, roleSlug: user.role.slug });
  return { user, permissions, portal };
}

/** `portal` omitted (the website's single login page): the account's own panel is used. Named (mobile app): must match. */
async function login({ login: identifier, password, deviceName, portal: asked }, ctx) {
  const candidates = await db('users as u')
    .join('roles as r', 'r.id', 'u.role_id')
    .whereNull('u.deleted_at')
    .where((w) => w.where('u.email_key', identifier.toLowerCase()).orWhere('u.username', identifier).orWhere('u.mobile', identifier))
    .select('u.*', 'r.is_active as role_active')
    .limit(2);

  // A mobile number shared by several accounts is ambiguous; require the username then.
  const user = candidates.length === 1 ? candidates[0] : candidates.find((c) => c.email_key === identifier.toLowerCase() || c.username === identifier);
  // Always run bcrypt to keep timing similar whether or not the user exists.
  const hash = user?.password_hash || DUMMY_HASH;
  const valid = await bcrypt.compare(password, hash);
  if (!user || !valid) throw ApiError.unauthorized('Invalid email/username/mobile or password', 'INVALID_CREDENTIALS');
  if (!user.is_active || !user.role_active) throw ApiError.forbidden('Account is inactive. Contact the administrator.');

  // Each account belongs to one portal: admin panel or gram panchayat panel.
  const role = await db('roles').where('id', user.role_id).first('slug');
  const portal = portalOfRole(role?.slug);
  if (asked && asked !== portal) throw new ApiError(403, 'WRONG_PORTAL', PORTAL_MSG[asked]);

  const { tokens } = await db.transaction(async (trx) => {
    await trx('users').where('id', user.id).update({ last_login_at: new Date() });
    return buildTokens(trx, user, { ...ctx, deviceName, portal });
  });

  await sweepExpired();
  return { ...(await sessionPayload(user.id, portal)), tokens };
}

async function refresh(refreshToken, ctx) {
  const hash = sha256(refreshToken);
  const result = await db.transaction(async (trx) => {
    const row = await trx('refresh_tokens').where('token_hash', hash).forUpdate().first();
    if (!row) throw ApiError.unauthorized('Invalid refresh token');

    const late = Boolean(row.revoked_at) && (await justRotated(trx, row));
    if (row.revoked_at && !late) {
      // Reuse of a rotated token = likely theft. Kill every session for this user.
      // Return (not throw) so this revocation commits; the error is raised after the transaction.
      await trx('refresh_tokens').where('user_id', row.user_id).whereNull('revoked_at').update({ revoked_at: new Date() });
      return { reuse: true };
    }
    if (new Date(row.expires_at) < new Date()) throw ApiError.unauthorized('Refresh token expired');

    const user = await trx('users as u')
      .join('roles as r', 'r.id', 'u.role_id')
      .where('u.id', row.user_id)
      .whereNull('u.deleted_at')
      .first('u.*', 'r.is_active as role_active');
    if (!user || !user.is_active || !user.role_active) throw ApiError.unauthorized('Account is inactive');

    const { tokens, refreshId } = await buildTokens(trx, user, { ...ctx, deviceName: row.device_name, portal: row.portal });
    if (!late) await trx('refresh_tokens').where('id', row.id).update({ revoked_at: new Date(), replaced_by: refreshId });
    return { tokens };
  });

  if (result.reuse) throw ApiError.unauthorized('Refresh token reuse detected; please log in again');
  return result;
}

async function logout(refreshToken) {
  if (!refreshToken) return;
  await db('refresh_tokens').where('token_hash', sha256(refreshToken)).whereNull('revoked_at').update({ revoked_at: new Date() });
}

async function changePassword(userId, { currentPassword, newPassword }) {
  const user = await db('users').where('id', userId).first('password_hash');
  if (!(await bcrypt.compare(currentPassword, user.password_hash))) {
    throw ApiError.validation([{ field: 'currentPassword', message: 'Current password is incorrect' }]);
  }
  if (newPassword === currentPassword) {
    throw ApiError.validation([{ field: 'newPassword', message: 'नवीन पासवर्ड जुन्यापेक्षा वेगळा हवा' }]);
  }
  await db.transaction(async (trx) => {
    await trx('users').where('id', userId).update({
      password_hash: await bcrypt.hash(newPassword, 10),
      token_version: db.raw('token_version + 1'),
      must_change_password: false,
    });
    await trx('refresh_tokens').where('user_id', userId).whereNull('revoked_at').update({ revoked_at: new Date() });
  });
}

module.exports = { login, refresh, logout, changePassword, sessionPayload, buildTokens };
