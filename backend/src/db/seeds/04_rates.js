/** Financial years, depreciation bands, plus SAMPLE construction rates and light/health tax rates (illustrative values). */
const YEARS = [
  ['2023-24', '2023-04-01', '2024-03-31'],
  ['2024-25', '2024-04-01', '2025-03-31'],
  ['2025-26', '2025-04-01', '2026-03-31'],
  ['2026-27', '2026-04-01', '2027-03-31'],
];

// [fromAge, toAge, % retained: आर सी सी / इतर पक्के, % retained: अर्ध पक्के / कच्चे] — as in the legacy e-Gram.
const BANDS = [
  [0, 2, 100, 100],
  [3, 5, 95, 95],
  [6, 10, 90, 85],
  [11, 20, 80, 75],
  [21, 30, 70, 60],
  [31, 40, 60, 45],
  [41, 50, 50, 30],
  [51, 60, 40, 20],
  [61, 120, 30, 15],
];

const SLABS = [
  [1, 300],
  [301, 700],
  [701, 9999],
];

exports.seed = async (knex) => {
  const today = new Date().toISOString().slice(0, 10);
  await knex('financial_years')
    .insert(YEARS.map(([label, s, e]) => ({ label, start_date: s, end_date: e, is_current: s <= today && today <= e })))
    .onConflict('label')
    .ignore();

  const types = await knex('m_milkat_types').whereNull('deleted_at').orderBy('sort_order').select('id', 'construction_rate', 'min_rate', 'max_rate');

  if (!(await knex('depreciation_rates').first('id')) && types.length) {
    const rows = [];
    for (const [i, t] of types.slice(0, 4).entries()) {
      for (const [from, to, ...pcts] of BANDS) {
        const pct = pcts[i < 2 ? 0 : 1];
        rows.push({ milkat_type_id: t.id, from_age: from, to_age: to, percentage: pct, calculation_value: pct / 100 });
      }
    }
    await knex('depreciation_rates').insert(rows);
  }

  const fy = await knex('financial_years').where('label', '2025-26').first('id');
  const districts = await knex('districts').whereIn('name_en', ['Pune', 'Gadchiroli']).select('id', 'name_en');
  if (!fy || !districts.length) return;

  if (!(await knex('construction_rates').first('id')) && types.length) {
    const rows = [];
    for (const d of districts) {
      const k = d.name_en === 'Pune' ? 1.4 : 1;
      for (const t of types) {
        const rate = Math.round(Number(t.construction_rate || 0) * k);
        rows.push({ financial_year_id: fy.id, district_id: d.id, milkat_type_id: t.id, rate, min_rate: Math.round(rate * 0.8), max_rate: Math.round(rate * 1.2) });
      }
    }
    await knex('construction_rates').insert(rows);
  }

  if (!(await knex('light_water_taxes').first('id'))) {
    const rows = [];
    for (const d of districts) {
      for (const taxType of ['arogya', 'light']) {
        SLABS.forEach(([from, to], i) => {
          const min = (taxType === 'arogya' ? 10 : 8) * (i + 1);
          rows.push({
            district_id: d.id, financial_year_id: fy.id, resolution_date: '2025-04-15', resolution_no: 'ठराव-१२/२०२५',
            tax_type: taxType, from_sqft: from, to_sqft: to, min_rate: min, max_rate: min * 2,
          });
        });
      }
    }
    await knex('light_water_taxes').insert(rows);
  }
};
