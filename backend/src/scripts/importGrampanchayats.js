/**
 * Bulk-load the official LGD Gram Panchayat list.
 *
 *   npm run import:gp -- path/to/gp.csv
 *
 * CSV header (UTF-8, Marathi columns optional):
 *   divisionEn,divisionMr,districtEn,districtMr,districtLgd,blockEn,blockMr,blockLgd,gpEn,gpMr,gpLgd
 *
 * Divisions/districts/blocks are created on first sight; GPs are upserted by LGD code.
 * Handles ~30k rows in batches.
 */
const fs = require('fs');
const path = require('path');
const { parse } = require('csv-parse');
const db = require('../config/db');
const { insertId } = require('../db/dialect');

async function main() {
  const file = process.argv[2];
  if (!file) {
    console.error('Usage: npm run import:gp -- <file.csv>');
    process.exit(1);
  }

  const cache = { division: new Map(), district: new Map(), block: new Map() };

  async function upsertGeo(table, cacheKey, where, insert) {
    if (cache[cacheKey].has(insert.__key)) return cache[cacheKey].get(insert.__key);
    let row = await db(table).where(where).first('id');
    if (!row) {
      const { __key, ...cols } = insert;
      const id = await insertId(db(table).insert(cols));
      row = { id };
    }
    cache[cacheKey].set(insert.__key, row.id);
    return row.id;
  }

  const parser = fs.createReadStream(path.resolve(file)).pipe(parse({ columns: true, bom: true, trim: true, skip_empty_lines: true }));
  let batch = [];
  let total = 0;

  const flush = async () => {
    if (!batch.length) return;
    await db('grampanchayats').insert(batch).onConflict('lgd_key').merge(['name_en', 'name_mr', 'block_id']);
    total += batch.length;
    batch = [];
    process.stdout.write(`\rImported ${total} GPs`);
  };

  for await (const r of parser) {
    const divisionId = await upsertGeo('divisions', 'division', { name_en: r.divisionEn }, { __key: r.divisionEn, name_en: r.divisionEn, name_mr: r.divisionMr || null });
    const dKey = `${divisionId}|${r.districtEn}`;
    const districtId = await upsertGeo('districts', 'district', { division_id: divisionId, name_en: r.districtEn }, { __key: dKey, division_id: divisionId, name_en: r.districtEn, name_mr: r.districtMr || null, lgd_code: r.districtLgd || null });
    const bKey = `${districtId}|${r.blockEn}`;
    const blockId = await upsertGeo('blocks', 'block', { district_id: districtId, name_en: r.blockEn }, { __key: bKey, district_id: districtId, name_en: r.blockEn, name_mr: r.blockMr || null, lgd_code: r.blockLgd || null });
    batch.push({ block_id: blockId, name_en: r.gpEn, name_mr: r.gpMr || null, lgd_code: r.gpLgd, lgd_key: r.gpLgd });
    if (batch.length >= 1000) await flush();
  }
  await flush();
  console.log(`\nDone. ${total} rows processed.`);
  await db.destroy();
}

main().catch(async (e) => {
  console.error(e);
  await db.destroy();
  process.exit(1);
});
