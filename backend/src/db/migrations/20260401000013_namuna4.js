const { updatedAtDefault } = require('../dialect');
/**
 * नमुना ४ — पंचायतीची मत्ता व दायित्वे. One statement per gram panchayat per financial year
 * (position at 31 March). Most lines are entered by the gram sevak; "कर" and "करेतर" receivables are
 * computed from the नमुना ९ / ११ demands unless an override is saved (`*_override` NULL = use the register).
 */
const gp = (t) => t.integer('grampanchayat_id').unsigned().notNullable().references('grampanchayats.id').onDelete('RESTRICT');
const money = (t, name) => t.decimal(name, 14, 2).notNullable().defaultTo(0);

exports.up = async (knex) => {
  await knex.schema.createTable('n4_statements', (t) => {
    t.increments('id').unsigned();
    gp(t);
    t.integer('financial_year_id').unsigned().notNullable().references('financial_years.id').onDelete('RESTRICT');
    // दायित्वे — १. थकीत देयके (क)–(ड), २–७
    money(t, 'dues_salary'); // (क) वेतन
    money(t, 'dues_establishment'); // (ख) वेतनाव्यतिरिक्त इतर आस्थापना
    money(t, 'dues_material'); // (ग) साधनसामग्री
    money(t, 'dues_construction'); // (घ) बांधकाम
    money(t, 'dues_other'); // (ड) इतर
    money(t, 'loan_installment'); // २. कर्ज, हप्ता व कर्जावरील व्याज हप्ता
    money(t, 'other_payable'); // ३. इतर देय रकमा
    money(t, 'deposit_refund'); // ४. ठेवी परतावा बाकी
    money(t, 'backlog_social'); // ५. समाजकल्याण अनुशेष
    money(t, 'backlog_women'); // ६. महिला व बालकल्याण अनुशेष
    money(t, 'backlog_other'); // ७. इतर अनुशेष
    // मत्ता — येणे रकमा व मालमत्ता, १–९
    t.decimal('tax_override', 14, 2).nullable(); // १. कर (NULL → नमुना ९ थकबाकी)
    t.decimal('nontax_override', 14, 2).nullable(); // २. करेतर (NULL → नमुना ११ थकबाकी)
    money(t, 'grant_compensation'); // ३ (क) नुकसानभरपाई अनुदान
    money(t, 'grant_assistance'); // ३ (ख) सहायक अनुदान
    money(t, 'other_receivable'); // ४. इतर जमा रकमा
    money(t, 'advance_recovery'); // ५. अग्रिम वसुली बाकी
    money(t, 'asset_immovable'); // ६. पंचायतीची स्थावर मालमत्ता
    money(t, 'asset_road'); // ७. रस्ता मालमत्ता
    money(t, 'asset_land'); // ८. जमिनीची मालमत्ता
    money(t, 'asset_water'); // ९. पाणीपुरवठा योजना मालमत्ता
    t.string('remarks', 500).nullable();
    t.integer('created_by').unsigned().nullable();
    t.integer('updated_by').unsigned().nullable();
    t.timestamp('created_at').notNullable().defaultTo(knex.fn.now());
    t.timestamp('updated_at').notNullable().defaultTo(updatedAtDefault(knex));
    t.unique(['grampanchayat_id', 'financial_year_id'], { indexName: 'uq_n4_gp_year' });
  });
};

exports.down = async (knex) => {
  await knex.schema.dropTableIfExists('n4_statements');
};
