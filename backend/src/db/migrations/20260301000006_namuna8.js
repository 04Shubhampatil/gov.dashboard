const { updatedAtDefault } = require('../dialect');
/**
 * नमुना क्रमांक ८ — property (assessment) register of a gram panchayat.
 *
 * Every table here is scoped to one gram panchayat (grampanchayat_id) and soft-deleted (deleted_at).
 * Village-level masters (period, ward, road, persons, rates) feed the property form; the tax of each
 * property is computed on the server from those rates (see modules/egram/n8.tax.js) and stored with it.
 */

const audit = (t, knex) => {
  t.boolean('is_active').notNullable().defaultTo(true);
  t.integer('created_by').unsigned().nullable();
  t.integer('updated_by').unsigned().nullable();
  t.timestamp('created_at').notNullable().defaultTo(knex.fn.now());
  t.timestamp('updated_at').notNullable().defaultTo(updatedAtDefault(knex));
  t.timestamp('deleted_at').nullable();
};
const gp = (t) => t.integer('grampanchayat_id').unsigned().notNullable().references('grampanchayats.id').onDelete('RESTRICT');

exports.up = async (knex) => {
  // ---- additions to statewide masters used by the tax formula ----
  await knex.schema.alterTable('m_malmatta_wapar', (t) => {
    t.decimal('weightage', 6, 2).nullable(); // भारांक (usage factor); NULL = 1
  });
  await knex.schema.alterTable('m_kar_exempted_buildings', (t) => {
    t.decimal('exempt_percentage', 5, 2).nullable(); // करातून सूट %; NULL = 0
  });
  await knex.schema.alterTable('m_milkat_types', (t) => {
    t.boolean('is_open_land').notNullable().defaultTo(false); // पडसर/खुली जागा: taxed on land value only
  });
  await knex('m_milkat_types').where('name', 'like', '%खुली जागा%').update({ is_open_land: true });

  // ---- village-level masters ----
  await knex.schema.createTable('gp_periods', (t) => {
    t.increments('id').unsigned();
    gp(t);
    // कालावधी कारण
    t.enu('cause', ['namuna8', 'karyakarini', 'gramvikas', 'kirkol', 'panipatti', 'daridrya']).notNullable();
    t.date('from_date').notNullable();
    t.date('to_date').notNullable();
    audit(t, knex);
    t.index(['grampanchayat_id', 'cause']);
  });

  await knex.schema.createTable('gp_wards', (t) => {
    t.increments('id').unsigned();
    gp(t);
    t.string('ward_no', 20).notNullable();
    t.string('name', 120).notNullable();
    audit(t, knex);
    t.index(['grampanchayat_id', 'ward_no']);
  });

  await knex.schema.createTable('gp_roads', (t) => {
    t.increments('id').unsigned();
    gp(t);
    t.string('name', 150).notNullable();
    audit(t, knex);
    t.index(['grampanchayat_id', 'name']);
  });

  // नवीन नाव नोंदणी — owners, occupants, tap holders
  await knex.schema.createTable('gp_persons', (t) => {
    t.increments('id').unsigned();
    gp(t);
    t.string('name', 150).notNullable();
    t.string('alias', 150).nullable();
    t.string('mobile', 10).nullable();
    t.string('aadhaar', 12).nullable();
    t.string('email', 150).nullable();
    t.enu('gender', ['male', 'female', 'other']).nullable();
    t.string('spouse_name', 150).nullable();
    t.string('spouse_aadhaar', 12).nullable();
    t.string('relation', 60).nullable();
    audit(t, knex);
    t.index(['grampanchayat_id', 'name']);
  });

  // मिळकत कर दर — the rate (per ₹1000 of capital value) the GP chose within the statewide range
  await knex.schema.createTable('gp_tax_rates', (t) => {
    t.increments('id').unsigned();
    gp(t);
    t.integer('period_id').unsigned().notNullable().references('gp_periods.id').onDelete('RESTRICT');
    t.integer('milkat_type_id').unsigned().notNullable().references('m_milkat_types.id').onDelete('RESTRICT');
    t.decimal('rate', 8, 2).notNullable();
    t.decimal('construction_rate', 12, 2).nullable(); // NULL = district construction rate
    audit(t, knex);
    t.index(['grampanchayat_id', 'period_id', 'milkat_type_id']);
  });

  // रेडीरेकनर दर — annual value rate per sq. m.
  await knex.schema.createTable('gp_rr_rates', (t) => {
    t.increments('id').unsigned();
    gp(t);
    t.integer('financial_year_id').unsigned().notNullable().references('financial_years.id').onDelete('RESTRICT');
    t.integer('part_type_id').unsigned().notNullable().references('m_readyreckoner_part_types.id').onDelete('RESTRICT');
    t.enu('land_type', ['land', 'building', 'office', 'shop', 'industrial']).notNullable();
    t.decimal('annual_rate', 12, 2).notNullable();
    audit(t, knex);
    t.index(['grampanchayat_id', 'financial_year_id']);
  });

  // पाणीपट्टी दर
  await knex.schema.createTable('gp_water_rates', (t) => {
    t.increments('id').unsigned();
    gp(t);
    t.integer('period_id').unsigned().notNullable().references('gp_periods.id').onDelete('RESTRICT');
    t.enu('water_type', ['general', 'none', 'special_domestic', 'special_commercial']).notNullable();
    t.enu('nal_size', ['half', 'three_quarter', 'one']).notNullable();
    t.decimal('min_rate', 12, 2).nullable();
    t.decimal('rate', 12, 2).notNullable();
    t.string('resolution_no', 60).nullable();
    t.date('resolution_date').nullable();
    audit(t, knex);
    t.index(['grampanchayat_id', 'period_id']);
  });

  // आरोग्य व दिवाबत्ती कर — rate per area slab
  await knex.schema.createTable('gp_light_health_rates', (t) => {
    t.increments('id').unsigned();
    gp(t);
    t.integer('period_id').unsigned().notNullable().references('gp_periods.id').onDelete('RESTRICT');
    t.enu('tax_type', ['arogya', 'light']).notNullable();
    t.integer('from_sqft').unsigned().notNullable();
    t.integer('to_sqft').unsigned().notNullable();
    t.decimal('min_rate', 12, 2).nullable();
    t.decimal('max_rate', 12, 2).nullable();
    t.decimal('rate', 12, 2).notNullable();
    t.string('resolution_no', 60).nullable();
    t.date('resolution_date').nullable();
    audit(t, knex);
    t.index(['grampanchayat_id', 'period_id', 'tax_type']);
  });

  // ---- the register ----
  await knex.schema.createTable('properties', (t) => {
    t.increments('id').unsigned();
    gp(t);
    t.integer('period_id').unsigned().notNullable().references('gp_periods.id').onDelete('RESTRICT');
    t.integer('ward_id').unsigned().notNullable().references('gp_wards.id').onDelete('RESTRICT');
    t.integer('road_id').unsigned().notNullable().references('gp_roads.id').onDelete('RESTRICT');
    t.string('property_no', 30).notNullable(); // मालमत्ता क्रमांक
    t.string('property_key', 40).nullable().unique(); // "<gp>:<no>" for live rows, NULL once deleted
    t.string('city_survey_no', 50).nullable();
    t.string('gat_no', 50).nullable();
    t.boolean('has_toilet').nullable();
    t.integer('owner_id').unsigned().notNullable().references('gp_persons.id').onDelete('RESTRICT');
    t.integer('spouse_id').unsigned().nullable().references('gp_persons.id').onDelete('RESTRICT');
    t.integer('occupant_id').unsigned().notNullable().references('gp_persons.id').onDelete('RESTRICT');
    t.integer('milkat_type_id').unsigned().nullable().references('m_milkat_types.id').onDelete('RESTRICT');
    t.string('other_info', 255).nullable(); // मिळकत इतर माहिती
    t.string('boundary_east', 150).nullable();
    t.string('boundary_west', 150).nullable();
    t.string('boundary_south', 150).nullable();
    t.string('boundary_north', 150).nullable();
    t.integer('exemption_id').unsigned().nullable().references('m_kar_exempted_buildings.id').onDelete('RESTRICT');
    t.integer('usage_id').unsigned().nullable().references('m_malmatta_wapar.id').onDelete('RESTRICT');
    t.integer('rr_rate_id').unsigned().nullable().references('gp_rr_rates.id').onDelete('RESTRICT');
    t.integer('part_type_id').unsigned().nullable().references('m_readyreckoner_part_types.id').onDelete('RESTRICT');
    t.tinyint('formula').unsigned().notNullable().defaultTo(1); // सूत्र १ = land + building, सूत्र २ = building only
    t.boolean('apply_water').notNullable().defaultTo(false);
    t.boolean('apply_light').notNullable().defaultTo(true);
    t.boolean('apply_health').notNullable().defaultTo(true);
    t.enu('water_type', ['general', 'none', 'special_domestic', 'special_commercial']).nullable();
    t.integer('nal_count').unsigned().nullable();
    t.enu('nal_size', ['half', 'three_quarter', 'one']).nullable();
    t.integer('nal_holder_id').unsigned().nullable().references('gp_persons.id').onDelete('RESTRICT');
    t.text('remarks').nullable(); // शेरा / बोजा नोंद
    // computed (server) — see n8.tax.js
    t.decimal('total_area_sqft', 12, 2).notNullable().defaultTo(0);
    t.decimal('valuation', 14, 2).notNullable().defaultTo(0);
    t.decimal('building_tax', 12, 2).notNullable().defaultTo(0);
    t.decimal('open_land_tax', 12, 2).notNullable().defaultTo(0);
    t.decimal('light_tax', 12, 2).notNullable().defaultTo(0);
    t.decimal('health_tax', 12, 2).notNullable().defaultTo(0);
    t.decimal('water_tax', 12, 2).notNullable().defaultTo(0);
    t.decimal('exemption_amount', 12, 2).notNullable().defaultTo(0);
    t.decimal('total_tax', 12, 2).notNullable().defaultTo(0);
    t.boolean('manual_light').notNullable().defaultTo(false);
    t.boolean('manual_health').notNullable().defaultTo(false);
    t.boolean('manual_water').notNullable().defaultTo(false);
    audit(t, knex);
    t.index(['grampanchayat_id', 'ward_id']);
    t.index(['grampanchayat_id', 'road_id']);
    t.index(['grampanchayat_id', 'property_no']);
  });

  await knex.schema.createTable('property_floors', (t) => {
    t.increments('id').unsigned();
    t.integer('property_id').unsigned().notNullable().references('properties.id').onDelete('CASCADE');
    t.smallint('sort_order').unsigned().notNullable().defaultTo(0);
    t.string('floor', 20).notNullable(); // code, see FLOORS in n8.constants.js
    t.integer('milkat_type_id').unsigned().notNullable().references('m_milkat_types.id').onDelete('RESTRICT');
    t.integer('usage_id').unsigned().nullable().references('m_malmatta_wapar.id').onDelete('RESTRICT');
    t.integer('rr_rate_id').unsigned().nullable().references('gp_rr_rates.id').onDelete('RESTRICT');
    t.enu('unit', ['ft', 'm']).notNullable().defaultTo('ft');
    t.decimal('length', 10, 2).notNullable();
    t.decimal('width', 10, 2).notNullable();
    t.decimal('area_sqft', 12, 2).notNullable();
    t.smallint('construction_year').unsigned().nullable();
    t.smallint('age').unsigned().notNullable().defaultTo(0);
    // rates used at the time of assessment (kept so the register can be reproduced)
    t.decimal('land_rate', 12, 2).notNullable().defaultTo(0);
    t.decimal('construction_rate', 12, 2).notNullable().defaultTo(0);
    t.decimal('tax_rate', 8, 2).notNullable().defaultTo(0);
    t.decimal('depreciation_pct', 6, 2).notNullable().defaultTo(100);
    t.decimal('usage_factor', 6, 2).notNullable().defaultTo(1);
    t.decimal('valuation', 14, 2).notNullable().defaultTo(0);
    t.decimal('tax', 12, 2).notNullable().defaultTo(0);
    t.index('property_id');
  });
};

exports.down = async (knex) => {
  for (const t of ['property_floors', 'properties', 'gp_light_health_rates', 'gp_water_rates', 'gp_rr_rates', 'gp_tax_rates', 'gp_persons', 'gp_roads', 'gp_wards', 'gp_periods']) {
    await knex.schema.dropTableIfExists(t);
  }
  await knex.schema.alterTable('m_milkat_types', (t) => t.dropColumn('is_open_land'));
  await knex.schema.alterTable('m_kar_exempted_buildings', (t) => t.dropColumn('exempt_percentage'));
  await knex.schema.alterTable('m_malmatta_wapar', (t) => t.dropColumn('weightage'));
};
