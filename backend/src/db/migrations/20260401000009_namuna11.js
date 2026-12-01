/**
 * नमुना ११ — किरकोळ मागणी (miscellaneous demands: rents, fees and other non-property dues).
 * A demandant (मागणीदार) is a registered person owing one kind of demand; a demand is raised per
 * demandant per financial year (arrears + current), and receipts collect against it.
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
const money = (t, name) => t.decimal(name, 12, 2).notNullable().defaultTo(0);

exports.up = async (knex) => {
  // किरकोळ मागणी स्वरुप
  await knex.schema.createTable('n11_types', (t) => {
    t.increments('id').unsigned();
    gp(t);
    t.string('type_no', 20).notNullable(); // कर नंबर
    t.string('name', 150).notNullable(); // कराचे नाव
    audit(t, knex);
    t.index(['grampanchayat_id']);
  });

  // किरकोळ कर दर — per year per type
  await knex.schema.createTable('n11_rates', (t) => {
    t.increments('id').unsigned();
    gp(t);
    t.string('rate_no', 20).notNullable(); // क्रमांक
    t.integer('financial_year_id').unsigned().notNullable().references('financial_years.id').onDelete('RESTRICT');
    t.integer('type_id').unsigned().notNullable().references('n11_types.id').onDelete('RESTRICT');
    money(t, 'rate');
    t.string('resolution_no', 60).nullable();
    t.date('resolution_date').nullable();
    audit(t, knex);
    t.index(['grampanchayat_id', 'financial_year_id']);
  });

  // किरकोळ मागणीदार नावे
  await knex.schema.createTable('n11_demandants', (t) => {
    t.increments('id').unsigned();
    gp(t);
    t.string('demandant_no', 20).notNullable(); // क्रमांक
    t.integer('person_id').unsigned().notNullable().references('gp_persons.id').onDelete('RESTRICT');
    t.integer('type_id').unsigned().notNullable().references('n11_types.id').onDelete('RESTRICT');
    t.string('demand_no', 30).notNullable(); // मागणीचा क्रमांक
    t.string('village', 120).nullable(); // गावाचे नाव
    audit(t, knex);
    t.index(['grampanchayat_id']);
  });

  // किरकोळ कर मागणी — per demandant per year
  await knex.schema.createTable('n11_demands', (t) => {
    t.increments('id').unsigned();
    gp(t);
    t.integer('demandant_id').unsigned().notNullable().references('n11_demandants.id').onDelete('RESTRICT');
    t.integer('financial_year_id').unsigned().notNullable().references('financial_years.id').onDelete('RESTRICT');
    t.string('authority', 150).nullable(); // मागणीचा प्राधिकार
    money(t, 'old_amount'); // मागील बाकी
    money(t, 'current_amount'); // चालू रक्कम
    money(t, 'total');
    t.string('remarks', 500).nullable();
    t.integer('created_by').unsigned().nullable();
    t.integer('updated_by').unsigned().nullable();
    t.timestamp('created_at').notNullable().defaultTo(knex.fn.now());
    t.timestamp('updated_at').notNullable().defaultTo(knex.raw('CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP'));
    t.unique(['demandant_id', 'financial_year_id'], { indexName: 'uq_n11_demandant_year' });
    t.index(['grampanchayat_id', 'financial_year_id']);
  });

  // किरकोळ मागणी वसूल — receipts (नमुना ७ receipt books)
  await knex.schema.createTable('n11_receipts', (t) => {
    t.increments('id').unsigned();
    gp(t);
    t.integer('demand_id').unsigned().notNullable().references('n11_demands.id').onDelete('RESTRICT');
    t.integer('financial_year_id').unsigned().notNullable().references('financial_years.id').onDelete('RESTRICT');
    t.integer('book_id').unsigned().notNullable().references('gp_receipt_books.id').onDelete('RESTRICT');
    t.integer('receipt_no').unsigned().notNullable();
    t.date('receipt_date').notNullable();
    t.integer('fund_id').unsigned().nullable().references('m_fund_names.id').onDelete('RESTRICT'); // खाते नाव
    money(t, 'old_paid');
    money(t, 'current_paid');
    money(t, 'amount');
    t.enu('payment_mode', ['cash', 'cheque', 'neft', 'rtgs', 'card']).notNullable().defaultTo('cash');
    t.integer('bank_id').unsigned().nullable().references('gp_banks.id').onDelete('RESTRICT');
    t.string('drawee_bank', 150).nullable();
    t.string('cheque_no', 20).nullable();
    t.date('cheque_date').nullable();
    t.string('ref1', 60).nullable();
    t.string('ref2', 60).nullable();
    t.timestamp('cancelled_at').nullable();
    t.string('cancel_reason', 255).nullable();
    t.integer('cancelled_by').unsigned().nullable();
    t.integer('created_by').unsigned().nullable();
    t.integer('updated_by').unsigned().nullable();
    t.timestamp('created_at').notNullable().defaultTo(knex.fn.now());
    t.timestamp('updated_at').notNullable().defaultTo(knex.raw('CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP'));
    t.unique(['book_id', 'receipt_no'], { indexName: 'uq_n11_book_receipt' });
    t.index(['demand_id']);
  });
};

exports.down = async (knex) => {
  for (const t of ['n11_receipts', 'n11_demands', 'n11_demandants', 'n11_rates', 'n11_types']) await knex.schema.dropTableIfExists(t);
};
