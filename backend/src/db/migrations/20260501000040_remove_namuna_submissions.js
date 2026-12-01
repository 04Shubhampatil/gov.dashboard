/**
 * Removes the citizen namuna applications feature added in 20260501000038_namuna_submissions.js:
 * drops `namuna_submissions` and deletes the `mobile-namuna` privilege module with its role grants.
 * `down` recreates exactly what migration 38 created.
 */
const VILLAGE_ROLES = ['sarpanch', 'deputy-sarpanch', 'gram-sevak', 'operator'];
const KEY = 'mobile-namuna';

exports.up = async (knex) => {
  const mod = await knex('modules').where({ key: KEY }).first('id');
  if (mod) {
    await knex('role_permissions').where('module_id', mod.id).del();
    await knex('modules').where('id', mod.id).del();
  }
  await knex.schema.dropTableIfExists('namuna_submissions');
};

exports.down = async (knex) => {
  if (!(await knex.schema.hasTable('namuna_submissions'))) {
    await knex.schema.createTable('namuna_submissions', (t) => {
      t.increments('id').unsigned();
      t.integer('grampanchayat_id').unsigned().notNullable().references('grampanchayats.id').onDelete('CASCADE');
      t.integer('citizen_id').unsigned().nullable().references('citizens.id').onDelete('SET NULL');
      t.string('form_key', 10).notNullable(); // n1 … n33
      t.string('namuna_no', 6).notNullable();
      t.string('title', 300).notNullable();
      t.string('mobile', 15).nullable();
      t.json('data').notNullable();
      t.json('display').notNullable();
      t.string('status', 20).notNullable().defaultTo('pending'); // pending | approved | rejected
      t.string('ref_no', 30).nullable();
      t.string('remark', 500).nullable();
      t.integer('decided_by').unsigned().nullable().references('users.id').onDelete('SET NULL');
      t.timestamp('decided_at').nullable();
      t.timestamps(true, true);
      t.index(['grampanchayat_id', 'form_key', 'status'], 'namuna_sub_gp_form_idx');
      t.index(['citizen_id'], 'namuna_sub_citizen_idx');
    });
  }

  const max = await knex('modules').max({ m: 'sort_order' }).first();
  if (!(await knex('modules').where({ key: KEY }).first('id'))) {
    await knex('modules').insert({ key: KEY, title: 'Namuna submissions from citizens (mobile)', title_mr: 'नागरिकांचे नमुना अर्ज', url: 'mobile/namuna', group_key: 'mobile_app', privilege_for: KEY, sort_order: Number(max?.m || 20000) + 1, sr_no: 8, is_legacy: 1 });
  }
  const mod = await knex('modules').where({ key: KEY }).first('id');
  for (const r of await knex('roles').whereIn('slug', VILLAGE_ROLES).select('id')) {
    if (!(await knex('role_permissions').where({ role_id: r.id, module_id: mod.id }).first('role_id'))) {
      await knex('role_permissions').insert({ role_id: r.id, module_id: mod.id, can_list: 1, can_create: 1, can_edit: 1, can_view: 1, can_delete: 0, can_toggle: 0 });
    }
  }
};
