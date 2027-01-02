import { findTable, letters, text } from './rateSheet';

/**
 * Properties in an Excel sheet → new properties. Two layouts are read:
 * - the ordinary table of the नमुना Excel: the columns of नमुना ८ under one heading row, one line per floor, लांबी and
 *   रुंदी in columns of their own. मालमत्ता क्र., बांधकाम वर्ष, मालकाचे नाव and क्षेत्रफळ are enough; the rest may be blank;
 * - the printed नमुना ८ register (27 columns, two heading rows), with "मि.क्र. १२५ | owner, spouse" on a line of its own or not.
 * Area, rates, घसारा, भांडवली मूल्य and the taxes are not taken from the file: the server calculates them. Where the file
 * does give such a figure and it differs, `differences` tells so.
 */
const HEADS = {
  no: /^(मिळकत|मालमत्ता|मि)(क्र|नं|नंबर)/, ward: /^(वॉर्ड|वार्ड)/, road: /^रस्त/, survey: /^(सर्|सिटी|सिस)/, gat: /^गट/, owner: /^(मालक|मालमत्ताधारक|मिळकतधारक|करदा)/, occupant: /^भोग/, spouse: /^(पत्नी|पती|सहधारक)/,
  desc: /वर्णन|^मिळकतप्रकार/, year: /वर्ष$/, area: /^क्षे(?!त्रफळ\(चौमी)/, length: /^लांबी/, width: /^रुंदी/, rates: /^रेड[िी]रेकनर/, depreciation: /^घसारा/, weight: /^भारांक/, taxRate: /^कराचादर/, taxes: /^कराचीरक्कम/, remarks: /शेरा/,
  // in the ordinary table; the register has these in its second heading row (SUB)
  land: /^जम[िी]नदर|^रेड[िी]रेकनरदरजम[िी]न/, construction: /^बांधकामदर|^रेड[िी]रेकनरदरबांधकाम/, water: /^पाणी/, total: /^एक[ुू]ण/,
};
const SUB = { land: /^जम/, construction: /^बांधका/, water: /^पाणी/, total: /^एक[ुू]ण/ };
const squash = (v) => text(v).replace(/[\s.]/g, '');
const given = (v) => (/^[-—०0\s]*$/.test(text(v)) ? '' : text(v));
/** First number in a cell: "१.७ पैसे." → 1.7; none → null. */
const figure = (v) => {
  const m = text(v).replace(/,/g, '').match(/\d+(\.\d+)?/);
  return m ? Number(m[0]) : null;
};
/** The whole area in one figure: "७०२" or "७०२ चौ.फु.". */
const WHOLE = /^(\d+(?:\.\d+)?)\s*(?:चौ[.\s]*फ\S*)?$/;
const SIZE = /(\d+(?:\.\d+)?)\s*(?:फ[ुू]\S*|ft|मी\S*|m)?\s*[*xX×]\s*(\d+(?:\.\d+)?)\s*(मी|m)?/;

/** Cells of the sheet → [{ no, owner, spouse, …, floors: [{ lineNo, … }] }], or null when it is not this register. */
export function readPropertySheet(cells) {
  const t = findTable(cells, HEADS, ['owner', 'desc', 'area']) || findTable(cells, HEADS, ['owner', 'desc', 'length', 'width']) || findTable(cells, HEADS, ['no', 'owner', 'area']);
  if (!t) return null;
  const col = Object.fromEntries(Object.entries(t.at).map(([k, l]) => [k, l[0]]));
  const sub = t.lines[0]?.cells.map(squash) || [];
  const subAt = (key, from) => col[key] ?? (from === undefined ? -1 : sub.findIndex((c, i) => i >= from && SUB[key].test(c)));
  const at = { ...col, land: subAt('land', col.rates), construction: subAt('construction', col.rates), water: subAt('water', col.taxes), total: subAt('total', col.taxes) };
  const twoHeads = col.land === undefined && at.land >= 0;
  const items = [];
  let cur = null;
  const start = (lineNo, no, names) => {
    const [owner = '', spouse = '', ...others] = names.split(',').map((x) => x.trim()).filter(Boolean);
    cur = { lineNo, no, owner, spouse, others: others.join(', '), floors: [] };
    items.push(cur);
  };
  t.lines.forEach(({ lineNo, cells: r }, i) => {
    const get = (k) => (at[k] >= 0 ? text(r[at[k]]) : '');
    const filled = r.map(text).filter(Boolean);
    if (!filled.length || (i === 0 && twoHeads) || filled.some((c) => /^एक[ुू]ण$/.test(c)) || (filled.length > 4 && /^\d+$/.test(get('desc')))) return;
    const label = filled.find((c) => /^(मि|मिळकत|मालमत्ता)[.\s]*क्र/.test(c));
    const no = (label ? (label.match(/[0-9A-Za-z][0-9A-Za-z/\-.]*/) || [''])[0] : get('no')).replace(/\.$/, '');
    const whole = get('area');
    const sides = col.area === undefined ? get('length') || get('width') : get('length') && get('width');
    const area = sides ? `${get('length')} * ${get('width')}${WHOLE.test(whole) ? `=${whole}` : ''}` : whole;
    if (!get('desc') && !area) {
      // the property's own line; anything else without a description is a note
      if (no || get('owner')) start(lineNo, no, get('owner') || filled.filter((c) => c !== label && c !== no).pop() || '');
      return;
    }
    const names = get('owner');
    const another = cur && ((no && cur.no && no !== cur.no) || (cur.floors.length > 0 && names && letters(names.split(',')[0]) !== letters(cur.owner)));
    if (!cur || another || (cur.floors.length > 0 && no && !cur.no)) start(lineNo, no, names);
    if (!cur.no) cur.no = no;
    if (!cur.owner && names) [cur.owner = '', cur.spouse = ''] = names.split(',').map((x) => x.trim());
    if (!cur.floors.length) {
      cur.spouse = get('spouse') || cur.spouse;
      const survey = get('survey');
      const part = (re) => given((survey.match(re) || [])[1]);
      const gatNo = part(/गट[^0-9]*([^,\s]+)/);
      const cityNo = part(/सि[^0-9,]*([^,\s]+)/);
      Object.assign(cur, {
        ward: get('ward'), road: given(get('road')), occupant: given(get('occupant')), gatNo: gatNo || given(get('gat')), citySurveyNo: cityNo || (/[सग][िट]/.test(survey) ? '' : given(survey)),
        water: figure(get('water')) || 0, total: figure(get('total')), remarks: given(get('remarks')),
      });
    }
    cur.floors.push({ lineNo, desc: get('desc'), year: get('year'), area, land: figure(get('land')), construction: figure(get('construction')), depreciation: figure(get('depreciation')), weight: figure(get('weight')), taxRate: figure(get('taxRate')) });
  });
  const seen = new Set();
  return items.filter((x) => x.floors.length).map((x) => {
    const twice = x.no && seen.has(x.no);
    seen.add(x.no);
    return { ...x, twice };
  });
}

/** Words in old registers → the type it most likely is; only a suggestion that the user confirms. */
const LIKELY = [
  [/मनोरा/, null],
  [/आर\.? ?सी\.? ?सी|rcc|स्लॅ?ब|लोड ?बेअ/i, /आर सी सी/],
  [/खुली|पडसर/, /^पडसर/],
  [/झोपडी|पत्रा|कौलारु|कच्च/, /^कच्चे/],
  [/अर्ध|माती/, /^अर्ध/],
  [/चुना|सिमेंट|विटा|पक्क/, /^इतर पक्के/],
];

/** मालमत्तेचे वर्णन → { name, typeId, sure, floor, usage, toilet }. */
function describe(f, ctx, rates) {
  const all = text(f.desc);
  const named = (name) => {
    const k = letters(name);
    const hit = ctx.milkatTypes.find((m) => letters(m.label) === k);
    if (hit) return hit.value;
    const own = rates.find((r) => r.milkatTypeId && r.label && letters(r.label) === k);
    if (own) return own.milkatTypeId;
    const short = ctx.milkatTypes.filter((m) => letters(m.label.split('(')[0]) === letters(name.split('(')[0]));
    return k && short.length === 1 ? short[0].value : null;
  };
  const toilet = /शौचालय/.test(all);
  // तळ घर last: "तळ घर" is also part of other names
  const floors = ctx.floors.map((x) => ({ value: x.value, name: x.label.split(' / ')[0] })).sort((a, b) => (a.value === 'basement') - (b.value === 'basement'));
  let name = all.replace(/[,+]?\s*शौचालय/g, ' ').replace(/\s+/g, ' ').trim();
  let typeId = named(name);
  const floor = floors.find((x) => x.value !== 'open' && name.includes(x.name) && !(typeId && x.value === 'basement'));
  const usage = ctx.usages.find((u) => name.includes(u.label));
  if (!typeId) {
    for (const word of [floor?.name, usage?.label]) if (word) name = name.replace(word, ' ');
    name = name.replace(/\s+/g, ' ').replace(/^[\s,()-]+|[\s,(-]+$/g, '') || all;
    typeId = named(name);
  }
  const sure = Boolean(typeId);
  if (!typeId) {
    const byRate = f.construction ? rates.filter((r) => r.milkatTypeId && r.constructionRate === f.construction) : [];
    const word = LIKELY.find(([re]) => re.test(name))?.[1];
    typeId = (byRate.length === 1 && byRate[0].milkatTypeId) || (word && ctx.milkatTypes.find((m) => word.test(m.label))?.value) || null;
  }
  return { name, typeId, sure, floor: floor?.value, usage, toilet };
}

/**
 * One property of the file → rows for the server (one per floor), with what is missing in the file taken from `choice`
 * (periodId, wardId, roadId, rrRateId) and the types the user picked for unknown descriptions (`types`: name → id).
 */
export function propertyRows(x, ctx, choice, types) {
  const errors = [];
  const names = []; // descriptions that need the user's eye: [{ name, typeId }]
  const no = (cond, message) => cond && errors.push(message);
  no(!x.no, 'मिळकत क्र. लिहिलेला नाही');
  no(x.twice, `मिळकत क्र. ${x.no} फाईलमध्ये दोनदा आहे`);
  no(!x.owner, 'मालकाचे नाव लिहिलेले नाही');
  no(!choice.periodId, 'वर कालावधी निवडा');

  const wardKey = letters(x.ward);
  const ward = wardKey ? ctx.wards.find((w) => [w.label, w.label.split(' · ')[0]].some((l) => letters(l) === wardKey || (/^\d+$/.test(wardKey) && Number(letters(l)) === Number(wardKey))))?.value : choice.wardId;
  no(!ward, wardKey ? `वॉर्ड "${x.ward}" सापडला नाही` : 'वर वॉर्ड निवडा');
  const road = x.road ? ctx.roads.find((r) => letters(r.label) === letters(x.road))?.value : choice.roadId;
  no(!road, x.road ? `रस्ता "${x.road}" सापडला नाही — आधी रस्ते माहितीत जोडा` : 'वर रस्ता निवडा');

  const noLand = x.floors.filter((f) => f.land === 0).length;
  no(noLand && noLand < x.floors.length, 'काही मजल्यांचा जमीन दर ० आहे व काहींचा नाही — सर्वांना सारखा ठेवा');
  const landId = (f) => {
    if (!f.land) return choice.rrRateId;
    const hits = ctx.rrRates.filter((r) => r.annualRate === f.land);
    return (hits.find((r) => String(r.value) === String(choice.rrRateId)) || hits[0])?.value;
  };
  const rates = ctx.taxRates.filter((r) => String(r.periodId) === String(choice.periodId));

  const floors = x.floors.map((f) => {
    const d = describe(f, ctx, rates);
    if (!d.sure) names.push({ name: d.name, typeId: types[d.name] ?? d.typeId });
    const typeId = d.sure ? d.typeId : types[d.name] ?? d.typeId;
    const open = Boolean(ctx.milkatTypes.find((m) => String(m.value) === String(typeId))?.isOpenLand);
    no(!typeId, d.name ? `"${d.name}" साठी वर मिळकत प्रकार निवडा` : 'मालमत्तेचे वर्णन लिहिलेले नाही — वर मिळकत प्रकार निवडा');
    const written = f.area.replace(/,/g, '').split('=')[0].trim();
    const all = written.match(WHOLE); // only the whole area is known: kept as क्षेत्रफळ × १
    const size = all ? [all[0], all[1], '1'] : written.match(SIZE);
    no(!size, 'क्षेत्रफळ किंवा लांबी व रुंदी लिहा, उदा. २६ * २७');
    const old = f.year.match(/(\d+)\s*वर्ष/);
    const year = old ? null : figure(f.year);
    no(!open && !old && !year, 'बांध वर्ष लिहिलेले नाही');
    no(year && (year < 1800 || year > new Date().getFullYear()), `बांध वर्ष ${year} चुकीचे आहे`);
    const rr = landId(f);
    no(!rr, f.land ? `जमीन दर ${f.land} गावाच्या रेडिरेकनर दरांत नाही` : 'वर जमीन दर निवडा');
    const usage = d.usage || (f.weight && f.weight !== 1 && ctx.usages.find((u) => u.weightage === f.weight)) || ctx.usages.find((u) => u.label === 'निवासी');
    return { toilet: d.toilet, row: { floor: open ? 'open' : d.floor || 'ground', milkatTypeId: typeId, usageId: usage?.value ?? null, rrRateId: rr, unit: size?.[3] ? 'm' : 'ft', length: size?.[1], width: size?.[2], constructionYear: open ? null : year, age: old && !open ? Number(old[1]) : null } };
  });

  const water = x.water ? ctx.waterRates.find((w) => String(w.periodId) === String(choice.periodId) && w.rate === x.water) : null;
  const first = {
    periodId: Number(choice.periodId), wardId: Number(ward), roadId: Number(road), owner: x.owner, spouse: x.spouse || null, occupant: x.occupant || null, otherInfo: x.others ? `इतर धारक: ${x.others}`.slice(0, 255) : null,
    citySurveyNo: x.citySurveyNo || null, gatNo: x.gatNo || null, toilet: floors.some((f) => f.toilet) ? 'yes' : null, formula: noLand ? 2 : 1, waterType: water?.waterType ?? (x.water ? null : 'none'), nalSize: water?.nalSize ?? null, waterTax: x.water || null, remarks: x.remarks || null,
  };
  return { names, error: [...new Set(errors)].join('; ') || null, rows: floors.map((f, i) => ({ propertyNo: x.no, ...f.row, ...(i ? {} : first), rrRateId: Number(f.row.rrRateId) || null, milkatTypeId: Number(f.row.milkatTypeId) || null })) };
}

/** Figures written in the file that are not what the calculation gives. */
export function differences(x, calc) {
  const out = [];
  const check = (label, file, ours, tolerance = 0.011) => file !== null && file !== undefined && Math.abs(file - ours) > tolerance && out.push(`${label}: फाईलमध्ये ${file}, हिशोबात ${ours}`);
  x.floors.forEach((f, i) => {
    const c = calc.floors[i];
    check('क्षेत्र', f.area.includes('=') ? figure(f.area.split('=')[1]) : null, c.areaSqft, 1);
    if (!c.isOpenLand) {
      check('बांधकाम दर', f.construction || null, c.constructionRate);
      check('घसारा दर', f.depreciation && (f.depreciation > 1 ? f.depreciation / 100 : f.depreciation), c.depreciationPct / 100);
    }
    check('भारांक', f.weight || null, c.usageFactor);
    check('कराचा दर', f.taxRate || null, c.taxRate);
  });
  check('एकुण कर', x.total || null, calc.totals.totalTax, 0.5);
  return [...new Set(out)];
}

