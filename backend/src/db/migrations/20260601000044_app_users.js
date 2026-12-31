/**
 * ॲप वापरकर्ते — website list of the citizens who sign in to the mobile app (egram/mobileUsers.js).
 * Registers the `mobile-users` privilege module and grants it to the same village roles as the other `mobile-*` modules.
 */
const VILLAGE_ROLES = ['sarpanch', 'deputy-sarpanch', 'gram-sevak', 'operator'];
const KEY = 'mobile-users';

exports.up = async (knex) => {
  const max = await knex('modules').max({ m: 'sort_order' }).first();
  if (!(await knex('modules').where({ key: KEY }).first('id'))) {
    await knex('modules').insert({ key: KEY, title: 'App users (mobile)', title_mr: 'ॲप वापरकर्ते', url: 'mobile/users', group_key: 'mobile_app', privilege_for: KEY, sort_order: Number(max?.m || 20000) + 1, sr_no: 10, is_legacy: 1 });
  }
  const mod = await knex('modules').where({ key: KEY }).first('id');
  for (const r of await knex('roles').whereIn('slug', VILLAGE_ROLES).select('id')) {
    if (!(await knex('role_permissions').where({ role_id: r.id, module_id: mod.id }).first('role_id'))) {
      await knex('role_permissions').insert({ role_id: r.id, module_id: mod.id, can_list: 1, can_create: 1, can_edit: 1, can_view: 1, can_delete: 1, can_toggle: 1 });
    }
  }
};

exports.down = async (knex) => {
  const mod = await knex('modules').where({ key: KEY }).first('id');
  if (mod) {
    await knex('role_permissions').where('module_id', mod.id).del();
    await knex('modules').where('id', mod.id).del();
  }
};
