const { updatedAtDefault } = require('../dialect');
/**
 * नमुना १८ — किरकोळ रोकड वही / खर्च प्रमाणक (न.क्र. १८). Petty expenses of a fund and year:
 *   mode 'advance'  spent out of an advance — an issued नमुना १२ voucher of the same year and fund; the
 *                   petty vouchers can never add up to more than that voucher paid
 *   mode 'cash'     a direct petty cash expense
 * The advance voucher is already the expense in the main books, so these are a sub-ledger only.
 */
const gp = (t) => t.integer('grampanchayat_id').unsigned().notNullable().references('grampanchayats.id').onDelete('RESTRICT');

exports.up = async (knex) => {
  await knex.schema.createTable('n18_vouchers', (t) => {
    t.increments('id').unsigned();
    gp(t);
    t.integer('financial_year_id').unsigned().notNullable().references('financial_years.id').onDelete('RESTRICT');
    t.integer('fund_id').unsigned().notNullable().references('m_fund_names.id').onDelete('RESTRICT');
    t.integer('voucher_no').unsigned().notNullable(); // प्र. क्र (per year and fund)
    t.enu('mode', ['advance', 'cash']).notNullable(); // अग्रीम खर्च / रोख खर्च
    t.integer('advance_voucher_id').unsigned().nullable().references('n12_vouchers.id').onDelete('RESTRICT'); // अग्रीम प्रमाणक
    t.date('entry_date').notNullable(); // दिनांक
    t.integer('account_id').unsigned().notNullable().references('m_up_lekhashirsh.id').onDelete('RESTRICT'); // खाते नाव
    t.string('paid_to', 150).notNullable(); // कोणास रक्कम दिली
    t.string('details', 255).notNullable(); // तपशील
    t.decimal('amount', 14, 2).notNullable(); // रक्कम
    t.integer('created_by').unsigned().nullable();
    t.integer('updated_by').unsigned().nullable();
    t.timestamp('created_at').notNullable().defaultTo(knex.fn.now());
    t.timestamp('updated_at').notNullable().defaultTo(updatedAtDefault(knex));
    t.timestamp('deleted_at').nullable();
    t.index(['grampanchayat_id', 'financial_year_id', 'fund_id'], 'ix_n18_gp_fy_fund');
  });
};

exports.down = async (knex) => {
  await knex.schema.dropTableIfExists('n18_vouchers');
};
