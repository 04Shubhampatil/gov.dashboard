const { updatedAtDefault } = require('../dialect');
/**
 * नमुना २३ — ग्रामपंचायतीच्या ताब्यातील रस्त्यांची नोंदवही.
 *   n23_roads    रस्ते नोंदणी — a stretch of a road (name from the नमुना ८ रस्ते master): from / to, length,
 *                width, surface, completion date, cost per km (total = cost per km × length)
 *   n23_repairs  रस्ते दुरुस्तीपुस्तक — ordinary (चालू) and special (विशेष) repairs with their nature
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
  await knex.schema.createTable('n23_roads', (t) => {
    t.increments('id').unsigned();
    gp(t);
    t.integer('sr_no').unsigned().notNullable(); // रस्त्याचा क्र.
    t.integer('road_id').unsigned().notNullable().references('gp_roads.id').onDelete('RESTRICT'); // रस्त्याचे नाव
    t.string('from_point', 150).notNullable(); // पासून
    t.string('to_point', 150).notNullable(); // पर्यंत
    t.decimal('length_m', 10, 2).notNullable(); // लांबी (मी.)
    t.decimal('width_m', 8, 2).notNullable(); // रुंदी (मी.)
    t.enu('surface', ['metal', 'earthen', 'tar', 'cement']).notNullable(); // खडीचा / बिन खडीचा / डांबरी / सिमेंटचा
    t.date('completed_date').notNullable(); // पूर्ण केल्याची तारीख
    t.decimal('cost_per_km', 14, 2).notNullable(); // खर्च (प्रती कि.मी.)
    t.decimal('total_cost', 14, 2).notNullable(); // एकूण खर्च
    t.string('remarks', 255).nullable();
    audit(t, knex);
    t.index(['grampanchayat_id'], 'ix_n23_roads_gp');
  });

  await knex.schema.createTable('n23_repairs', (t) => {
    t.increments('id').unsigned();
    gp(t);
    t.integer('road_reg_id').unsigned().notNullable().references('n23_roads.id').onDelete('RESTRICT');
    t.integer('financial_year_id').unsigned().notNullable().references('financial_years.id').onDelete('RESTRICT'); // कालावधी
    t.date('repair_date').notNullable();
    t.decimal('ordinary_cost', 14, 2).notNullable().defaultTo(0); // चालू खर्च
    t.string('ordinary_nature', 255).nullable(); // चालू स्वरूप
    t.decimal('special_cost', 14, 2).notNullable().defaultTo(0); // विशेष खर्च
    t.string('special_nature', 255).nullable(); // विशेष स्वरूप
    t.string('remarks', 255).nullable(); // दुरुस्ती विशेष स्वरूप / शेरा
    audit(t, knex);
    t.index(['grampanchayat_id', 'road_reg_id'], 'ix_n23_rep_gp_road');
  });
};

exports.down = async (knex) => {
  await knex.schema.dropTableIfExists('n23_repairs');
  await knex.schema.dropTableIfExists('n23_roads');
};
