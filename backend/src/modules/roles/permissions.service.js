const db = require('../../config/db');
const { ACTIONS, SUPER_ADMIN_SLUG } = require('../../config/modules');
const { bool } = require('../../utils/helpers');

// Small in-process cache so every request doesn't hit role_permissions.
// Invalidated on write; TTL bounds staleness if several API instances run.
const TTL_MS = 30_000;
const cache = new Map();

const allTrue = () => Object.fromEntries(ACTIONS.map((a) => [a, true]));

async function getRolePermissions(roleId) {
  const hit = cache.get(roleId);
  if (hit && Date.now() - hit.at < TTL_MS) return hit.perms;

  const rows = await db('role_permissions as rp')
    .join('modules as m', 'm.id', 'rp.module_id')
    .where('rp.role_id', roleId)
    .select('m.key', ...ACTIONS.map((a) => `rp.can_${a}`));

  const perms = {};
  for (const r of rows) {
    perms[r.key] = Object.fromEntries(ACTIONS.map((a) => [a, bool(r[`can_${a}`])]));
  }
  cache.set(roleId, { perms, at: Date.now() });
  return perms;
}

/** Permission map returned to clients on login and /auth/me. */
async function permissionsForUser({ roleId, roleSlug }) {
  if (roleSlug === SUPER_ADMIN_SLUG) return { '*': allTrue() };
  return getRolePermissions(roleId);
}

const invalidate = (roleId) => (roleId ? cache.delete(roleId) : cache.clear());

module.exports = { getRolePermissions, permissionsForUser, invalidate };
