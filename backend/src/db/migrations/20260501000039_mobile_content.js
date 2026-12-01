/**
 * Mobile app, part 4 — what the old eGram app showed on the citizen home and staff profile:
 *   mobile_banners   home-screen banner slider, per village (title, description, image)
 *   mobile_places    "places to visit" (पर्यटन स्थळे) slider, per village
 *   gp_profiles.area_sq_km      village area for the home-screen stats
 *   users.full_name_mr          Marathi display name an officer can set from the app
 * Registers the `mobile-content` privilege module (website page "ॲप बॅनर व पर्यटन स्थळे") and grants it
 * to the same village roles as `mobile-namuna`.
 */
const VILLAGE_ROLES = ['sarpanch', 'deputy-sarpanch', 'gram-sevak', 'operator'];
const KEY = 'mobile-content';

exports.up = async (knex) => {
  await knex.schema.createTable('mobile_banners', (t) => {
    t.increments('id').unsigned();
    t.integer('grampanchayat_id').unsigned().notNullable().references('grampanchayats.id').onDelete('CASCADE');
    t.string('title', 200).notNullable();
    t.string('description', 500).nullable();
    t.string('image_file', 100).nullable(); // file name under uploads/
    t.integer('sort_order').notNullable().defaultTo(0);
    t.boolean('is_active').notNullable().defaultTo(true);
    t.integer('created_by').unsigned().nullable().references('users.id').onDelete('SET NULL');
    t.integer('updated_by').unsigned().nullable().references('users.id').onDelete('SET NULL');
    t.timestamps(true, true);
    t.index(['grampanchayat_id', 'is_active', 'sort_order'], 'mobile_banners_gp_idx');
  });

  await knex.schema.createTable('mobile_places', (t) => {
    t.increments('id').unsigned();
    t.integer('grampanchayat_id').unsigned().notNullable().references('grampanchayats.id').onDelete('CASCADE');
    t.string('name', 200).notNullable(); // Marathi name (shown in the app)
    t.string('name_en', 200).nullable();
    t.string('category', 100).nullable(); // मंदिर, धरण, किल्ला …
    t.text('description').nullable();
    t.string('image_file', 100).nullable();
    t.integer('sort_order').notNullable().defaultTo(0);
    t.boolean('is_active').notNullable().defaultTo(true);
    t.integer('created_by').unsigned().nullable().references('users.id').onDelete('SET NULL');
    t.integer('updated_by').unsigned().nullable().references('users.id').onDelete('SET NULL');
    t.timestamps(true, true);
    t.index(['grampanchayat_id', 'is_active', 'sort_order'], 'mobile_places_gp_idx');
  });

  if (!(await knex.schema.hasColumn('gp_profiles', 'area_sq_km'))) {
    await knex.schema.alterTable('gp_profiles', (t) => t.decimal('area_sq_km', 10, 2).nullable().after('households'));
  }
  if (!(await knex.schema.hasColumn('users', 'full_name_mr'))) {
    await knex.schema.alterTable('users', (t) => t.string('full_name_mr', 150).nullable().after('full_name'));
  }

  const max = await knex('modules').max({ m: 'sort_order' }).first();
  if (!(await knex('modules').where({ key: KEY }).first('id'))) {
    await knex('modules').insert({ key: KEY, title: 'App banners & places to visit (mobile)', title_mr: 'ॲप बॅनर व पर्यटन स्थळे', url: 'mobile/content', group_key: 'mobile_app', privilege_for: KEY, sort_order: Number(max?.m || 20000) + 1, sr_no: 9, is_legacy: 1 });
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
  if (await knex.schema.hasColumn('users', 'full_name_mr')) await knex.schema.alterTable('users', (t) => t.dropColumn('full_name_mr'));
  if (await knex.schema.hasColumn('gp_profiles', 'area_sq_km')) await knex.schema.alterTable('gp_profiles', (t) => t.dropColumn('area_sq_km'));
  await knex.schema.dropTableIfExists('mobile_places');
  await knex.schema.dropTableIfExists('mobile_banners');
};
