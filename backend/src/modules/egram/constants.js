/**
 * Shared constants of the e-Gram (gram panchayat) workspace.
 *
 * Permission keys are the legacy e-Gram modules of the privilege matrix (`legacy-<id>`, see
 * db/data/legacyModules.js), so the grid on the Privileges page controls these screens.
 * Where the legacy matrix lists the same screen twice (e.g. कालावधी under masters and namuna_8),
 * either grant is accepted.
 */
const PERM = {
  register: ['legacy-44'], // नमुना क्रमांक ८ (मालमत्ता नोंदणी)
  propertyInfo: ['legacy-43'], // मालमत्ता माहिती
  persons: ['legacy-42'], // नवीन नाव नोंदणी
  wards: ['legacy-49'],
  roads: ['legacy-50'],
  periods: ['legacy-51', 'legacy-2'],
  lightHealth: ['legacy-52'],
  taxRates: ['legacy-53'],
  waterRates: ['legacy-54', 'legacy-3'],
  rrRates: ['legacy-55'],
  assessment: ['legacy-30'], // असेसमेंट रजिस्टर
  // नमुना ७ / १० / १२ shared masters
  banks: ['legacy-82', 'legacy-24', 'legacy-95'], // बँक माहिती
  receiptBooks: ['legacy-79', 'legacy-80', 'legacy-21', 'legacy-12'], // पावती बुक नोंदणी / वितरण
  // नमुना ९
  n9Demand: ['legacy-65'], // वार्षिक कर मागणी (नमुना-९)
  n9Generate: ['legacy-64', 'legacy-65'], // Auto generation
  n9Register: ['legacy-58'], // वार्षिक कर मागणी व वसुली यादी
  n9Arrears: ['legacy-59'], // कर थकबाकी यादी
  n9Bill: ['legacy-60'], // कर मागणी बिल
  // नमुना १०
  n10Collect: ['legacy-74'], // घरपट्टी कर वसुली
  n10Receipt: ['legacy-73', 'legacy-74'], // जमा पावती काढणे
  n10Register: ['legacy-68'], // कर व फी पावती अहवाल
  n10Cancel: ['legacy-72'], // जमा पावती रद्द करणे
  // नमुना ११ is not in the legacy privilege matrix; it follows the नमुना ८ register right (as the menu does)
  n11: ['legacy-44'],
  // नमुना ७
  n7Receipt: ['legacy-13'], // नमुना क्र ७ जमा पावती
  n7Cancel: ['legacy-16'], // जमा पावती रद्द करणे
  n7Report: ['legacy-10'], // सामान्य पावती अहवाल
  n7BankEntry: ['legacy-14', 'legacy-70'], // बँक भरणा
  n7Transfer: ['legacy-15', 'legacy-71'], // खाते टू खाते ट्रान्सफर
  n7Cheque: ['legacy-17', 'legacy-75', 'legacy-92', 'legacy-93'], // आलेल्या चेकची स्थिती
  n7Opening: ['legacy-19', 'legacy-23', 'legacy-77'], // वर्षाची सुरुवातीची शिल्लक
  n7CollectionAccount: ['legacy-20', 'legacy-78'], // वसूल खाते ठरवणे
  chequeBooks: ['legacy-25', 'legacy-83', 'legacy-96'], // धनादेश (चेकबुक) माहिती
  items: ['legacy-27', 'legacy-84'], // वस्तूंची माहिती
  // नमुना १२
  n12Voucher: ['legacy-90'], // आकस्मित खर्चाचे प्रमाणक
  n12Issue: ['legacy-91'], // प्रमाणक (व्हाऊचर) काढणे
  n12Report: ['legacy-87', 'legacy-88'], // अहवाल / धनादेश रजिस्टर
  suppliers: ['legacy-97'], // पुरवठादार माहिती
  // नमुना १
  n1Budget: ['legacy-7'], // अंदाजपत्रक माहिती
  n1Approve: ['legacy-8'], // अंदाजपत्रक माहिती प्रमाणित
  n1Report: ['legacy-5'], // अंदाजपत्रकातील विवरणपत्रक
  // नमुना ५ / ५ क (cash book) are not in the legacy matrix; they follow the नमुना ८ register right
  n5: ['legacy-44'],
  // नमुना ३ (वार्षिक जमा खर्च) is not in the legacy matrix either
  n3: ['legacy-44'],
  // नमुना ४ (मत्ता व दायित्वे) — likewise not in the legacy matrix
  n4: ['legacy-44'],
  // नमुना ६ (जमा-खर्च वर्गीकरण) — likewise
  n6: ['legacy-44'],
  // नमुना २ (पुरवणी / पुनर्विनियोजन) — likewise
  n2: ['legacy-44'],
  // नमुना १३ (कर्मचारी) — likewise
  n13: ['legacy-44'],
  // नमुना १४ (मुद्रांक) — likewise
  n14: ['legacy-44'],
  // नमुना १५ — the legacy receipt-book stock / issue rights
  n15: ['legacy-21', 'legacy-80', 'legacy-79', 'legacy-12'],
  // नमुना १६ (जडवस्तू) — not in the legacy matrix; follows the नमुना ८ register right
  n16: ['legacy-44'],
  // नमुना १७ (अनामत / कर्ज) — likewise
  n17: ['legacy-44'],
  // नमुना १८ (किरकोळ रोकड) — likewise
  n18: ['legacy-44'],
  // नमुना १९ (रोजंदारी) — likewise
  n19: ['legacy-44'],
  // नमुना २० (कामे) — likewise
  n20: ['legacy-44'],
  // नमुना २१ (कर्मचारी पगार) — likewise
  n21: ['legacy-44'],
  // नमुना २२ (स्थावर मालमत्ता) — likewise
  n22: ['legacy-44'],
  // नमुना २३ (रस्ते) — the नमुना ८ रस्ते right, as the road names master
  n23: ['legacy-50', 'legacy-44'],
  // नमुना २४ (जमीन) — the मत्ता right, like नमुना २२
  n24: ['legacy-44'],
  // नमुना २५ (गुंतवणूक) — the मत्ता right
  n25: ['legacy-44'],
  // नमुना २७ (लेखापरीक्षण आक्षेप पूर्ततेचे मासिक विवरण)
  n27: ['legacy-44'],
  // नमुना ३० (लेखापरीक्षण आक्षेप पूर्तता नोंदवही)
  n30: ['legacy-44'],
  // नमुना २८ (मागासवर्गीय १५% खर्चाचे मासिक विवरण)
  n28: ['legacy-44'],
  // नमुना २९ (कर्ज परतफेड नोंदवही) — reads the नमुना १७ loans
  n29: ['legacy-44'],
  // नमुना ३१ (प्रवास भत्ता देयक)
  n31: ['legacy-44'],
  // नमुना ३३ (वृक्ष नोंदवही)
  n33: ['legacy-44'],
  // नमुना ३२ (कर्ज रक्कम परतावा — कर्जाऊ रकमांची वसुली)
  n32: ['legacy-44'],
  // नमुना २६ (मासिक जमा व खर्च विवरण) — the नमुना ३ / ६ right
  n26: ['legacy-44'],
  // कामाचे व्यवस्थापन, पाणी मीटर (own modules); सभा and ग्राम आवश्यक रजिस्टर share the app's rights
  works: ['egram-works'],
  waterMeter: ['egram-water-meter'],
  sabha: ['mobile-sabha'],
  registers: ['mobile-registers'],
  innovations: ['legacy-44'],
  // मासिक प्रगती अहवाल (प्रपत्र १ ते २२, १५ वा वित्त आयोग) — not in the legacy matrix; follows the नमुना ८ register right
  progress: ['legacy-44'],
  // नमुना ८ फेरफार, आकारणी व प्रमाणीकरण; नमुना ९ नोटीस
  n8Info: ['legacy-31'],
  n8TransferReport: ['legacy-33'],
  n8Summary: ['legacy-35'],
  n8NumberChange: ['legacy-36'],
  n8Diff: ['legacy-37'],
  n8Recalc: ['legacy-40', 'legacy-38'],
  n8Boja: ['legacy-39'],
  n8Certify: ['legacy-45'],
  n8Transfer: ['legacy-46', 'legacy-47'],
  n8TransferDecide: ['legacy-47'],
  n9Notice: ['legacy-61'],
  n9Japti: ['legacy-62'],
};
const MONTHS_MR = ['जानेवारी', 'फेब्रुवारी', 'मार्च', 'एप्रिल', 'मे', 'जून', 'जुलै', 'ऑगस्ट', 'सप्टेंबर', 'ऑक्टोबर', 'नोव्हेंबर', 'डिसेंबर'];
/** Statutory reservations shown on खर्च budget lines (share of the approved estimate). */
const BUDGET_RESERVES = [
  { key: 'apang', label: 'अपंग कल्याण निधी', pct: 5 },
  { key: 'backward', label: 'मागासवर्ग कल्याण', pct: 15 },
  { key: 'women', label: 'महिला व बालकल्याण', pct: 10 },
  { key: 'dvdf', label: 'डी.व्ही.डी.एफ. वर्गणी', pct: 0.25 },
];
const EXPENSE_TYPES = [
  { value: 'other', label: 'इतर सामान्य प्रकार' },
  { value: 'jadvastu', label: 'जडवस्तू संग्रह नोंद करणे' },
  { value: 'upbhogya', label: 'उपभोग्य वस्तू नोंद करणे' },
  { value: 'mudrank', label: 'मुद्रांक हिशोब' },
  { value: 'guntavnuk', label: 'गुंतवणूक' },
  { value: 'anamat_parat', label: 'अनामत परत' },
  { value: 'agrit_jama', label: 'अग्रीत जमेतून खर्च' },
  { value: 'karj_paratfed', label: 'कर्ज परतफेड' },
  { value: 'cheque_jama', label: 'चेक जमा' },
  { value: 'kamache_deyak', label: 'कामाचे देयक' },
  { value: 'magaswargiy_15', label: 'मागासवर्गीय १५%' },
  { value: 'mahila_10', label: 'महिला व बालकल्याण १०%' },
  { value: 'divyang_5', label: 'दिव्यांग ५%' },
  { value: 'jgvv', label: 'जिल्हा ग्राम विकास वर्गणी रजिस्टर' },
  { value: 'bulb', label: 'बल्ब रजिस्टर' },
  { value: 'vij_bill', label: 'न.पा.पु. वीज बिल' },
];
const UNITS = ['प्रति नग', 'कि.ग्रॅ', 'ग्रॅम', 'मिली ग्रॅ', 'लिटर', 'मिली.ली', 'डझन', 'शेकडा', 'इंच', 'फूट', 'मीटर', 'सें.मी', 'कि.मी', 'एकर', 'हेक्टर', 'स्के.फूट', 'स्के.इंच', 'स्के.मि'].map((u) => ({ value: u, label: u }));
const JAMA_TYPES = [
  { value: 'other', label: 'इतर' },
  { value: 'deposit', label: 'अनामत जमा' },
  { value: 'loan', label: 'कर्ज' },
];
const BALANCE_KINDS = [
  { value: 'cash', label: 'हात शिल्लक' },
  { value: 'bank', label: 'बँक शिल्लक' },
  { value: 'post', label: 'पोस्ट शिल्लक' },
  { value: 'deposit', label: 'ठेवी' },
];
const REF_TYPES = [
  { value: 'txn', label: 'व्यवहार आयडी' },
  { value: 'cheque', label: 'चेक क्र.' },
  { value: 'upi', label: 'UPI व्यवहार आयडी' },
  { value: 'receipt', label: 'रिसेप्ट आयडी' },
];
const DIRECTIONS = [
  { value: 'deposit', label: 'ठेव' },
  { value: 'withdrawal', label: 'काढणे' },
];
const CHEQUE_KINDS = [
  { value: 'receipt', label: 'जमा' },
  { value: 'payment', label: 'खर्च' },
];
const CHEQUE_STATUS = [
  { value: 'pending', label: 'प्रलंबित' },
  { value: 'cleared', label: 'वटलेला' },
  { value: 'bounced', label: 'न वटलेला' },
];

