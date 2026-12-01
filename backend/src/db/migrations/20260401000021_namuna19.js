const { updatedAtDefault } = require('../dialect');
/**
 * नमुना १९ — रोजंदारीवरील मजुरांची हजेरी व खर्च पावती.
 *   n19_workers     रोजंदारीवरील कर्मचारी (post = नमुना १३ हुद्दा)
 *   n19_wages       मजुरी — daily wage per post
 *   n19_attendance  हजेरी — one row per worker and month; `days` is 31 characters of '1' (present) / '0'
 *   n19_vouchers    खर्च पावती (व्हाउचर) — wage paid for a worker's month: days from the attendance, rate from the
 *                   wage master, gross − penalty = net. A real payment: it enters the नमुना ५ cash book and the
 *                   नमुना ३ / ६ classification. Cancelled, never deleted.
 */
const gp = (t) => t.integer('grampanchayat_id').unsigned().notNullable().references('grampanchayats.id').onDelete('RESTRICT');
const audit = (t, knex, soft = true) => {
  t.boolean('is_active').notNullable().defaultTo(true);
  t.integer('created_by').unsigned().nullable();
  t.integer('updated_by').unsigned().nullable();
  t.timestamp('created_at').notNullable().defaultTo(knex.fn.now());
  t.timestamp('updated_at').notNullable().defaultTo(updatedAtDefault(knex));
  if (soft) t.timestamp('deleted_at').nullable();
};

exports.up = async (knex) => {
  await knex.schema.createTable('n19_workers', (t) => {
    t.increments('id').unsigned();
    gp(t);
    t.string('name', 150).notNullable(); // कर्मचारी नाव
    t.integer('post_id').unsigned().notNullable().references('n13_posts.id').onDelete('RESTRICT'); // हुद्दा
    t.enu('gender', ['female', 'male']).notNullable(); // लिंग
    t.string('father_name', 150).notNullable(); // वडीलांचे नाव
    t.string('address', 255).notNullable(); // पत्ता
    audit(t, knex);
    t.index(['grampanchayat_id'], 'ix_n19_workers_gp');
  });

  await knex.schema.createTable('n19_wages', (t) => {
    t.increments('id').unsigned();
    gp(t);
    t.integer('wage_no').unsigned().notNullable(); // मजुरी क्र.
    t.integer('post_id').unsigned().notNullable().references('n13_posts.id').onDelete('RESTRICT'); // हुद्दा
    t.decimal('daily_wage', 10, 2).notNullable(); // मजुरी (प्रती दिवस)
    audit(t, knex);
    t.index(['grampanchayat_id'], 'ix_n19_wages_gp');
  });

  await knex.schema.createTable('n19_attendance', (t) => {
    t.increments('id').unsigned();
    gp(t);
    t.integer('worker_id').unsigned().notNullable().references('n19_workers.id').onDelete('RESTRICT');
    t.integer('financial_year_id').unsigned().notNullable().references('financial_years.id').onDelete('RESTRICT');
    t.string('month', 7).notNullable(); // YYYY-MM
    t.string('work', 255).notNullable(); // कामाचे वर्णन
    t.string('days', 31).notNullable(); // day 1..31: '1' present
    t.integer('present').unsigned().notNullable(); // हजर दिवस
    audit(t, knex);
    t.index(['grampanchayat_id', 'month'], 'ix_n19_att_gp_month');
  });

  await knex.schema.createTable('n19_vouchers', (t) => {
    t.increments('id').unsigned();
    gp(t);
    t.integer('financial_year_id').unsigned().notNullable().references('financial_years.id').onDelete('RESTRICT');
    t.integer('fund_id').unsigned().notNullable().references('m_fund_names.id').onDelete('RESTRICT');
    t.integer('voucher_no').unsigned().notNullable(); // व्हा क्र. (per year and fund)
    t.string('month', 7).notNullable(); // महीना
    t.date('pay_date').notNullable(); // पगार तारीख
    t.integer('attendance_id').unsigned().notNullable().references('n19_attendance.id').onDelete('RESTRICT');
    t.integer('worker_id').unsigned().notNullable().references('n19_workers.id').onDelete('RESTRICT');
    t.string('work', 255).notNullable(); // कामाचे नाव
    t.integer('account_id').unsigned().notNullable().references('m_up_lekhashirsh.id').onDelete('RESTRICT'); // खाते नाव
    t.decimal('daily_rate', 10, 2).notNullable(); // रक्कम प्रती दिवस
    t.integer('days').unsigned().notNullable(); // हजर दिवस
    t.decimal('gross', 14, 2).notNullable(); // एकूण रक्कम
    t.decimal('penalty', 14, 2).notNullable().defaultTo(0); // दंड रक्कम
    t.decimal('net', 14, 2).notNullable(); // एकूण अदा रक्कम
    t.enu('payment_mode', ['cash', 'cheque', 'neft']).notNullable();
    t.integer('bank_id').unsigned().nullable().references('gp_banks.id').onDelete('RESTRICT');
    t.string('cheque_no', 20).nullable();
    t.date('cheque_date').nullable();
    t.string('ref1', 60).nullable(); // NEFT/RTGS REF1
    t.string('ref2', 60).nullable();
    t.timestamp('cancelled_at').nullable();
    t.string('cancel_reason', 255).nullable();
    t.integer('cancelled_by').unsigned().nullable();
    audit(t, knex, false);
    t.index(['grampanchayat_id', 'financial_year_id', 'fund_id'], 'ix_n19_v_gp_fy_fund');
  });
};

exports.down = async (knex) => {
  for (const t of ['n19_vouchers', 'n19_attendance', 'n19_wages', 'n19_workers']) await knex.schema.dropTableIfExists(t);
};
