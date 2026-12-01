/**
 * नमुना १४ — मुद्रांक हिशेब नोंदवही (stamp account register).
 *   n14_stamp_types  तिकिटांची नोंदणी — postage / revenue stamp kinds with their face value
 *   n14_entries      stamps received (प्राप्त / खरेदी, optionally against a नमुना १२ "मुद्रांक हिशोब" voucher)
 *                    and stamps used (वापर — letter number, sent to whom). Stock of a kind never goes negative.
 */
const gp = (t) => t.integer('grampanchayat_id').unsigned().notNullable().references('grampanchayats.id').onDelete('RESTRICT');

exports.up = async (knex) => {
  await knex.schema.createTable('n14_stamp_types', (t) => {
    t.increments('id').unsigned();
    gp(t);
    t.string('name', 120).notNullable(); // तिकिटाचे नाव
    t.decimal('denomination', 10, 2).notNullable(); // दर्शनी किंमत
    t.boolean('is_active').notNullable().defaultTo(true);
    t.integer('created_by').unsigned().nullable();
    t.integer('updated_by').unsigned().nullable();
    t.timestamp('created_at').notNullable().defaultTo(knex.fn.now());
    t.timestamp('updated_at').notNullable().defaultTo(knex.raw('CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP'));
    t.timestamp('deleted_at').nullable();
    t.index(['grampanchayat_id'], 'ix_n14_types_gp');
  });

  await knex.schema.createTable('n14_entries', (t) => {
    t.increments('id').unsigned();
    gp(t);
    t.integer('financial_year_id').unsigned().notNullable().references('financial_years.id').onDelete('RESTRICT');
    t.date('entry_date').notNullable(); // दिनांक
    t.enu('direction', ['in', 'out']).notNullable(); // प्राप्त / वापर
    t.integer('stamp_type_id').unsigned().notNullable().references('n14_stamp_types.id').onDelete('RESTRICT');
    t.integer('quantity').unsigned().notNullable(); // संख्या
    t.decimal('rate', 10, 2).notNullable(); // दर्शनी किंमत (snapshot)
    t.decimal('amount', 12, 2).notNullable(); // किंमत = संख्या × दर
    t.integer('voucher_id').unsigned().nullable().references('n12_vouchers.id').onDelete('RESTRICT'); // खरेदी प्रमाणक
    t.string('letter_no', 60).nullable(); // पत्र / जावक क्रमांक
    t.string('party', 150).nullable(); // कोणास पाठविले / कोणाकडून मिळाले
    t.string('remarks', 255).nullable(); // शेरा
    t.integer('created_by').unsigned().nullable();
    t.integer('updated_by').unsigned().nullable();
    t.timestamp('created_at').notNullable().defaultTo(knex.fn.now());
    t.timestamp('updated_at').notNullable().defaultTo(knex.raw('CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP'));
    t.timestamp('deleted_at').nullable();
    t.index(['grampanchayat_id', 'financial_year_id'], 'ix_n14_entries_gp_fy');
  });
};

exports.down = async (knex) => {
  await knex.schema.dropTableIfExists('n14_entries');
  await knex.schema.dropTableIfExists('n14_stamp_types');
};
