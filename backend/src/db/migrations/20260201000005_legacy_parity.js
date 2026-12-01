const { isPg, updatedAtDefault } = require('../dialect');
/**
 * Legacy feature parity (docs/PARITY.md):
 * - users: email becomes the required unique identifier (replaces Surname), all legacy
 *   operator/CSC/bank/GP-status fields, GP-users form fields, verification + profile picture
 * - masters: extra columns for milkat type, main and sub account heads
 * - light & health tax becomes a rate table (was a name-only master)
 * - depreciation per building type with calculation value
 * - modules: legacy privilege catalogue columns
 * - pincode lookup cache
 */
exports.up = async (knex) => {
  // ---------- users ----------
  await knex.schema.alterTable('users', (t) => {
    t.string('email_key', 150).nullable().unique(); // lower(email) for live rows, NULL when soft-deleted
    t.string('first_name', 60).nullable();
    t.string('middle_name', 60).nullable();
    t.enu('gp_status', ['single', 'cluster']).notNullable().defaultTo('single');
    // operator / CSC block
    t.string('lgd_id', 30).nullable();
    t.decimal('percentage', 6, 2).nullable();
    t.string('unique_no', 50).nullable();
    t.string('csc_id', 12).nullable().index();
    t.date('csc_created_on').nullable();
    t.boolean('csc_active').nullable();
    t.string('csc2_id', 50).nullable();
    t.string('len1', 50).nullable();
    t.string('len2', 50).nullable();
    // bank
    t.string('bank_name', 120).nullable();
    t.string('bank_branch', 120).nullable();
    t.string('bank_account_no', 30).nullable();
    t.string('ifsc', 11).nullable();
    // GP-users form
    t.string('pincode', 6).nullable();
    t.string('state', 80).nullable();
    t.string('district_name', 80).nullable();
    t.string('taluka', 80).nullable();
    t.string('office_name', 120).nullable();
    t.string('address', 500).nullable();
    t.string('profile_pic', 255).nullable();
    t.boolean('is_verified').notNullable().defaultTo(true);
    t.boolean('must_change_password').notNullable().defaultTo(false);
  });
  const pg = isPg(knex);
  await knex.raw(pg ? 'ALTER TABLE users ALTER COLUMN username DROP NOT NULL' : 'ALTER TABLE users MODIFY username VARCHAR(60) NULL');
  await knex.raw("UPDATE users SET marital_status = NULL WHERE marital_status NOT IN ('married')");
  if (pg) {
    await knex.raw('ALTER TABLE users DROP CONSTRAINT IF EXISTS users_marital_status_check');
    await knex.raw("ALTER TABLE users ADD CONSTRAINT users_marital_status_check CHECK (marital_status IN ('married','unmarried'))");
  } else await knex.raw("ALTER TABLE users MODIFY marital_status ENUM('married','unmarried') NULL");
  // Backfill keys for existing rows; give legacy rows without email a placeholder so the column can be required.
  await knex.raw("UPDATE users SET email = CONCAT(COALESCE(username, CONCAT('user', id)), '@example.invalid') WHERE email IS NULL OR email = ''");
  await knex.raw('UPDATE users SET email = LOWER(TRIM(email))');
  await knex.raw('UPDATE users SET email_key = email WHERE deleted_at IS NULL');
  await knex.raw(pg ? 'ALTER TABLE users ALTER COLUMN email SET NOT NULL' : 'ALTER TABLE users MODIFY email VARCHAR(150) NOT NULL');

  // ---------- masters ----------
  await knex.schema.alterTable('m_milkat_types', (t) => {
    t.decimal('min_rate', 12, 2).nullable();
    t.decimal('max_rate', 12, 2).nullable();
    t.decimal('construction_rate', 12, 2).nullable();
  });
  await knex.schema.alterTable('m_mukhya_lekhashirsh', (t) => {
    t.enu('transaction_type', ['jama', 'kharch']).nullable();
    t.integer('fund_id').unsigned().nullable().references('m_fund_names.id').onDelete('RESTRICT');
    t.index(['transaction_type', 'fund_id']);
  });
  await knex.schema.alterTable('m_up_lekhashirsh', (t) => {
    t.enu('transaction_type', ['jama', 'kharch']).nullable();
    t.integer('fund_id').unsigned().nullable().references('m_fund_names.id').onDelete('RESTRICT');
    t.integer('mukhya_id').unsigned().nullable().references('m_mukhya_lekhashirsh.id').onDelete('RESTRICT');
    t.string('account_head_no', 50).nullable();
    t.boolean('is_other').notNullable().defaultTo(false);
  });

  // ---------- light & health tax ----------
  await knex.schema.dropTableIfExists('m_light_water_taxes');
  await knex.schema.createTable('light_water_taxes', (t) => {
    t.increments('id').unsigned();
    t.integer('district_id').unsigned().notNullable().references('districts.id').onDelete('RESTRICT');
    t.integer('financial_year_id').unsigned().notNullable().references('financial_years.id').onDelete('RESTRICT');
    t.date('resolution_date').notNullable(); // ठराव दिनांक
    t.string('resolution_no', 60).notNullable(); // ठराव क्रमांक
    t.enu('tax_type', ['arogya', 'light']).notNullable(); // आरोग्य / दिवाबत्ती
    t.integer('from_sqft').unsigned().notNullable();
    t.integer('to_sqft').unsigned().notNullable();
    t.decimal('min_rate', 12, 2).notNullable();
    t.decimal('max_rate', 12, 2).notNullable();
    t.integer('created_by').unsigned().nullable();
    t.integer('updated_by').unsigned().nullable();
    t.timestamp('created_at').notNullable().defaultTo(knex.fn.now());
    t.timestamp('updated_at').notNullable().defaultTo(updatedAtDefault(knex));
    t.unique(['district_id', 'financial_year_id', 'tax_type', 'from_sqft'], { indexName: 'uq_lwt_district_year_type_slab' });
  });

  // ---------- depreciation ----------
  await knex('depreciation_rates').del(); // sample data only; re-seeded per building type
  await knex.schema.alterTable('depreciation_rates', (t) => {
    t.integer('milkat_type_id').unsigned().notNullable().references('m_milkat_types.id').onDelete('RESTRICT');
    t.renameColumn('rate', 'percentage');
    t.decimal('calculation_value', 8, 4).notNullable().defaultTo(0);
    t.index(['milkat_type_id', 'from_age']);
  });
  await knex.raw(pg ? 'ALTER TABLE depreciation_rates ALTER COLUMN to_age SET NOT NULL' : 'ALTER TABLE depreciation_rates MODIFY to_age INT UNSIGNED NOT NULL');

  // ---------- modules ----------
  await knex.schema.alterTable('modules', (t) => {
    t.integer('sr_no').unsigned().nullable();
    t.boolean('is_legacy').notNullable().defaultTo(false);
    t.integer('legacy_id').unsigned().nullable();
  });

  // ---------- pincode cache ----------
  await knex.schema.createTable('pincode_cache', (t) => {
    t.string('pincode', 6).primary();
    t.json('payload').notNullable();
    t.timestamp('fetched_at').notNullable().defaultTo(knex.fn.now());
  });
};

