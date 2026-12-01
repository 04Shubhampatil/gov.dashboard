const { updatedAtDefault } = require('../dialect');
/**
 * नमुना १५ — पावती पुस्तके / सामान साठा नोंदवही (stores register).
 *   n15_stock   साठा नोंदणी — receipt books or other stores received (purchase date, year, item, पं.स. बांधणी
 *               क्रमांक, quantity)
 *   n15_issues  वितरण — what was issued from a stock entry, to whom, with the book / receipt range for receipt
 *               books. A stock entry can never issue more than it holds.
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
  await knex.schema.createTable('n15_stock', (t) => {
    t.increments('id').unsigned();
    gp(t);
    t.integer('sr_no').unsigned().notNullable(); // साठा नोंदणी क्रमांक
    t.date('purchase_date').notNullable(); // खरेदी दिनांक
    t.integer('financial_year_id').unsigned().notNullable().references('financial_years.id').onDelete('RESTRICT');
    t.integer('item_id').unsigned().notNullable().references('gp_items.id').onDelete('RESTRICT'); // पा.पु./सामान प्रकार
    t.string('binding_no', 60).notNullable(); // पं.स. बांधणी क्रमांक
    t.integer('quantity').unsigned().notNullable(); // पा.पु./सामान संख्या
    t.string('remarks', 255).nullable();
    audit(t, knex);
    t.index(['grampanchayat_id', 'financial_year_id'], 'ix_n15_stock_gp_fy');
  });

  await knex.schema.createTable('n15_issues', (t) => {
    t.increments('id').unsigned();
    gp(t);
    t.integer('stock_id').unsigned().notNullable().references('n15_stock.id').onDelete('RESTRICT'); // पा.पु/सामान नों.क्रमांक
    t.integer('fund_id').unsigned().notNullable().references('m_fund_names.id').onDelete('RESTRICT'); // फंडाचे नाव
    t.date('issue_date').notNullable(); // वितरण दिनांक
    t.integer('quantity').unsigned().notNullable(); // संख्या
    t.string('book_no', 20).nullable(); // बुक नंबर
    t.integer('from_no').unsigned().nullable(); // पावती पासून
    t.integer('to_no').unsigned().nullable(); // पावती पर्यंत
    t.string('issued_to', 150).notNullable(); // दिलेल्या व्यक्तीचे नाव
    t.string('remarks', 255).nullable();
    audit(t, knex);
    t.index(['grampanchayat_id'], 'ix_n15_issues_gp');
  });
};

exports.down = async (knex) => {
  await knex.schema.dropTableIfExists('n15_issues');
  await knex.schema.dropTableIfExists('n15_stock');
};
