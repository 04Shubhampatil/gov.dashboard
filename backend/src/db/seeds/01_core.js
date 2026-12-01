const bcrypt = require('bcryptjs');
const env = require('../../config/env');
const { MODULES, ACTIONS, SUPER_ADMIN_SLUG } = require('../../config/modules');

const ROLES = [
  { slug: SUPER_ADMIN_SLUG, name: 'Master Super Admin', name_mr: 'Super Admin', is_system: true },
  { slug: 'admin', name: 'Admin', name_mr: 'Admin', is_system: true },
  { slug: 'sarpanch', name: 'Sarpanch', name_mr: 'सरपंच', is_system: true },
  { slug: 'deputy-sarpanch', name: 'Deputy Sarpanch', name_mr: 'उपसरपंच', is_system: true },
  { slug: 'gram-sevak', name: 'Gram Sevak', name_mr: 'ग्रामसेवक', is_system: true },
  { slug: 'member', name: 'Member', name_mr: 'सदस्य', is_system: true },
  { slug: 'operator', name: 'Operator', name_mr: 'ऑपरेटर', is_system: true },
];

/** Default privileges per role (super admin bypasses checks and needs none). */
const all = Object.fromEntries(ACTIONS.map((a) => [a, true]));
const readOnly = { list: true, view: true };
// Legacy e-Gram modules (key legacy-*) start without grants; assign them from the privilege matrix.
const panelOnly = (fn) => (key) => (key.startsWith('legacy-') ? null : fn(key));
const DEFAULTS = {
  admin: (key) => (key === 'privileges' ? readOnly : all),
  sarpanch: () => readOnly,
  'deputy-sarpanch': () => readOnly,
  'gram-sevak': (key) => (key === 'privileges' ? null : readOnly),
  member: (key) => (key === 'dashboard' ? readOnly : null),
  operator: (key) => (['users', 'grampanchayat', 'dashboard'].includes(key) ? { list: true, view: true, create: true, edit: true } : null),
};

/** Idempotent: safe to run repeatedly; never overwrites an existing admin password. */
exports.seed = async (knex) => {
  await knex('roles').insert(ROLES).onConflict('slug').merge(['name', 'name_mr', 'is_system']);

  const modules = MODULES.map((m) => ({
    key: m.key, title: m.title, title_mr: m.titleMr, url: m.url, group_key: m.groupKey, privilege_for: m.privilegeFor, sort_order: m.sortOrder,
    sr_no: m.srNo, is_legacy: m.isLegacy, legacy_id: m.legacyId,
  }));
  await knex('modules').insert(modules).onConflict('key').merge();

  const roleIds = Object.fromEntries((await knex('roles').select('id', 'slug')).map((r) => [r.slug, r.id]));
  const moduleRows = await knex('modules').select('id', 'key');

  for (const [slug, fn] of Object.entries(DEFAULTS)) {
    const roleId = roleIds[slug];
    const existing = await knex('role_permissions').where('role_id', roleId).first();
    if (existing) continue; // don't clobber privileges edited through the UI
    const rows = moduleRows
      .map((m) => ({ m, p: panelOnly(fn)(m.key) }))
      .filter(({ p }) => p)
      .map(({ m, p }) => ({ role_id: roleId, module_id: m.id, ...Object.fromEntries(ACTIONS.map((a) => [`can_${a}`, !!p[a]])) }));
    if (rows.length) await knex('role_permissions').insert(rows);
  }

  const admin = await knex('users').where('username', 'superadmin').whereNull('deleted_at').first('id');
  if (!admin) {
    await knex('users').insert({
      role_id: roleIds[SUPER_ADMIN_SLUG],
      username: 'superadmin',
      username_key: 'superadmin',
      email: env.seedAdminEmail,
      email_key: env.seedAdminEmail,
      password_hash: await bcrypt.hash(env.seedAdminPassword, 10),
      full_name: 'Super Admin',
      mobile: '9999999999',
      gender: 'other',
    });
  }
};
