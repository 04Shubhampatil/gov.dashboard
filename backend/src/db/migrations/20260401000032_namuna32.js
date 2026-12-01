const { updatedAtDefault } = require('../dialect');
/**
 * नमुना ३२ — कर्ज रक्कम परतावा.
 *   n32_recoveries  dated recoveries of the कर्जाऊ रकमा (advances) kept in नमुना १७. The advance's own
 *                   "recovered" figure stays as what was recovered before this ledger; the balance is
 *                   advance − that figure − the recoveries recorded here.
 */
exports.up = async (knex) => {
  await knex.schema.createTable('n32_recoveries', (t) => {
    t.increments('id').unsigned();
    t.integer('grampanchayat_id').unsigned().notNullable().references('grampanchayats.id').onDelete('RESTRICT');
    t.integer('advance_id').unsigned().notNullable().references('n17_advances.id').onDelete('RESTRICT');
    t.integer('financial_year_id').unsigned().notNullable().references('financial_years.id').onDelete('RESTRICT');
    t.date('recovery_date').notNullable();
    t.decimal('amount', 14, 2).notNullable();
    t.enu('mode', ['cash', 'cheque', 'salary', 'other']).notNullable(); // कशी वसूल केली
    t.string('receipt_no', 60).nullable(); // पावती / संदर्भ क्रमांक
    t.string('remarks', 255).nullable();
    t.boolean('is_active').notNullable().defaultTo(true);
    t.integer('created_by').unsigned().nullable();
    t.integer('updated_by').unsigned().nullable();
    t.timestamp('created_at').notNullable().defaultTo(knex.fn.now());
    t.timestamp('updated_at').notNullable().defaultTo(updatedAtDefault(knex));
    t.timestamp('deleted_at').nullable();
    t.index(['grampanchayat_id', 'advance_id'], 'ix_n32_rec_gp_adv');
  });
};

exports.down = async (knex) => {
  await knex.schema.dropTableIfExists('n32_recoveries');
};
