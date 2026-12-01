const { updatedAtDefault } = require('../dialect');
/**
 * नमुना २२ — ग्रामपंचायतीची स्थावर मालमत्ता नोंदवही.
 *   n22_assets     नोंदणी — the immovable assets of the gram panchayat (optionally the नमुना २० work that built it)
 *   n22_repairs    दुरुस्ती — repairs, between acquisition and disposal
 *   n22_disposals  विल्हेवाट — one per asset, after acquisition and the last repair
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
  await knex.schema.createTable('n22_assets', (t) => {
    t.increments('id').unsigned();
    gp(t);
    t.integer('sr_no').unsigned().notNullable(); // अनुक्रमांक
    t.string('name', 200).notNullable(); // मालमत्तेचे नाव
    t.enu('kind', ['building', 'well', 'tank', 'market', 'school', 'hall', 'other']).notNullable(); // प्रकार
    t.string('location', 255).notNullable(); // ठिकाण / सर्वे क्रमांक
    t.decimal('area', 12, 2).nullable(); // क्षेत्रफळ (चौ.मी.)
    t.enu('acquired_by', ['construction', 'purchase', 'donation', 'transfer']).notNullable(); // कशी मिळाली
    t.date('acquired_date').notNullable(); // संपादन / बांधकाम पूर्ण दिनांक
    t.decimal('cost', 14, 2).notNullable().defaultTo(0); // मूळ किंमत
    t.integer('work_id').unsigned().nullable().references('n20_works.id').onDelete('RESTRICT'); // नमुना २० काम
    t.string('remarks', 255).nullable();
    audit(t, knex);
    t.index(['grampanchayat_id'], 'ix_n22_assets_gp');
  });

  await knex.schema.createTable('n22_repairs', (t) => {
    t.increments('id').unsigned();
    gp(t);
    t.integer('asset_id').unsigned().notNullable().references('n22_assets.id').onDelete('RESTRICT');
    t.date('repair_date').notNullable();
    t.string('description', 255).notNullable(); // दुरुस्तीचा तपशील
    t.string('done_by', 150).notNullable(); // दुरुस्ती करणारे
    t.decimal('cost', 14, 2).notNullable(); // खर्च
    t.string('remarks', 255).nullable();
    audit(t, knex);
    t.index(['grampanchayat_id', 'asset_id'], 'ix_n22_rep_gp_asset');
  });

  await knex.schema.createTable('n22_disposals', (t) => {
    t.increments('id').unsigned();
    gp(t);
    t.integer('asset_id').unsigned().notNullable().references('n22_assets.id').onDelete('RESTRICT');
    t.date('disposal_date').notNullable();
    t.enu('mode', ['auction', 'demolished', 'transfer', 'write_off', 'other']).notNullable(); // विल्हेवाट प्रकार
    t.string('resolution_no', 60).notNullable(); // ठराव क्रमांक
    t.date('resolution_date').notNullable(); // ठराव दिनांक
    t.decimal('recovered_amount', 14, 2).notNullable().defaultTo(0); // वसूल रक्कम
    t.string('remarks', 255).nullable();
    audit(t, knex);
    t.index(['grampanchayat_id', 'asset_id'], 'ix_n22_disp_gp_asset');
  });
};

exports.down = async (knex) => {
  for (const t of ['n22_disposals', 'n22_repairs', 'n22_assets']) await knex.schema.dropTableIfExists(t);
};
