/**
 * रेडिरेकनर दर as the village's own "जमिन" table: its names of the जमिन प्रकार, किमान / कमाल दर and the ग्रा.पं.कर दर.
 * The new columns may be empty. A rate with its own name needs no भाग / उपविभाग; the annual_rate is what a property is assessed with.
 */
exports.up = (knex) =>
  knex.schema.alterTable('gp_rr_rates', (t) => {
    t.string('label', 150).nullable();
    t.decimal('min_rate', 8, 2).nullable();
    t.decimal('max_rate', 8, 2).nullable();
    t.decimal('gp_rate', 8, 2).nullable();
    t.integer('part_type_id').unsigned().nullable().alter();
  });

// rates without a भाग may be in use by a property, so part_type_id stays nullable
exports.down = (knex) => knex.schema.alterTable('gp_rr_rates', (t) => t.dropColumns('label', 'min_rate', 'max_rate', 'gp_rate'));
