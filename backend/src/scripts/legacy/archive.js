/**
 * Stage 1 — archive every old record into legacy_records for the target gram panchayat, unchanged.
 *
 *   node src/scripts/legacy/archive.js --gp 3 [--dry]
 *
 * Raw database rows are archived one per old id; a list with no raw rows is archived one row per list
 * row (legacy id "row-<n>"). Re-running skips what is already archived.
 */
const db = require('../../config/db');
const { combine } = require('./combine');
const CATALOG = require('./catalog');

const arg = (k) => { const i = process.argv.indexOf(k); return i > -1 ? process.argv[i + 1] : null; };
const DRY = process.argv.includes('--dry');

async function main() {
  const gpId = Number(arg('--gp'));
  const gp = await db('grampanchayats').where('id', gpId).first('id', 'name_en');
  if (!gp) throw new Error('--gp <grampanchayat id> required');
  const lists = combine();
  const rows = [];
  const unmapped = [];
  for (const L of lists) {
    const c = CATALOG[L.listUrl];
    if (!c) { unmapped.push(L.listUrl); continue; }
    const site = L.sites.join(' + ');
    if (L.records.size) {
      for (const [id, { raw, sites }] of L.records) {
        rows.push({ source_site: [...sites].join(' + '), source_page: L.pages[0], entity: c.entity, legacy_id: String(id), legacy_gp_lgd: raw.gp_lgd_code ?? null, raw: JSON.stringify(raw), list_row: null, note: null });
      }
    } else {
      L.labelled.forEach((r, i) => {
        rows.push({ source_site: site, source_page: L.pages[0], entity: c.entity, legacy_id: `${c.dupOf ? 'view' : 'row'}-${i + 1}`, legacy_gp_lgd: null, raw: null, list_row: JSON.stringify(r), note: c.dupOf ? `report view of ${c.dupOf} records; nothing imported from it` : 'the old site has no record view for this list; list row only' });
      });
    }
  }
  // budget lines come from two lists (all lines / approval list): one archive row per old id
  const seen = new Set();
  const unique = rows.filter((r) => { const k = `${r.entity}#${r.legacy_id}`; if (seen.has(k)) return false; seen.add(k); return true; });

  const have = new Set((await db('legacy_records').where('grampanchayat_id', gpId).select('entity', 'legacy_id')).map((r) => `${r.entity}#${r.legacy_id}`));
  const todo = unique.filter((r) => !have.has(`${r.entity}#${r.legacy_id}`)).map((r) => ({ ...r, grampanchayat_id: gpId }));
  const byEntity = {};
  for (const r of unique) byEntity[r.entity] = (byEntity[r.entity] || 0) + 1;
  console.log(JSON.stringify({ gp: gp.name_en, lists: lists.length, unmapped, records: unique.length, alreadyArchived: unique.length - todo.length, toInsert: todo.length, byEntity }, null, 1));
  if (DRY) return;
  await db.transaction(async (trx) => {
    for (let i = 0; i < todo.length; i += 100) await trx('legacy_records').insert(todo.slice(i, i + 100));
  });
  console.log('archived', todo.length);
}

main().then(() => process.exit(0)).catch((e) => { console.error(e); process.exit(1); });
