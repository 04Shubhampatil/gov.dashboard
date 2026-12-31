/**
 * मिळकत कर दर as the village's own table: its names of the बांधकाम प्रकार and its किमान / कमाल दर beside the ग्रा.पं. दर.
 * All three may be empty: then the names and limits of the मिळकत प्रकार master hold, as before.
 * A row without a मिळकत प्रकार (e.g. "सहान खुली जागा मोजमाप नसलेल्या") is only shown in the table; no property is assessed with it.
 */
exports.up = (knex) =>
  knex.schema.alterTable('gp_tax_rates', (t) => {
    t.string('label', 150).nullable();
    t.decimal('min_rate', 8, 2).nullable();
    t.decimal('max_rate', 8, 2).nullable();
    t.integer('milkat_type_id').unsigned().nullable().alter();
  });

exports.down = async (knex) => {
  await knex('gp_tax_rates').whereNull('milkat_type_id').del();
  await knex.schema.alterTable('gp_tax_rates', (t) => {
    t.dropColumns('label', 'min_rate', 'max_rate');
    t.integer('milkat_type_id').unsigned().notNullable().alter();
  });
};
