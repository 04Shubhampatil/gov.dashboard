/** Fixed choices of the पाणीपट्टी and रेडिरेकनर rates, same values as backend egram/constants.js. */
export const LAND_TYPES = [
  { value: 'land', label: 'जमिनीचे वार्षिक मूल्य दर' },
  { value: 'building', label: 'इमारतीचे वार्षिक मूल्य दर' },
  { value: 'office', label: 'ऑफिस वार्षिक मूल्य दर' },
  { value: 'shop', label: 'दुकान वार्षिक मूल्य दर' },
  { value: 'industrial', label: 'औद्योगिक वार्षिक मूल्य दर' },
];
export const WATER_TYPES = [
  { value: 'general', label: 'सामान्य पाणीपट्टी' },
  { value: 'none', label: 'वापर नाही' },
  { value: 'special_domestic', label: 'विशेष पाणीपट्टी (घरगुती)' },
  { value: 'special_commercial', label: 'विशेष पाणीपट्टी (बिगर घरगुती)' },
];
export const NAL_SIZES = [
  { value: 'half', label: '१/२ इंच' },
  { value: 'three_quarter', label: '३/४ इंच' },
  { value: 'one', label: '१ इंच' },
];
