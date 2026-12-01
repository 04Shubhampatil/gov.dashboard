/**
 * Turns the two raw dumps (backend/legacy-dump/*.json) into one de-duplicated set of old records.
 *
 * Both old dashboards read the same database, so a record shown by both appears once here, with the
 * sites it was seen on. Each list gives:
 *   rows      the list rows, labelled with the list's column headings (list-headers.json)
 *   records   the raw database rows fetched through the list's view/edit endpoint, by old id
 * A "record" the old site answered with an error (404 page, "Failed") is dropped, and the list row
 * stays the only copy. Property records come back as an HTML view: their label/value pairs are parsed.
 */
const fs = require('fs');
const path = require('path');

const DIR = path.join(__dirname, '..', '..', '..', 'legacy-dump');
const SITES = { 'egram.trueland.in': 'egram-trueland-koregaon-mul.json', 'egram.schooloftech.in': 'egram-schooloftech-zamkola.json' };
const HEADERS = JSON.parse(fs.readFileSync(path.join(DIR, 'list-headers.json'), 'utf8'));

const decodeId = (id) => {
  try {
    const s = Buffer.from(id, 'base64').toString('utf8');
    return /^\d+$/.test(s) ? s : id;
  } catch {
    return id;
  }
};
const asciiDigits = (s) => String(s).replace(/[०-९]/g, (d) => String('०१२३४५६७८९'.indexOf(d)));
const isError = (r) => !r || typeof r !== 'object' || r.title || r.code === 404 || (r.status === 2 && r.message === 'Failed');

/** label → value pairs of an old "view" page (<p>label:</p> <b>value</b>) and its tables. */
function parseView(html) {
  const text = (s) => s.replace(/<[^>]+>/g, ' ').replace(/&nbsp;/g, ' ').replace(/\s+/g, ' ').trim();
  const fields = {};
  for (const m of html.matchAll(/<p>([\s\S]*?)<\/p>\s*<b[^>]*>([\s\S]*?)<\/b>/g)) {
    const k = text(m[1]).replace(/[:：]\s*$/, '');
    if (k) fields[k in fields ? `${k} (${Object.keys(fields).length})` : k] = text(m[2]);
  }
  const tables = [];
  for (const t of html.matchAll(/<table[\s\S]*?<\/table>/g)) {
    const heads = [...t[0].matchAll(/<th[^>]*>([\s\S]*?)<\/th>/g)].map((m) => text(m[1]));
    const rows = [...t[0].matchAll(/<tr[^>]*>([\s\S]*?)<\/tr>/g)]
      .map((r) => [...r[1].matchAll(/<td[^>]*>([\s\S]*?)<\/td>/g)].map((m) => text(m[1])))
      .filter((r) => r.length);
    if (rows.length) tables.push({ heads, rows });
  }
  return { fields, tables };
}

function combine() {
  const lists = new Map(); // listUrl -> { listUrl, pages:Set, sites:Set, rows:[], detailUrl, records: Map(id -> {raw, sites:Set}) }
  const dumps = Object.fromEntries(Object.entries(SITES).map(([site, file]) => [site, JSON.parse(fs.readFileSync(path.join(DIR, file), 'utf8'))]));
  // a view endpoint used on one page only belongs to that page's list; one used on many pages is a shared
  // pop-up's and can be fed foreign ids
  const detailUse = {};
  for (const dump of Object.values(dumps)) {
    for (const e of Object.values(dump.entities)) {
      const du = e.detailFn ? e.detailUrls[e.detailFn] : null;
      if (du) (detailUse[du] = detailUse[du] || new Set()).add(e.page);
    }
  }
  for (const [site, dump] of Object.entries(dumps)) {
    for (const e of Object.values(dump.entities)) {
      const detailUrl = e.detailFn ? e.detailUrls[e.detailFn] : null;
      for (const [lu, l] of Object.entries(e.lists)) {
        if (l.error || !l.total) continue;
        if (!lists.has(lu)) lists.set(lu, { listUrl: lu, pages: new Set(), sites: new Set(), rows: [], rowsBySite: {}, detailUrl: null, records: new Map() });
        const L = lists.get(lu);
        L.pages.add(e.page);
        L.sites.add(site);
        if (!L.rowsBySite[site] || l.rows.length > L.rowsBySite[site].length) L.rowsBySite[site] = l.rows;
        // the page's raw records belong to its only list, or (two lists on one page) to the list
        // whose row count matches the number of records fetched
        const filled = Object.keys(e.lists).filter((k) => e.lists[k].total);
        const nRec = Object.keys(e.records).length;
        const owner = filled.length === 1 ? filled[0] : filled.find((k) => e.lists[k].total === nRec) || null;
        if (detailUrl && owner === lu) {
          // some old pages feed a shared pop-up list's ids into their own view endpoint, which returns
          // unrelated rows; keep a record only if its own values appear in this list's rows
          const listText = asciiDigits(l.rows.flat().join(' | ')).toLowerCase();
          const ownEndpoint = (detailUse[detailUrl]?.size || 0) <= 1;
          const belongs = (rec) => {
            if (rec._format === 'html-view' || ownEndpoint) return true;
            const vals = Object.entries(rec)
              .filter(([k, v]) => typeof v === 'string' && !/(_id|_code|_at|^id$|trash|status|by)$/.test(k))
              .map(([, v]) => asciiDigits(v.trim()).toLowerCase())
              .filter((v) => v.length >= 2 && !/^0+(\.0+)?$/.test(v) && !/^\d{1,2}$/.test(v) && !/^0000-00-00/.test(v));
            return vals.some((v) => listText.includes(v));
          };
          L.detailUrl = L.detailUrl || detailUrl;
          for (const [id, raw] of Object.entries(e.records)) {
            if (isError(raw)) continue;
            const key = decodeId(id);
            const rec = raw.viewPrintDiv ? { ...parseView(raw.viewPrintDiv), _format: 'html-view' } : raw;
            if (!belongs(rec)) {
              L.rejected = (L.rejected || 0) + 1;
              continue;
            }
            if (!L.records.has(key)) L.records.set(key, { raw: rec, sites: new Set() });
            L.records.get(key).sites.add(site);
          }
        }
      }
    }
  }
  const heads = (lu) => HEADERS[lu] || HEADERS[Object.keys(HEADERS).find((k) => k.endsWith(lu))] || null;
  for (const L of lists.values()) {
    // rows: the longer of the two sites' copies (identical where both show the list)
    const bySite = Object.values(L.rowsBySite);
    L.rows = bySite.sort((a, b) => b.length - a.length)[0] || [];
    const h = heads(L.listUrl);
    L.headings = h;
    L.labelled = L.rows.map((r) => (Array.isArray(r) && h ? Object.fromEntries(r.map((v, i) => [h[i] || `col${i}`, v])) : r));
    L.pages = [...L.pages];
    L.sites = [...L.sites];
  }
  return [...lists.values()];
}

module.exports = { combine, parseView, decodeId };
