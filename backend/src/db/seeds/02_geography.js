const { insertId } = require('../dialect');
/**
 * SAMPLE geography so the app is usable out of the box.
 * Division/district/block names are real; GP LGD codes are illustrative placeholders.
 * Load the full official LGD dataset with: npm run import:gp -- <file.csv>
 */
const DATA = [
  ['Konkan Division', 'कोकण विभाग', [
    ['Thane', 'ठाणे', [['Shahapur', 'शहापूर', [['Asangaon', 'आसनगाव']]]]],
    ['Ratnagiri', 'रत्नागिरी', [['Dapoli', 'दापोली', [['Harnai', 'हर्णै']]]]],
  ]],
  ['Pune Division', 'पुणे विभाग', [
    ['Pune', 'पुणे', [
      ['Haveli', 'हवेली', [['Koregaon Mul', 'कोरेगाव मूळ'], ['Donje', 'डोणजे'], ['Wagholi', 'वाघोली']]],
      ['Maval', 'मावळ', [['Ajivali', 'आजिवली'], ['Kamshet', 'कामशेत']]],
      ['Mulshi', 'मुळशी', [['Paud', 'पौड']]],
    ]],
    ['Satara', 'सातारा', [['Wai', 'वाई', [['Dasavadi', 'दसवडी']]], ['Karad', 'कराड', [['Malkapur', 'मलकापूर']]]]],
    ['Solapur', 'सोलापूर', [['Mohol', 'मोहोळ', [['Papari', 'पापरी']]], ['Pandharpur', 'पंढरपूर', [['Gursale', 'गुरसाळे']]]]],
  ]],
  ['Nashik Division', 'नाशिक विभाग', [
    ['Ahmednagar', 'अहमदनगर', [['Akole', 'अकोले', [['Ambad', 'आंबड']]], ['Sangamner', 'संगमनेर', [['Ghulewadi', 'घुलेवाडी']]]]],
    ['Nashik', 'नाशिक', [['Igatpuri', 'इगतपुरी', [['Ghoti Bk', 'घोटी बु.']]]]],
  ]],
  ['Chhatrapati Sambhajinagar Division', 'छत्रपती संभाजीनगर विभाग', [
    ['Chhatrapati Sambhajinagar', 'छत्रपती संभाजीनगर', [['Paithan', 'पैठण', [['Bidkin', 'बिडकीन']]]]],
    ['Latur', 'लातूर', [['Ausa', 'औसा', [['Killari', 'किल्लारी']]]]],
  ]],
  ['Amravati Division', 'अमरावती विभाग', [
    ['Yavatmal', 'यवतमाळ', [['Zari Jamni', 'झरी जामणी', [['Zamkola', 'झमकोला']]], ['Pusad', 'पुसद', [['Shembalpimpri', 'शेंबाळपिंप्री']]]]],
    ['Amravati', 'अमरावती', [['Chikhaldara', 'चिखलदरा', [['Semadoh', 'सेमाडोह']]]]],
  ]],
  ['Nagpur Division', 'नागपूर विभाग', [
    ['Nagpur', 'नागपूर', [['Kamptee', 'कामठी', [['Koradi', 'कोराडी']]]]],
    ['Gadchiroli', 'गडचिरोली', [['Aheri', 'अहेरी', [['Alapalli', 'आलापल्ली']]]]],
  ]],
];

exports.seed = async (knex) => {
  if (await knex('divisions').first('id')) return; // already seeded or real data loaded

  let lgd = 900001;
  for (const [vEn, vMr, districts] of DATA) {
    const divisionId = await insertId(knex('divisions').insert({ name_en: vEn, name_mr: vMr }));
    for (const [dEn, dMr, blocks] of districts) {
      const districtId = await insertId(knex('districts').insert({ division_id: divisionId, name_en: dEn, name_mr: dMr }));
      for (const [bEn, bMr, gps] of blocks) {
        const blockId = await insertId(knex('blocks').insert({ district_id: districtId, name_en: bEn, name_mr: bMr }));
        for (const [gEn, gMr] of gps) {
          const code = String(lgd++);
          await knex('grampanchayats').insert({ block_id: blockId, name_en: gEn, name_mr: gMr, lgd_code: code, lgd_key: code });
        }
      }
    }
  }
};
