/**
 * Mobile app (आपले सरकार ई-ग्राम) — features the old eGram Android app had and the web system did not:
 *   otp_codes               one-time login codes (mobile + village)
 *   citizens                citizen accounts (login by mobile OTP, one per village)
 *   citizen_sessions        citizen login sessions (opaque bearer token, revocable)
 *   property_verifications  field verification of a property (GPS, condition, amenities)
 *   mobile_photos           photos attached to verifications / grievances / resolutions
 *   certificate_requests    दाखले: birth, death, marriage, no-dues, property
 *   grievances              तक्रारी from citizens, resolved by staff
 *   sabhas                  ग्रामसभा / मासिक सभा schedule
 *   gp_notices              जाहिराती व सूचना
 *   gp_profiles             village profile shown to citizens and guests (population, facilities)
 * Also registers privilege modules for the new screens and grants them to the village roles.
 */
const MODULES = [
  ['mobile-verification', 'Property verification (mobile)', 'मालमत्ता पडताळणी', 'mobile/verification', 1],
  ['mobile-certificates', 'Certificates (mobile)', 'दाखले व प्रमाणपत्रे', 'mobile/certificates', 2],
  ['mobile-grievances', 'Grievances (mobile)', 'तक्रारी', 'mobile/grievances', 3],
  ['mobile-sabha', 'Gram sabha (mobile)', 'सभा', 'mobile/sabha', 4],
  ['mobile-notices', 'Notices (mobile)', 'जाहिराती व सूचना', 'mobile/notices', 5],
  ['mobile-gp-profile', 'Village profile (mobile)', 'ग्रामपंचायत माहिती', 'mobile/gp-profile', 6],
];
const VILLAGE_ROLES = ['sarpanch', 'deputy-sarpanch', 'gram-sevak', 'operator'];

