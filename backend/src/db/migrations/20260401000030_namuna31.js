const { updatedAtDefault } = require('../dialect');
/**
 * नमुना ३१ — प्रवास भत्ता देयक.
 *   n31_modes     प्रवास प्रकार — bus, rail, own vehicle…; paid per km (rate master) or at the actual fare
 *   n31_reasons   प्रवासाचे कारण
 *   n31_ta_rates  प्रवास भत्ता दर — ₹ per km for a per-km mode, from a date
 *   n31_da_rates  दैनंदिन भत्ता दर — ₹ per day for a traveller category, from a date
 *   n31_members   सदस्य नोंदणी — sarpanch, upa-sarpanch and members with their term
 *   n31_bills     प्रवास भत्ता देयक — one journey of a member or a नमुना १३ employee; the TA / DA rates in
 *                 force on the travel date and the amounts are stored with the bill
 */
const gp = (t) => t.integer('grampanchayat_id').unsigned().notNullable().references('grampanchayats.id').onDelete('RESTRICT');
const audit = (t, knex) => {
  t.boolean('is_active').notNullable().defaultTo(true);
  t.integer('created_by').unsigned().nullable();
  t.integer('updated_by').unsigned().nullable();
  t.timestamp('created_at').notNullable().defaultTo(knex.fn.now());
  t.timestamp('updated_at').notNullable().defaultTo(updatedAtDefault(knex));
  t.timestamp('deleted_at').nullable();
};
const CATEGORIES = ['sarpanch', 'upsarpanch', 'member', 'employee'];

exports.up = async (knex) => {
  await knex.schema.createTable('n31_modes', (t) => {
    t.increments('id').unsigned();
    gp(t);
    t.string('name', 100).notNullable();
    t.enu('basis', ['km', 'actual']).notNullable(); // दर प्रति कि.मी. / प्रत्यक्ष भाडे
    audit(t, knex);
    t.index(['grampanchayat_id'], 'ix_n31_modes_gp');
  });
  await knex.schema.createTable('n31_reasons', (t) => {
    t.increments('id').unsigned();
    gp(t);
    t.string('name', 150).notNullable();
    audit(t, knex);
    t.index(['grampanchayat_id'], 'ix_n31_reasons_gp');
  });
  await knex.schema.createTable('n31_ta_rates', (t) => {
    t.increments('id').unsigned();
    gp(t);
    t.integer('mode_id').unsigned().notNullable().references('n31_modes.id').onDelete('RESTRICT');
    t.decimal('rate_per_km', 10, 2).notNullable();
    t.date('effective_from').notNullable();
    audit(t, knex);
    t.index(['grampanchayat_id', 'mode_id'], 'ix_n31_ta_gp_mode');
  });
  await knex.schema.createTable('n31_da_rates', (t) => {
    t.increments('id').unsigned();
    gp(t);
    t.enu('category', CATEGORIES).notNullable();
    t.decimal('per_day', 10, 2).notNullable();
    t.date('effective_from').notNullable();
    audit(t, knex);
    t.index(['grampanchayat_id', 'category'], 'ix_n31_da_gp_cat');
  });
  await knex.schema.createTable('n31_members', (t) => {
    t.increments('id').unsigned();
    gp(t);
    t.string('name', 150).notNullable();
    t.enu('designation', ['sarpanch', 'upsarpanch', 'member']).notNullable();
    t.string('ward_no', 20).nullable();
    t.string('mobile', 10).nullable();
    t.date('term_from').notNullable();
    t.date('term_to').nullable();
    audit(t, knex);
    t.index(['grampanchayat_id'], 'ix_n31_members_gp');
  });
  await knex.schema.createTable('n31_bills', (t) => {
    t.increments('id').unsigned();
    gp(t);
    t.integer('bill_no').unsigned().notNullable();
    t.integer('financial_year_id').unsigned().notNullable().references('financial_years.id').onDelete('RESTRICT');
    t.date('bill_date').notNullable();
    t.enu('traveller_kind', ['member', 'employee']).notNullable();
    t.integer('member_id').unsigned().nullable().references('n31_members.id').onDelete('RESTRICT');
    t.integer('employee_id').unsigned().nullable().references('n13_employees.id').onDelete('RESTRICT');
    t.enu('category', CATEGORIES).notNullable(); // snapshot, for the DA rate
    t.integer('reason_id').unsigned().notNullable().references('n31_reasons.id').onDelete('RESTRICT');
    t.string('from_place', 150).notNullable();
    t.string('to_place', 150).notNullable();
    t.date('depart_date').notNullable();
    t.date('return_date').notNullable();
    t.integer('mode_id').unsigned().notNullable().references('n31_modes.id').onDelete('RESTRICT');
    t.decimal('distance_km', 8, 1).notNullable().defaultTo(0); // जाणे-येणे एकूण
    t.decimal('fare', 12, 2).nullable(); // प्रत्यक्ष भाडे
    t.decimal('ta_rate', 10, 2).nullable();
    t.decimal('ta_amount', 12, 2).notNullable();
    t.integer('da_days').unsigned().notNullable();
    t.decimal('da_rate', 10, 2).notNullable();
    t.decimal('da_amount', 12, 2).notNullable();
    t.decimal('other_amount', 12, 2).notNullable().defaultTo(0);
    t.string('other_details', 255).nullable();
    t.decimal('total', 12, 2).notNullable();
    t.string('resolution_no', 60).nullable();
    t.string('remarks', 255).nullable();
    audit(t, knex);
    t.index(['grampanchayat_id', 'financial_year_id'], 'ix_n31_bills_gp_fy');
  });
};

exports.down = async (knex) => {
  for (const t of ['n31_bills', 'n31_members', 'n31_da_rates', 'n31_ta_rates', 'n31_reasons', 'n31_modes']) await knex.schema.dropTableIfExists(t);
};
