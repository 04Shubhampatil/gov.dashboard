/**
 * Two separate portals: the admin panel and the gram panchayat (e-Gram) panel.
 * Each session (refresh token) belongs to one portal, so a refreshed access token stays in it.
 */
exports.up = async (knex) => {
  await knex.schema.alterTable('refresh_tokens', (t) => {
    t.enu('portal', ['admin', 'gp']).notNullable().defaultTo('admin');
  });
};

exports.down = async (knex) => {
  await knex.schema.alterTable('refresh_tokens', (t) => t.dropColumn('portal'));
};
