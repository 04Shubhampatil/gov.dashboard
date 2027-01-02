/**
 * Registers of कामाचे व्यवस्थापन, सभा, ग्राम आवश्यक रजिस्टर, पाणी मीटर (backend modules/egram/gpRegisters.js), as
 * GP_MASTERS entries for pages/egram/GpMasterPage.jsx. The fields, types and lists here mirror that file.
 *
 * field:   [name, type, label, { required, to, max }]   type = a list name below, or text | area | mobile | aadhaar |
 *          email | ifsc | date | int | money | file | ref (`to` = what it points at)
 * columns: field names; "+key:header[:rs]" = a value only the server adds
 */
const LISTS = {
  AUTHORITIES: [{ value: 'ee_zp', label: 'कार्यकारी अभियंता (ZP)' }, { value: 'ee_ps', label: 'कार्यकारी अभियंता (पंचायत समिती)' }, { value: 'bdo', label: 'गटविकास अधिकारी' }, { value: 'ext_officer', label: 'विस्तार अधिकारी' }, { value: 'gramsabha', label: 'ग्रामसभा ठराव' }],
  WORK_STATUS: [{ value: 'not_started', label: 'सुरू झाले नाही' }, { value: 'running', label: 'काम सुरू आहे' }, { value: 'stopped', label: 'काम स्थगित' }, { value: 'completed', label: 'काम पूर्ण' }],
  CASTES: [{ value: 'SC', label: 'SC' }, { value: 'ST', label: 'ST' }, { value: 'OBC', label: 'OBC' }, { value: 'SBC', label: 'SBC' }, { value: 'VJ', label: 'VJ' }, { value: 'NT', label: 'NT' }, { value: 'OPEN', label: 'OPEN' }, { value: 'OTHER', label: 'इतर' }],
  POSTS: [{ value: 'sarpanch', label: 'सरपंच' }, { value: 'upsarpanch', label: 'उपसरपंच' }, { value: 'member', label: 'सदस्य' }],
  GENDERS: [{ value: 'female', label: 'स्त्री' }, { value: 'male', label: 'पुरुष' }, { value: 'other', label: 'इतर' }],
  RESERVATIONS: [{ value: 'SC', label: 'SC' }, { value: 'SC-W', label: 'SC महिला' }, { value: 'ST', label: 'ST' }, { value: 'ST-W', label: 'ST महिला' }, { value: 'OBC', label: 'OBC' }, { value: 'OBC-W', label: 'OBC महिला' }, { value: 'SBC', label: 'SBC' }, { value: 'SBC-W', label: 'SBC महिला' }, { value: 'VJ-A', label: 'VJ-A' }, { value: 'VJ-A-W', label: 'VJ-A महिला' }, { value: 'NT-B', label: 'NT-B' }, { value: 'NT-B-W', label: 'NT-B महिला' }, { value: 'NT-C', label: 'NT-C' }, { value: 'NT-C-W', label: 'NT-C महिला' }, { value: 'NT-D', label: 'NT-D' }, { value: 'NT-D-W', label: 'NT-D महिला' }, { value: 'OPEN', label: 'OPEN' }, { value: 'OPEN-W', label: 'OPEN महिला' }],
  COMMITTEE_POSTS: [{ value: 'president', label: 'अध्यक्ष' }, { value: 'vice_president', label: 'उपाध्यक्ष' }, { value: 'secretary', label: 'सचिव' }, { value: 'member', label: 'सदस्य' }],
  SEVAK_POSTS: [{ value: 'permanent', label: 'मूळ नेमणूक' }, { value: 'temporary', label: 'तात्पुरती नेमणूक' }],
  HEAD_POSTS: [{ value: 'sarpanch', label: 'सरपंच' }, { value: 'upsarpanch', label: 'उपसरपंच' }],
  BOOK_TYPES: [{ value: 'birth', label: 'जन्म नोंदणी रजिस्टर' }, { value: 'death', label: 'मृत्यू नोंदणी रजिस्टर' }, { value: 'marriage', label: 'विवाह नोंदणी रजिस्टर' }, { value: 'bpl', label: 'दारिद्र्यरेषा नोंदणी रजिस्टर' }, { value: 'water', label: 'पाणीपट्टी रजिस्टर' }],
  WATER_TYPES: [{ value: 'general', label: 'सामान्य पाणीपट्टी' }, { value: 'none', label: 'वापर नाही' }, { value: 'special_domestic', label: 'विशेष पाणीपट्टी (घरगुती)' }, { value: 'special_commercial', label: 'विशेष पाणीपट्टी (बिगर घरगुती)' }],
  NAL_SIZES: [{ value: 'half', label: '१/२ इंच' }, { value: 'three_quarter', label: '३/४ इंच' }, { value: 'one', label: '१ इंच' }],
  BUSINESS: [{ value: 'kirana', label: 'किराणा / दुकान' }, { value: 'hotel', label: 'हॉटेल / खाद्यपदार्थ' }, { value: 'service', label: 'सेवा' }, { value: 'factory', label: 'कारखाना / उद्योग' }, { value: 'other', label: 'इतर' }],
  PERMISSION_STATUS: [{ value: 'pending', label: 'प्रलंबित' }, { value: 'approved', label: 'मंजूर' }, { value: 'rejected', label: 'नामंजूर' }],
  BENEFIT_STATUS: [{ value: 'applied', label: 'अर्ज केला' }, { value: 'sanctioned', label: 'मंजूर' }, { value: 'paid', label: 'लाभ दिला' }, { value: 'rejected', label: 'नामंजूर' }],
  GRANT_FROM: [{ value: 'zp', label: 'जिल्हा परिषद' }, { value: 'ps', label: 'पंचायत समिती' }, { value: 'state', label: 'राज्य शासन' }, { value: 'central', label: 'केंद्र शासन' }],
  GRANT_STATUS: [{ value: 'pending', label: 'सुरू झाले नाही' }, { value: 'running', label: 'सुरू आहे' }, { value: 'completed', label: 'पूर्ण' }],
  DOC_TYPES: [{ value: 'letter', label: 'पत्र' }, { value: 'application', label: 'अर्ज' }, { value: 'order', label: 'आदेश / परिपत्रक' }, { value: 'notice', label: 'नोटीस' }, { value: 'other', label: 'इतर' }],
  INSPECTORS: [{ value: 'bdo', label: 'गटविकास अधिकारी' }, { value: 'ext_officer', label: 'विस्तार अधिकारी' }, { value: 'zp', label: 'जिल्हा परिषद अधिकारी' }, { value: 'other', label: 'इतर' }],
  TCL_RESULT: [{ value: 'pending', label: 'अहवाल बाकी' }, { value: 'good', label: 'योग्य' }, { value: 'poor', label: 'अयोग्य' }],
  WATER_RESULT: [{ value: 'pending', label: 'अहवाल बाकी' }, { value: 'potable', label: 'पिण्यास योग्य' }, { value: 'contaminated', label: 'दूषित' }],
  WATER_SOURCES: [{ value: 'well', label: 'विहीर' }, { value: 'borewell', label: 'विंधन विहीर / हातपंप' }, { value: 'tank', label: 'पाण्याची टाकी' }, { value: 'tap', label: 'नळ' }, { value: 'other', label: 'इतर' }],
  TCL_KINDS: [{ value: 'provision', label: 'तरतूद' }, { value: 'opening', label: 'आरंभीचा साठा' }, { value: 'purchase', label: 'खरेदी' }, { value: 'used', label: 'वापर' }],
  FC15_KINDS: [{ value: 'opening', label: 'आरंभीची शिल्लक' }, { value: 'received', label: 'प्राप्त निधी' }, { value: 'interest', label: 'व्याज जमा' }, { value: 'spent', label: 'खर्च' }],
  FC15_PARTS: [{ value: 'untied', label: 'अबंधित निधी' }, { value: 'tied', label: 'बंधित निधी' }],
  METER_USE: [{ value: 'special_domestic', label: 'घरगुती' }, { value: 'special_commercial', label: 'बिगर घरगुती' }],
  PAYMENT_MODES: [{ value: 'cash', label: 'रोख' }, { value: 'cheque', label: 'चेक' }, { value: 'neft', label: 'NEFT' }, { value: 'rtgs', label: 'RTGS' }, { value: 'card', label: 'परस्पर जमा (कार्ड पेमेंट)' }],
};
const SOURCES = { work: 'n20Works', contractor: 'n20Contractors', ward: 'wards', person: 'persons', property: 'properties', period: 'periods', year: 'financialYears', account: 'kharchAccounts', bank: 'banks', committee: 'gpCommittees', meterRate: 'meterRates', meter: 'meters' };

