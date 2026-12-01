/**
 * कालावधी माहिती — two optional free-text fields the old e-Gram system had:
 *   cause_text     the period's description as entered (e.g. "Grampanchayat Karyakarini", "FY 2024-2025")
 *   duration_text  एकूण कालावधी as entered (e.g. "5 Years", "2026-2030")
 * When set, the list shows them instead of the standard cause label / the calculated length.
 */
exports.up = async (knex) => {
  await knex.schema.alterTable('gp_periods', (t) => {
    t.string('cause_text', 150).nullable().after('cause');
    t.string('duration_text', 60).nullable().after('to_date');
  });
};

exports.down = async (knex) => {
  await knex.schema.alterTable('gp_periods', (t) => {
    t.dropColumn('cause_text');
    t.dropColumn('duration_text');
  });
};
