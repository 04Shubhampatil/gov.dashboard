import { fromMarathiDigits, toMarathiDigits } from './marathi';

/** Shared by the rate sheets that are imported on their own page (lightHealthSheet.js, taxRateSheet.js). */
export const text = (v) => fromMarathiDigits(v).normalize('NFC').replace(/\s+/g, ' ').trim();
/** Only letters and digits, for comparing names. */
export const letters = (v) => text(v).toLowerCase().replace(/[^\p{L}\p{M}\d]/gu, '');
const squash = (v) => text(v).replace(/[\s.*]/g, '');

/** "₹१,२००.५०" → 1200.5; blank → null; anything else → NaN. */
export const amount = (v) => {
  const s = text(v).replace(/[₹,\s]|\/-/g, '');
  if (!s || s === '-' || s === '—') return null;
  return /^\d+(\.\d+)?$/.test(s) ? Number(s) : NaN;
};

/** Figures of the tables in Marathi digits: 3.5 → "३.५०"; 6723 → "६७२३". */
export const two = (v) => (v === null || v === undefined ? '—' : toMarathiDigits(Number(v).toFixed(2)));
export const whole = (v) => (Number.isInteger(v) ? toMarathiDigits(v) : two(v));

/**
 * Finds the table in the cells of a sheet, whatever headings stand above it. `heads` = { key: RegExp on the heading
 * without spaces and dots }. Returns { years: [from, to] | null, at: { key: [column numbers] }, lines: [{ lineNo, cells }] },
 * or null when a `must` heading is missing.
 */
export function findTable(cells, heads, must) {
  const colsOf = (row, re) => row.map((c, i) => (re.test(squash(c)) ? i : -1)).filter((i) => i >= 0);
  const headAt = cells.findIndex((r) => must.every((k) => colsOf(r, heads[k]).length));
  if (headAt < 0) return null;
  const title = cells.slice(0, headAt).flat().map(text).find((c) => /कालावधी|सन|वर्ष/.test(c) && /\d{4}/.test(c));
  const found = title ? title.match(/\d{4}/g).map(Number) : [];
  if (found.length === 1 && /\d{4}\s*[-–]\s*\d{2}(?!\d)/.test(title)) found.push(found[0] + 1); // "2026-27"
  return {
    years: found.length > 1 ? [Math.min(...found), Math.max(...found)] : null,
    at: Object.fromEntries(Object.entries(heads).map(([k, re]) => [k, colsOf(cells[headAt], re)])),
    lines: cells.slice(headAt + 1).map((r, i) => ({ lineNo: headAt + 2 + i, cells: r })),
  };
}

export const periodTitle = ([from, to]) => `कर आकारणी कालावधी सन-${from}-${from + 1} ते ${to - 1}-${to}`;

/** The three headings above the table: gram panchayat, what the rates are for, name of the table. */
export const sheetTitle = (gp, scope, name) => [
  [`ग्रा.पं. ${gp.nameMr || gp.nameEn} ता. ${gp.blockMr || gp.blockEn || ''} जि. ${gp.districtMr || gp.districtEn || ''}`],
  [scope],
  [name],
];