const SPECS = {
  'work-tech-approvals': {
    module: 'egram-works', title: 'तांत्रिक मंजुरी', subtitle: 'कामाचे व्यवस्थापन', addLabel: 'मंजुरी जोडा', nameKey: 'workLabel',
    description: 'प्रत्येक कामाची एक तांत्रिक मंजुरी',
    sort: ['approvalDate', 'amount'],
    columns: 'workId authority approvalNo approvalDate amount',
    fields: [
      ['workId', 'ref', 'काम', { required: true, to: 'work' }],
      ['authority', 'AUTHORITIES', 'मान्यता देणाऱ्या अधिकाऱ्यांचे पदनाम', { required: true }],
      ['approvalNo', 'text', 'मान्यता क्रमांक', { max: 60 }],
      ['approvalDate', 'date', 'मान्यता दिनांक', { required: true }],
      ['amount', 'money', 'मान्यता मंजूर रक्कम', { required: true }],
      ['letterFile', 'file', 'मान्यता पत्र'],
      ['remarks', 'text', 'शेरा', { max: 255 }],
    ],
  },
  'work-admin-approvals': {
    module: 'egram-works', title: 'प्रशासकीय मंजुरी', subtitle: 'कामाचे व्यवस्थापन', addLabel: 'मंजुरी जोडा', nameKey: 'workLabel',
    description: 'प्रत्येक कामाची एक प्रशासकीय मंजुरी',
    sort: ['approvalDate', 'amount'],
    columns: 'workId authority approvalNo approvalDate amount',
    fields: [
      ['workId', 'ref', 'काम', { required: true, to: 'work' }],
      ['authority', 'AUTHORITIES', 'मान्यता देणाऱ्या अधिकाऱ्यांचे पदनाम', { required: true }],
      ['approvalNo', 'text', 'मान्यता क्रमांक', { max: 60 }],
      ['approvalDate', 'date', 'मान्यता दिनांक', { required: true }],
      ['amount', 'money', 'मान्यता मंजूर रक्कम', { required: true }],
      ['letterFile', 'file', 'मान्यता पत्र'],
      ['remarks', 'text', 'शेरा', { max: 255 }],
    ],
  },
  'work-status': {
    module: 'egram-works', title: 'कामाची स्थिती', subtitle: 'कामाचे व्यवस्थापन', addLabel: 'स्थिती जोडा', nameKey: 'workLabel',
    description: 'कामाची प्रगती; प्रत्येक पाहणीची वेगळी नोंद करता येते',
    filterBy: 'status', sort: ['statusDate', 'progress'],
    columns: 'workId status statusDate startDate progress completedDate currentWork',
    fields: [
      ['workId', 'ref', 'काम', { required: true, to: 'work' }],
      ['status', 'WORK_STATUS', 'कामाची स्थिती', { required: true }],
      ['statusDate', 'date', 'नोंद दिनांक', { required: true }],
      ['startDate', 'date', 'काम सुरू झाल्याचा दिनांक'],
      ['progress', 'int', 'काम पूर्ण झाले (%)'],
      ['completedDate', 'date', 'काम पूर्ण झाल्याचा दिनांक'],
      ['currentWork', 'text', 'चालू काम', { max: 255 }],
      ['photoFile', 'file', 'कामाचा फोटो'],
      ['remarks', 'text', 'शेरा', { max: 255 }],
    ],
  },
  'work-payments': {
    module: 'egram-works', title: 'विक्रेता वेतन', subtitle: 'कामाचे व्यवस्थापन', addLabel: 'वेतन जोडा', nameKey: 'voucherNo',
    description: 'कामासाठी कंत्राटदारास दिलेली रक्कम; मंजूर रकमेपेक्षा जास्त देता येत नाही. ही फक्त नोंद आहे — रोकड वहीसाठी नमुना १२ / २० मधून प्रमाणक करा',
    filterBy: 'financialYearId', sort: ['paymentDate', 'amount'],
    columns: 'workId contractorId financialYearId voucherNo paymentDate accountId amount',
    fields: [
      ['workId', 'ref', 'काम', { required: true, to: 'work' }],
      ['contractorId', 'ref', 'कंत्राटदार', { required: true, to: 'contractor' }],
      ['financialYearId', 'ref', 'आर्थिक वर्ष', { required: true, to: 'year' }],
      ['voucherNo', 'text', 'व्हाउचर क्रमांक', { required: true, max: 40 }],
      ['paymentDate', 'date', 'खर्च दिनांक', { required: true }],
      ['accountId', 'ref', 'खर्च खाते', { required: true, to: 'account' }],
      ['bankId', 'ref', 'बँक', { to: 'bank' }],
      ['amount', 'money', 'अदा करावयाची रक्कम', { required: true }],
      ['resolutionNo', 'text', 'ठराव क्रमांक', { max: 60 }],
      ['resolutionDate', 'date', 'ठराव दिनांक'],
      ['remarks', 'text', 'शेरा', { max: 255 }],
    ],
  },
  'caste-records': {
    module: 'egram-works', title: 'जात प्रवर्ग निहाय नोंदणी', subtitle: 'कामाचे व्यवस्थापन', addLabel: 'नोंद जोडा', nameKey: 'propertyLabel',
    description: 'मालमत्ता धारकांचा जात प्रवर्ग व कुटुंब सदस्य संख्या',
    filterBy: 'category', summary: true, 
    columns: 'propertyId category maleCount femaleCount +familyCount:एकूण',
    fields: [
      ['propertyId', 'ref', 'मालमत्ता धारक', { required: true, to: 'property' }],
      ['category', 'CASTES', 'जात प्रवर्ग', { required: true }],
      ['maleCount', 'int', 'कुटुंबातील पुरुष'],
      ['femaleCount', 'int', 'कुटुंबातील स्त्रिया'],
      ['remarks', 'text', 'शेरा', { max: 255 }],
    ],
  },
  'n29-sources': {
    module: 'legacy-44', title: 'कर्ज उभारणीची साधने', subtitle: 'नमुना क्रमांक २९ — मास्टर्स', addLabel: 'साधन जोडा', nameKey: 'name',
    sort: ['name'],
    columns: 'name',
    fields: [
      ['name', 'text', 'कर्ज उभारणीची साधने', { required: true, max: 255 }],
    ],
  },
  'innovations': {
    module: 'legacy-44', title: 'नाविन्यपूर्ण उपक्रम माहिती', subtitle: 'इतर कामकाज', addLabel: 'उपक्रम जोडा', nameKey: 'title',
    description: 'गावातील नाविन्यपूर्ण उपक्रमांची नोंद',
    sort: ['title', 'activityDate'],
    columns: 'title activityDate details',
    fields: [
      ['title', 'text', 'उपक्रमाचे नाव', { required: true, max: 200 }],
      ['activityDate', 'date', 'दिनांक'],
      ['details', 'area', 'उपक्रमाची माहिती', { required: true, max: 4000 }],
      ['photoFile', 'file', 'फोटो'],
    ],
  },
  'gp-members': {
    module: 'mobile-sabha', title: 'सदस्य माहिती', subtitle: 'सभा व्यवस्थापन', addLabel: 'सदस्य जोडा', nameKey: 'name',
    description: 'सरपंच, उपसरपंच व सदस्य; सभेच्या उपस्थिती यादीत हीच नावे येतात',
    filterBy: 'designation', sort: ['name', 'fromDate'],
    columns: 'name designation wardId gender reservation mobile fromDate toDate',
    fields: [
      ['name', 'text', 'सदस्याचे नाव', { required: true }],
      ['designation', 'POSTS', 'हुद्दा', { required: true }],
      ['wardId', 'ref', 'वॉर्ड', { to: 'ward' }],
      ['fromDate', 'date', 'निवड / रुजू दिनांक', { required: true }],
      ['toDate', 'date', 'पर्यंत दिनांक'],
      ['gender', 'GENDERS', 'लिंग', { required: true }],
      ['reservation', 'RESERVATIONS', 'आरक्षण वर्गीकरण'],
      ['mobile', 'mobile', 'मोबाईल क्रमांक'],
      ['email', 'email', 'ई-मेल'],
      ['address', 'text', 'पत्ता', { max: 255 }],
    ],
  },
  'gp-vacancies': {
    module: 'mobile-sabha', title: 'रिक्त पदे', subtitle: 'सभा व्यवस्थापन', addLabel: 'रिक्त पद जोडा', nameKey: 'memberName',
    description: 'सदस्यांची रिक्त झालेली पदे',
    sort: ['vacantDate'],
    columns: 'memberName category wardId vacantDate reason reportedDate',
    fields: [
      ['memberName', 'text', 'सभासदाचे नाव', { required: true }],
      ['category', 'RESERVATIONS', 'संवर्ग'],
      ['wardId', 'ref', 'वॉर्ड', { to: 'ward' }],
      ['vacantDate', 'date', 'पद रिक्त झाल्याचा दिनांक', { required: true }],
      ['reason', 'text', 'पद रिक्त होण्याचे कारण', { required: true, max: 255 }],
      ['reportedDate', 'date', 'जिल्हाधिकारी यांना कळवल्याची तारीख'],
      ['remarks', 'text', 'शेरा', { max: 255 }],
    ],
  },
  'gp-committees': {
    module: 'mobile-sabha', title: 'समिती माहिती', subtitle: 'सभा व्यवस्थापन', addLabel: 'समिती जोडा', nameKey: 'name',
    description: 'ग्रामपंचायतीच्या समित्या',
    sort: ['name', 'formedDate'],
    columns: 'name formedDate tenureYears',
    fields: [
      ['name', 'text', 'समितीचे नाव', { required: true, max: 200 }],
      ['formedDate', 'date', 'स्थापना दिनांक'],
      ['tenureYears', 'int', 'कालावधी (वर्षे)'],
    ],
  },
  'gp-committee-members': {
    module: 'mobile-sabha', title: 'समिती सदस्य', subtitle: 'सभा व्यवस्थापन', addLabel: 'समिती सदस्य जोडा', nameKey: 'name',
    description: 'आधी \'समिती माहिती\' भरा',
    filterBy: 'committeeId', sort: ['name'],
    columns: 'committeeId name designation gender mobile fromDate toDate',
    fields: [
      ['committeeId', 'ref', 'समिती', { required: true, to: 'committee' }],
      ['name', 'text', 'सदस्याचे नाव', { required: true }],
      ['designation', 'COMMITTEE_POSTS', 'हुद्दा', { required: true }],
      ['gender', 'GENDERS', 'लिंग'],
      ['mobile', 'mobile', 'मोबाईल क्रमांक'],
      ['fromDate', 'date', 'निवड / रुजू दिनांक', { required: true }],
      ['toDate', 'date', 'पर्यंत दिनांक'],
    ],
  },
  'reg-bpl': {
    module: 'mobile-registers', title: 'दारिद्र्यरेषा रजिस्टर', subtitle: 'ग्राम आवश्यक रजिस्टर', addLabel: 'कुटुंब जोडा', nameKey: 'name',
    description: 'दारिद्र्यरेषेखालील कुटुंबांची यादी',
    sort: ['name', 'registrationNo', 'marks'],
    columns: 'registrationNo familyNo periodId name age gender socialCategory monthlyIncome marks',
    fields: [
      ['registrationNo', 'text', 'नोंदणी क्रमांक', { required: true, max: 30 }],
      ['familyNo', 'text', 'कुटुंब क्रमांक', { required: true, max: 30 }],
      ['periodId', 'ref', 'कालावधी', { required: true, to: 'period' }],
      ['propertyId', 'ref', 'मालमत्ता', { to: 'property' }],
      ['name', 'text', 'कुटुंबप्रमुखाचे नाव', { required: true }],
      ['age', 'int', 'वय'],
      ['gender', 'GENDERS', 'लिंग', { required: true }],
      ['maleCount', 'int', 'पुरुष संख्या'],
      ['femaleCount', 'int', 'स्त्री संख्या'],
      ['socialCategory', 'CASTES', 'सामाजिक प्रवर्ग'],
      ['disability', 'text', 'अपंगत्व', { max: 100 }],
      ['landClass', 'text', 'जमीन क्षेत्रानुसार वर्ग', { max: 60 }],
      ['monthlyIncome', 'money', 'मासिक उत्पन्न'],
      ['marks', 'money', 'एकूण गुण'],
    ],
  },
  'reg-gramsevaks': {
    module: 'mobile-registers', title: 'ग्रामसेवक माहिती', subtitle: 'ग्राम आवश्यक रजिस्टर', addLabel: 'ग्रामसेवक जोडा', nameKey: 'name',
    description: 'आतापर्यंत कार्यरत ग्रामसेवक',
    sort: ['name', 'fromDate'],
    columns: 'name post mobile fromDate toDate',
    fields: [
      ['name', 'text', 'ग्रामसेवकाचे नाव', { required: true }],
      ['post', 'SEVAK_POSTS', 'रुजू स्थिती', { required: true }],
      ['mobile', 'mobile', 'मोबाईल क्रमांक', { required: true }],
      ['email', 'email', 'ई-मेल'],
      ['fromDate', 'date', 'रुजू दिनांक', { required: true }],
      ['toDate', 'date', 'पर्यंत'],
      ['photoFile', 'file', 'फोटो / कागदपत्र'],
    ],
  },
  'reg-sarpanches': {
    module: 'mobile-registers', title: 'सरपंच / उपसरपंच माहिती', subtitle: 'ग्राम आवश्यक रजिस्टर', addLabel: 'नोंद जोडा', nameKey: 'name',
    description: 'आतापर्यंतचे सरपंच व उपसरपंच',
    sort: ['name', 'fromDate'],
    columns: 'name post mobile fromDate toDate',
    fields: [
      ['name', 'text', 'सरपंच / उपसरपंचाचे नाव', { required: true }],
      ['post', 'HEAD_POSTS', 'पद', { required: true }],
      ['mobile', 'mobile', 'मोबाईल क्रमांक', { required: true }],
      ['email', 'email', 'ई-मेल'],
      ['fromDate', 'date', 'रुजू दिनांक', { required: true }],
      ['toDate', 'date', 'पर्यंत'],
      ['photoFile', 'file', 'फोटो / कागदपत्र'],
    ],
  },
  'reg-documents': {
    module: 'mobile-registers', title: 'कागदपत्रे', subtitle: 'ग्राम आवश्यक रजिस्टर', addLabel: 'कागदपत्र जोडा', nameKey: 'name',
    description: 'ग्रामपंचायतीची महत्त्वाची कागदपत्रे',
    sort: ['name'],
    columns: 'name docFile',
    fields: [
      ['name', 'text', 'कागदपत्रे', { required: true, max: 200 }],
      ['docFile', 'file', 'फाईल'],
    ],
  },
  'reg-books': {
    module: 'mobile-registers', title: 'रजिस्टर नोंद', subtitle: 'ग्राम आवश्यक रजिस्टर', addLabel: 'रजिस्टर जोडा', nameKey: 'bookNo',
    description: 'जन्म, मृत्यू, विवाह, दारिद्र्यरेषा व पाणीपट्टी रजिस्टर पुस्तके',
    filterBy: 'registerType', sort: ['bookNo'],
    columns: 'registerType bookNo startNo endNo +pages:एकूण पाने',
    fields: [
      ['registerType', 'BOOK_TYPES', 'रजिस्टर प्रकार', { required: true }],
      ['bookNo', 'text', 'रजिस्टर नंबर', { required: true, max: 30 }],
      ['startNo', 'int', 'नंबर पासून', { required: true }],
      ['endNo', 'int', 'नंबर पर्यंत', { required: true }],
    ],
  },
  'reg-marriage-acts': {
    module: 'mobile-registers', title: 'विवाह कायदा', subtitle: 'ग्राम आवश्यक रजिस्टर', addLabel: 'कायदा जोडा', nameKey: 'name',
    description: 'विवाह नोंदणीसाठी लागू कायदे',
    sort: ['name'],
    columns: 'name',
    fields: [
      ['name', 'text', 'विवाह कायदा', { required: true, max: 200 }],
    ],
  },
  'reg-connections': {
    module: 'mobile-registers', title: 'नळ जोडणी रजिस्टर', subtitle: 'ग्राम आवश्यक रजिस्टर', addLabel: 'नळ जोडणी जोडा', nameKey: 'connectionNo',
    description: 'मीटर नसलेल्या नळ जोडण्या; मीटर असल्यास \'मीटर धारक\' मध्ये नोंद करा',
    sort: ['connectionDate'],
    columns: 'connectionNo connectionDate propertyId holderId waterType nalSize',
    fields: [
      ['connectionNo', 'text', 'नळ क्रमांक', { required: true, max: 30 }],
      ['connectionDate', 'date', 'दिनांक', { required: true }],
      ['propertyId', 'ref', 'मालमत्ता', { required: true, to: 'property' }],
      ['holderId', 'ref', 'नळ धारकाचे नाव', { required: true, to: 'person' }],
      ['waterType', 'WATER_TYPES', 'पाणीपट्टी प्रकार', { required: true }],
      ['nalSize', 'NAL_SIZES', 'नळ जोडणी साइज', { required: true }],
      ['remarks', 'text', 'शेरा', { max: 255 }],
    ],
  },
  'reg-licences': {
    module: 'mobile-registers', title: 'व्यवसाय परवाना', subtitle: 'ग्राम आवश्यक रजिस्टर', addLabel: 'परवाना जोडा', nameKey: 'businessName',
    description: 'परवाना क्रमांक आपोआप दिला जातो',
    filterBy: 'businessType', sort: ['businessName', 'validUntil'],
    columns: '+licenceNo:परवाना क्र. businessName ownerName businessType fee fromDate validUntil +expired:मुदत',
    fields: [
      ['businessName', 'text', 'व्यवसायाचे नाव', { required: true, max: 200 }],
      ['ownerName', 'text', 'मालकाचे नाव', { required: true }],
      ['ownerMobile', 'mobile', 'मोबाईल क्रमांक'],
      ['businessType', 'BUSINESS', 'व्यवसाय प्रकार', { required: true }],
      ['propertyId', 'ref', 'मालमत्ता', { to: 'property' }],
      ['fee', 'money', 'परवाना शुल्क'],
      ['receiptNo', 'text', 'पावती क्रमांक (नमुना ७)', { max: 60 }],
      ['fromDate', 'date', 'परवाना दिनांक', { required: true }],
      ['validUntil', 'date', 'वैध मुदत', { required: true }],
    ],
  },
  'reg-building-permissions': {
    module: 'mobile-registers', title: 'बांधकाम परवानगी', subtitle: 'ग्राम आवश्यक रजिस्टर', addLabel: 'अर्ज जोडा', nameKey: 'applicantName',
    description: 'परवानगी क्रमांक आपोआप दिला जातो; मंजुरीसाठी ठराव आवश्यक',
    filterBy: 'status', sort: ['applicantName'],
    columns: '+permissionNo:अ. क्र. applicantName gatNo plotArea constructionArea status resolutionNo',
    fields: [
      ['applicantName', 'text', 'अर्जदाराचे नाव', { required: true }],
      ['mobile', 'mobile', 'मोबाईल क्रमांक'],
      ['gatNo', 'text', 'गट / सर्वे क्रमांक', { required: true, max: 100 }],
      ['plotArea', 'money', 'भूखंड क्षेत्र (चौ.फूट)', { required: true }],
      ['constructionArea', 'money', 'बांधकाम क्षेत्र (चौ.फूट)', { required: true }],
      ['engineerName', 'text', 'अभियंत्याचे नाव'],
      ['status', 'PERMISSION_STATUS', 'परवानगीची स्थिती', { required: true }],
      ['resolutionNo', 'text', 'ठराव क्रमांक', { max: 60 }],
      ['resolutionDate', 'date', 'ठराव दिनांक'],
      ['planFile', 'file', 'नकाशा'],
      ['remarks', 'text', 'शेरा', { max: 255 }],
    ],
  },
  'reg-beneficiaries': {
    module: 'mobile-registers', title: 'योजना लाभार्थी', subtitle: 'ग्राम आवश्यक रजिस्टर', addLabel: 'लाभार्थी जोडा', nameKey: 'beneficiaryName',
    description: 'शासकीय योजनांचे लाभार्थी',
    filterBy: 'status', sort: ['schemeName', 'beneficiaryName'],
    columns: 'schemeName beneficiaryName mobile sanctionedAmount disbursedAmount status',
    fields: [
      ['schemeName', 'text', 'योजनेचे नाव', { required: true, max: 200 }],
      ['beneficiaryName', 'text', 'लाभार्थ्याचे नाव', { required: true }],
      ['aadhaar', 'aadhaar', 'आधार क्रमांक'],
      ['mobile', 'mobile', 'मोबाईल क्रमांक'],
      ['accountNo', 'text', 'बँक खाते क्रमांक', { max: 30 }],
      ['ifsc', 'ifsc', 'IFSC कोड'],
      ['sanctionedAmount', 'money', 'मंजूर रक्कम'],
      ['disbursedAmount', 'money', 'वितरित रक्कम'],
      ['status', 'BENEFIT_STATUS', 'लाभाची स्थिती', { required: true }],
      ['photoFile', 'file', 'फोटो'],
    ],
  },
  'reg-grants': {
    module: 'mobile-registers', title: 'योजना निधी', subtitle: 'ग्राम आवश्यक रजिस्टर', addLabel: 'निधी जोडा', nameKey: 'schemeName',
    description: 'योजनांसाठी मंजूर, प्राप्त व खर्च निधी',
    filterBy: 'authority', summary: true, sort: ['schemeName', 'approvalDate'],
    columns: 'authority schemeName workName approvalNo sanctionedAmount receivedAmount spentAmount +balance:शिल्लक:rs status',
    fields: [
      ['authority', 'GRANT_FROM', 'निधी देणारे कार्यालय', { required: true }],
      ['schemeName', 'text', 'योजनेचे नाव', { required: true, max: 200 }],
      ['workName', 'text', 'कामाचे नाव', { required: true, max: 255 }],
      ['approvalNo', 'text', 'मंजुरी क्रमांक', { required: true, max: 100 }],
      ['approvalDate', 'date', 'मंजुरी दिनांक', { required: true }],
      ['sanctionedAmount', 'money', 'मंजूर रक्कम', { required: true }],
      ['receivedAmount', 'money', 'प्राप्त रक्कम'],
      ['spentAmount', 'money', 'खर्च रक्कम'],
      ['status', 'GRANT_STATUS', 'निधीची स्थिती', { required: true }],
    ],
  },
  'reg-inward': {
    module: 'mobile-registers', title: 'आवक रजिस्टर', subtitle: 'ग्राम आवश्यक रजिस्टर', addLabel: 'आवक जोडा', nameKey: 'subject',
    description: 'क्रमांक प्रत्येक आर्थिक वर्षात १ पासून आपोआप',
    filterBy: 'docType', sort: ['entryDate'],
    columns: '+financialYear:आर्थिक वर्ष +serialNo:आवक क्र. entryDate party subject docType referenceNo',
    fields: [
      ['entryDate', 'date', 'दिनांक', { required: true }],
      ['party', 'text', 'कोणाकडून आले', { required: true, max: 200 }],
      ['subject', 'text', 'विषय', { required: true, max: 255 }],
      ['docType', 'DOC_TYPES', 'कागदपत्राचा प्रकार', { required: true }],
      ['referenceNo', 'text', 'पत्र / संदर्भ क्रमांक', { max: 100 }],
      ['docFile', 'file', 'कागदपत्र'],
    ],
  },
  'reg-outward': {
    module: 'mobile-registers', title: 'जावक रजिस्टर', subtitle: 'ग्राम आवश्यक रजिस्टर', addLabel: 'जावक जोडा', nameKey: 'subject',
    description: 'क्रमांक प्रत्येक आर्थिक वर्षात १ पासून आपोआप',
    filterBy: 'docType', sort: ['entryDate'],
    columns: '+financialYear:आर्थिक वर्ष +serialNo:जावक क्र. entryDate party subject docType referenceNo',
    fields: [
      ['entryDate', 'date', 'दिनांक', { required: true }],
      ['party', 'text', 'कोणास पाठवले', { required: true, max: 200 }],
      ['subject', 'text', 'विषय', { required: true, max: 255 }],
      ['docType', 'DOC_TYPES', 'कागदपत्राचा प्रकार', { required: true }],
      ['referenceNo', 'text', 'पत्र / संदर्भ क्रमांक', { max: 100 }],
      ['docFile', 'file', 'कागदपत्र'],
    ],
  },
  'pr-dvdf-demands': {
    module: 'legacy-44', title: 'जिल्हा ग्राम विकास निधी अंशदान मागणी', subtitle: 'मासिक प्रगती अहवाल', addLabel: 'मागणी जोडा', nameKey: 'financialYearLabel',
    description: 'प्रत्येक आर्थिक वर्षाची एक मागणी. भरणा नमुना १२ च्या प्रमाणकावरून प्रपत्र ३ मध्ये आपोआप येतो',
    filterBy: 'financialYearId', sort: ['currentAmount'],
    columns: 'financialYearId orderNo orderDate arrears currentAmount',
    fields: [
      ['financialYearId', 'ref', 'आर्थिक वर्ष', { required: true, to: 'year' }],
      ['orderNo', 'text', 'मागणी पत्र / आदेश क्रमांक', { max: 60 }],
      ['orderDate', 'date', 'मागणी पत्र दिनांक'],
      ['arrears', 'money', 'मागील थकबाकी'],
      ['currentAmount', 'money', 'चालू वर्षाची मागणी', { required: true }],
      ['remarks', 'text', 'शेरा', { max: 255 }],
    ],
  },
  'pr-inspections': {
    module: 'legacy-44', title: 'दफ्तर तपासणी', subtitle: 'मासिक प्रगती अहवाल', addLabel: 'तपासणी जोडा', nameKey: 'officerName',
    description: 'प्रपत्र ९ साठी — तपासणी, काढलेले मुद्दे व त्यांची पूर्तता',
    filterBy: 'officerPost', sort: ['inspectionDate'],
    columns: 'inspectionDate officerPost officerName points complied compliedDate reportFile',
    fields: [
      ['inspectionDate', 'date', 'तपासणी दिनांक', { required: true }],
      ['officerPost', 'INSPECTORS', 'तपासणी अधिकाऱ्यांचे पद', { required: true }],
      ['officerName', 'text', 'तपासणी अधिकाऱ्यांचे नाव', { required: true }],
      ['points', 'int', 'काढलेले मुद्दे'],
      ['complied', 'int', 'पूर्तता केलेले मुद्दे'],
      ['compliedDate', 'date', 'पूर्तता दिनांक'],
      ['reportFile', 'file', 'तपासणी अहवाल'],
      ['remarks', 'text', 'शेरा', { max: 255 }],
    ],
  },
  'pr-tcl-samples': {
    module: 'legacy-44', title: 'टी.सी.एल. नमुने', subtitle: 'मासिक प्रगती अहवाल', addLabel: 'नमुना जोडा', nameKey: 'place',
    description: 'प्रपत्र १० साठी — ब्लिचिंग पावडरचे नमुने. प्रयोगशाळेचा अहवाल आल्यावर नोंद बदला',
    filterBy: 'result', sort: ['sampleDate'],
    columns: 'sampleDate sampleNo place labName result reportDate chlorinePct reportFile',
    fields: [
      ['sampleDate', 'date', 'नमुना दिनांक', { required: true }],
      ['sampleNo', 'text', 'नमुना क्रमांक', { max: 40 }],
      ['place', 'text', 'नमुना कोठून घेतला', { required: true, max: 200 }],
      ['labName', 'text', 'प्रयोगशाळा', { max: 150 }],
      ['sentDate', 'date', 'प्रयोगशाळेस पाठवल्याचा दिनांक'],
      ['result', 'TCL_RESULT', 'तपासणी निष्कर्ष', { required: true }],
      ['reportDate', 'date', 'अहवाल दिनांक'],
      ['chlorinePct', 'money', 'क्लोरीनचे प्रमाण (%)'],
      ['actionTaken', 'text', 'केलेली कार्यवाही', { max: 255 }],
      ['reportFile', 'file', 'प्रयोगशाळा अहवाल'],
      ['remarks', 'text', 'शेरा', { max: 255 }],
    ],
  },
  'pr-water-samples': {
    module: 'legacy-44', title: 'पाणी नमुने', subtitle: 'मासिक प्रगती अहवाल', addLabel: 'नमुना जोडा', nameKey: 'sourceName',
    description: 'प्रपत्र ११ साठी — पाणी नमुने, निष्कर्ष व दूषित असल्यास केलेली कार्यवाही',
    filterBy: 'result', sort: ['sampleDate'],
    columns: 'sampleDate sampleNo sourceType sourceName labName result reportDate actionTaken reportFile',
    fields: [
      ['sampleDate', 'date', 'नमुना दिनांक', { required: true }],
      ['sampleNo', 'text', 'नमुना क्रमांक', { max: 40 }],
      ['sourceType', 'WATER_SOURCES', 'स्रोताचा प्रकार', { required: true }],
      ['sourceName', 'text', 'पाण्याचा स्रोत / ठिकाण', { required: true, max: 200 }],
      ['labName', 'text', 'प्रयोगशाळा', { max: 150 }],
      ['sentDate', 'date', 'प्रयोगशाळेस पाठवल्याचा दिनांक'],
      ['result', 'WATER_RESULT', 'तपासणी निष्कर्ष', { required: true }],
      ['reportDate', 'date', 'अहवाल दिनांक'],
      ['actionTaken', 'text', 'दूषित असल्यास केलेली कार्यवाही', { max: 255 }],
      ['actionDate', 'date', 'कार्यवाही दिनांक'],
      ['reportFile', 'file', 'प्रयोगशाळा अहवाल'],
      ['remarks', 'text', 'शेरा', { max: 255 }],
    ],
  },
  'pr-tcl-stock': {
    module: 'legacy-44', title: 'टी.सी.एल. पावडर: तरतूद, खरेदी व वापर', subtitle: 'मासिक प्रगती अहवाल', addLabel: 'नोंद जोडा', nameKey: 'kindLabel',
    description: 'प्रपत्र १२ साठी. तरतूद फक्त रक्कम आहे; साठ्यापेक्षा जास्त वापर नोंदवता येत नाही',
    filterBy: 'kind', sort: ['entryDate', 'quantity', 'amount'],
    columns: 'entryDate kind quantity amount supplier billNo',
    fields: [
      ['entryDate', 'date', 'दिनांक', { required: true }],
      ['kind', 'TCL_KINDS', 'नोंदीचा प्रकार', { required: true }],
      ['quantity', 'money', 'परिमाण (किलो)'],
      ['amount', 'money', 'रक्कम (तरतूद / खरेदी)'],
      ['supplier', 'text', 'पुरवठादार'],
      ['billNo', 'text', 'बिल / प्रमाणक क्रमांक', { max: 60 }],
      ['remarks', 'text', 'शेरा', { max: 255 }],
    ],
  },
  'pr-fc15-entries': {
    module: 'legacy-44', title: '१५ वा वित्त आयोग निधी व खर्च', subtitle: 'मासिक प्रगती अहवाल', addLabel: 'नोंद जोडा', nameKey: 'kindLabel',
    description: 'प्राप्त निधी व खर्च, बंधित / अबंधित वेगळे. शिल्लक निधीपेक्षा जास्त खर्च नोंदवता येत नाही. ही फक्त नोंद आहे — रोकड वहीत आपोआप जात नाही',
    filterBy: 'kind', sort: ['entryDate', 'amount'],
    columns: 'entryDate kind part workId purpose refNo amount',
    fields: [
      ['entryDate', 'date', 'दिनांक', { required: true }],
      ['kind', 'FC15_KINDS', 'नोंदीचा प्रकार', { required: true }],
      ['part', 'FC15_PARTS', 'निधीचा प्रकार', { required: true }],
      ['amount', 'money', 'रक्कम', { required: true }],
      ['workId', 'ref', 'काम (खर्च असल्यास)', { to: 'work' }],
      ['purpose', 'text', 'तपशील', { max: 255 }],
      ['refNo', 'text', 'पावती / प्रमाणक क्रमांक', { max: 60 }],
      ['remarks', 'text', 'शेरा', { max: 255 }],
    ],
  },
  'meter-rates': {
    module: 'egram-water-meter', title: 'मीटर पाणी दर', subtitle: 'पाणी मीटर', addLabel: 'दर जोडा', nameKey: 'waterTypeLabel',
    description: 'प्रति युनिट दर; नवीन बिलाला मीटरचा सध्याचा दर लागतो',
    filterBy: 'waterType', sort: ['rate'],
    columns: 'periodId waterType nalSize minRate maxRate rate',
    fields: [
      ['periodId', 'ref', 'कालावधी', { required: true, to: 'period' }],
      ['waterType', 'METER_USE', 'पाणीपट्टी प्रकार', { required: true }],
      ['nalSize', 'NAL_SIZES', 'नळ जोडणी व्यास', { required: true }],
      ['minRate', 'money', 'किमान दर / युनिट'],
      ['maxRate', 'money', 'कमाल दर / युनिट'],
      ['rate', 'money', 'ठरवलेला दर / युनिट', { required: true }],
      ['resolutionNo', 'text', 'ठराव क्रमांक', { max: 60 }],
      ['resolutionDate', 'date', 'ठराव दिनांक'],
    ],
  },
  'meters': {
    module: 'egram-water-meter', title: 'मीटर धारक', subtitle: 'पाणी मीटर', addLabel: 'मीटर जोडा', nameKey: 'connectionNo',
    description: 'आधी \'मीटर पाणी दर\' भरा',
    sort: ['connectionDate'],
    columns: 'connectionNo meterNo connectionDate propertyId holderId rateId openingReading openingDue',
    fields: [
      ['connectionNo', 'text', 'नळ क्रमांक', { required: true, max: 30 }],
      ['meterNo', 'text', 'मीटर क्रमांक', { required: true, max: 40 }],
      ['connectionDate', 'date', 'नळ नोंदणी दिनांक', { required: true }],
      ['propertyId', 'ref', 'मालमत्ता', { required: true, to: 'property' }],
      ['holderId', 'ref', 'नळ धारकाचे नाव', { required: true, to: 'person' }],
      ['rateId', 'ref', 'पाणीपट्टी दर', { required: true, to: 'meterRate' }],
      ['openingReading', 'money', 'सुरुवातीची रिडींग'],
      ['openingDue', 'money', 'मागील थकबाकी'],
    ],
  },
  'meter-bills': {
    module: 'egram-water-meter', title: 'मीटर रिडींग व बिल', subtitle: 'पाणी मीटर', addLabel: 'रिडींग भरा', nameKey: 'meterLabel',
    description: 'चालू रिडींग भरा; युनिट व बिल रक्कम आपोआप काढली जाते',
    filterBy: 'meterId', sort: ['readingDate', 'total'],
    columns: 'meterId +previousReading:मागील रिडींग readingDate currentReading +units:युनिट +rate:दर:rs penalty discount +total:बिल रक्कम:rs',
    fields: [
      ['meterId', 'ref', 'मीटर धारक', { required: true, to: 'meter' }],
      ['readingDate', 'date', 'चालू रिडींग तारीख', { required: true }],
      ['currentReading', 'money', 'चालू रिडींग', { required: true }],
      ['penalty', 'money', 'दंड / नोटीस फी'],
      ['discount', 'money', 'सूट'],
      ['photoFile', 'file', 'मीटरचा फोटो'],
    ],
  },
  'meter-receipts': {
    module: 'egram-water-meter', title: 'मीटर वसुली', subtitle: 'पाणी मीटर', addLabel: 'वसुली जोडा', nameKey: 'receiptNo',
    description: 'मीटर बिलाची वसुली. ही फक्त नोंद आहे — रोकड वहीत आपोआप जात नाही',
    filterBy: 'meterId', sort: ['receiptDate', 'amount'],
    columns: 'meterId bookNo receiptNo receiptDate amount paymentMode',
    fields: [
      ['meterId', 'ref', 'मीटर धारक', { required: true, to: 'meter' }],
      ['bookNo', 'text', 'पावती पुस्तक क्रमांक', { required: true, max: 30 }],
      ['receiptNo', 'text', 'पावती क्रमांक', { required: true, max: 30 }],
      ['receiptDate', 'date', 'वसूल दिनांक', { required: true }],
      ['amount', 'money', 'वसूल रक्कम', { required: true }],
      ['paymentMode', 'PAYMENT_MODES', 'पैसे भरण्याचा प्रकार', { required: true }],
      ['remarks', 'text', 'शेरा', { max: 255 }],
    ],
  },
};