/** Tax heads of a नमुना ९ demand / नमुना १० receipt (column prefix = key). */
const HEADS = [
  { key: 'building', label: 'इमारत कर' },
  { key: 'health', label: 'आरोग्य कर' },
  { key: 'light', label: 'दिवाबत्ती कर' },
  { key: 'water', label: 'पाणीपट्टी कर' },
  { key: 'open_land', label: 'पडसर / खुली जागा कर' },
];
const PAYMENT_MODES = [
  { value: 'cash', label: 'रोख' },
  { value: 'cheque', label: 'चेक' },
  { value: 'neft', label: 'NEFT' },
  { value: 'rtgs', label: 'RTGS' },
  { value: 'card', label: 'परस्पर जमा (कार्ड पेमेंट)' },
];

const { GP_ROLES } = require('../../config/modules');

const PERIOD_CAUSES = [
  { value: 'namuna8', label: 'नमुना नंबर 8 कालावधी' },
  { value: 'karyakarini', label: 'ग्रामपंचायत कार्यकारिणी कालावधी' },
  { value: 'gramvikas', label: 'ग्रामविकास समिती कालावधी' },
  { value: 'kirkol', label: 'किरकोळ मागणी कालावधी' },
  { value: 'panipatti', label: 'पाणीपट्टी कालावधी' },
  { value: 'daridrya', label: 'दारीद्र्यरेषा यादी कालावधी' },
];

