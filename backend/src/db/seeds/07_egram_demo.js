const env = require('../../config/env');
const { insertId } = require('../dialect');

/**
 * Dev-only: village masters for the gram panchayat the test users belong to, so the नमुना ८ form can
 * be tried straight away (period, wards, roads, tax / ready-reckoner / water / light-health rates).
 * No properties or persons are created — those are entered through the app.
 * Skipped in production, when there is no gram panchayat, or when the village already has a period.
 */
exports.seed = async (knex) => {
  if (env.isProd) return;
  const link = await knex('user_grampanchayats as ug').join('users as u', 'u.id', 'ug.user_id').where('u.username', 'test-gram-sevak').first('ug.grampanchayat_id as id');
  const gp = link || (await knex('grampanchayats').whereNull('deleted_at').orderBy('id').first('id'));
  if (!gp) return;
  const gpId = gp.id;
  if (await knex('gp_periods').where('grampanchayat_id', gpId).first('id')) return;

  const year = new Date().getFullYear();
  const periodId = await insertId(knex('gp_periods').insert({ grampanchayat_id: gpId, cause: 'namuna8', from_date: `${year}-04-01`, to_date: `${year + 4}-03-31` }));
  await knex('gp_periods').insert({ grampanchayat_id: gpId, cause: 'panipatti', from_date: `${year}-04-01`, to_date: `${year + 4}-03-31` });

  await knex('gp_wards').insert([
    { grampanchayat_id: gpId, ward_no: '1', name: 'महात्मा गांधी वॉर्ड' },
    { grampanchayat_id: gpId, ward_no: '2', name: 'शाहू नगर' },
    { grampanchayat_id: gpId, ward_no: '3', name: 'शिवाजी नगर' },
  ]);
  await knex('gp_roads').insert([
    { grampanchayat_id: gpId, name: 'मुख्य बाजार रस्ता' },
    { grampanchayat_id: gpId, name: 'स्टेशन रस्ता' },
    { grampanchayat_id: gpId, name: 'मंदिर रस्ता' },
  ]);

  // tax rate = statewide minimum for every building type
  const types = await knex('m_milkat_types').whereNull('deleted_at').select('id', 'min_rate');
  await knex('gp_tax_rates').insert(types.map((t) => ({ grampanchayat_id: gpId, period_id: periodId, milkat_type_id: t.id, rate: t.min_rate })));

  const fy = await knex('financial_years').where('is_current', 1).first('id');
  const parts = await knex('m_readyreckoner_part_types').whereNull('deleted_at').orderBy('sort_order').select('id');
  if (fy && parts.length) {
    await knex('gp_rr_rates').insert(parts.slice(0, 2).map((p, i) => ({ grampanchayat_id: gpId, financial_year_id: fy.id, part_type_id: p.id, land_type: 'land', annual_rate: i === 0 ? 1500 : 900 })));
  }

  await knex('gp_water_rates').insert(
    [['general', 'half', 600], ['general', 'three_quarter', 900], ['general', 'one', 1200], ['special_domestic', 'half', 1000], ['special_commercial', 'half', 2000]].map(([t, s, r]) => ({
      grampanchayat_id: gpId, period_id: periodId, water_type: t, nal_size: s, min_rate: r, rate: r,
    })),
  );

  const slabs = [[1, 300, 40, 45], [301, 700, 60, 70], [701, 9999, 100, 120]];
  await knex('gp_light_health_rates').insert(
    slabs.flatMap(([from, to, light, health]) => [
      { grampanchayat_id: gpId, period_id: periodId, tax_type: 'light', from_sqft: from, to_sqft: to, rate: light },
      { grampanchayat_id: gpId, period_id: periodId, tax_type: 'arogya', from_sqft: from, to_sqft: to, rate: health },
    ]),
  );
};
