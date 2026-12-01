/**
 * Archive of the data migrated from the old e-Gram dashboards (egram.trueland.in,
 * egram.schooloftech.in). Every record is kept exactly as the old system returned it — the raw
 * database row (`raw`) and the list row as shown on screen (`list_row`) — so no old field is lost
 * even where the new schema has no column for it. `target_table` / `target_id` point at the row the
 * import created from it (null when nothing in the new system corresponds).
 */
exports.up = async (knex) => {
  await knex.schema.createTable('legacy_records', (t) => {
    t.increments('id').unsigned();
    t.string('source_site', 60).notNullable(); // egram.trueland.in / egram.schooloftech.in
    t.string('source_page', 190).notNullable(); // old menu page, e.g. masters/vard/namuna8-vard-mahiti
    t.string('entity', 60).notNullable(); // what it is in the new system, e.g. ward
    t.string('legacy_id', 60).notNullable(); // the old primary key
    t.string('legacy_gp_lgd', 20).nullable(); // gp_lgd_code on the old row
    t.integer('grampanchayat_id').unsigned().nullable().references('grampanchayats.id').onDelete('RESTRICT');
    t.json('raw').nullable(); // the old database row, unchanged
    t.json('list_row').nullable(); // the old list row (display values)
    t.string('target_table', 60).nullable();
    t.integer('target_id').unsigned().nullable();
    t.string('note', 255).nullable(); // why a record was archived only
    t.timestamp('imported_at').notNullable().defaultTo(knex.fn.now());
    t.unique(['source_site', 'entity', 'legacy_id'], 'uq_legacy_site_entity_id');
    t.index(['target_table', 'target_id'], 'ix_legacy_target');
  });
};

exports.down = async (knex) => {
  await knex.schema.dropTableIfExists('legacy_records');
};
