import { mastersApi } from '../api/masters';
import { amount, findTable, letters, periodTitle, sheetTitle, text, whole } from './rateSheet';

/**
 * The "बांधकाम" table of the village: अ.क्र. | बांधकाम प्रकार/मिळकत प्रकार | रेडीरेकनर दर | किमान दर | कमाल दर | ग्रा.पं.कर दर.
 * It is saved as it stands in the file, with its own names and किमान / कमाल; where the file gives no limits those of the
 * मिळकत प्रकार master hold. For a building the रेडीरेकनर दर is the बांधकाम दर of the assessment.
 */
const HEADS = { type: /प्रकार$/, rate: /^(ग्रापं|ग्रामपंचायत).*दर|^ठरवलेलादर|^करदर/, construction: /^(बांधकाम(?!प्रकार)|रेड[िी]रेकनर).*दर/, min: /^किमान/, max: /^कमाल/ };

/** The मिळकत प्रकार with this name; the part in brackets may be left out when that still names only one. */
function findType(types, name) {
  const same = types.find((t) => letters(t.name) === letters(name));
  if (same) return same;
  const short = types.filter((t) => letters(t.name.split('(')[0]) === letters(name.split('(')[0]));
  return short.length === 1 ? short[0] : null;
}

/** How villages name the types in their own tables → the type it most likely is. Only a suggestion: it is shown for checking. */
const LIKELY = [
  [/मनोरा|मोजमाप/, null],
  [/आर\.? ?सी\.? ?सी|rcc/i, /आर सी सी/],
  [/खुली|पडसर/, /^पडसर/],
  [/झोपडी|पत्रा|कच्च/, /^कच्चे/],
  [/अर्ध|माती/, /^अर्ध/],
  [/चुना|सिमेंट|पक्क/, /^इतर पक्के/],
];
function likelyType(types, name) {
  const hit = LIKELY.find(([re]) => re.test(name));
  return (hit?.[1] && types.find((t) => hit[1].test(t.name))) || null;
}

/** Fills in what follows from the row's मिळकत प्रकार: the limits when the file gives none, and what to check before saving. */
function withType(row, type) {
  const { rate, constructionRate, minRate, maxRate } = row.body;
  const own = minRate !== null || maxRate !== null;
  const [min, max] = own ? [minRate, maxRate] : [type?.minRate ?? null, type?.maxRate ?? null];
  const outside = (min !== null && rate < min) || (max !== null && rate > max);
  const error = [
    [rate, constructionRate, minRate, maxRate].some(Number.isNaN) && 'दर अंकात लिहा',
    outside && !own && `दर ${min} ते ${max} दरम्यान असावा (शासन मर्यादा)`,
  ].filter(Boolean).join('; ') || null;
  const note = [
    !type && 'मिळकत प्रकार निवडलेला नाही — हा दर तक्त्यात दिसेल, पण मालमत्तेच्या कर हिशेबात वापरला जाणार नाही',
    type && outside && own && 'ग्रा.पं. दर तक्त्यातील किमान-कमाल दराबाहेर आहे — तपासा',
  ].filter(Boolean).join('; ') || null;
  return { ...row, label: row.name, figures: [constructionRate === null || Number.isNaN(constructionRate) ? constructionRate : whole(constructionRate), min, max, rate], error, note, body: { ...row.body, milkatTypeId: type?.id ?? null } };
}

export const TAX_RATE_SHEET = {
  path: 'tax-rates',
  name: 'मिळकत कर दर',
  caption: 'बांधकाम',
  need: '"बांधकाम प्रकार/मिळकत प्रकार" व "ग्रा.पं.कर दर"',
  heads: ['अ.क्र.', 'बांधकाम प्रकार/मिळकत प्रकार', 'रेडीरेकनर दर', 'किमान दर', 'कमाल दर', 'ग्रा.पं.कर दर'],
  widths: [8, 60, 16, 12, 12, 16],
  note: 'ज्या प्रकाराचा ग्रा.पं. दर रिकामा असेल ती ओळ वगळली जाते. रेडीरेकनर दर रिकामा ठेवल्यास जिल्ह्याचा / शासनाचा दर वापरला जाईल.',
  table: {
    group: (r) => r.periodId,
    label: (r) => r.period,
    title: (r) => periodTitle(r.period.split('-').map(Number)),
    name: (r) => r.milkatType,
    figures: (r) => [r.constructionRate, r.minRate, r.maxRate, r.rate],
    // left empty by the village: the state's rate, which is the one the assessment uses
    fallback: (r) => (r.defaultConstructionRate ? `${whole(r.defaultConstructionRate)} (शासन)` : null),
  },
  load: () => mastersApi.options('milkat-type'),
  read(cells, types) {
    const t = findTable(cells, HEADS, ['type', 'rate']);
    if (!t) return null;
    let skipped = 0;
    const rows = [];
    t.lines.forEach(({ lineNo, cells: r }) => {
      const label = text(r[t.at.type[0]]);
      if (!label) return;
      const exact = findType(types, label);
      const type = exact || likelyType(types, label);
      const rate = amount(r[t.at.rate[0]]);
      if (rate === null) {
        if (type) skipped += 1; // otherwise a note under the table
        return;
      }
      const first = (key) => t.at[key].map((i) => amount(r[i])).find((v) => v !== null) ?? null;
      // a name that is not in the master gets a dropdown (`pick`) to confirm or change the suggestion
      rows.push(withType({ lineNo, name: label, body: { label, rate, constructionRate: first('construction'), minRate: first('min'), maxRate: first('max') }, ...(exact ? {} : { pick: type ? String(type.id) : '' }) }, type));
    });
    return { years: t.years, rows, skipped };
  },
  pickLabel: 'मिळकत कर प्रकार',
  pickOptions: (types) => types.map((t) => ({ value: t.id, label: t.name })),
  repick: (row, value, types) => withType({ ...row, pick: value }, types.find((t) => String(t.id) === value)),
  sample(gp, scope, types) {
    return [...sheetTitle(gp, scope, this.caption), this.heads, ...types.map((t, i) => [i + 1, t.name, '', t.minRate ?? '', t.maxRate ?? '', ''])];
  },
};
