/** Unexpected errors of the API and of the website, shown to the super admin (see utils/errorLog.js). No user input is kept. */
exports.up = async (knex) => {
  await knex.schema.createTable('error_logs', (t) => {
    t.bigIncrements('id').unsigned();
    t.string('request_id', 20).nullable();
    t.string('source', 10).notNullable(); // api | web | process
    t.string('method', 10).nullable();
    t.string('path', 255).nullable();
    t.string('message', 500).notNullable();
    t.text('stack').nullable();
    t.integer('user_id').unsigned().nullable();
    t.timestamp('created_at').notNullable().defaultTo(knex.fn.now());
    t.index(['created_at']);
  });
};

exports.down = async (knex) => {
  await knex.schema.dropTableIfExists('error_logs');
};
