/**
 * The old "मालमत्ता माहिती" view returns one assessment sheet with every property and floor of the village
 * (whatever id is asked for). This splits it per property (by मालमत्ता अ.क्रं.) and per floor, and attaches
 * each property's block to its archived record as raw._view — old source data, added alongside the raw row.
 *
 *   node src/scripts/legacy/propertySheet.js --gp 3
 */
const fs = require('fs');
const path = require('path');
const db = require('../../config/db');
const { parseView } = require('./combine');

const ascii = (s) => String(s ?? '').replace(/[०-९]/g, (d) => String('०१२३४५६७८९'.indexOf(d)));
const clean = (k) => k.replace(/\s*\(\d+\)$/, '').trim();

function splitSheet(html) {
  const { fields } = parseView(html);
  const props = [];
  let p = null;
  let floor = null;
  for (const [rawKey, value] of Object.entries(fields)) {
    const k = clean(rawKey);
    if (k === 'मालमत्ता अ.क्रं.') { p = { srNo: ascii(value).trim(), fields: {}, floors: [] }; props.push(p); floor = null; }
    if (!p) continue;
    if (k === 'मिळकत प्रकार') { floor = {}; p.floors.push(floor); }
    (floor || p.fields)[k] = value;
  }
  return props;
}

async function main() {
  const gpId = Number(process.argv[process.argv.indexOf('--gp') + 1]);
  const dump = JSON.parse(fs.readFileSync(path.join(__dirname, '..', '..', '..', 'legacy-dump', 'egram-schooloftech-zamkola.json'), 'utf8'));
  const view = Object.values(dump.entities['namuna8/malmatta-mahiti'].records).find((r) => r && r.viewPrintDiv);
  const sheet = splitSheet(view.viewPrintDiv);
  const rows = await db('legacy_records').where({ grampanchayat_id: gpId, entity: 'property' });
  let n = 0;
  for (const r of rows) {
    const raw = typeof r.raw === 'string' ? JSON.parse(r.raw) : r.raw;
    if (raw._view) continue;
    const block = sheet.find((s) => s.srNo === String(raw.malmatta_sr_no));
    if (!block) { console.log('no sheet block for property', raw.malmatta_sr_no); continue; }
    await db('legacy_records').where('id', r.id).update({ raw: JSON.stringify({ ...raw, _view: block }) });
    n += 1;
  }
  console.log(`sheet: ${sheet.length} properties, ${sheet.reduce((a, s) => a + s.floors.length, 0)} floors; attached to ${n} archived properties`);
}

main().then(() => process.exit(0)).catch((e) => { console.error(e); process.exit(1); });
