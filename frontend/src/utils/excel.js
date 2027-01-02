// Table exports. SheetJS is loaded lazily so it stays out of the main bundle.

async function sheet(headers, rows) {
  const XLSX = await import('xlsx');
  const ws = XLSX.utils.aoa_to_sheet([headers, ...rows]);
  ws['!cols'] = headers.map((h, i) => ({
    wch: Math.min(60, Math.max(String(h).length, ...rows.map((r) => String(r[i] ?? '').length)) + 2),
  }));
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'Sheet1');
  return { XLSX, wb };
}

/** Exports rows to .xlsx */
export async function exportExcel(filename, headers, rows) {
  const { XLSX, wb } = await sheet(headers, rows);
  XLSX.writeFile(wb, `${filename}.xlsx`);
}

/** Exports rows to UTF-8 .csv (with BOM so Excel shows Marathi correctly) */
export async function exportCsv(filename, headers, rows) {
  const { XLSX, wb } = await sheet(headers, rows);
  XLSX.writeFile(wb, `${filename}.csv`, { bookType: 'csv' });
}

/** Writes rows of cells as they are; the first `titleRows` rows are headings merged across the whole table. */
export async function exportCells(filename, cells, { titleRows = 0, widths }) {
  const XLSX = await import('xlsx');
  const ws = XLSX.utils.aoa_to_sheet(cells);
  ws['!cols'] = widths.map((wch) => ({ wch }));
  ws['!merges'] = Array.from({ length: titleRows }, (_, r) => ({ s: { r, c: 0 }, e: { r, c: widths.length - 1 } }));
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'Sheet1');
  XLSX.writeFile(wb, `${filename}.xlsx`);
}

/** First sheet of an .xlsx / .xls / .csv file as rows of cells; dates come back as yyyy-mm-dd text. */
export async function readExcel(file) {
  const XLSX = await import('xlsx');
  const wb = XLSX.read(await file.arrayBuffer(), { cellDates: true, UTC: true });
  const rows = XLSX.utils.sheet_to_json(wb.Sheets[wb.SheetNames[0]], { header: 1, defval: '', raw: true, UTC: true });
  return rows.map((r) => r.map((c) => (c instanceof Date ? c.toISOString().slice(0, 10) : typeof c === 'boolean' ? String(c) : c)));
}

const esc = (v) => String(v ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);

/**
 * Opens a print-friendly window of the table; the user can "Save as PDF" from the print dialog.
 * The inline script: its sha256 is listed in the Content-Security-Policy of vercel.json: change both together.
 */
export function printTable(title, headers, rows) {
  const w = window.open('', '_blank', 'noopener=no,width=1100,height=800');
  if (!w) throw new Error('Pop-up blocked — allow pop-ups to export PDF');
  const html = `<!doctype html><html lang="mr"><head><meta charset="utf-8"><title>${esc(title)}</title>
<style>
  body{font-family:'Noto Sans Devanagari','Inter',system-ui,sans-serif;margin:24px;color:#0f172a}
  h1{font-size:18px;margin:0 0 4px} p{margin:0 0 16px;color:#64748b;font-size:12px}
  table{border-collapse:collapse;width:100%;font-size:12px}
  th,td{border:1px solid #cbd5e1;padding:6px 8px;text-align:left;vertical-align:top}
  th{background:#f1f5f9}
  @page{size:A4 landscape;margin:12mm}
</style></head><body>
<h1>${esc(title)}</h1><p>${esc(new Date().toLocaleString('en-IN'))} · ${rows.length} rows</p>
<table><thead><tr>${headers.map((h) => `<th>${esc(h)}</th>`).join('')}</tr></thead>
<tbody>${rows.map((r) => `<tr>${r.map((c) => `<td>${esc(c)}</td>`).join('')}</tr>`).join('')}</tbody></table>
<script>window.onload=function(){setTimeout(function(){window.print()},250)}</script>
</body></html>`;
  w.document.open();
  w.document.write(html);
  w.document.close();
}
