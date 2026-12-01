/**
 * नमुना १२ — आकस्मित खर्चाचे प्रमाणक (contingent expenditure vouchers) and suppliers.
 * A voucher records a bill (base + additions), the deductions withheld, the amount paid and how it
 * was paid. "प्रमाणक काढणे" issues the voucher (marks it paid out); vouchers are cancelled, never deleted.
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
const pct = (t, name) => t.decimal(name, 6, 2).notNullable().defaultTo(0);

exports.up = async (knex) => {
  // पुरवठादार माहिती
  await knex.schema.createTable('gp_suppliers', (t) => {
    t.increments('id').unsigned();
    gp(t);
    t.string('name', 150).notNullable();
    t.string('address', 255).nullable();
    t.string('phone', 15).nullable();
    t.string('mobile', 10).nullable();
    t.string('email', 150).nullable();
    audit(t, knex);
    t.index(['grampanchayat_id']);
  });

  await knex.schema.createTable('n12_vouchers', (t) => {
    t.increments('id').unsigned();
    gp(t);
    t.integer('financial_year_id').unsigned().notNullable().references('financial_years.id').onDelete('RESTRICT');
    t.integer('fund_id').unsigned().notNullable().references('m_fund_names.id').onDelete('RESTRICT');
    t.integer('voucher_no').unsigned().notNullable(); // व्हा. क्र.
    t.date('expense_date').notNullable();
    t.integer('supplier_id').unsigned().nullable().references('gp_suppliers.id').onDelete('RESTRICT');
    t.string('payee_name', 150).notNullable(); // कोणास अदा केले (snapshot)
    t.integer('account_id').unsigned().notNullable().references('m_up_lekhashirsh.id').onDelete('RESTRICT'); // खाते नाव (खर्च)
    t.string('expense_type', 30).notNullable().defaultTo('other'); // खर्च प्रकार
    t.string('purpose', 255).notNullable(); // कोणत्या कारणासाठी
    t.string('resolution_no', 60).nullable();
    t.date('resolution_date').nullable();
    money(t, 'budget_provision'); // अंदाजपत्रकीय तरतूद
    money(t, 'previous_expense'); // पूर्वीचा खर्च
    // bill
    t.integer('item_id').unsigned().nullable().references('gp_items.id').onDelete('RESTRICT');
    t.string('item_name', 150).nullable();
    t.string('unit', 20).nullable();
    t.decimal('rate', 12, 2).nullable();
    t.decimal('quantity', 12, 3).nullable();
    money(t, 'base_amount'); // मूळ रक्कम
    pct(t, 'cgst_pct');
    money(t, 'cgst_amount');
    pct(t, 'sgst_pct');
    money(t, 'sgst_amount');
    money(t, 'security_deposit');
    money(t, 'labour_cess');
    money(t, 'insurance');
    money(t, 'royalty');
    money(t, 'other_charges');
    money(t, 'fees'); // शुल्क
    money(t, 'bill_amount'); // एकूण बिल रक्कम
    // deductions (कपाती)
    pct(t, 'ded_gst_pct');
    money(t, 'ded_gst');
    pct(t, 'ded_income_tax_pct');
    money(t, 'ded_income_tax');
    pct(t, 'ded_security_pct');
    money(t, 'ded_security');
    pct(t, 'ded_labour_pct');
    money(t, 'ded_labour');
    pct(t, 'ded_insurance_pct');
    money(t, 'ded_insurance');
    money(t, 'ded_royalty');
    money(t, 'ded_other');
    money(t, 'total_deductions');
    money(t, 'payable_amount'); // शिल्लक देय रक्कम
    money(t, 'paid_amount'); // अदा करावयाची रक्कम
    // payment
    t.enu('payment_mode', ['cash', 'cheque', 'neft', 'rtgs']).notNullable().defaultTo('cash');
    t.integer('bank_id').unsigned().nullable().references('gp_banks.id').onDelete('RESTRICT');
    t.integer('cheque_book_id').unsigned().nullable().references('gp_cheque_books.id').onDelete('RESTRICT');
    t.integer('cheque_no').unsigned().nullable();
    t.date('payment_date').nullable();
    t.string('ref1', 60).nullable();
    t.string('ref2', 60).nullable();
    t.string('scheme_no', 60).nullable(); // ठेव योजना क्रमांक (गुंतवणूक)
    t.date('scheme_date').nullable();
    // issue (प्रमाणक काढणे)
    t.date('issued_date').nullable();
    t.integer('issued_by').unsigned().nullable();
    t.timestamp('cancelled_at').nullable();
    t.string('cancel_reason', 255).nullable();
    t.integer('cancelled_by').unsigned().nullable();
    t.integer('created_by').unsigned().nullable();
    t.integer('updated_by').unsigned().nullable();
    t.timestamp('created_at').notNullable().defaultTo(knex.fn.now());
    t.timestamp('updated_at').notNullable().defaultTo(knex.raw('CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP'));
    t.unique(['grampanchayat_id', 'financial_year_id', 'fund_id', 'voucher_no'], { indexName: 'uq_n12_voucher_no' });
    t.index(['grampanchayat_id', 'financial_year_id']);
  });
};

exports.down = async (knex) => {
  await knex.schema.dropTableIfExists('n12_vouchers');
  await knex.schema.dropTableIfExists('gp_suppliers');
};
