const { updatedAtDefault } = require('../dialect');
/**
 * नमुना २४ — जमिनीची नोंदवही.
 *   n24_lands      जमीन नोंदणी — land held by the gram panchayat: survey / gat no., area (hectares), assessment,
 *                  purpose, how / from whom / when it was acquired, cost, resolution or order no.
 *   n24_disposals  जमीन विल्हेवाट — whole or part of a land given up (sale, transfer, exchange, acquisition…);
 *                  the area disposed in all can't exceed the land's area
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
  await knex.schema.createTable('n24_lands', (t) => {
    t.increments('id').unsigned();
    gp(t);
    t.integer('sr_no').unsigned().notNullable(); // अनुक्रमांक
    t.string('survey_no', 60).notNullable(); // भूमापन / गट क्रमांक
    t.string('hissa_no', 30).nullable(); // पोट हिस्सा
    t.string('location', 150).notNullable(); // गाव / ठिकाण
    t.decimal('area_ha', 12, 4).notNullable(); // क्षेत्र (हेक्टर)
    t.decimal('assessment', 12, 2).notNullable().defaultTo(0); // आकारणी
    t.string('purpose', 255).notNullable(); // कोणत्या प्रयोजनासाठी / सध्याचा वापर
    t.enu('acquired_by', ['purchase', 'donation', 'govt_transfer', 'acquisition', 'exchange', 'other']).notNullable();
    t.string('acquired_from', 150).notNullable(); // कोणाकडून मिळाली
    t.date('acquired_date').notNullable();
    t.decimal('cost', 14, 2).notNullable().defaultTo(0); // किंमत
    t.string('order_no', 80).nullable(); // ठराव / आदेश क्रमांक
    t.string('remarks', 255).nullable();
    audit(t, knex);
    t.index(['grampanchayat_id'], 'ix_n24_lands_gp');
  });

  await knex.schema.createTable('n24_disposals', (t) => {
    t.increments('id').unsigned();
    gp(t);
    t.integer('land_id').unsigned().notNullable().references('n24_lands.id').onDelete('RESTRICT');
    t.date('disposal_date').notNullable();
    t.decimal('area_ha', 12, 4).notNullable(); // विल्हेवाट क्षेत्र
    t.enu('mode', ['sale', 'govt_transfer', 'acquisition', 'exchange', 'other']).notNullable();
    t.string('disposed_to', 150).notNullable(); // कोणाला
    t.string('resolution_no', 60).notNullable();
    t.date('resolution_date').notNullable();
    t.string('sanction_order', 120).nullable(); // सक्षम प्राधिकाऱ्याची मंजुरी
    t.decimal('amount', 14, 2).notNullable().defaultTo(0); // मिळालेली रक्कम / मोबदला
    t.string('remarks', 255).nullable();
    audit(t, knex);
    t.index(['grampanchayat_id', 'land_id'], 'ix_n24_disp_gp_land');
  });
};

exports.down = async (knex) => {
  await knex.schema.dropTableIfExists('n24_disposals');
  await knex.schema.dropTableIfExists('n24_lands');
};