exports.up = async (knex) => {
  await knex.schema.createTable('otp_codes', (t) => {
    t.increments('id').unsigned();
    t.string('mobile', 15).notNullable();
    t.string('purpose', 20).notNullable(); // citizen | staff
    t.integer('grampanchayat_id').unsigned().notNullable().references('grampanchayats.id').onDelete('CASCADE');
    t.integer('user_id').unsigned().nullable().references('users.id').onDelete('CASCADE');
    t.string('code_hash', 64).notNullable();
    t.tinyint('attempts').unsigned().notNullable().defaultTo(0);
    t.timestamp('expires_at').notNullable();
    t.timestamp('used_at').nullable();
    t.string('ip', 45).nullable();
    t.timestamp('created_at').notNullable().defaultTo(knex.fn.now());
    t.index(['mobile', 'grampanchayat_id', 'purpose']);
  });

  await knex.schema.createTable('citizens', (t) => {
    t.increments('id').unsigned();
    t.integer('grampanchayat_id').unsigned().notNullable().references('grampanchayats.id').onDelete('RESTRICT');
    t.string('mobile', 15).notNullable();
    t.string('name_en', 150).nullable();
    t.string('name_mr', 150).nullable();
    t.string('email', 150).nullable();
    t.string('address', 255).nullable();
    t.boolean('is_active').notNullable().defaultTo(true);
    t.timestamp('last_login_at').nullable();
    t.timestamps(true, true);
    t.unique(['grampanchayat_id', 'mobile']);
  });

  await knex.schema.createTable('citizen_sessions', (t) => {
    t.increments('id').unsigned();
    t.integer('citizen_id').unsigned().notNullable().references('citizens.id').onDelete('CASCADE');
    t.string('token_hash', 64).notNullable().unique();
    t.string('device_name', 100).nullable();
    t.timestamp('expires_at').notNullable();
    t.timestamp('revoked_at').nullable();
    t.timestamp('created_at').notNullable().defaultTo(knex.fn.now());
  });

  await knex.schema.createTable('property_verifications', (t) => {
    t.increments('id').unsigned();
    t.integer('grampanchayat_id').unsigned().notNullable().references('grampanchayats.id').onDelete('CASCADE');
    t.integer('property_id').unsigned().notNullable().references('properties.id').onDelete('CASCADE');
    t.string('condition', 20).nullable(); // good | average | dilapidated | incomplete
    t.string('construction_type', 20).nullable(); // pakka | semi_pakka | kachcha | commercial
    t.boolean('has_water').nullable();
    t.boolean('has_toilet').nullable();
    t.boolean('has_electricity').nullable();
    t.boolean('has_drainage').nullable();
    t.string('remarks', 500).nullable();
    t.decimal('latitude', 10, 7).nullable();
    t.decimal('longitude', 10, 7).nullable();
    t.decimal('altitude', 8, 2).nullable();
    t.decimal('accuracy', 8, 2).nullable();
    t.boolean('qr_scanned').notNullable().defaultTo(false);
    t.integer('verified_by').unsigned().nullable().references('users.id').onDelete('SET NULL');
    t.timestamp('created_at').notNullable().defaultTo(knex.fn.now());
    t.index(['grampanchayat_id', 'property_id']);
  });

  await knex.schema.createTable('mobile_photos', (t) => {
    t.increments('id').unsigned();
    t.integer('grampanchayat_id').unsigned().notNullable().references('grampanchayats.id').onDelete('CASCADE');
    t.string('owner_type', 30).notNullable(); // verification | grievance | grievance_resolution
    t.integer('owner_id').unsigned().notNullable();
    t.string('file_name', 100).notNullable();
    t.string('label', 50).nullable();
    t.timestamp('created_at').notNullable().defaultTo(knex.fn.now());
    t.index(['owner_type', 'owner_id']);
  });

  await knex.schema.createTable('certificate_requests', (t) => {
    t.increments('id').unsigned();
    t.integer('grampanchayat_id').unsigned().notNullable().references('grampanchayats.id').onDelete('CASCADE');
    t.integer('citizen_id').unsigned().nullable().references('citizens.id').onDelete('SET NULL');
    t.string('type', 20).notNullable(); // birth | death | marriage | no_dues | property
    t.integer('property_id').unsigned().nullable().references('properties.id').onDelete('SET NULL');
    t.integer('financial_year_id').unsigned().nullable().references('financial_years.id').onDelete('SET NULL');
    t.string('registration_no', 30).nullable();
    t.string('registration_year', 10).nullable();
    t.string('applicant_name_en', 150).notNullable();
    t.string('applicant_name_mr', 150).nullable();
    t.string('father_name', 150).nullable();
    t.string('mobile', 15).nullable();
    t.string('email', 150).nullable();
    t.string('aadhaar', 12).nullable();
    t.json('details').nullable(); // type-specific fields (dates, places, spouse…)
    t.decimal('fee', 10, 2).notNullable().defaultTo(20);
    t.string('status', 20).notNullable().defaultTo('pending'); // pending | approved | rejected
    t.string('certificate_no', 30).nullable();
    t.string('remark', 500).nullable();
    t.integer('created_by').unsigned().nullable().references('users.id').onDelete('SET NULL');
    t.integer('decided_by').unsigned().nullable().references('users.id').onDelete('SET NULL');
    t.timestamp('decided_at').nullable();
    t.timestamps(true, true);
    t.index(['grampanchayat_id', 'status']);
  });

  await knex.schema.createTable('grievances', (t) => {
    t.increments('id').unsigned();
    t.integer('grampanchayat_id').unsigned().notNullable().references('grampanchayats.id').onDelete('CASCADE');
    t.integer('citizen_id').unsigned().nullable().references('citizens.id').onDelete('SET NULL');
    t.string('name_en', 150).notNullable();
    t.string('name_mr', 150).nullable();
    t.string('address', 255).nullable();
    t.string('mobile', 15).nullable();
    t.string('email', 150).nullable();
    t.string('category', 40).notNullable(); // road | water | garbage | electricity | drainage | other
    t.string('description', 1000).notNullable();
    t.decimal('latitude', 10, 7).nullable();
    t.decimal('longitude', 10, 7).nullable();
    t.string('status', 20).notNullable().defaultTo('pending'); // pending | resolved
    t.string('resolution_remark', 1000).nullable();
    t.decimal('resolution_latitude', 10, 7).nullable();
    t.decimal('resolution_longitude', 10, 7).nullable();
    t.integer('resolved_by').unsigned().nullable().references('users.id').onDelete('SET NULL');
    t.timestamp('resolved_at').nullable();
    t.timestamps(true, true);
    t.index(['grampanchayat_id', 'status']);
  });

  await knex.schema.createTable('sabhas', (t) => {
    t.increments('id').unsigned();
    t.integer('grampanchayat_id').unsigned().notNullable().references('grampanchayats.id').onDelete('CASCADE');
    t.string('type', 30).notNullable(); // gram_sabha | masik | vishesh | mahila
    t.string('title', 200).notNullable();
    t.date('sabha_date').notNullable();
    t.string('sabha_time', 10).nullable();
    t.string('venue', 200).nullable();
    t.text('agenda').nullable();
    t.string('status', 20).notNullable().defaultTo('scheduled'); // scheduled | completed | cancelled
    t.integer('present_count').unsigned().nullable();
    t.text('minutes').nullable();
    t.integer('created_by').unsigned().nullable().references('users.id').onDelete('SET NULL');
    t.timestamps(true, true);
    t.index(['grampanchayat_id', 'sabha_date']);
  });

  await knex.schema.createTable('gp_notices', (t) => {
    t.increments('id').unsigned();
    t.integer('grampanchayat_id').unsigned().notNullable().references('grampanchayats.id').onDelete('CASCADE');
    t.string('title', 300).notNullable();
    t.text('body').nullable();
    t.boolean('is_active').notNullable().defaultTo(true);
    t.integer('created_by').unsigned().nullable().references('users.id').onDelete('SET NULL');
    t.timestamps(true, true);
  });

  await knex.schema.createTable('gp_profiles', (t) => {
    t.integer('grampanchayat_id').unsigned().primary().references('grampanchayats.id').onDelete('CASCADE');
    t.integer('population_male').unsigned().nullable();
    t.integer('population_female').unsigned().nullable();
    t.integer('households').unsigned().nullable();
    t.json('facilities').nullable(); // ["अंगणवाडी सुविधा", "प्राथमिक शाळा", …]
    t.text('about').nullable();
    t.string('office_phone', 20).nullable();
    t.string('office_hours', 100).nullable();
    t.integer('updated_by').unsigned().nullable().references('users.id').onDelete('SET NULL');
    t.timestamps(true, true);
  });

  // privilege modules for the new screens, in their own group on the Privileges page
  const max = await knex('modules').max({ m: 'sort_order' }).first();
  let order = Number(max?.m || 20000);
  for (const [key, title, titleMr, url, sr] of MODULES) {
    if (await knex('modules').where({ key }).first('id')) continue;
    order += 1;
    await knex('modules').insert({ key, title, title_mr: titleMr, url, group_key: 'mobile_app', privilege_for: key, sort_order: order, sr_no: sr, is_legacy: 1 });
  }
  const mods = await knex('modules').whereIn('key', MODULES.map((m) => m[0])).select('id');
  const roles = await knex('roles').whereIn('slug', VILLAGE_ROLES).select('id');
  for (const r of roles) {
    for (const m of mods) {
      const has = await knex('role_permissions').where({ role_id: r.id, module_id: m.id }).first('role_id');
      if (!has) await knex('role_permissions').insert({ role_id: r.id, module_id: m.id, can_list: 1, can_create: 1, can_edit: 1, can_view: 1, can_delete: 1, can_toggle: 1 });
    }
  }
};

exports.down = async (knex) => {
  const mods = await knex('modules').whereIn('key', MODULES.map((m) => m[0])).pluck('id');
  if (mods.length) {
    await knex('role_permissions').whereIn('module_id', mods).del();
    await knex('modules').whereIn('id', mods).del();
  }
  for (const t of ['gp_profiles', 'gp_notices', 'sabhas', 'grievances', 'certificate_requests', 'mobile_photos', 'property_verifications', 'citizen_sessions', 'citizens', 'otp_codes']) {
    await knex.schema.dropTableIfExists(t);
  }
};
