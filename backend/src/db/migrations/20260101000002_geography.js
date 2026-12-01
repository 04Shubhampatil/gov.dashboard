const { updatedAtDefault } = require('../dialect');
/** Division -> District -> Block (taluka) -> Grampanchayat, plus the user/GP assignment table. */
const base = (t, knex) => {
  t.increments('id').unsigned();
  t.string('name_en', 150).notNullable();
  t.string('name_mr', 150);
  t.string('lgd_code', 20).nullable();
  t.boolean('is_active').notNullable().defaultTo(true);
  t.timestamp('created_at').notNullable().defaultTo(knex.fn.now());
  t.timestamp('updated_at').notNullable().defaultTo(updatedAtDefault(knex));
};

exports.up = async (knex) => {
  await knex.schema.createTable('divisions', (t) => {
    base(t, knex);
    t.unique(['name_en']);
  });

  await knex.schema.createTable('districts', (t) => {
    base(t, knex);
    t.integer('division_id').unsigned().notNullable().references('divisions.id').onDelete('RESTRICT');
    t.unique(['division_id', 'name_en']);
    t.index('lgd_code');
  });

  await knex.schema.createTable('blocks', (t) => {
    base(t, knex);
    t.integer('district_id').unsigned().notNullable().references('districts.id').onDelete('RESTRICT');
    t.unique(['district_id', 'name_en']);
    t.index('lgd_code');
  });

  await knex.schema.createTable('grampanchayats', (t) => {
    base(t, knex);
    t.integer('block_id').unsigned().notNullable().references('blocks.id').onDelete('RESTRICT');
    // lgd_key mirrors lgd_code for live rows, NULL once soft-deleted (uniqueness among live rows only).
    t.string('lgd_key', 20).nullable().unique();
    t.integer('created_by').unsigned().nullable();
    t.integer('updated_by').unsigned().nullable();
    t.timestamp('deleted_at').nullable().index();
    t.index(['block_id', 'is_active']);
    t.index('lgd_code');
    t.index('name_en');
    t.index('name_mr');
  });

  await knex.schema.createTable('user_grampanchayats', (t) => {
    t.integer('user_id').unsigned().notNullable().references('users.id').onDelete('CASCADE');
    t.integer('grampanchayat_id').unsigned().notNullable().references('grampanchayats.id').onDelete('CASCADE');
    t.timestamp('created_at').notNullable().defaultTo(knex.fn.now());
    t.primary(['user_id', 'grampanchayat_id']);
    t.index('grampanchayat_id');
  });
};

exports.down = async (knex) => {
  for (const tbl of ['user_grampanchayats', 'grampanchayats', 'blocks', 'districts', 'divisions']) {
    await knex.schema.dropTableIfExists(tbl);
  }
};
