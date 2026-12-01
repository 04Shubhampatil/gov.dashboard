const { updatedAtDefault } = require('../dialect');
/**
 * नमुना १६ — जडवस्तू संग्रह व जंगम मालमत्ता नोंदवही (dead stock / movable property).
 *   n16_stock      जडवस्तू साठा लेखा नोंद वही — purchases (डेडस्टोक क्रमांक, item, rate × quantity = value),
 *                  optionally against a नमुना १२ "जडवस्तू संग्रह" voucher
 *   n16_disposals  विल्हेवाट — quantity disposed from a purchase, amount recovered, order number, mode.
 *                  A purchase can never dispose of more than it holds.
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
  await knex.schema.createTable('n16_stock', (t) => {
    t.increments('id').unsigned();
    gp(t);
    t.integer('sr_no').unsigned().notNullable(); // खरेदी क्रमांक
    t.date('purchase_date').notNullable(); // खरेदी दिनांक
    t.integer('financial_year_id').unsigned().notNullable().references('financial_years.id').onDelete('RESTRICT');
    t.string('dead_stock_no', 60).notNullable(); // डेडस्टोक क्रमांक
    t.integer('item_id').unsigned().notNullable().references('gp_items.id').onDelete('RESTRICT'); // जिन्नसाचे नाव
    t.decimal('rate', 12, 2).notNullable(); // दर
    t.integer('quantity').unsigned().notNullable(); // संख्या
    t.decimal('value', 14, 2).notNullable(); // किंमत = दर × संख्या
    t.integer('voucher_id').unsigned().nullable().references('n12_vouchers.id').onDelete('RESTRICT');
    t.string('remarks', 255).nullable();
    audit(t, knex);
    t.index(['grampanchayat_id', 'financial_year_id'], 'ix_n16_stock_gp_fy');
  });

  await knex.schema.createTable('n16_disposals', (t) => {
    t.increments('id').unsigned();
    gp(t);
    t.integer('financial_year_id').unsigned().notNullable().references('financial_years.id').onDelete('RESTRICT');
    t.integer('stock_id').unsigned().notNullable().references('n16_stock.id').onDelete('RESTRICT'); // खरेदी क्रमांक
    t.date('disposal_date').notNullable(); // विल्हेवाट दिनांक
    t.integer('quantity').unsigned().notNullable(); // विल्हेवाट संख्या
    t.decimal('recovered_amount', 14, 2).notNullable().defaultTo(0); // वसूल रक्कम
    t.string('order_no', 60).notNullable(); // हुकूम नंबर
    t.enu('mode', ['auction', 'write_off', 'transfer', 'destroyed', 'other']).notNullable(); // विल्हेवाट प्रकार
    t.string('remarks', 255).nullable(); // शेरा
    audit(t, knex);
    t.index(['grampanchayat_id', 'financial_year_id'], 'ix_n16_disp_gp_fy');
  });
};

exports.down = async (knex) => {
  await knex.schema.dropTableIfExists('n16_disposals');
  await knex.schema.dropTableIfExists('n16_stock');
};
