const { updatedAtDefault } = require('../dialect');
/** Financial years, construction rates and depreciation rates. */
const timestamps = (t, knex) => {
  t.timestamp('created_at').notNullable().defaultTo(knex.fn.now());
  t.timestamp('updated_at').notNullable().defaultTo(updatedAtDefault(knex));
};

exports.up = async (knex) => {
  await knex.schema.createTable('financial_years', (t) => {
    t.increments('id').unsigned();
    t.string('label', 9).notNullable().unique(); // e.g. 2025-26
    t.date('start_date').notNullable();
    t.date('end_date').notNullable();
    t.boolean('is_current').notNullable().defaultTo(false);
    t.boolean('is_active').notNullable().defaultTo(true);
    timestamps(t, knex);
  });

  await knex.schema.createTable('construction_rates', (t) => {
    t.increments('id').unsigned();
    t.integer('financial_year_id').unsigned().notNullable().references('financial_years.id').onDelete('RESTRICT');
    t.integer('district_id').unsigned().notNullable().references('districts.id').onDelete('RESTRICT');
    t.integer('milkat_type_id').unsigned().notNullable().references('m_milkat_types.id').onDelete('RESTRICT');
    t.decimal('min_rate', 12, 2).nullable();
    t.decimal('max_rate', 12, 2).nullable();
    t.decimal('rate', 12, 2).notNullable();
    t.boolean('is_active').notNullable().defaultTo(true);
    t.integer('created_by').unsigned().nullable();
    t.integer('updated_by').unsigned().nullable();
    timestamps(t, knex);
    t.unique(['financial_year_id', 'district_id', 'milkat_type_id'], { indexName: 'uq_construction_rate_year_district_type' });
  });

  await knex.schema.createTable('depreciation_rates', (t) => {
    t.increments('id').unsigned();
    t.integer('from_age').unsigned().notNullable();
    t.integer('to_age').unsigned().nullable(); // NULL = "and above"
    t.decimal('rate', 5, 2).notNullable(); // % of value retained
    t.string('description', 255).nullable();
    t.boolean('is_active').notNullable().defaultTo(true);
    timestamps(t, knex);
  });
};

exports.down = async (knex) => {
  for (const tbl of ['depreciation_rates', 'construction_rates', 'financial_years']) {
    await knex.schema.dropTableIfExists(tbl);
  }
};