const rupee = (v) => (v === null || v === undefined ? '—' : `₹${Number(v).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`);

function toField([name, type, label, o = {}]) {
  const f = { name, label, required: o.required, max: o.max };
  if (LISTS[type]) return { ...f, type: 'select', options: LISTS[type] };
  switch (type) {
    case 'ref': return { ...f, type: 'select', source: SOURCES[o.to], wide: ['work', 'property', 'meter', 'account', 'meterRate'].includes(o.to) };
    case 'money': return { ...f, type: 'decimal' };
    case 'area': return { ...f, type: 'textarea', max: o.max || 2000, wide: true };
    case 'file': return { ...f, type: 'file', wide: true };
    case 'mobile': return { ...f, type: 'text', digits: 10, inputMode: 'numeric' };
    case 'aadhaar': return { ...f, type: 'text', digits: 12, inputMode: 'numeric' };
    case 'email': return { ...f, type: 'text', max: 150, inputMode: 'email' };
    case 'ifsc': return { ...f, type: 'text', max: 11 };
    case 'text': return { ...f, type: 'text', max: o.max || 150, wide: (o.max || 0) >= 200 };
    default: return { ...f, type }; // date, int
  }
}

/** Amounts in rupees; other `money` fields (क्षेत्र, रिडींग, गुण) are plain numbers. */
const PLAIN = new Set(['plotArea', 'constructionArea', 'openingReading', 'currentReading', 'marks', 'quantity', 'chlorinePct']);

