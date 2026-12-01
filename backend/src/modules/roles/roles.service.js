const db = require('../../config/db');
const ApiError = require('../../utils/ApiError');
const { runList } = require('../../utils/list');
const { bool, isoOrNull } = require('../../utils/helpers');
const { ACTIONS, SUPER_ADMIN_SLUG } = require('../../config/modules');
const { invalidate } = require('./permissions.service');
const { insertId } = require('../../db/dialect');

const userCount = db('users').whereRaw('users.role_id = r.id').whereNull('deleted_at').count('*').as('user_count');
const SELECT = ['r.id', 'r.slug', 'r.name', 'r.name_mr', 'r.is_system', 'r.is_active', 'r.created_at', userCount];

const toRole = (r) => ({
  id: r.id,
  slug: r.slug,
  name: r.name,
  nameMr: r.name_mr,
  isSystem: bool(r.is_system),
  isActive: bool(r.is_active),
  userCount: Number(r.user_count || 0),
  createdAt: isoOrNull(r.created_at),
});

const base = () => db('roles as r');

const listRoles = (q) =>
  runList(
    {
      base,
      select: SELECT,
      searchColumns: ['r.slug', 'r.name', 'r.name_mr'],
      sortMap: { id: 'r.id', name: 'r.name', slug: 'r.slug' },
      defaultSort: 'r.id',
      statusColumn: 'r.is_active',
      map: toRole,
    },
    { ...q, order: q.order ?? 'asc' },
  );

const roleOptions = async ({ assignable } = {}) =>
  (await db('roles').where('is_active', 1).modify((q) => assignable && q.whereNot('slug', SUPER_ADMIN_SLUG)).orderBy('id').select('id', 'slug', 'name', 'name_mr')).map((r) => ({
    id: r.id, slug: r.slug, name: r.name, nameMr: r.name_mr,
  }));

async function getRole(id) {
  const row = await base().where('r.id', id).first(SELECT);
  if (!row) throw ApiError.notFound('Role not found');
  return toRole(row);
}

/** Slug from the role name (Latin chars), falling back to a unique generated one for Marathi-only names. */
async function makeSlug(b, excludeId) {
  let slug = b.slug || (b.name || '').toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 50);
  if (!slug) slug = 'role';
  let candidate = slug;
  for (let i = 2; ; i += 1) {
    const q = db('roles').where('slug', candidate);
    if (excludeId) q.whereNot('id', excludeId);
    if (!(await q.first('id'))) return candidate;
    if (b.slug) throw ApiError.validation([{ field: 'slug', message: 'Slug already in use' }]);
    candidate = `${slug}-${i}`;
  }
}

async function createRole(b) {
  const slug = await makeSlug(b);
  const id = await insertId(db('roles').insert({ slug, name: b.name, name_mr: b.nameMr ?? null }));
  return getRole(id);
}

async function updateRole(id, b) {
  const role = await getRole(id);
  if (role.isSystem && b.slug && b.slug !== role.slug) throw ApiError.badRequest('The slug of a system role cannot be changed');
  const slug = role.isSystem || !b.slug ? role.slug : await makeSlug(b, id);
  await db('roles').where('id', id).update({ slug, name: b.name, name_mr: b.nameMr ?? null });
  return getRole(id);
}

async function setStatus(id, isActive) {
  const role = await getRole(id);
  if (role.slug === SUPER_ADMIN_SLUG && !isActive) throw ApiError.badRequest('The super admin role cannot be deactivated');
  await db('roles').where('id', id).update({ is_active: isActive });
  return getRole(id);
}

async function getPermissions(roleId) {
  await getRole(roleId);
  const rows = await db('modules as m')
    .leftJoin('role_permissions as rp', (j) => j.on('rp.module_id', 'm.id').andOn('rp.role_id', db.raw('?', [roleId])))
    .orderBy('m.sort_order')
    .select('m.id', 'm.key', 'm.title', 'm.title_mr', 'm.url', 'm.group_key', 'm.privilege_for', 'm.sr_no', 'm.is_legacy', ...ACTIONS.map((a) => `rp.can_${a}`));
  return rows.map((r) => ({
    moduleId: r.id,
    moduleKey: r.key,
    title: r.title,
    titleMr: r.title_mr,
    url: r.url,
    groupKey: r.group_key,
    privilegeFor: r.privilege_for,
    srNo: r.sr_no,
    isLegacy: bool(r.is_legacy),
    ...Object.fromEntries(ACTIONS.map((a) => [a, bool(r[`can_${a}`])])),
  }));
}

async function setPermissions(roleId, permissions) {
  await getRole(roleId);
  const moduleIds = new Set(await db('modules').pluck('id'));
  const unknown = permissions.filter((p) => !moduleIds.has(p.moduleId)).map((p) => p.moduleId);
  if (unknown.length) throw ApiError.validation([{ field: 'permissions', message: `Unknown module id(s): ${unknown.join(', ')}` }]);

  await db.transaction(async (trx) => {
    await trx('role_permissions').where('role_id', roleId).del();
    const rows = permissions
      .filter((p) => ACTIONS.some((a) => p[a]))
      .map((p) => ({ role_id: roleId, module_id: p.moduleId, ...Object.fromEntries(ACTIONS.map((a) => [`can_${a}`, !!p[a]])) }));
    if (rows.length) await trx('role_permissions').insert(rows);
  });
  invalidate(roleId);
  return getPermissions(roleId);
}

module.exports = { listRoles, roleOptions, getRole, createRole, updateRole, setStatus, getPermissions, setPermissions };
