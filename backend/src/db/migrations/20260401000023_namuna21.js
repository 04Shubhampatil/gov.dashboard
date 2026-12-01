const { updatedAtDefault } = require('../dialect');
/**
 * नमुना २१ — कर्मचारी पगार (व्हाऊचर). One salary voucher per नमुना १३ employee per month and fund:
 * earnings (basic, DA, HRA, other) − deductions (PF, professional tax, income tax, advance recovery, other) = net.
 * A real payment: it enters the नमुना ५ cash book and the नमुना ३ / ६ classification. Cancelled, never deleted.
 */
const money = (t, name) => t.decimal(name, 14, 2).notNullable().defaultTo(0);

exports.up = async (knex) => {
  await knex.schema.createTable('n21_salaries', (t) => {
    t.increments('id').unsigned();
    t.integer('grampanchayat_id').unsigned().notNullable().references('grampanchayats.id').onDelete('RESTRICT');
    t.integer('financial_year_id').unsigned().notNullable().references('financial_years.id').onDelete('RESTRICT');
    t.integer('fund_id').unsigned().notNullable().references('m_fund_names.id').onDelete('RESTRICT');
    t.integer('voucher_no').unsigned().notNullable(); // व्हा. क्र. (per year and fund)
    t.string('month', 7).notNullable(); // पगाराचा महिना YYYY-MM
    t.date('pay_date').notNullable(); // पगार दिनांक
    t.integer('employee_id').unsigned().notNullable().references('n13_employees.id').onDelete('RESTRICT');
    t.integer('account_id').unsigned().notNullable().references('m_up_lekhashirsh.id').onDelete('RESTRICT');
    money(t, 'basic'); // मूळ वेतन
    money(t, 'da'); // महागाई भत्ता
    money(t, 'hra'); // घरभाडे भत्ता
    money(t, 'other_allowance'); // इतर भत्ते
    money(t, 'gross'); // एकूण वेतन
    money(t, 'pf'); // भविष्य निर्वाह निधी
    money(t, 'professional_tax'); // व्यवसाय कर
    money(t, 'income_tax'); // आयकर
    money(t, 'advance_recovery'); // अग्रिम वसुली
    money(t, 'other_deduction'); // इतर कपात
    money(t, 'deductions'); // एकूण कपात
    money(t, 'net'); // निव्वळ वेतन
    t.enu('payment_mode', ['cash', 'cheque', 'neft']).notNullable();
    t.integer('bank_id').unsigned().nullable().references('gp_banks.id').onDelete('RESTRICT');
    t.string('cheque_no', 20).nullable();
    t.date('cheque_date').nullable();
    t.string('ref1', 60).nullable();
    t.string('remarks', 255).nullable();
    t.timestamp('cancelled_at').nullable();
    t.string('cancel_reason', 255).nullable();
    t.integer('cancelled_by').unsigned().nullable();
    t.integer('created_by').unsigned().nullable();
    t.integer('updated_by').unsigned().nullable();
    t.timestamp('created_at').notNullable().defaultTo(knex.fn.now());
    t.timestamp('updated_at').notNullable().defaultTo(updatedAtDefault(knex));
    t.index(['grampanchayat_id', 'financial_year_id', 'fund_id'], 'ix_n21_gp_fy_fund');
    t.index(['employee_id', 'month'], 'ix_n21_emp_month');
  });
};

exports.down = async (knex) => {
  await knex.schema.dropTableIfExists('n21_salaries');
};
