/**
 * Mobile app, part 2 — features of the original eGram app's "Add Register" and "Sabha" tabs:
 *   civil_registers       जन्म / मृत्यू / विवाह नोंदवही (type-specific fields in `data`, photos in mobile_photos)
 *   sabha_attendance      who attended a sabha (present / absent)
 *   sabha_resolutions     ठराव: subject, proposer (सूचक), seconder (अनुमोदक), votes, approved / rejected
 * Registers get their own privilege module; sabha attendance and resolutions use the existing mobile-sabha module.
 */
const VILLAGE_ROLES = ['sarpanch', 'deputy-sarpanch', 'gram-sevak', 'operator'];

exports.up = async (knex) => {
  await knex.schema.createTable('civil_registers', (t) => {
    t.increments('id').unsigned();
    t.integer('grampanchayat_id').unsigned().notNullable().references('grampanchayats.id').onDelete('CASCADE');
    t.string('type', 20).notNullable(); // birth | death | marriage
    t.string('register_no', 30).notNullable();
    t.string('registration_year', 4).notNullable();
    t.date('registration_date').notNullable();
    t.string('primary_name', 200).notNullable(); // child / deceased / husband — for lists and search
    t.string('secondary_name', 200).nullable(); // father / father-or-husband / wife
    t.date('event_date').nullable(); // birth / death / wedding date
    t.json('data').nullable();
    t.string('status', 20).notNullable().defaultTo('draft'); // draft | verified
    t.integer('verified_by').unsigned().nullable().references('users.id').onDelete('SET NULL');
    t.timestamp('verified_at').nullable();
    t.integer('created_by').unsigned().nullable().references('users.id').onDelete('SET NULL');
    t.timestamps(true, true);
    t.unique(['grampanchayat_id', 'type', 'registration_year', 'register_no'], { indexName: 'civil_registers_no_unique' });
    t.index(['grampanchayat_id', 'type'], 'civil_registers_gp_type_idx');
  });

  await knex.schema.createTable('sabha_attendance', (t) => {
    t.increments('id').unsigned();
    t.integer('sabha_id').unsigned().notNullable().references('sabhas.id').onDelete('CASCADE');
    t.string('name', 150).notNullable();
    t.string('designation', 80).nullable(); // सरपंच, सदस्य, ग्रामसेवक, ग्रामस्थ …
    t.boolean('is_present').notNullable().defaultTo(true);
    t.integer('sort_order').unsigned().notNullable().defaultTo(0);
  });

  await knex.schema.createTable('sabha_resolutions', (t) => {
    t.increments('id').unsigned();
    t.integer('sabha_id').unsigned().notNullable().references('sabhas.id').onDelete('CASCADE');
    t.string('tharav_no', 20).notNullable();
    t.string('subject', 300).notNullable(); // विषय
    t.text('description').nullable();
    t.string('proposer', 150).nullable(); // सूचक
    t.string('seconder', 150).nullable(); // अनुमोदक
    t.integer('votes_for').unsigned().nullable();
    t.integer('votes_against').unsigned().nullable();
    t.string('status', 20).notNullable().defaultTo('proposed'); // proposed | approved | rejected
    t.integer('decided_by').unsigned().nullable().references('users.id').onDelete('SET NULL');
    t.timestamp('decided_at').nullable();
    t.timestamps(true, true);
  });

  const max = await knex('modules').max({ m: 'sort_order' }).first();
  if (!(await knex('modules').where({ key: 'mobile-registers' }).first('id'))) {
    await knex('modules').insert({ key: 'mobile-registers', title: 'Birth / death / marriage registers (mobile)', title_mr: 'जन्म / मृत्यू / विवाह नोंदवही', url: 'mobile/registers', group_key: 'mobile_app', privilege_for: 'mobile-registers', sort_order: Number(max?.m || 20000) + 1, sr_no: 7, is_legacy: 1 });
  }
  const mod = await knex('modules').where({ key: 'mobile-registers' }).first('id');
  for (const r of await knex('roles').whereIn('slug', VILLAGE_ROLES).select('id')) {
    if (!(await knex('role_permissions').where({ role_id: r.id, module_id: mod.id }).first('role_id'))) {
      await knex('role_permissions').insert({ role_id: r.id, module_id: mod.id, can_list: 1, can_create: 1, can_edit: 1, can_view: 1, can_delete: 1, can_toggle: 1 });
    }
  }
};

exports.down = async (knex) => {
  const mod = await knex('modules').where({ key: 'mobile-registers' }).first('id');
  if (mod) {
    await knex('role_permissions').where('module_id', mod.id).del();
    await knex('modules').where('id', mod.id).del();
  }
  await knex.schema.dropTableIfExists('sabha_resolutions');
  await knex.schema.dropTableIfExists('sabha_attendance');
  await knex.schema.dropTableIfExists('civil_registers');
};
