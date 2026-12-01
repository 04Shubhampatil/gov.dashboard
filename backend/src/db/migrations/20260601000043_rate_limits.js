/** Login / OTP attempt counters shared by all server instances (see utils/dbRateStore.js; used on PostgreSQL). */
exports.up = async (knex) => {
  await knex.schema.createTable('rate_limits', (t) => {
    t.string('key', 190).primary();
    t.integer('hits').notNullable().defaultTo(0);
    t.timestamp('reset_at').notNullable();
    t.index(['reset_at']);
  });
};

exports.down = async (knex) => {
  await knex.schema.dropTableIfExists('rate_limits');
};
