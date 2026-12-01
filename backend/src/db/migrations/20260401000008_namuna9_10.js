const { updatedAtDefault } = require('../dialect');
/**
 * नमुना ९ (annual tax demand) and नमुना १० (tax & fee collection receipts).
 *
 * A demand is raised once per property per financial year from the नमुना ८ assessment:
 * current = this year's assessed tax, arrears = what was still unpaid on last year's demand.
 * A receipt records how much of each head was collected from arrears and from current.
 * Outstanding = demand − all receipts that are not cancelled (computed, never stored).
 */

// tax heads shared by demands and receipts
const HEADS = ['building', 'health', 'light', 'water', 'open_land'];

const audit = (t, knex) => {
  t.integer('created_by').unsigned().nullable();
  t.integer('updated_by').unsigned().nullable();
  t.timestamp('created_at').notNullable().defaultTo(knex.fn.now());
  t.timestamp('updated_at').notNullable().defaultTo(updatedAtDefault(knex));
};
const gp = (t) => t.integer('grampanchayat_id').unsigned().notNullable().references('grampanchayats.id').onDelete('RESTRICT');
const money = (t, name) => t.decimal(name, 12, 2).notNullable().defaultTo(0);

exports.up = async (knex) => {
  // बँक माहिती (shared by नमुना ७ / १० / १२)
  await knex.schema.createTable('gp_banks', (t) => {
    t.increments('id').unsigned();
    gp(t);
    t.string('bank_name', 150).notNullable();
    t.string('branch', 150).nullable();
    t.string('account_no', 30).notNullable();
    t.string('ifsc', 11).nullable();
    t.enu('account_type', ['saving', 'current']).notNullable().defaultTo('saving');
    t.integer('fund_id').unsigned().nullable().references('m_fund_names.id').onDelete('RESTRICT');
    t.boolean('is_active').notNullable().defaultTo(true);
    audit(t, knex);
    t.timestamp('deleted_at').nullable();
    t.index(['grampanchayat_id']);
  });

  // पावती बुक नोंदणी — numbered receipt books
  await knex.schema.createTable('gp_receipt_books', (t) => {
    t.increments('id').unsigned();
    gp(t);
    t.enu('namuna', ['7', '10']).notNullable();
    t.integer('financial_year_id').unsigned().notNullable().references('financial_years.id').onDelete('RESTRICT');
    t.string('book_no', 20).notNullable();
    t.integer('from_no').unsigned().notNullable();
    t.integer('to_no').unsigned().notNullable();
    t.date('issued_date').nullable();
    t.string('issued_to', 150).nullable(); // वितरण — person the book was handed to
    t.boolean('is_active').notNullable().defaultTo(true);
    audit(t, knex);
    t.timestamp('deleted_at').nullable();
    t.index(['grampanchayat_id', 'namuna']);
  });

  // नमुना ९ — वार्षिक कर मागणी
  await knex.schema.createTable('n9_demands', (t) => {
    t.increments('id').unsigned();
    gp(t);
    t.integer('property_id').unsigned().notNullable().references('properties.id').onDelete('RESTRICT');
    t.integer('financial_year_id').unsigned().notNullable().references('financial_years.id').onDelete('RESTRICT');
    for (const h of HEADS) {
      money(t, `${h}_old`); // मागील बाकी
      money(t, `${h}_current`); // चालू कर
    }
    money(t, 'penalty_old'); // दंड मागील
    money(t, 'penalty_current'); // दंड चालू
    money(t, 'notice_fee'); // नोटीस फी
    money(t, 'discount'); // सूट (−)
    money(t, 'total'); // एकूण देय
    t.string('remarks', 500).nullable();
    audit(t, knex);
    t.unique(['property_id', 'financial_year_id'], { indexName: 'uq_n9_property_year' });
    t.index(['grampanchayat_id', 'financial_year_id']);
  });

  // नमुना १० — कर व फी पावती
  await knex.schema.createTable('n10_receipts', (t) => {
    t.increments('id').unsigned();
    gp(t);
    t.integer('demand_id').unsigned().notNullable().references('n9_demands.id').onDelete('RESTRICT');
    t.integer('property_id').unsigned().notNullable().references('properties.id').onDelete('RESTRICT');
    t.integer('financial_year_id').unsigned().notNullable().references('financial_years.id').onDelete('RESTRICT');
    t.integer('book_id').unsigned().notNullable().references('gp_receipt_books.id').onDelete('RESTRICT');
    t.integer('receipt_no').unsigned().notNullable();
    t.date('receipt_date').notNullable();
    t.integer('payer_id').unsigned().nullable().references('gp_persons.id').onDelete('RESTRICT');
    t.string('payer_name', 150).notNullable();
    for (const h of HEADS) {
      money(t, `${h}_old`);
      money(t, `${h}_current`);
    }
    money(t, 'penalty_old');
    money(t, 'penalty_current');
    money(t, 'notice_fee');
    money(t, 'discount');
    money(t, 'amount'); // जमा रक्कम
    t.enu('payment_mode', ['cash', 'cheque', 'neft', 'rtgs', 'card']).notNullable().defaultTo('cash');
    t.integer('bank_id').unsigned().nullable().references('gp_banks.id').onDelete('RESTRICT'); // जमा बँक
    t.string('drawee_bank', 150).nullable(); // खातेदार बँक
    t.string('cheque_no', 20).nullable();
    t.date('cheque_date').nullable();
    t.string('ref1', 60).nullable();
    t.string('ref2', 60).nullable();
    t.timestamp('cancelled_at').nullable(); // जमा पावती रद्द
    t.string('cancel_reason', 255).nullable();
    t.integer('cancelled_by').unsigned().nullable();
    audit(t, knex);
    t.unique(['book_id', 'receipt_no'], { indexName: 'uq_n10_book_receipt' });
    t.index(['grampanchayat_id', 'financial_year_id']);
    t.index(['demand_id']);
  });
};

exports.down = async (knex) => {
  for (const t of ['n10_receipts', 'n9_demands', 'gp_receipt_books', 'gp_banks']) await knex.schema.dropTableIfExists(t);
};

exports.HEADS = HEADS;
