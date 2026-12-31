import { NAL_SIZES, WATER_TYPES } from '../config/rateLists';
import { amount, findTable, letters, sheetTitle, text } from './rateSheet';

/** The "पाणीपट्टी दर" sheet: अ.क्र. | पाणीपट्टी प्रकार | नळ जोडणी व्यास | किमान दर | ग्रा.पं. दर. */
const HEADS = { type: /^पाणी.*प्रकार/, size: /^नळ/, min: /^किमान/, rate: /^(ग्रापं|ग्रामपंचायत).*दर|^ठरवलेलादर/ };

/** Other wordings → the type it most likely is; shown for checking. */
const LIKELY = [
  [/नाही/, 'none'],
  [/बिगर|व्यावसायिक|व्यापारी|वाणिज्य/, 'special_commercial'],
  [/विशेष|खाजगी|खासगी/, 'special_domestic'],
  [/सामान्य|सार्वजनिक/, 'general'],
];
const SIZES = [
  ['half', /^(1\/2|½|0?\.50?|अर्धा)/],
  ['three_quarter', /^(3\/4|¾|0?\.75|पाऊण)/],
  ['one', /^(1(\.0+)?(?![\d/.])|एक)/],
];

const withType = (row, value) => {
  const type = WATER_TYPES.find((t) => t.value === value);
  const { minRate, rate, nalSize } = row.body;
  const error = [
    !type && 'पाणीपट्टी प्रकार निवडा, नाहीतर ही ओळ साठवली जाणार नाही',
    !nalSize && 'नळ व्यास १/२ इंच, ३/४ इंच किंवा १ इंच असा लिहा',
    [minRate, rate].some(Number.isNaN) && 'दर अंकात लिहा',
    minRate !== null && rate < minRate && 'ग्रा.पं. दर किमान दरापेक्षा कमी नसावा',
  ].filter(Boolean).join('; ') || null;
  return { ...row, label: type?.label || row.name, error, body: { ...row.body, waterType: type?.value } };
};

export const WATER_RATE_SHEET = {
  path: 'water-rates',
  name: 'पाणीपट्टी दर',
  need: '"पाणीपट्टी प्रकार", "नळ जोडणी व्यास" व "ग्रा.पं. दर"',
  heads: ['अ.क्र.', 'पाणीपट्टी प्रकार', 'नळ जोडणी व्यास', 'किमान दर', 'ग्रा.पं. दर'],
  widths: [8, 38, 18, 14, 14],
  note: 'ज्या ओळीत ग्रा.पं. दर रिकामा असेल ती वगळली जाते.',
  read(cells) {
    const t = findTable(cells, HEADS, ['type', 'size', 'rate']);
    if (!t) return null;
    let skipped = 0;
    const rows = [];
    t.lines.forEach(({ lineNo, cells: r }) => {
      const name = text(r[t.at.type[0]]);
      if (!name) return;
      const exact = WATER_TYPES.find((x) => letters(x.label) === letters(name))?.value;
      const type = exact || LIKELY.find(([re]) => re.test(name))?.[1] || '';
      const rate = amount(r[t.at.rate[0]]);
      if (rate === null) {
        if (type) skipped += 1; // otherwise a note under the table
        return;
      }
      const minRate = t.at.min.length ? amount(r[t.at.min[0]]) : null;
      const rawSize = text(r[t.at.size[0]]);
      const nalSize = SIZES.find(([, re]) => re.test(rawSize.replace(/\s/g, '')))?.[0];
      const figures = [NAL_SIZES.find((x) => x.value === nalSize)?.label || rawSize || '—', minRate, rate];
      rows.push(withType({ lineNo, name, figures, body: { nalSize, minRate, rate }, ...(exact ? {} : { pick: type }) }, type));
    });
    return { years: t.years, rows, skipped };
  },
  pickLabel: 'पाणीपट्टी प्रकार',
  pickOptions: () => WATER_TYPES,
  repick: (row, value) => withType({ ...row, pick: value }, value),
  sample(gp, scope) {
    const rows = WATER_TYPES.filter((t) => t.value !== 'none').flatMap((t) => NAL_SIZES.map((n) => [t.label, n.label, '', '']));
    return [...sheetTitle(gp, scope, this.name), this.heads, ...rows.map((r, i) => [i + 1, ...r])];
  },
};
