const { updatedAtDefault } = require('../dialect');
/**
 * नमुना ३३ — वृक्ष नोंदवही.
 *   n33_types     वृक्ष प्रकार (species) and its kind
 *   n33_trees     वृक्ष नोंदणी — trees planted / held at a place: species, number planted, number surviving,
 *                 planting date, scheme, cost, who looks after them
 *   n33_fellings  वृक्ष-तोड नोंदणी — trees cut from a planting, with the permission, reason and sale proceeds;
 *                 the number cut can't exceed the trees still standing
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
  await knex.schema.createTable('n33_types', (t) => {
    t.increments('id').unsigned();
    gp(t);
    t.string('name', 120).notNullable();
    t.enu('kind', ['fruit', 'shade', 'timber', 'ornamental', 'medicinal', 'other']).notNullable();
    audit(t, knex);
    t.index(['grampanchayat_id'], 'ix_n33_types_gp');
  });
  await knex.schema.createTable('n33_trees', (t) => {
    t.increments('id').unsigned();
    gp(t);
    t.integer('sr_no').unsigned().notNullable();
    t.integer('type_id').unsigned().notNullable().references('n33_types.id').onDelete('RESTRICT');
    t.string('location', 255).notNullable(); // लागवडीचे ठिकाण / रस्ता / सर्वे क्र.
    t.date('planted_date').notNullable();
    t.integer('planted_count').unsigned().notNullable();
    t.integer('surviving_count').unsigned().notNullable(); // जगलेली झाडे
    t.string('scheme', 150).nullable(); // योजना
    t.decimal('cost', 12, 2).notNullable().defaultTo(0);
    t.string('caretaker', 150).nullable(); // देखभालीची जबाबदारी
    t.string('remarks', 255).nullable();
    audit(t, knex);
    t.index(['grampanchayat_id'], 'ix_n33_trees_gp');
  });
  await knex.schema.createTable('n33_fellings', (t) => {
    t.increments('id').unsigned();
    gp(t);
    t.integer('tree_id').unsigned().notNullable().references('n33_trees.id').onDelete('RESTRICT');
    t.integer('financial_year_id').unsigned().notNullable().references('financial_years.id').onDelete('RESTRICT');
    t.date('fell_date').notNullable();
    t.integer('count').unsigned().notNullable();
    t.enu('reason', ['dead', 'dangerous', 'development', 'disease', 'other']).notNullable();
    t.string('permission_no', 80).notNullable(); // वृक्ष तोड परवानगी क्रमांक
    t.date('permission_date').notNullable();
    t.string('sold_to', 150).nullable();
    t.decimal('sale_amount', 12, 2).notNullable().defaultTo(0);
    t.integer('replanted_count').unsigned().notNullable().defaultTo(0); // बदल्यात लावलेली झाडे
    t.string('remarks', 255).nullable();
    audit(t, knex);
    t.index(['grampanchayat_id', 'tree_id'], 'ix_n33_fell_gp_tree');
  });
};

exports.down = async (knex) => {
  for (const t of ['n33_fellings', 'n33_trees', 'n33_types']) await knex.schema.dropTableIfExists(t);
};
