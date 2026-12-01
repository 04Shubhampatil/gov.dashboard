/**
 * Registry of the dropdown ("dependency") masters served by the generic /masters/:key routes.
 *
 * Each master has its own table with the common columns (name, name_en, sort_order, is_active, ...)
 * plus optional `extra` fields. `extra` drives request validation, DB column mapping, API output and
 * the field metadata returned by GET /masters, so web and mobile clients can render forms generically.
 *
 * आरोग्य व दिवाबत्ती कर is not here: it is a rate master with its own resource (/light-water-taxes).
 */
const TRANSACTION_TYPES = [
  { value: 'jama', label: 'जमा' },
  { value: 'kharch', label: 'खर्च' },
];

const MASTERS = [
  {
    key: 'milkat-type',
    table: 'm_milkat_types',
    title: 'Property Type',
    titleMr: 'मिळकत प्रकार',
    nameLabel: 'मिळकत प्रकारचे नाव',
    extra: [
      { name: 'minRate', column: 'min_rate', label: 'किमान दर', type: 'decimal', required: true },
      { name: 'maxRate', column: 'max_rate', label: 'कमाल दर', type: 'decimal', required: true },
      { name: 'constructionRate', column: 'construction_rate', label: 'बांधकाम दर', type: 'decimal', required: true },
      // नमुना ८: open plots are taxed on land value only
      { name: 'isOpenLand', column: 'is_open_land', label: 'पडसर/खुली जागा', type: 'boolean', required: false },
    ],
  },
  {
    key: 'malmatta-wapar',
    table: 'm_malmatta_wapar',
    title: 'Property Usage',
    titleMr: 'मालमत्ता वापर',
    nameLabel: 'मालमत्ता वापर प्रकारचे नाव',
    // नमुना ८ usage factor; empty = 1
    extra: [{ name: 'weightage', column: 'weightage', label: 'भारांक (Usage factor)', type: 'decimal', required: false }],
  },
  {
    key: 'kar-exempted-building',
    table: 'm_kar_exempted_buildings',
    title: 'Tax-exempt / Taxable Land & Buildings',
    titleMr: 'करातून सुट/करपात्र असणाऱ्या जमिनी व इमारती',
    nameLabel: 'करातून सुट/करपात्र असणाऱ्या जमिनी व इमारती प्रकारचे नाव',
    // नमुना ८ exemption applied to the total tax; empty = 0
    extra: [{ name: 'exemptPercentage', column: 'exempt_percentage', label: 'करातून सूट (%)', type: 'decimal', required: false }],
  },
  { key: 'readyreckoner-part-type', table: 'm_readyreckoner_part_types', title: 'Ready Reckoner Part / Sub-division', titleMr: 'रेडीरेकनर प्रमाणे भाग/उपविभाग', nameLabel: 'रेडीरेकनर प्रमाणे भाग/उपविभागचे नाव' },
  { key: 'fund-name', table: 'm_fund_names', title: 'Fund Name', titleMr: 'फंडाचे नाव', nameLabel: 'फंडाचे नाव' },
  { key: 'tax-type', table: 'm_tax_types', title: 'Tax Type', titleMr: 'कर प्रकार', nameLabel: 'कर प्रकार नाव' },
  { key: 'khate-type', table: 'm_khate_types', title: 'Account Type', titleMr: 'खाते प्रकार', nameLabel: 'खाते प्रकार' },
  {
    key: 'mukhya-lekhashirsh',
    table: 'm_mukhya_lekhashirsh',
    title: 'Main Account Head',
    titleMr: 'मुख्य लेखाशीर्ष',
    nameLabel: 'मुख्य लेखाशीर्ष नाव',
    nameRegex: 'brackets',
    extra: [
      { name: 'transactionType', column: 'transaction_type', label: 'व्यवहार प्रकार', type: 'select', required: true, options: TRANSACTION_TYPES },
      { name: 'fundId', column: 'fund_id', label: 'फंडाचे नाव', type: 'select', required: true, optionsFrom: 'fund-name', ref: { as: 'fund', table: 'm_fund_names' } },
    ],
  },
  {
    key: 'up-lekhashirsh',
    table: 'm_up_lekhashirsh',
    title: 'Sub Account Head',
    titleMr: 'उप लेखाशीर्ष',
    nameLabel: 'उप लेखाशीर्ष नाव',
    extra: [
      { name: 'transactionType', column: 'transaction_type', label: 'व्यवहार प्रकार', type: 'select', required: true, options: TRANSACTION_TYPES },
      { name: 'fundId', column: 'fund_id', label: 'फंडाचे नाव', type: 'select', required: true, optionsFrom: 'fund-name', ref: { as: 'fund', table: 'm_fund_names' } },
      {
        name: 'mukhyaId',
        column: 'mukhya_id',
        label: 'मुख्य लेखाशीर्ष',
        type: 'select',
        required: true,
        optionsFrom: 'mukhya-lekhashirsh',
        dependsOn: ['transactionType', 'fundId'],
        ref: { as: 'mukhya', table: 'm_mukhya_lekhashirsh' },
      },
      { name: 'accountHeadNo', column: 'account_head_no', label: 'अकौंट हेड नंबर', type: 'text', required: true, pattern: '^[a-zA-Z0-9_.-]+$' },
      { name: 'isOther', column: 'is_other', label: 'इतर', type: 'boolean', required: false },
    ],
  },
].map((m) => ({ extra: [], ...m }));

const byKey = Object.fromEntries(MASTERS.map((m) => [m.key, m]));

/** Public metadata for GET /masters (no table/column names leaked). */
function describe(m) {
  const fields = [
    { name: 'name', label: m.nameLabel, type: 'text', required: true },
    ...m.extra.map((f) => ({
      name: f.name,
      label: f.label,
      type: f.type,
      required: !!f.required,
      ...(f.options ? { options: f.options } : {}),
      ...(f.optionsFrom ? { optionsFrom: f.optionsFrom } : {}),
      ...(f.dependsOn ? { dependsOn: f.dependsOn } : {}),
      ...(f.pattern ? { pattern: f.pattern } : {}),
    })),
  ];
  const columns = [
    ...m.extra.filter((f) => f.name === 'transactionType' || f.ref).map((f) => ({ field: f.ref ? f.ref.as : f.name, label: f.label })),
    { field: 'name', label: m.nameLabel },
    ...m.extra.filter((f) => f.name !== 'transactionType' && !f.ref).map((f) => ({ field: f.name, label: f.label })),
  ];
  return { key: m.key, title: m.title, titleMr: m.titleMr, nameLabel: m.nameLabel, fields, columns };
}

module.exports = { MASTERS, TRANSACTION_TYPES, getMaster: (key) => byKey[key], describe };
