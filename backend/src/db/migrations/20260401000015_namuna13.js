const { updatedAtDefault } = require('../dialect');
/**
 * नमुना १३ — कर्मचारी वर्गाची सूची व वेतन श्रेणी नोंद वही. Six village masters, as on the legacy panel:
 *   हुद्दा माहिती, कर्मचारी फंड, कर्मचारी माहिती, वेतनमान माहिती, कर्मचारी वर्गाची सूची (sanctioned posts)
 *   and कर्मचारी वर्गाची श्रेणी (appointments), which the नमुना १३ register prints.
 * Running numbers (हुद्दा / कर्मचारी / वेतन क्रमांक) are per gram panchayat.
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
const APPOINTMENT = ['full', 'part'];

exports.up = async (knex) => {
  // हुद्दा माहिती
  await knex.schema.createTable('n13_posts', (t) => {
    t.increments('id').unsigned();
    gp(t);
    t.integer('post_no').unsigned().notNullable(); // हुद्दा क्रमांक
    t.string('name', 120).notNullable(); // हुद्दाचे नाव
    audit(t, knex);
    t.index(['grampanchayat_id'], 'ix_n13_posts_gp');
  });

  // कर्मचारी फंड — share of staff cost charged to a fund
  await knex.schema.createTable('n13_staff_funds', (t) => {
    t.increments('id').unsigned();
    gp(t);
    t.integer('sr_no').unsigned().notNullable(); // अ.क्र
    t.integer('fund_id').unsigned().notNullable().references('m_fund_names.id').onDelete('RESTRICT');
    t.decimal('percentage', 5, 2).notNullable(); // टक्के
    t.string('remarks', 255).nullable(); // शेरा
    audit(t, knex);
    t.index(['grampanchayat_id'], 'ix_n13_funds_gp');
  });

  // कर्मचारी माहिती
  await knex.schema.createTable('n13_employees', (t) => {
    t.increments('id').unsigned();
    gp(t);
    t.integer('employee_no').unsigned().notNullable(); // कर्मचारी क्रमांक
    t.string('name', 150).notNullable(); // कर्मचाऱ्याचे नाव
    t.string('address', 255).notNullable(); // पत्ता
    t.integer('post_id').unsigned().notNullable().references('n13_posts.id').onDelete('RESTRICT'); // हुद्दा
    t.integer('tax_type_id').unsigned().nullable().references('m_tax_types.id').onDelete('RESTRICT'); // खाते
    t.boolean('on_establishment').notNullable().defaultTo(true); // आकृती बंद
    t.date('joining_date').notNullable(); // रुजू दिनांक
    audit(t, knex);
    t.index(['grampanchayat_id'], 'ix_n13_emp_gp');
  });

  // वेतनमान माहिती
  await knex.schema.createTable('n13_pay_scales', (t) => {
    t.increments('id').unsigned();
    gp(t);
    t.integer('pay_no').unsigned().notNullable(); // वेतन क्रमांक
    t.integer('employee_id').unsigned().notNullable().references('n13_employees.id').onDelete('RESTRICT');
    t.decimal('pay', 12, 2).notNullable(); // वेतन
    t.string('remarks', 255).nullable(); // शेरा
    t.date('effective_date').notNullable(); // दिनांक
    t.string('increment_period', 60).nullable(); // वाढीव वेतन काळ
    audit(t, knex);
    t.index(['grampanchayat_id'], 'ix_n13_pay_gp');
  });

  // कर्मचारी वर्गाची सूची — sanctioned posts by government order
  await knex.schema.createTable('n13_sanctioned_posts', (t) => {
    t.increments('id').unsigned();
    gp(t);
    t.integer('sr_no').unsigned().notNullable(); // अनुक्रमांक
    t.string('order_no', 60).notNullable(); // आदेश क्रमांक
    t.date('order_date').notNullable(); // आदेश दिनांक
    t.string('post_name', 120).notNullable(); // पदनाव
    t.integer('post_count').unsigned().notNullable(); // पदांची संख्या
    t.string('pay_scale', 120).notNullable(); // मंजूर वेतनश्रेणी
    t.integer('sanctioned_posts').unsigned().notNullable(); // मंजूर पदे
    t.enu('appointment_type', APPOINTMENT).notNullable(); // नेमणुकीचा प्रकार (पूर्णकालीक / अंशकालीक)
    audit(t, knex);
    t.index(['grampanchayat_id'], 'ix_n13_sanc_gp');
  });

  // कर्मचारी वर्गाची श्रेणी — appointments against the posts (printed in the नमुना १३ register)
  await knex.schema.createTable('n13_appointments', (t) => {
    t.increments('id').unsigned();
    gp(t);
    t.integer('sr_no').unsigned().notNullable(); // अनुक्रमांक
    t.string('order_no', 60).notNullable(); // आदेश क्रमांक
    t.date('order_date').notNullable(); // आदेश दिनांक
    t.string('post_name', 120).notNullable(); // पदनाव
    t.integer('post_count').unsigned().notNullable(); // पदांची संख्या
    t.string('pay_scale', 120).notNullable(); // मंजूर वेतनश्रेणी
    t.integer('sanctioned_posts').unsigned().notNullable(); // मंजूर पदे
    t.enu('appointment_type', APPOINTMENT).notNullable(); // नेमणुकीचा प्रकार
    t.decimal('pay', 12, 2).notNullable(); // वेतन
    t.date('appointment_date').notNullable(); // नियुक्तीचा दिनांक
    t.integer('vacant_posts').unsigned().notNullable().defaultTo(0); // रिक्त पदे
    t.string('employee_name', 150).notNullable(); // नियुक्त केलेल्या कर्मचाऱ्याचे नाव
    t.string('address', 255).notNullable(); // पत्ता
    t.integer('tax_type_id').unsigned().nullable().references('m_tax_types.id').onDelete('RESTRICT'); // खाते
    audit(t, knex);
    t.index(['grampanchayat_id'], 'ix_n13_appt_gp');
  });
};

exports.down = async (knex) => {
  for (const t of ['n13_appointments', 'n13_sanctioned_posts', 'n13_pay_scales', 'n13_employees', 'n13_staff_funds', 'n13_posts']) await knex.schema.dropTableIfExists(t);
};
