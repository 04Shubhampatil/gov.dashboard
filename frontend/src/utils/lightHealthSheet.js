import { toMarathiDigits } from './marathi';
import { amount, findTable, sheetTitle, text } from './rateSheet';

/**
 * The "आरोग्य दिवाबत्ती दर" sheet as gram panchayats keep it:
 *   ग्रा.पं. … ता. … जि. …
 *   कर आकारणी कालावधी सन-२०२६-२०२७ ते २०२९-२०३०
 *   आरोग्य दिवाबत्ती दर
 *   अ.क्र. | कर प्रकार ("आरोग्य कर ३०१ ते ७०० चौफु", "… ७०१ चौफु च्यापुढे") | किमान दर | कमाल दर | ग्रा.पं. दर
 */

/** Upper end saved for the last slab ("७०१ च्यापुढे"). */
export const OPEN_END = 9_999_999;
export const slabText = (from, to, unit = '') => (to >= OPEN_END ? `${from}${unit} च्यापुढे` : `${from} ते ${to}${unit}`);

const KINDS = [
  { value: 'arogya', label: 'आरोग्य कर', test: /आरोग्य/ },
  { value: 'light', label: 'दिवाबत्ती कर', test: /दिव/ },
];

const HEADS = { kind: /^करप्रकार/, area: /^क्षेत्र/, min: /^किमान/, max: /^कमाल/, rate: /^(ग्रापं|ग्रामपंचायत).*दर|^ठरवलेलादर/ };

/** "आरोग्य कर ३०१ ते ७०० चौफु" → { taxType, fromSqft, toSqft }; a part that is not understood is left out. */
function readSlab(raw) {
  const s = text(raw).replace(/(\d),(?=\d)/g, '$1');
  const out = { taxType: KINDS.find((k) => k.test.test(s))?.value };
  const range = /(\d+)\s*(?:ते|to|-|–)\s*(\d+)/i.exec(s);
  const open = /(\d+)\D*(?:पुढ|पेक्षा|वरील|जास्त|above|\+)/i.exec(s);
  if (range) Object.assign(out, { fromSqft: Number(range[1]), toSqft: Number(range[2]) });
  else if (open) Object.assign(out, { fromSqft: Number(open[1]), toSqft: OPEN_END });
  return out;
}

export const LIGHT_HEALTH_SHEET = {
  path: 'light-health-rates',
  name: 'आरोग्य दिवाबत्ती दर',
  need: '"कर प्रकार" व "ग्रा.पं. दर"',
  heads: ['अ.क्र.', 'कर प्रकार', 'किमान दर', 'कमाल दर', 'ग्रा.पं. दर'],
  widths: [8, 38, 14, 14, 14],
  read(cells) {
    const t = findTable(cells, HEADS, ['kind', 'rate']);
    if (!t) return null;
    const { at } = t;
    const rows = [];
    t.lines.forEach(({ lineNo, cells: r }) => {
      const area = at.area.map((j) => text(r[j])).filter(Boolean).join(' ते ');
      const raw = [text(r[at.kind[0]]), area].filter(Boolean).join(' ');
      const slab = readSlab(raw);
      const [minRate, maxRate, rate] = [at.min, at.max, at.rate].map((c) => (c.length ? amount(r[c[0]]) : null));
      if (!raw || (rate === null && !slab.taxType)) return; // blank line, or a note under the table
      const error = [
        !slab.taxType && 'आरोग्य की दिवाबत्ती ते समजले नाही',
        slab.fromSqft === undefined && 'क्षेत्रफळ समजले नाही',
        rate === null && 'ग्रा.पं. दर भरलेला नाही',
        [minRate, maxRate, rate].some(Number.isNaN) && 'दर अंकात लिहा',
      ].filter(Boolean).join('; ') || null;
      const kind = KINDS.find((k) => k.value === slab.taxType);
      const label = kind && slab.fromSqft !== undefined ? `${kind.label} ${toMarathiDigits(slabText(slab.fromSqft, slab.toSqft, ' चौ.फू.'))}` : raw;
      rows.push({ lineNo, label, figures: [minRate, maxRate, rate], error, body: { ...slab, minRate, maxRate, rate } });
    });
    return { years: t.years, rows, skipped: 0 };
  },
  /** The same sheet with sample rates, ready to be edited in Excel. */
  sample(gp, scope) {
    const slabs = [['० ते ३०० चौफु', 10, 30, 10], ['३०१ ते ७०० चौफु', 20, 50, 20], ['७०१ चौफु च्यापुढे', 25, 80, 30]];
    const rows = KINDS.flatMap((k) => slabs.map(([area, ...r]) => [`${k.label} ${area}`, ...r]));
    return [...sheetTitle(gp, scope, this.name), this.heads, ...rows.map((r, i) => [i + 1, ...r])];
  },
};
