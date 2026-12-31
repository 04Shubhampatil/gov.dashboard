/**
 * घसारा: the seeded bands were sample values (one list for every building type). These are the bands of the
 * legacy e-Gram, per building type. Only rows that still hold the sample value are changed; edited ones stay.
 */
const AGES = [[0, 2], [3, 5], [6, 10], [11, 20], [21, 30], [31, 40], [41, 50], [51, 60], [61, 120]];
const SAMPLE = [100, 95, 85, 75, 60, 50, 40, 30, 15];
const PUCCA = [100, 95, 90, 80, 70, 60, 50, 40, 30]; // आर सी सी, इतर पक्के
const KACCHA = [100, 95, 85, 75, 60, 45, 30, 20, 15]; // अर्ध पक्के, कच्चे

async function change(knex, valuesOf) {
  const types = await knex('m_milkat_types').whereNull('deleted_at').orderBy('sort_order').limit(4).select('id');
  for (const [i, t] of types.entries()) {
    const [from, to] = valuesOf(i < 2 ? PUCCA : KACCHA);
    for (const [j, [a, b]] of AGES.entries()) {
      if (from[j] === to[j]) continue;
      await knex('depreciation_rates')
        .where({ milkat_type_id: t.id, from_age: a, to_age: b, percentage: from[j] })
        .update({ percentage: to[j], calculation_value: to[j] / 100 });
    }
  }
}

exports.up = (knex) => change(knex, (bands) => [SAMPLE, bands]);
exports.down = (knex) => change(knex, (bands) => [bands, SAMPLE]);
