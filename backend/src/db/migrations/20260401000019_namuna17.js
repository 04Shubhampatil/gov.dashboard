const { updatedAtDefault } = require('../dialect');
/**
 * नमुना १७ — अनामत, कर्जाऊ रकमा व कर्ज नोंदवही.
 *   n17_deposits    अनामत रकमा — deposits held (security / earnest money), with the refund on the same record
 *   n17_advances    कर्जाऊ दिलेल्या रकमा — advances given, with the amount recovered so far
 *   n17_loans       कर्ज नोंदणी — loans raised by the gram panchayat and their instalment terms
 *   n17_repayments  कर्ज परतफेड — principal and interest paid against a loan
 */
const gp = (t) => t.integer('grampanchayat_id').unsigned().notNullable().references('grampanchayats.id').onDelete('RESTRICT');
const money = (t, name) => t.decimal(name, 14, 2).notNullable().defaultTo(0);
const audit = (t, knex) => {
  t.boolean('is_active').notNullable().defaultTo(true);
  t.integer('created_by').unsigned().nullable();
  t.integer('updated_by').unsigned().nullable();
  t.timestamp('created_at').notNullable().defaultTo(knex.fn.now());
  t.timestamp('updated_at').notNullable().defaultTo(updatedAtDefault(knex));
  t.timestamp('deleted_at').nullable();
};
const fy = (t) => t.integer('financial_year_id').unsigned().notNullable().references('financial_years.id').onDelete('RESTRICT');

exports.up = async (knex) => {
  await knex.schema.createTable('n17_deposits', (t) => {
    t.increments('id').unsigned();
    gp(t);
    t.integer('sr_no').unsigned().notNullable(); // क्रमांक
    fy(t);
    t.date('deposit_date').notNullable(); // अनामत दिनांक
    t.string('name', 150).notNullable(); // नाव
    t.string('receipt_no', 40).nullable(); // पावती क्रमांक
    t.enu('kind', ['security', 'earnest', 'other']).notNullable(); // वसूल प्रकार
    money(t, 'amount'); // रक्कम
    t.date('refund_date').nullable(); // परतावा दिनांक
    t.string('refund_order', 120).nullable(); // रकमेच्या परताव्यासाठीचा आदेश
    t.string('refund_authority', 150).nullable(); // परतावा करणाऱ्या प्राधिकाऱ्याचे नाव
    money(t, 'refunded_amount'); // परत केलेली रक्कम
    t.string('remarks', 255).nullable();
    audit(t, knex);
    t.index(['grampanchayat_id', 'financial_year_id'], 'ix_n17_dep_gp_fy');
  });

  await knex.schema.createTable('n17_advances', (t) => {
    t.increments('id').unsigned();
    gp(t);
    t.integer('sr_no').unsigned().notNullable(); // अ.क्र.
    fy(t);
    t.date('advance_date').notNullable(); // दिनांक
    t.string('person_name', 150).notNullable(); // इसमाचे नाव
    money(t, 'amount'); // रक्कम
    t.string('details', 255).notNullable(); // कर्जाऊ दिलेल्या रकमेचा तपशील
    t.enu('recovery_mode', ['lump', 'installments', 'salary']).notNullable(); // वसूल प्रकार
    money(t, 'recovered_amount'); // वसूल झालेली रक्कम
    t.string('remarks', 255).nullable();
    audit(t, knex);
    t.index(['grampanchayat_id', 'financial_year_id'], 'ix_n17_adv_gp_fy');
  });

  await knex.schema.createTable('n17_loans', (t) => {
    t.increments('id').unsigned();
    gp(t);
    t.integer('sr_no').unsigned().notNullable(); // अ.क्र.
    fy(t);
    t.enu('source', ['government', 'zilla_parishad', 'bank', 'institution', 'other']).notNullable(); // कर्ज उभारणीची साधने
    t.string('sanction_order', 120).notNullable(); // कर्ज मंजुरीचा आदेश
    t.string('sanction_no', 60).notNullable(); // कर्ज मंजुरीचा क्रमांक
    t.date('sanction_date').notNullable(); // कर्ज मंजुरीचा दिनांक
    t.string('purpose', 255).notNullable(); // कर्जाचे प्रयोजन
    money(t, 'amount'); // कर्जाची रक्कम
    t.decimal('interest_rate', 5, 2).notNullable(); // व्याज दर (%)
    t.date('received_date').notNullable(); // कर्ज मिळाल्याची तारीख
    t.integer('installments').unsigned().notNullable(); // हफ्त्यांची संख्या
    t.date('first_due_date').notNullable(); // नियत तारीख
    money(t, 'installment_principal'); // मुद्दल (प्रति हफ्ता)
    money(t, 'installment_interest'); // व्याज (प्रति हफ्ता)
    t.string('remarks', 255).nullable();
    audit(t, knex);
    t.index(['grampanchayat_id'], 'ix_n17_loans_gp');
  });

  await knex.schema.createTable('n17_repayments', (t) => {
    t.increments('id').unsigned();
    gp(t);
    t.integer('loan_id').unsigned().notNullable().references('n17_loans.id').onDelete('RESTRICT');
    t.date('paid_date').notNullable(); // प्रदान दिनांक
    money(t, 'principal'); // मुद्दल
    money(t, 'interest'); // व्याज
    t.string('remarks', 255).nullable();
    audit(t, knex);
    t.index(['grampanchayat_id'], 'ix_n17_rep_gp');
  });
};

exports.down = async (knex) => {
  for (const t of ['n17_repayments', 'n17_loans', 'n17_advances', 'n17_deposits']) await knex.schema.dropTableIfExists(t);
};