function toColumn(token, spec) {
  if (token.startsWith('+')) {
    const [key, header, unit] = token.slice(1).split(':');
    if (key === 'expired') return { header, key, render: (r) => (r.expired ? 'संपली' : 'चालू') };
    return { header, key, align: unit ? 'right' : undefined, render: unit ? (r) => rupee(r[key]) : undefined };
  }
  const [name, type, header] = spec.fields.find((f) => f[0] === token);
  const c = { header, key: name, sortKey: spec.sort?.includes(name) ? name : undefined };
  if (LISTS[type]) return { ...c, key: `${name}Label` };
  if (type === 'ref') return { ...c, key: `${name.replace(/Id$/, '')}Label`, strong: spec.fields[0][0] === name };
  if (type === 'date') return { ...c, date: true };
  if (type === 'money') return { ...c, align: 'right', render: PLAIN.has(name) ? undefined : (r) => rupee(r[name]) };
  if (type === 'file') return { ...c, file: true };
  return { ...c, strong: name === spec.nameKey };
}

function toMaster(spec) {
  const by = spec.fields.find((f) => f[0] === spec.filterBy);
  return {
    module: spec.module, title: spec.title, subtitle: spec.subtitle, description: spec.description, addLabel: spec.addLabel, summary: spec.summary,
    nameOf: (r) => r[spec.nameKey],
    fields: spec.fields.map(toField),
    columns: spec.columns.split(/ (?=\+?[a-z]\w+(?::|$| ))/).map((t) => toColumn(t, spec)),
    ...(by ? { filterKey: spec.filterBy === 'status' ? 'rowStatus' : spec.filterBy, filterLabel: by[2], filterPlaceholder: `सर्व — ${by[2]}`, ...(LISTS[by[1]] ? { filterOptions: LISTS[by[1]] } : { filterSource: SOURCES[by[3].to] }) } : {}),
  };
}

export const GP_REGISTERS = Object.fromEntries(Object.entries(SPECS).map(([path, spec]) => [path, toMaster(spec)]));
