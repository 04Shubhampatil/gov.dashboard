// Sidebar titles + local fallback for the master catalogue (GET /masters is the source of truth).
// light-water-tax is a rate master with its own page (/masters/light-water-tax), not a generic master.
export const MASTER_TITLES = {
  'milkat-type': 'मिळकत प्रकार',
  'malmatta-wapar': 'मालमत्ता वापर',
  'kar-exempted-building': 'करातून सुट/करपात्र असणाऱ्या जमिनी व इमारती',
  'readyreckoner-part-type': 'रेडीरेकनर प्रमाणे भाग/उपविभाग',
  'light-water-tax': 'आरोग्य व दिवाबत्ती कर',
  'fund-name': 'फंडाचे नाव',
  'tax-type': 'कर प्रकार',
  'khate-type': 'खाते प्रकार',
  'mukhya-lekhashirsh': 'मुख्य लेखाशीर्ष',
  'up-lekhashirsh': 'उप लेखाशीर्ष',
};

export const MASTER_KEYS = Object.keys(MASTER_TITLES);
