import { mastersApi } from '../api/masters';
import { LAND_TYPES } from '../config/rateLists';
import { amount, findTable, letters, sheetTitle, text, whole } from './rateSheet';

/**
 * The "जमिन" table of the village for one आर्थिक वर्ष: अ.क्र. | जमिन प्रकार | रेडीरेकनर दर | किमान दर | कमाल दर | ग्रा.पं.कर दर.
 * It is saved with the names of the file. The older sheet (भाग / उपविभाग | जमिनीचा प्रकार | वार्षिक मूल्य दर) is read too.
 */
const HEADS = { part: /भाग|^जम[िी]नप्रकार/, land: /^जम[िी]नीचा.*प्रकार/, rate: /^(वार्षिक|रेड[िी]रेकनर).*दर|^दर/, min: /^किमान/, max: /^कमाल/, gp: /^(ग्रापं|ग्रामपंचायत).*दर/, year: /^आर्थिकवर्ष/ };

const LAND_WORDS = [
  ['building', /इमारत|building/i],
  ['office', /ऑफिस|कार्यालय|office/i],
  ['shop', /दुकान|shop/i],
  ['industrial', /[औओ]द्योगिक|industrial/i],
  ['land', /जम[िी]न|जागा|land/i],
];
/** "गावठाण"; the kind of value is added only when it is not that of land. */
const nameOf = (name, landType) => (landType === 'land' ? name : `${name} — ${LAND_TYPES.find((x) => x.value === landType)?.label || ''}`);

export const RR_RATE_SHEET = {
  path: 'rr-rates',
  scope: 'year',
  name: 'रेडिरेकनर दर',
  caption: 'जमिन',
  need: '"जमिन प्रकार" व "रेडीरेकनर दर"',
  heads: ['अ.क्र.', 'जमिन प्रकार', 'रेडीरेकनर दर', 'किमान दर', 'कमाल दर', 'ग्रा.पं.कर दर'],
  widths: [8, 48, 16, 12, 12, 16],
  note: 'ज्या ओळीत रेडीरेकनर दर रिकामा असेल ती वगळली जाते.',
  table: {
    group: (r) => r.financialYearId,
    label: (r) => r.financialYear,
    title: (r) => `आर्थिक वर्ष ${r.financialYear}`,
    name: (r) => nameOf(r.partType, r.landType),
    figures: (r) => [r.annualRate, r.minRate, r.maxRate, r.gpRate],
  },
  load: () => mastersApi.options('readyreckoner-part-type'),
  read(cells, parts) {
    const t = findTable(cells, HEADS, ['part', 'rate']);
    if (!t) return null;
    let skipped = 0;
    let { years } = t;
    const rows = [];
    t.lines.forEach(({ lineNo, cells: r }) => {
      const name = text(r[t.at.part[0]]);
      if (!name) return;
      const get = (key) => (t.at[key].length ? amount(r[t.at[key][0]]) : null);
      const partTypeId = parts.find((p) => letters(p.name) === letters(name))?.id ?? null;
      const [annualRate, minRate, maxRate, gpRate] = ['rate', 'min', 'max', 'gp'].map(get);
      if (annualRate === null) {
        if (partTypeId) skipped += 1; // otherwise a note under the table
        return;
      }
      const rawLand = t.at.land.length ? text(r[t.at.land[0]]) : '';
      const landType = rawLand ? LAND_WORDS.find(([, re]) => re.test(rawLand))?.[0] : 'land';
      const from = t.at.year.length ? Number(text(r[t.at.year[0]]).slice(0, 4)) : 0;
      if (from && !years) years = [from, from + 1];
      const error = [
        !landType && 'जमिनीचा प्रकार समजला नाही',
        [annualRate, minRate, maxRate, gpRate].some(Number.isNaN) && 'दर अंकात लिहा',
        from && from !== years[0] && 'या ओळीचे आर्थिक वर्ष वेगळे आहे — ते वेगळ्या फाईलमध्ये द्या',
      ].filter(Boolean).join('; ') || null;
      const outside = gpRate !== null && ((minRate !== null && gpRate < minRate) || (maxRate !== null && gpRate > maxRate));
      rows.push({
        lineNo,
        label: nameOf(name, landType || 'land'),
        figures: [Number.isNaN(annualRate) ? annualRate : whole(annualRate), minRate, maxRate, gpRate],
        error,
        note: outside ? 'ग्रा.पं. दर तक्त्यातील किमान-कमाल दराबाहेर आहे — तपासा' : null,
        body: { label: name, partTypeId, landType, annualRate, minRate, maxRate, gpRate },
      });
    });
    return { years, rows, skipped };
  },
  sample(gp, scope, parts) {
    return [...sheetTitle(gp, scope, this.caption), this.heads, ...parts.map((p, i) => [i + 1, p.name, '', '', '', ''])];
  },
};
