/**
 * नमुना ७ — सामान्य पावती (general receipts) and the cash/bank registers around it:
 * opening balances, bank deposits/withdrawals, account-to-account transfers, received cheques,
 * cheque books, items, and the tax-type → account mapping used by collections.
 */
const audit = (t, knex) => {
  t.boolean('is_active').notNullable().defaultTo(true);
  t.integer('created_by').unsigned().nullable();
  t.integer('updated_by').unsigned().nullable();
  t.timestamp('created_at').notNullable().defaultTo(knex.fn.now());
  t.timestamp('updated_at').notNullable().defaultTo(knex.raw('CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP'));
  t.timestamp('deleted_at').nullable();
};
const gp = (t) => t.integer('grampanchayat_id').unsigned().notNullable().references('grampanchayats.id').onDelete('RESTRICT');
const fund = (t) => t.integer('fund_id').unsigned().notNullable().references('m_fund_names.id').onDelete('RESTRICT');
const bank = (t, name = 'bank_id', nullable = false) => {
  const c = t.integer(name).unsigned().references('gp_banks.id').onDelete('RESTRICT');
  return nullable ? c.nullable() : c.notNullable();
};
const money = (t, name) => t.decimal(name, 12, 2).notNullable().defaultTo(0);

exports.up = async (knex) => {
  // धनादेश (चेकबुक) माहिती
  await knex.schema.createTable('gp_cheque_books', (t) => {
    t.increments('id').unsigned();
    gp(t);
    fund(t);
    bank(t);
    t.string('book_no', 30).notNullable();
    t.integer('first_no').unsigned().notNullable();
    t.integer('count').unsigned().notNullable();
    t.integer('last_no').unsigned().notNullable();
    t.date('issued_date').nullable();
    audit(t, knex);
    t.index(['grampanchayat_id', 'bank_id']);
  });

  // वस्तूंची माहिती
  await knex.schema.createTable('gp_items', (t) => {
    t.increments('id').unsigned();
    gp(t);
    t.string('name', 150).notNullable();
    audit(t, knex);
    t.index(['grampanchayat_id']);
  });

  // वसूल खाते ठरवणे — tax type → account head
  await knex.schema.createTable('n7_collection_accounts', (t) => {
    t.increments('id').unsigned();
    gp(t);
    t.integer('tax_type_id').unsigned().notNullable().references('m_tax_types.id').onDelete('RESTRICT');
    t.integer('account_id').unsigned().notNullable().references('m_up_lekhashirsh.id').onDelete('RESTRICT');
    audit(t, knex);
    t.index(['grampanchayat_id']);
  });

  // वर्षाच्या सुरुवातीची शिल्लक रक्कम
  await knex.schema.createTable('n7_opening_balances', (t) => {
    t.increments('id').unsigned();
    gp(t);
    t.integer('financial_year_id').unsigned().notNullable().references('financial_years.id').onDelete('RESTRICT');
    fund(t);
    t.enu('kind', ['cash', 'bank', 'post', 'deposit']).notNullable(); // हात / बँक / पोस्ट / ठेवी
    money(t, 'amount');
    bank(t, 'bank_id', true);
    t.string('scheme_name', 150).nullable(); // ठेव योजनेचे नाव
    t.string('post_name', 150).nullable();
    t.string('post_branch', 150).nullable();
    t.string('account_no', 30).nullable();
    t.string('ifsc', 11).nullable();
    audit(t, knex);
    t.index(['grampanchayat_id', 'financial_year_id']);
  });

  // बँक भरणा — deposit to / withdrawal from a bank account
  await knex.schema.createTable('n7_bank_entries', (t) => {
    t.increments('id').unsigned();
    gp(t);
    fund(t);
    bank(t);
    t.date('entry_date').notNullable();
    t.string('payer_name', 150).notNullable();
    t.enu('ref_type', ['txn', 'cheque', 'upi', 'receipt']).notNullable(); // व्यवहार प्रकार
    t.string('ref_no', 60).notNullable();
    t.enu('direction', ['deposit', 'withdrawal']).notNullable(); // ठेव / काढणे
    money(t, 'amount');
    t.string('branch', 150).nullable();
    t.string('remarks', 255).nullable();
    audit(t, knex);
    t.index(['grampanchayat_id', 'entry_date']);
  });

  // खाते टू खाते ट्रान्सफर
  await knex.schema.createTable('n7_transfers', (t) => {
    t.increments('id').unsigned();
    gp(t);
    fund(t);
    t.date('transfer_date').notNullable();
    bank(t, 'from_bank_id');
    t.integer('cheque_book_id').unsigned().nullable().references('gp_cheque_books.id').onDelete('RESTRICT');
    t.integer('cheque_no').unsigned().nullable();
    t.date('cheque_date').nullable();
    bank(t, 'to_bank_id');
    money(t, 'amount');
    t.string('payer_name', 150).nullable();
    audit(t, knex);
    t.index(['grampanchayat_id', 'transfer_date']);
  });

  // आलेल्या चेकची स्थिती
  await knex.schema.createTable('n7_cheques', (t) => {
    t.increments('id').unsigned();
    gp(t);
    t.enu('kind', ['receipt', 'payment']).notNullable(); // जमा / खर्च
    t.integer('financial_year_id').unsigned().notNullable().references('financial_years.id').onDelete('RESTRICT');
    fund(t);
    t.string('cheque_no', 20).notNullable();
    t.date('cheque_date').notNullable();
    t.date('received_date').notNullable();
    t.string('drawee_bank', 150).notNullable(); // बँक नाव (on the cheque)
    money(t, 'amount');
    bank(t, 'deposit_bank_id', true); // चेक जमा केलेल्या बँकेचे नाव
    t.string('party_name', 150).nullable(); // सप्लायर नाव
    t.enu('status', ['pending', 'cleared', 'bounced']).notNullable().defaultTo('pending'); // --/वटलेला/न वटलेला
    t.date('status_date').nullable();
    t.string('remarks', 255).nullable();
    audit(t, knex);
    t.index(['grampanchayat_id', 'financial_year_id']);
  });

  // सामान्य पावती (नमुना ७ जमा पावती)
  await knex.schema.createTable('n7_receipts', (t) => {
    t.increments('id').unsigned();
    gp(t);
    t.integer('financial_year_id').unsigned().notNullable().references('financial_years.id').onDelete('RESTRICT');
    fund(t);
    t.integer('account_id').unsigned().notNullable().references('m_up_lekhashirsh.id').onDelete('RESTRICT'); // खाते नाव
    t.integer('book_id').unsigned().notNullable().references('gp_receipt_books.id').onDelete('RESTRICT');
    t.integer('receipt_no').unsigned().notNullable();
    t.date('receipt_date').notNullable();
    t.enu('jama_type', ['other', 'deposit', 'loan']).notNullable().defaultTo('other'); // इतर / अनामत जमा / कर्ज
    t.string('payer_name', 150).notNullable();
    money(t, 'amount');
    t.enu('payment_mode', ['cash', 'cheque', 'neft', 'rtgs', 'card']).notNullable().defaultTo('cash');
    bank(t, 'bank_id', true);
    t.string('drawee_bank', 150).nullable();
    t.string('cheque_no', 20).nullable();
    t.date('cheque_date').nullable();
    t.string('ref1', 60).nullable();
    t.string('ref2', 60).nullable();
    t.string('remarks', 255).nullable();
    t.timestamp('cancelled_at').nullable();
    t.string('cancel_reason', 255).nullable();
    t.integer('cancelled_by').unsigned().nullable();
    t.integer('created_by').unsigned().nullable();
    t.integer('updated_by').unsigned().nullable();
    t.timestamp('created_at').notNullable().defaultTo(knex.fn.now());
    t.timestamp('updated_at').notNullable().defaultTo(knex.raw('CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP'));
    t.unique(['book_id', 'receipt_no'], { indexName: 'uq_n7_book_receipt' });
    t.index(['grampanchayat_id', 'financial_year_id']);
  });
};

exports.down = async (knex) => {
  for (const t of ['n7_receipts', 'n7_cheques', 'n7_transfers', 'n7_bank_entries', 'n7_opening_balances', 'n7_collection_accounts', 'gp_items', 'gp_cheque_books']) await knex.schema.dropTableIfExists(t);
};
