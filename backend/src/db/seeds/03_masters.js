const { getMaster } = require('../../config/masters');

/**
 * Starter values for the dropdown masters, taken from the legacy system.
 * Existing names are left untouched (idempotent).
 */
const SIMPLE = {
  'khate-type': ['पाणीपट्टी', 'दिवाबत्ती कर', 'स्वच्छता / आरोग्य कर', 'मालमत्ता कर, जमिनी व इमारती यावरील कर'],
  'tax-type': ['सामान्य पाणीपट्टी', 'दिवाबत्ती कर', 'आरोग्य कर', 'निवासी इमारती वरील मालमत्ता कर'],
  'malmatta-wapar': ['निवासी', 'वाणिज्य', 'औद्योगिक', 'शैक्षणिक', 'धार्मिक', 'शासकीय'],
  'kar-exempted-building': ['धार्मिक स्थळे', 'शासकीय इमारती', 'शैक्षणिक संस्था', 'स्मशानभूमी / दफनभूमी'],
  'readyreckoner-part-type': ['गावठाण', 'गावठाण बाहेरील क्षेत्र', 'मुख्य रस्त्यालगतचे क्षेत्र'],
  'fund-name': ['ग्रामनिधी', 'ग्राम पाणीपुरवठा निधी'],
};

// Legacy building types (मिळकत प्रकार) with illustrative min / max / construction rates.
const MILKAT_TYPES = [
  ['आर सी सी पद्धतीचे बांधकाम', 1.5, 2.5, 2100],
  ['इतर पक्के घर(दगड विटांचे चुना किंवा सिमेंटचे घर)', 1.2, 2.0, 1450],
  ['अर्ध पक्के घर(दगड विटांचे मातीचे घर)', 0.75, 1.5, 920],
  ['कच्चे घर(झोपडी किंवा मातीचे घर)', 0.5, 1.0, 380],
  ['पडसर/खुली जागा', 0.1, 0.5, 0],
  ['मनोरा तळ घर', 3.09, 12, 710],
  ['मनोरा खुली जागा सर्वसाधारण किंवा डोंगराळ आदिवसी क्षेत्र असलेल्या ग्रामपंचायती', 0.1, 0.5, 0],
  ['मनोरा खुली जागा महानगरपालिका किंवा नगरपालिका यांच्या लगतच्या ग्रामपंचायती', 0.2, 1.0, 0],
];

// Main account heads from the legacy data: [transactionType, fund, name]
const MUKHYA = [
  ['jama', 'ग्रामनिधी', '(एक) कर व फी जमा'],
  ['jama', 'ग्रामनिधी', '(दोन) राज्य शासन अनुदाने जमा'],
  ['jama', 'ग्रामनिधी', '(तीन) केंद्र शासन अनुदाने जमा'],
  ['jama', 'ग्रामनिधी', '(चार) संकीर्ण जमा'],
  ['jama', 'ग्रामनिधी', '(पाच) प्रारंभीची शिल्लक'],
  ['kharch', 'ग्रामनिधी', '(एक) ग्रामनिधीतून खर्च'],
  ['kharch', 'ग्रामनिधी', '(दोन) राज्य शासन सहाय्यक अनुदाने'],
  ['kharch', 'ग्रामनिधी', '(तीन) केंद्र अनुदाने व खर्च'],
  ['kharch', 'ग्रामनिधी', '(चार) संकीर्ण खर्च'],
  ['kharch', 'ग्रामनिधी', '(पाच) अखेरची शिल्लक'],
  ['kharch', 'ग्रामनिधी', '(सहा) अखेरची शिल्लक'],
];

// Sample sub heads: [transactionType, fund, main head, name, account head no]
const UP = [
  ['jama', 'ग्रामनिधी', '(एक) कर व फी जमा', 'घरपट्टी वसुली', '0101'],
  ['jama', 'ग्रामनिधी', '(एक) कर व फी जमा', 'दिवाबत्ती कर वसुली', '0102'],
  ['kharch', 'ग्रामनिधी', '(एक) ग्रामनिधीतून खर्च', 'कर्मचारी वेतन', '0201'],
];

const nameKey = (n) => n.trim().replace(/\s+/g, ' ').toLowerCase();
const row = (name, i, extra = {}) => ({ name, name_key: nameKey(name), sort_order: (i + 1) * 10, ...extra });

exports.seed = async (knex) => {
  for (const [key, names] of Object.entries(SIMPLE)) {
    await knex(getMaster(key).table).insert(names.map((n, i) => row(n, i))).onConflict('name_key').ignore();
  }

  await knex('m_milkat_types')
    .insert(MILKAT_TYPES.map(([n, min, max, rate], i) => row(n, i, { min_rate: min, max_rate: max, construction_rate: rate })))
    .onConflict('name_key')
    .ignore();

  const funds = Object.fromEntries((await knex('m_fund_names').whereNull('deleted_at').select('id', 'name')).map((r) => [r.name, r.id]));
  await knex('m_mukhya_lekhashirsh')
    .insert(MUKHYA.map(([type, fund, n], i) => row(n, i, { transaction_type: type, fund_id: funds[fund] })))
    .onConflict('name_key')
    .ignore();

  const mukhya = Object.fromEntries((await knex('m_mukhya_lekhashirsh').whereNull('deleted_at').select('id', 'name')).map((r) => [r.name, r.id]));
  await knex('m_up_lekhashirsh')
    .insert(UP.map(([type, fund, main, n, head], i) => row(n, i, { transaction_type: type, fund_id: funds[fund], mukhya_id: mukhya[main], account_head_no: head })))
    .onConflict('name_key')
    .ignore();
};
