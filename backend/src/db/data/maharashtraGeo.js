/**
 * All 36 districts of Maharashtra and their talukas, grouped by revenue division.
 * Names only — LGD codes are left for the user to enter (no guessed codes).
 * Names already in the database (e.g. "Ahmednagar") are kept as they are so existing GPs still match.
 * [divisionEn, [[districtEn, districtMr, [[talukaEn, talukaMr], ...]], ...]]
 */
const t = (s) => s.split('|').map((x) => x.split('=').map((y) => y.trim()));

module.exports = [
  ['Konkan Division', [
    ['Mumbai City', 'मुंबई शहर', []],
    ['Mumbai Suburban', 'मुंबई उपनगर', t('Kurla=कुर्ला|Andheri=अंधेरी|Borivali=बोरिवली')],
    ['Thane', 'ठाणे', t('Thane=ठाणे|Bhiwandi=भिवंडी|Kalyan=कल्याण|Ulhasnagar=उल्हासनगर|Ambarnath=अंबरनाथ|Murbad=मुरबाड|Shahapur=शहापूर')],
    ['Palghar', 'पालघर', t('Palghar=पालघर|Vasai=वसई|Dahanu=डहाणू|Talasari=तलासरी|Jawhar=जव्हार|Mokhada=मोखाडा|Wada=वाडा|Vikramgad=विक्रमगड')],
    ['Raigad', 'रायगड', t('Alibag=अलिबाग|Pen=पेण|Murud=मुरुड|Panvel=पनवेल|Uran=उरण|Karjat=कर्जत|Khalapur=खालापूर|Mangaon=माणगाव|Tala=तळा|Roha=रोहा|Sudhagad=सुधागड|Mahad=महाड|Poladpur=पोलादपूर|Shrivardhan=श्रीवर्धन|Mhasla=म्हसळा')],
    ['Ratnagiri', 'रत्नागिरी', t('Ratnagiri=रत्नागिरी|Sangameshwar=संगमेश्वर|Lanja=लांजा|Rajapur=राजापूर|Chiplun=चिपळूण|Guhagar=गुहागर|Dapoli=दापोली|Mandangad=मंडणगड|Khed=खेड')],
    ['Sindhudurg', 'सिंधुदुर्ग', t('Kankavli=कणकवली|Vaibhavwadi=वैभववाडी|Devgad=देवगड|Malvan=मालवण|Sawantwadi=सावंतवाडी|Kudal=कुडाळ|Vengurla=वेंगुर्ला|Dodamarg=दोडामार्ग')],
  ]],
  ['Pune Division', [
    ['Pune', 'पुणे', t('Haveli=हवेली|Pune City=पुणे शहर|Mulshi=मुळशी|Maval=मावळ|Velhe=वेल्हे|Bhor=भोर|Purandar=पुरंदर|Baramati=बारामती|Indapur=इंदापूर|Daund=दौंड|Shirur=शिरूर|Khed=खेड|Ambegaon=आंबेगाव|Junnar=जुन्नर')],
    ['Satara', 'सातारा', t('Satara=सातारा|Jaoli=जावळी|Koregaon=कोरेगाव|Wai=वाई|Mahabaleshwar=महाबळेश्वर|Khandala=खंडाळा|Phaltan=फलटण|Man=माण|Khatav=खटाव|Karad=कराड|Patan=पाटण')],
    ['Sangli', 'सांगली', t('Miraj=मिरज|Kavathe Mahankal=कवठे महांकाळ|Tasgaon=तासगाव|Jat=जत|Walwa=वाळवा|Shirala=शिराळा|Khanapur=खानापूर|Atpadi=आटपाडी|Palus=पलूस|Kadegaon=कडेगाव')],
    ['Solapur', 'सोलापूर', t('Solapur North=उत्तर सोलापूर|Solapur South=दक्षिण सोलापूर|Akkalkot=अक्कलकोट|Barshi=बार्शी|Mangalvedhe=मंगळवेढा|Pandharpur=पंढरपूर|Sangola=सांगोला|Malshiras=माळशिरस|Mohol=मोहोळ|Madha=माढा|Karmala=करमाळा')],
    ['Kolhapur', 'कोल्हापूर', t('Karvir=करवीर|Panhala=पन्हाळा|Shahuwadi=शाहूवाडी|Kagal=कागल|Hatkanangale=हातकणंगले|Shirol=शिरोळ|Radhanagari=राधानगरी|Gaganbawada=गगनबावडा|Bhudargad=भुदरगड|Gadhinglaj=गडहिंग्लज|Chandgad=चंदगड|Ajra=आजरा')],
  ]],
  ['Nashik Division', [
    ['Nashik', 'नाशिक', t('Nashik=नाशिक|Igatpuri=इगतपुरी|Dindori=दिंडोरी|Peth=पेठ|Trimbakeshwar=त्र्यंबकेश्वर|Kalwan=कळवण|Deola=देवळा|Surgana=सुरगाणा|Baglan=बागलाण|Malegaon=मालेगाव|Nandgaon=नांदगाव|Chandvad=चांदवड|Niphad=निफाड|Sinnar=सिन्नर|Yeola=येवला')],
    ['Dhule', 'धुळे', t('Dhule=धुळे|Sakri=साक्री|Sindkheda=शिंदखेडा|Shirpur=शिरपूर')],
    ['Nandurbar', 'नंदुरबार', t('Nandurbar=नंदुरबार|Navapur=नवापूर|Shahada=शहादा|Taloda=तळोदा|Akkalkuwa=अक्कलकुवा|Akrani=अक्राणी')],
    ['Jalgaon', 'जळगाव', t('Jalgaon=जळगाव|Jamner=जामनेर|Erandol=एरंडोल|Dharangaon=धरणगाव|Bhusawal=भुसावळ|Raver=रावेर|Muktainagar=मुक्ताईनगर|Bodwad=बोदवड|Yawal=यावल|Amalner=अमळनेर|Parola=पारोळा|Chopda=चोपडा|Pachora=पाचोरा|Bhadgaon=भडगाव|Chalisgaon=चाळीसगाव')],
    ['Ahmednagar', 'अहमदनगर', t('Ahmednagar=अहमदनगर|Shevgaon=शेवगाव|Pathardi=पाथर्डी|Parner=पारनेर|Sangamner=संगमनेर|Kopargaon=कोपरगाव|Akole=अकोले|Shrirampur=श्रीरामपूर|Nevasa=नेवासा|Rahata=राहाता|Rahuri=राहुरी|Shrigonda=श्रीगोंदा|Karjat=कर्जत|Jamkhed=जामखेड')],
  ]],
  ['Chhatrapati Sambhajinagar Division', [
    ['Chhatrapati Sambhajinagar', 'छत्रपती संभाजीनगर', t('Chhatrapati Sambhajinagar=छत्रपती संभाजीनगर|Kannad=कन्नड|Soegaon=सोयगाव|Sillod=सिल्लोड|Phulambri=फुलंब्री|Khuldabad=खुलताबाद|Vaijapur=वैजापूर|Gangapur=गंगापूर|Paithan=पैठण')],
    ['Jalna', 'जालना', t('Jalna=जालना|Bhokardan=भोकरदन|Jafrabad=जाफ्राबाद|Badnapur=बदनापूर|Ambad=अंबड|Ghansawangi=घनसावंगी|Partur=परतूर|Mantha=मंठा')],
    ['Beed', 'बीड', t('Beed=बीड|Ashti=आष्टी|Patoda=पाटोदा|Shirur Kasar=शिरूर कासार|Georai=गेवराई|Majalgaon=माजलगाव|Wadwani=वडवणी|Kaij=केज|Dharur=धारूर|Parli=परळी|Ambajogai=अंबाजोगाई')],
    ['Parbhani', 'परभणी', t('Parbhani=परभणी|Gangakhed=गंगाखेड|Sonpeth=सोनपेठ|Pathri=पाथरी|Manwat=मानवत|Palam=पालम|Selu=सेलू|Jintur=जिंतूर|Purna=पूर्णा')],
    ['Hingoli', 'हिंगोली', t('Hingoli=हिंगोली|Kalamnuri=कळमनुरी|Sengaon=सेनगाव|Aundha Nagnath=औंढा नागनाथ|Basmat=वसमत')],
    ['Nanded', 'नांदेड', t('Nanded=नांदेड|Ardhapur=अर्धापूर|Mudkhed=मुदखेड|Bhokar=भोकर|Umri=उमरी|Loha=लोहा|Kandhar=कंधार|Kinwat=किनवट|Himayatnagar=हिमायतनगर|Hadgaon=हदगाव|Mahur=माहूर|Deglur=देगलूर|Mukhed=मुखेड|Dharmabad=धर्माबाद|Biloli=बिलोली|Naigaon=नायगाव')],
    ['Latur', 'लातूर', t('Latur=लातूर|Renapur=रेणापूर|Ahmedpur=अहमदपूर|Jalkot=जळकोट|Chakur=चाकूर|Shirur Anantpal=शिरूर अनंतपाळ|Ausa=औसा|Nilanga=निलंगा|Deoni=देवणी|Udgir=उदगीर')],
    ['Dharashiv', 'धाराशिव', t('Dharashiv=धाराशिव|Tuljapur=तुळजापूर|Bhum=भूम|Paranda=परंडा|Washi=वाशी|Kalamb=कळंब|Lohara=लोहारा|Umarga=उमरगा')],
  ]],
  ['Amravati Division', [
    ['Amravati', 'अमरावती', t('Amravati=अमरावती|Bhatkuli=भातकुली|Nandgaon Khandeshwar=नांदगाव खंडेश्वर|Dharni=धारणी|Chikhaldara=चिखलदरा|Achalpur=अचलपूर|Chandurbazar=चांदूरबाजार|Morshi=मोर्शी|Warud=वरूड|Daryapur=दर्यापूर|Anjangaon Surji=अंजनगाव सुर्जी|Chandur Railway=चांदूर रेल्वे|Dhamangaon Railway=धामणगाव रेल्वे|Teosa=तिवसा')],
    ['Akola', 'अकोला', t('Akola=अकोला|Akot=अकोट|Telhara=तेल्हारा|Balapur=बाळापूर|Patur=पातूर|Murtizapur=मूर्तिजापूर|Barshitakli=बार्शीटाकळी')],
    ['Washim', 'वाशिम', t('Washim=वाशिम|Malegaon=मालेगाव|Risod=रिसोड|Mangrulpir=मंगरूळपीर|Karanja=कारंजा|Manora=मानोरा')],
    ['Buldhana', 'बुलढाणा', t('Buldhana=बुलढाणा|Chikhli=चिखली|Deulgaon Raja=देऊळगाव राजा|Jalgaon Jamod=जळगाव जामोद|Sangrampur=संग्रामपूर|Malkapur=मलकापूर|Motala=मोताळा|Nandura=नांदुरा|Khamgaon=खामगाव|Shegaon=शेगाव|Mehkar=मेहकर|Sindkhed Raja=सिंदखेड राजा|Lonar=लोणार')],
    ['Yavatmal', 'यवतमाळ', t('Yavatmal=यवतमाळ|Arni=आर्णी|Babhulgaon=बाभूळगाव|Kalamb=कळंब|Darwha=दारव्हा|Digras=दिग्रस|Ner=नेर|Pusad=पुसद|Umarkhed=उमरखेड|Mahagaon=महागाव|Kelapur=केळापूर|Ralegaon=राळेगाव|Ghatanji=घाटंजी|Wani=वणी|Maregaon=मारेगाव|Zari Jamni=झरी जामणी')],
  ]],
  ['Nagpur Division', [
    ['Nagpur', 'नागपूर', t('Nagpur Urban=नागपूर शहर|Nagpur Rural=नागपूर ग्रामीण|Kamptee=कामठी|Hingna=हिंगणा|Katol=काटोल|Narkhed=नरखेड|Savner=सावनेर|Kalmeshwar=कळमेश्वर|Ramtek=रामटेक|Mouda=मौदा|Parseoni=पारशिवनी|Umred=उमरेड|Kuhi=कुही|Bhiwapur=भिवापूर')],
    ['Wardha', 'वर्धा', t('Wardha=वर्धा|Deoli=देवळी|Seloo=सेलू|Arvi=आर्वी|Ashti=आष्टी|Karanja=कारंजा|Hinganghat=हिंगणघाट|Samudrapur=समुद्रपूर')],
    ['Bhandara', 'भंडारा', t('Bhandara=भंडारा|Tumsar=तुमसर|Pauni=पवनी|Mohadi=मोहाडी|Sakoli=साकोली|Lakhani=लाखनी|Lakhandur=लाखांदूर')],
    ['Gondia', 'गोंदिया', t('Gondia=गोंदिया|Tirora=तिरोडा|Goregaon=गोरेगाव|Arjuni Morgaon=अर्जुनी मोरगाव|Amgaon=आमगाव|Salekasa=सालेकसा|Sadak Arjuni=सडक अर्जुनी|Deori=देवरी')],
    ['Chandrapur', 'चंद्रपूर', t('Chandrapur=चंद्रपूर|Saoli=सावली|Mul=मूल|Ballarpur=बल्लारपूर|Pombhurna=पोंभुर्णा|Gondpipri=गोंडपिपरी|Warora=वरोरा|Chimur=चिमूर|Bhadravati=भद्रावती|Bramhapuri=ब्रह्मपुरी|Nagbhid=नागभीड|Sindewahi=सिंदेवाही|Rajura=राजुरा|Korpana=कोरपना|Jiwati=जिवती')],
    ['Gadchiroli', 'गडचिरोली', t('Gadchiroli=गडचिरोली|Dhanora=धानोरा|Chamorshi=चामोर्शी|Mulchera=मुलचेरा|Desaiganj=देसाईगंज|Armori=आरमोरी|Kurkheda=कुरखेडा|Korchi=कोरची|Aheri=अहेरी|Etapalli=एटापल्ली|Bhamragad=भामरागड|Sironcha=सिरोंचा')],
  ]],
];
