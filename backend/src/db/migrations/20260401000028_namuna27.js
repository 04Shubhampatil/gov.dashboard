const { updatedAtDefault } = require('../dialect');
/**
 * नमुना २७ — लेखापरीक्षणातील आक्षेपांच्या पूर्ततेचे मासिक विवरण.
 *   n27_audits   लेखापरीक्षण अहवाल — the audit year, auditor, report no./dates, number of objections raised
 *                and the amount found recoverable
 *   n27_monthly  one row per report per month: objections complied with and amount recovered that month;
 *                the earlier-months, cumulative and outstanding figures are worked out from these rows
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

exports.up = async (knex) => {
  await knex.schema.createTable('n27_audits', (t) => {
    t.increments('id').unsigned();
    gp(t);
    t.integer('financial_year_id').unsigned().notNullable().references('financial_years.id').onDelete('RESTRICT'); // लेखापरीक्षण वर्ष
    t.string('auditor', 150).notNullable(); // लेखापरीक्षक / कार्यालय
    t.string('report_no', 60).notNullable();
    t.date('report_date').notNullable();
    t.date('received_date').notNullable(); // अहवाल मिळाल्याचा दिनांक
    t.integer('total_objections').unsigned().notNullable();
    t.decimal('recoverable_amount', 14, 2).notNullable().defaultTo(0); // वसूलपात्र रक्कम
    t.string('remarks', 255).nullable();
    audit(t, knex);
    t.index(['grampanchayat_id'], 'ix_n27_audits_gp');
  });

  await knex.schema.createTable('n27_monthly', (t) => {
    t.increments('id').unsigned();
    gp(t);
    t.integer('audit_id').unsigned().notNullable().references('n27_audits.id').onDelete('RESTRICT');
    t.string('month', 7).notNullable(); // YYYY-MM
    t.integer('complied_count').unsigned().notNullable().defaultTo(0); // या महिन्यात पूर्तता केलेले आक्षेप
    t.decimal('recovered_amount', 14, 2).notNullable().defaultTo(0); // या महिन्यात वसूल रक्कम
    t.string('remarks', 255).nullable();
    audit(t, knex);
    t.index(['grampanchayat_id', 'audit_id', 'month'], 'ix_n27_mon_gp_audit');
  });
};

exports.down = async (knex) => {
  await knex.schema.dropTableIfExists('n27_monthly');
  await knex.schema.dropTableIfExists('n27_audits');
};
