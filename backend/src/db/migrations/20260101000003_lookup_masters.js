const { updatedAtDefault } = require('../dialect');
const { MASTERS } = require('../../config/masters');

/** One table per dropdown master (see src/config/masters.js), all sharing the same shape. */
exports.up = async (knex) => {
  for (const m of MASTERS) {
    await knex.schema.createTable(m.table, (t) => {
      t.increments('id').unsigned();
      t.string('name', 200).notNullable();
      t.string('name_en', 200).nullable();
      // name_key = normalised name for live rows, NULL once soft-deleted, so a deleted name can be reused.
      t.string('name_key', 200).nullable().unique();
      t.integer('sort_order').notNullable().defaultTo(0);
      t.boolean('is_active').notNullable().defaultTo(true);
      t.integer('created_by').unsigned().nullable();
      t.integer('updated_by').unsigned().nullable();
      t.timestamp('created_at').notNullable().defaultTo(knex.fn.now());
      t.timestamp('updated_at').notNullable().defaultTo(updatedAtDefault(knex));
      t.timestamp('deleted_at').nullable().index();
    });
  }
};

exports.down = async (knex) => {
  for (const m of [...MASTERS].reverse()) await knex.schema.dropTableIfExists(m.table);
};
