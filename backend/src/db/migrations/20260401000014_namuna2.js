const { updatedAtDefault } = require('../dialect');
/**
 * नमुना २ — पुनर्विनियोजन व नियतवाटप (re-appropriation of the approved budget). Each entry moves an
 * amount of the approved नमुना १ estimate from one account head to another of the same year, fund and side
 * (जमा / खर्च), under a gram panchayat resolution. The revised estimate of every head is
 * नमुना १ approved + moved in − moved out; the पुरवणी अंदाजपत्रक report and नमुना ३ / ६ use it.
 */
const gp = (t) => t.integer('grampanchayat_id').unsigned().notNullable().references('grampanchayats.id').onDelete('RESTRICT');

exports.up = async (knex) => {
  await knex.schema.createTable('n2_reappropriations', (t) => {
    t.increments('id').unsigned();
    gp(t);
    t.integer('financial_year_id').unsigned().notNullable().references('financial_years.id').onDelete('RESTRICT');
    t.integer('fund_id').unsigned().notNullable().references('m_fund_names.id').onDelete('RESTRICT');
    t.integer('sr_no').unsigned().notNullable(); // अ.क्र. (per GP and year)
    t.date('entry_date').notNullable(); // दिनांक
    t.enu('kind', ['jama', 'kharch']).notNullable(); // जमा / खर्च
    t.integer('from_up_id').unsigned().notNullable().references('m_up_lekhashirsh.id').onDelete('RESTRICT'); // ज्या खात्यातून
    t.integer('to_up_id').unsigned().notNullable().references('m_up_lekhashirsh.id').onDelete('RESTRICT'); // ज्या खात्यात
    t.decimal('amount', 14, 2).notNullable(); // पूनर्विनियोजना रक्कम
    t.string('resolution_no', 60).nullable(); // ठराव क्रमांक
    t.date('resolution_date').notNullable(); // ठराव दिनांक
    t.string('remarks', 255).nullable();
    t.integer('created_by').unsigned().nullable();
    t.integer('updated_by').unsigned().nullable();
    t.timestamp('created_at').notNullable().defaultTo(knex.fn.now());
    t.timestamp('updated_at').notNullable().defaultTo(updatedAtDefault(knex));
    t.timestamp('deleted_at').nullable();
    t.index(['grampanchayat_id', 'financial_year_id', 'fund_id'], 'ix_n2_gp_year_fund');
  });
};

exports.down = async (knex) => {
  await knex.schema.dropTableIfExists('n2_reappropriations');
};
