const { updatedAtDefault } = require('../dialect');
/**
 * नमुना १ — अंदाजपत्रक (annual budget). One line per year × fund × account head (मुख्य + उप लेखाशीर्ष,
 * or a new पोटखाते typed by the gram sevak), on the जमा or खर्च side, with the four amount columns of
 * the statutory form. Lines are certified (प्रमाणित) with the monthly-meeting and gram-sabha resolutions.
 */
const gp = (t) => t.integer('grampanchayat_id').unsigned().notNullable().references('grampanchayats.id').onDelete('RESTRICT');
const money = (t, name) => t.decimal(name, 14, 2).notNullable().defaultTo(0);

exports.up = async (knex) => {
  await knex.schema.createTable('n1_budget_lines', (t) => {
    t.increments('id').unsigned();
    gp(t);
    t.integer('financial_year_id').unsigned().notNullable().references('financial_years.id').onDelete('RESTRICT');
    t.integer('fund_id').unsigned().notNullable().references('m_fund_names.id').onDelete('RESTRICT');
    t.enu('kind', ['jama', 'kharch']).notNullable(); // जमा / खर्च
    t.integer('mukhya_id').unsigned().notNullable().references('m_mukhya_lekhashirsh.id').onDelete('RESTRICT');
    t.integer('up_id').unsigned().nullable().references('m_up_lekhashirsh.id').onDelete('RESTRICT');
    t.string('sub_account', 150).nullable(); // पोटखाते नाव / नवीन खाते (when not an existing उप लेखाशीर्ष)
    t.string('account_head_no', 50).nullable();
    money(t, 'prev2_actual'); // गतपूर्व वर्षात मिळालेली प्रत्यक्ष रक्कम
    money(t, 'prev_actual'); // मागील वर्षी मिळालेली प्रत्यक्ष रक्कम
    money(t, 'panchayat_estimate'); // चालू वर्षासाठी पंचायतीची अंदाजित रक्कम
    money(t, 'approved_estimate'); // चालू वर्षासाठी मंजूर केलेली अंदाजित रक्कम
    money(t, 'opening_balance'); // वर्षाची सुरुवातीची शिल्लक
    t.string('bdo_remark', 255).nullable(); // गट विकास अधिकारी शेरा
    t.enu('status', ['draft', 'approved', 'rejected']).notNullable().defaultTo('draft');
    t.date('meeting_date').nullable();
    t.string('meeting_resolution_no', 60).nullable();
    t.string('meeting_remark', 255).nullable();
    t.date('sabha_date').nullable();
    t.string('sabha_resolution_no', 60).nullable();
    t.string('sabha_remark', 255).nullable();
    t.timestamp('decided_at').nullable();
    t.integer('decided_by').unsigned().nullable();
    t.boolean('is_active').notNullable().defaultTo(true);
    t.integer('created_by').unsigned().nullable();
    t.integer('updated_by').unsigned().nullable();
    t.timestamp('created_at').notNullable().defaultTo(knex.fn.now());
    t.timestamp('updated_at').notNullable().defaultTo(updatedAtDefault(knex));
    t.timestamp('deleted_at').nullable();
    t.index(['grampanchayat_id', 'financial_year_id', 'kind']);
  });
};

exports.down = async (knex) => {
  await knex.schema.dropTableIfExists('n1_budget_lines');
};
