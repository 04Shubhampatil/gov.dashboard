/*
 * Legacy e-Gram extractor — runs INSIDE a signed-in old gram-sevak dashboard tab
 * (egram.trueland.in or egram.schooloftech.in), read-only.
 *
 * For every menu page it finds the DataTables list endpoint(s), reads every row, takes each
 * record's id from its edit/view button, finds the URL that button posts to, and fetches the
 * raw database row (reocrdDetails / details). It never calls save, update or delete endpoints.
 * Result: window.__egramDump = { origin, gp, extractedAt, entities: { <page>: { lists, records } } }
 */
(async () => {
  const BASE = location.origin + '/gram-sevak/';
  const csrf = { n: null, v: null };
  const takeToken = (j) => { const t = j && (j.acftkn || j.csrf); if (t && t.acftkname) { csrf.n = t.acftkname; csrf.v = t.acftknhs; } };
  const tokenFrom = (html) => {
    const m = html.match(/class=["'][^"']*txt_csrfname[^"']*["'][^>]*name=["']([^"']+)["'][^>]*value=["']([^"']+)["']/) || html.match(/name=["']([^"']+)["'][^>]*value=["']([^"']+)["'][^>]*class=["'][^"']*txt_csrfname/);
    if (m) { csrf.n = m[1]; csrf.v = m[2]; }
  };
  const post = async (url, data) => {
    const fd = new URLSearchParams(data);
    if (csrf.n) fd.append(csrf.n, csrf.v);
    const r = await fetch(url, { method: 'POST', body: fd, credentials: 'include', headers: { 'X-Requested-With': 'XMLHttpRequest' } });
    const t = await r.text();
    let j = null; try { j = JSON.parse(t); } catch { /* html */ }
    takeToken(j);
    return { status: r.status, json: j, text: j ? null : t };
  };
  const cellText = (c) => { const d = document.createElement('div'); d.innerHTML = String(c ?? ''); return d.innerText.replace(/\s+/g, ' ').trim(); };
  // reject anything that could change data
  const UNSAFE = /(save|insert|add|update|delete|remove|trash|cancel|radd|approve|status|change|import|generate|autoGen|submit|store|upload)/i;

  const pages = [...new Set([...document.querySelectorAll('a[href*="/gram-sevak/"]')].map((a) => a.href.split('#')[0]))];
  const gp = (document.body.innerText.match(/ग्रामपंचायत:\s*([^\n]+)/) || [])[1]?.trim();
  const out = { origin: location.origin, gp, extractedAt: new Date().toISOString(), entities: {}, skipped: [] };
  window.__egramProgress = { done: 0, total: pages.length };

  for (const page of pages) {
    const key = page.replace(BASE, '');
    try {
      const html = await (await fetch(page, { credentials: 'include' })).text();
      tokenFrom(html);
      const lists = [...new Set([...html.matchAll(/["']url["']\s*:\s*["']([^"']+)["'][\s\S]{0,60}?["']type["']\s*:\s*["']POST["']/gi)].map((m) => m[1]))]
        .filter((u) => !UNSAFE.test(u.replace(BASE, '')) || /list|data|get/i.test(u.replace(BASE, '')));
      if (!lists.length) continue;
      const ent = { page: key, lists: {}, records: {} };
      for (const lu of lists) {
        // all rows in one call; fall back to paging if the server caps the length
        let rows = [];
        let total = null;
        for (let start = 0; start < 100000; start += 500) {
          const r = await post(lu, { draw: '1', start: String(start), length: '500', 'search[value]': '', 'order[0][column]': '0', 'order[0][dir]': 'asc' });
          if (!r.json || !Array.isArray(r.json.data)) { ent.lists[lu.replace(BASE, '')] = { error: r.status, sample: (r.text || '').slice(0, 200) }; rows = null; break; }
          total = r.json.recordsTotal ?? r.json.iTotalRecords ?? r.json.data.length;
          rows.push(...r.json.data);
          if (r.json.data.length < 500 || rows.length >= Number(total)) break;
        }
        if (!rows) continue;
        ent.lists[lu.replace(BASE, '')] = { total: Number(total), rows: rows.map((row) => (Array.isArray(row) ? row.map(cellText) : Object.fromEntries(Object.entries(row).map(([k, v]) => [k, typeof v === 'string' && /</.test(v) ? cellText(v) : v])))), rawActions: rows.map((row) => JSON.stringify(row).match(/onclick=\\?"(\w+)\('([^']+)'/g) || []) };
      }
      // detail endpoint: the URL inside the function an edit/view button calls
      const fnNames = [...new Set(Object.values(ent.lists).flatMap((l) => (l.rawActions || []).flat()).map((s) => (s.match(/onclick=\\?"(\w+)\(/) || [])[1]).filter(Boolean))];
      const detailUrls = {};
      for (const fn of fnNames) {
        const i = html.indexOf(`function ${fn}(`);
        if (i < 0) continue;
        const body = html.slice(i, i + 2500);
        const u = (body.match(/url\s*:\s*["']([^"']+)["']/) || [])[1];
        if (u && !UNSAFE.test(u.replace(BASE, '').replace(/details?|view|get/gi, ''))) detailUrls[fn] = u;
      }
      ent.detailUrls = Object.fromEntries(Object.entries(detailUrls).map(([k, v]) => [k, v.replace(BASE, '')]));
      const pref = ['editRecord', 'viewRecord', ...Object.keys(detailUrls)].find((f) => detailUrls[f]);
      if (pref) {
        const ids = [...new Set(Object.values(ent.lists).flatMap((l) => (l.rawActions || []).flat()).filter((s) => s.includes(`${pref}(`)).map((s) => s.match(/\('([^']+)'/)[1]))];
        for (const id of ids) {
          const r = await post(detailUrls[pref], { id });
          ent.records[id] = r.json ? (r.json.reocrdDetails ?? r.json.recordDetails ?? r.json.details ?? r.json.data ?? r.json) : { status: r.status, html: (r.text || '').slice(0, 300) };
        }
        ent.detailFn = pref;
      }
      for (const l of Object.values(ent.lists)) delete l.rawActions;
      out.entities[key] = ent;
    } catch (e) {
      out.skipped.push({ page: key, error: String(e) });
    } finally {
      window.__egramProgress.done += 1;
    }
  }
  window.__egramDump = out;
})();
