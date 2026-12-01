const { updatedAtDefault } = require('../dialect');
/**
 * नमुना २० — कामांची नोंदवही (works): masters, estimate, tender, measurement book and bills.
 *   n20_works         कामाचा प्रकार माहिती — the works (category + name)
 *   n20_contractors   ठेकेदार माहिती
 *   n20_estimates     कामाचा अंदाज — one per work, with technical and administrative sanction
 *   n20_tenders       निविदा — one per work; when awarded: contractor, accepted amount, agreement, work order
 *   n20_measurements  मोजमाप वही — nos × L × B × H = quantity; quantity × rate = amount
 *   n20_bills         कामाचे देयक (२०) ख — running / final bills from the measured value, with deductions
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
const work = (t) => t.integer('work_id').unsigned().notNullable().references('n20_works.id').onDelete('RESTRICT');

exports.up = async (knex) => {
  await knex.schema.createTable('n20_works', (t) => {
    t.increments('id').unsigned();
    gp(t);
    t.integer('sr_no').unsigned().notNullable();
    t.enu('category', ['construction', 'repair', 'road', 'water', 'building', 'other']).notNullable(); // कामाचा प्रकार
    t.string('name', 255).notNullable(); // कामाचे नाव
    t.string('remarks', 255).nullable(); // शेरा
    audit(t, knex);
    t.index(['grampanchayat_id'], 'ix_n20_works_gp');
  });

  await knex.schema.createTable('n20_contractors', (t) => {
    t.increments('id').unsigned();
    gp(t);
    t.enu('category', ['zp', 'pwd', 'unemployed_engineer', 'labour_society', 'other']).notNullable(); // ठेकेदार प्रकार
    t.string('name', 150).notNullable();
    t.string('address', 255).notNullable();
    t.string('licence_no', 60).notNullable(); // परवाना क्रमांक
    t.string('mobile', 10).notNullable();
    t.string('email', 150).nullable();
    t.string('pan', 10).nullable();
    t.string('gstin', 15).nullable();
    audit(t, knex);
    t.index(['grampanchayat_id'], 'ix_n20_contr_gp');
  });

  await knex.schema.createTable('n20_estimates', (t) => {
    t.increments('id').unsigned();
    gp(t);
    work(t);
    t.string('estimate_no', 60).notNullable(); // अंदाजपत्रक क्रमांक
    t.date('estimate_date').notNullable();
    t.integer('financial_year_id').unsigned().notNullable().references('financial_years.id').onDelete('RESTRICT');
    t.integer('fund_id').unsigned().notNullable().references('m_fund_names.id').onDelete('RESTRICT');
    t.integer('account_id').unsigned().notNullable().references('m_up_lekhashirsh.id').onDelete('RESTRICT');
    money(t, 'amount'); // अंदाजित रक्कम
    t.string('ts_no', 60).nullable(); // तांत्रिक मंजुरी क्रमांक
    t.date('ts_date').nullable();
    t.string('ts_authority', 150).nullable();
    t.string('as_no', 60).nullable(); // प्रशासकीय मंजुरी क्रमांक
    t.date('as_date').nullable();
    t.string('as_authority', 150).nullable();
    t.string('remarks', 255).nullable();
    audit(t, knex);
    t.index(['grampanchayat_id', 'work_id'], 'ix_n20_est_gp_work');
  });

  await knex.schema.createTable('n20_tenders', (t) => {
    t.increments('id').unsigned();
    gp(t);
    work(t);
    t.string('tender_no', 60).notNullable(); // निविदा क्रमांक
    t.date('notice_date').notNullable(); // निविदा सूचना दिनांक
    t.date('opening_date').notNullable(); // निविदा उघडण्याचा दिनांक
    t.enu('status', ['open', 'awarded', 'cancelled']).notNullable();
    t.integer('contractor_id').unsigned().nullable().references('n20_contractors.id').onDelete('RESTRICT');
    t.decimal('accepted_amount', 14, 2).nullable(); // स्वीकृत रक्कम
    t.string('agreement_no', 60).nullable(); // करारनामा क्रमांक
    t.date('agreement_date').nullable();
    t.date('work_order_date').nullable(); // कार्यारंभ आदेश दिनांक
    t.integer('completion_months').unsigned().nullable(); // काम पूर्ण करण्याची मुदत (महिने)
    t.string('remarks', 255).nullable();
    audit(t, knex);
    t.index(['grampanchayat_id', 'work_id'], 'ix_n20_ten_gp_work');
  });

  await knex.schema.createTable('n20_measurements', (t) => {
    t.increments('id').unsigned();
    gp(t);
    work(t);
    t.date('entry_date').notNullable(); // मोजमाप दिनांक
    t.string('mb_page', 20).nullable(); // मोजमाप वही पान क्रमांक
    t.string('description', 255).notNullable(); // कामाचा तपशील
    t.string('unit', 30).notNullable(); // परिमाण
    t.decimal('nos', 10, 2).nullable(); // संख्या
    t.decimal('length', 10, 3).nullable(); // लांबी
    t.decimal('breadth', 10, 3).nullable(); // रुंदी
    t.decimal('height', 10, 3).nullable(); // उंची / खोली
    t.decimal('quantity', 14, 3).notNullable(); // परिमाण संख्या
    t.decimal('rate', 12, 2).notNullable(); // दर
    money(t, 'amount'); // रक्कम
    t.string('measured_by', 150).notNullable(); // मोजमाप घेणाऱ्याचे नाव
    audit(t, knex);
    t.index(['grampanchayat_id', 'work_id'], 'ix_n20_mb_gp_work');
  });

  await knex.schema.createTable('n20_bills', (t) => {
    t.increments('id').unsigned();
    gp(t);
    work(t);
    t.integer('bill_no').unsigned().notNullable(); // देयक क्रमांक (per work)
    t.date('bill_date').notNullable();
    t.enu('kind', ['running', 'final']).notNullable(); // चालू / अंतिम
    money(t, 'measured_upto'); // आजपर्यंत मोजमाप केलेल्या कामाची किंमत
    money(t, 'previous_billed'); // पूर्वी दिलेल्या देयकांची रक्कम
    money(t, 'gross'); // या देयकाची रक्कम
    t.decimal('security_pct', 5, 2).notNullable().defaultTo(0); // अनामत (%)
    money(t, 'security'); // अनामत रक्कम
    money(t, 'income_tax'); // आयकर
    money(t, 'gst_tds'); // जीएसटी (TDS)
    money(t, 'royalty'); // स्वामित्व धन
    money(t, 'labour_cess'); // कामगार उपकर
    money(t, 'other_deduction'); // इतर कपात
    money(t, 'net'); // निव्वळ देय
    t.integer('voucher_id').unsigned().nullable().references('n12_vouchers.id').onDelete('RESTRICT'); // अदा प्रमाणक
    t.string('remarks', 255).nullable();
    audit(t, knex);
    t.index(['grampanchayat_id', 'work_id'], 'ix_n20_bill_gp_work');
  });
};

exports.down = async (knex) => {
  for (const t of ['n20_bills', 'n20_measurements', 'n20_tenders', 'n20_estimates', 'n20_contractors', 'n20_works']) await knex.schema.dropTableIfExists(t);
};