const LAND_TYPES = [
  { value: 'land', label: 'जमिनीचे वार्षिक मूल्य दर' },
  { value: 'building', label: 'इमारतीचे वार्षिक मूल्य दर' },
  { value: 'office', label: 'ऑफिस वार्षिक मूल्य दर' },
  { value: 'shop', label: 'दुकान वार्षिक मूल्य दर' },
  { value: 'industrial', label: 'औद्योगिक वार्षिक मूल्य दर' },
];

const WATER_TYPES = [
  { value: 'general', label: 'सामान्य पाणीपट्टी' },
  { value: 'none', label: 'वापर नाही' },
  { value: 'special_domestic', label: 'विशेष पाणीपट्टी (घरगुती)' },
  { value: 'special_commercial', label: 'विशेष पाणीपट्टी (बिगर घरगुती)' },
];

const NAL_SIZES = [
  { value: 'half', label: '१/२ इंच' },
  { value: 'three_quarter', label: '३/४ इंच' },
  { value: 'one', label: '१ इंच' },
];

const FLOORS = [
  { value: 'basement', label: 'तळ घर / Basement' },
  { value: 'ground', label: 'तळ मजला / Ground Floor' },
  { value: 'f1', label: 'पहिला मजला / First Floor' },
  { value: 'f2', label: 'दुसरा मजला / Second Floor' },
  { value: 'f3', label: 'तिसरा मजला / Third Floor' },
  { value: 'f4', label: 'चौथा मजला / Fourth Floor' },
  { value: 'f5', label: 'पाचवा मजला / Fifth Floor' },
  { value: 'f6', label: 'सहावा मजला / Sixth Floor' },
  { value: 'f7', label: 'सातवा मजला / Seventh Floor' },
  { value: 'f8', label: 'आठवा मजला / Eighth Floor' },
  { value: 'f9', label: 'नववा मजला / Ninth Floor' },
  { value: 'f10', label: 'दहावा मजला / Tenth Floor' },
  { value: 'terrace', label: 'गच्ची / Terrace' },
  { value: 'open', label: 'खुली जागा / Open plot' },
];

const TAX_TYPES = [
  { value: 'arogya', label: 'आरोग्य कर' },
  { value: 'light', label: 'दिवाबत्ती कर' },
];

const labelOf = (list, v) => list.find((x) => x.value === v)?.label ?? null;
const values = (list) => list.map((x) => x.value);

module.exports = { HEADS, PAYMENT_MODES, MONTHS_MR, BUDGET_RESERVES, EXPENSE_TYPES, UNITS, JAMA_TYPES, BALANCE_KINDS, REF_TYPES, DIRECTIONS, CHEQUE_KINDS, CHEQUE_STATUS, PERM, GP_ROLES, PERIOD_CAUSES, LAND_TYPES, WATER_TYPES, NAL_SIZES, FLOORS, TAX_TYPES, labelOf, values };
