/**
 * Fills in every Maharashtra district and taluka (see src/db/data/maharashtraGeo.js).
 * Safe to run again: only rows that are missing (matched by name) are added; nothing is changed or removed.
 */
const GEO = require('../data/maharashtraGeo');
const { insertId } = require('../dialect');

const key = (s) => String(s || '').trim().toLowerCase();

exports.seed = async (knex) => {
  const divisions = await knex('divisions').select('id', 'name_en');
  let added = { districts: 0, blocks: 0 };

  for (const [divisionEn, districts] of GEO) {
    const division = divisions.find((d) => key(d.name_en) === key(divisionEn));
    if (!division) continue; // divisions are seeded by 02_geography

    for (const [dEn, dMr, talukas] of districts) {
      let district = await knex('districts').whereRaw('LOWER(name_en) = ?', [key(dEn)]).first('id', 'name_mr');
      if (!district) {
        const id = await insertId(knex('districts').insert({ division_id: division.id, name_en: dEn, name_mr: dMr }));
        district = { id };
        added.districts++;
      } else if (!district.name_mr) {
        await knex('districts').where({ id: district.id }).update({ name_mr: dMr });
      }

      const existing = new Set((await knex('blocks').where({ district_id: district.id }).pluck('name_en')).map(key));
      const rows = talukas.filter(([en]) => !existing.has(key(en))).map(([en, mr]) => ({ district_id: district.id, name_en: en, name_mr: mr }));
      if (rows.length) {
        await knex('blocks').insert(rows);
        added.blocks += rows.length;
      }
    }
  }
  if (added.districts || added.blocks) console.log(`Maharashtra geography: +${added.districts} districts, +${added.blocks} talukas`);
};
