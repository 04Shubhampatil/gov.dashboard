const jwt = require('jsonwebtoken');
const env = require('../config/env');
const db = require('../config/db');
const ApiError = require('../utils/ApiError');
const { SUPER_ADMIN_SLUG } = require('../config/modules');
const { getRolePermissions } = require('../modules/roles/permissions.service');

/** Verifies the Bearer access token and loads the current user + role. */
async function authenticate(req, _res, next) {
  const header = req.headers.authorization || '';
  const [scheme, token] = header.split(' ');
  if (scheme !== 'Bearer' || !token) return next(ApiError.unauthorized());

  let payload;
  try {
    payload = jwt.verify(token, env.jwt.accessSecret);
  } catch (err) {
    if (err.name === 'TokenExpiredError') return next(ApiError.unauthorized('Access token expired', 'TOKEN_EXPIRED'));
    return next(ApiError.unauthorized('Invalid access token'));
  }

  const user = await db('users as u')
    .join('roles as r', 'r.id', 'u.role_id')
    .whereNull('u.deleted_at')
    .where('u.id', payload.sub)
    .first('u.id', 'u.username', 'u.full_name', 'u.is_active', 'u.token_version', 'r.id as role_id', 'r.slug as role_slug', 'r.is_active as role_active');

  if (!user || !user.is_active || !user.role_active || user.token_version !== payload.tv) {
    return next(ApiError.unauthorized('Session is no longer valid'));
  }

  req.user = {
    id: user.id,
    username: user.username,
    fullName: user.full_name,
    roleId: user.role_id,
    roleSlug: user.role_slug,
    isSuperAdmin: user.role_slug === SUPER_ADMIN_SLUG,
    portal: payload.prt === 'gp' ? 'gp' : 'admin',
  };
  return next();
}

/** Route guard: authorize('users', 'create'). Super admin always passes. */
const authorize = (moduleKey, action) => async (req, _res, next) => {
  if (!req.user) return next(ApiError.unauthorized());
  if (req.user.isSuperAdmin) return next();
  const key = typeof moduleKey === 'function' ? moduleKey(req) : moduleKey;
  const perms = await getRolePermissions(req.user.roleId);
  if (perms[key]?.[action]) return next();
  return next(ApiError.forbidden());
};

/** Passes if the user holds ANY of the given [moduleKey, action] pairs. */
const authorizeAny = (pairs) => async (req, _res, next) => {
  if (!req.user) return next(ApiError.unauthorized());
  if (req.user.isSuperAdmin) return next();
  const perms = await getRolePermissions(req.user.roleId);
  if (pairs.some(([k, a]) => perms[k]?.[a])) return next();
  return next(ApiError.forbidden());
};

/**
 * Keeps the two portals apart: a token issued by one portal's login cannot call the other's API.
 * `except(req)` may let a few shared read-only calls through (dropdown options).
 */
const requirePortal = (portal, except) => (req, _res, next) => {
  if (!req.user) return next(ApiError.unauthorized());
  if (req.user.portal === portal || (except && except(req))) return next();
  return next(ApiError.forbidden(portal === 'gp' ? 'हे ग्रामपंचायत पोर्टलचे पान आहे' : 'हे प्रशासन (Admin) पॅनेलचे पान आहे'));
};

module.exports = { authenticate, authorize, authorizeAny, requirePortal };
