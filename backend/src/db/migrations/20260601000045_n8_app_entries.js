/**
 * नमुना ८ entries created in the mobile app wait for approval on the website (egram/appEntries.js).
 *   created_via   'web' | 'app' — where the record was made
 *   approved_at   when an app record was first decided on the website
 * Waiting = created_via 'app', is_active 0, approved_at NULL. Existing records count as website records and keep their status.
 */
const TABLES = ['gp_periods', 'gp_wards', 'gp_roads', 'gp_persons', 'gp_tax_rates', 'gp_rr_rates', 'gp_water_rates', 'gp_light_health_rates', 'properties'];

exports.up = async (knex) => {
  for (const table of TABLES) {
    await knex.schema.alterTable(table, (t) => {
      t.string('created_via', 10).notNullable().defaultTo('web');
      t.timestamp('approved_at').nullable();
    });
  }
};

exports.down = async (knex) => {
  for (const table of [...TABLES].reverse()) {
    await knex.schema.alterTable(table, (t) => t.dropColumns('created_via', 'approved_at'));
  }
};