exports.down = async (knex) => {
  await knex.schema.dropTableIfExists('pincode_cache');
  await knex.schema.alterTable('modules', (t) => {
    t.dropColumn('sr_no');
    t.dropColumn('is_legacy');
    t.dropColumn('legacy_id');
  });
  await knex('depreciation_rates').del();
  await knex.schema.alterTable('depreciation_rates', (t) => {
    t.dropForeign(['milkat_type_id']);
    t.dropIndex(['milkat_type_id', 'from_age']);
    t.dropColumn('milkat_type_id');
    t.dropColumn('calculation_value');
    t.renameColumn('percentage', 'rate');
  });
  const pg = isPg(knex);
  await knex.raw(pg ? 'ALTER TABLE depreciation_rates ALTER COLUMN to_age DROP NOT NULL' : 'ALTER TABLE depreciation_rates MODIFY to_age INT UNSIGNED NULL');
  await knex.schema.dropTableIfExists('light_water_taxes');
  await knex.schema.alterTable('m_up_lekhashirsh', (t) => {
    t.dropForeign(['fund_id']);
    t.dropForeign(['mukhya_id']);
    for (const c of ['transaction_type', 'fund_id', 'mukhya_id', 'account_head_no', 'is_other']) t.dropColumn(c);
  });
  await knex.schema.alterTable('m_mukhya_lekhashirsh', (t) => {
    t.dropForeign(['fund_id']);
    t.dropIndex(['transaction_type', 'fund_id']);
    t.dropColumn('transaction_type');
    t.dropColumn('fund_id');
  });
  await knex.schema.alterTable('m_milkat_types', (t) => {
    for (const c of ['min_rate', 'max_rate', 'construction_rate']) t.dropColumn(c);
  });
  await knex.raw(pg ? 'ALTER TABLE users ALTER COLUMN email DROP NOT NULL' : 'ALTER TABLE users MODIFY email VARCHAR(150) NULL');
  if (pg) {
    await knex.raw('ALTER TABLE users DROP CONSTRAINT IF EXISTS users_marital_status_check');
    await knex.raw("ALTER TABLE users ADD CONSTRAINT users_marital_status_check CHECK (marital_status IN ('single','married','widowed','divorced'))");
  } else await knex.raw("ALTER TABLE users MODIFY marital_status ENUM('single','married','widowed','divorced') NULL");
  await knex.raw("UPDATE users SET username = CONCAT('user', id) WHERE username IS NULL");
  await knex.raw(pg ? 'ALTER TABLE users ALTER COLUMN username SET NOT NULL' : 'ALTER TABLE users MODIFY username VARCHAR(60) NOT NULL');
  await knex.schema.alterTable('users', (t) => {
    for (const c of [
      'email_key', 'first_name', 'middle_name', 'gp_status', 'lgd_id', 'percentage', 'unique_no', 'csc_id',
      'csc_created_on', 'csc_active', 'csc2_id', 'len1', 'len2', 'bank_name', 'bank_branch', 'bank_account_no', 'ifsc',
      'pincode', 'state', 'district_name', 'taluka', 'office_name', 'address', 'profile_pic', 'is_verified', 'must_change_password',
    ]) t.dropColumn(c);
  });
};
