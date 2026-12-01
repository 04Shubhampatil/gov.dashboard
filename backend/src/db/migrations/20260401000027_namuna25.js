const { updatedAtDefault } = require('../dialect');
/**
 * नमुना २५ — गुंतवणूक नोंदवही.
 *   n25_types        गुंतवणुकीचा प्रकार (मुदत ठेव, राष्ट्रीय बचत पत्र, शासकीय रोखे…) — per gram panchayat
 *   n25_investments  गुंतवणूक नोंदणी — what was invested, from which fund, where, certificate no., amount, rate,
 *                    maturity, the resolution, and the encashment (date, amount received) once it comes back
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
  await knex.schema.createTable('n25_types', (t) => {
    t.increments('id').unsigned();
    gp(t);
    t.integer('type_no').unsigned().notNullable();
    t.string('name', 120).notNullable();
    audit(t, knex);
    t.index(['grampanchayat_id'], 'ix_n25_types_gp');
  });

  await knex.schema.createTable('n25_investments', (t) => {
    t.increments('id').unsigned();
    gp(t);
    t.integer('sr_no').unsigned().notNullable(); // अनुक्रमांक
    t.integer('type_id').unsigned().notNullable().references('n25_types.id').onDelete('RESTRICT');
    t.integer('fund_id').unsigned().notNullable().references('m_fund_names.id').onDelete('RESTRICT'); // कोणत्या निधीतून
    t.date('invest_date').notNullable();
    t.string('institution', 150).notNullable(); // बँक / संस्था
    t.string('certificate_no', 60).notNullable(); // प्रमाणपत्र / पावती क्रमांक
    t.decimal('amount', 14, 2).notNullable();
    t.decimal('rate_pct', 5, 2).notNullable().defaultTo(0); // व्याजदर
    t.date('maturity_date').notNullable();
    t.decimal('maturity_amount', 14, 2).nullable();
    t.string('resolution_no', 60).notNullable();
    t.date('resolution_date').notNullable();
    t.date('encash_date').nullable(); // परत घेतल्याचा दिनांक
    t.decimal('encash_amount', 14, 2).nullable(); // परत मिळालेली रक्कम
    t.string('remarks', 255).nullable();
    audit(t, knex);
    t.index(['grampanchayat_id', 'type_id'], 'ix_n25_inv_gp_type');
  });
};

exports.down = async (knex) => {
  await knex.schema.dropTableIfExists('n25_investments');
  await knex.schema.dropTableIfExists('n25_types');
};
