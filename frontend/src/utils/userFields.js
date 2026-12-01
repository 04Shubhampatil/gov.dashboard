// Shared user-form helpers (docs/PARITY.md §4, §5, §9).

/** Roles whose holders are elected: forced Single GP, no operator/CSC/bank block. */
export const ELECTED_SLUGS = ['sarpanch', 'deputy-sarpanch', 'member'];
export const isElectedSlug = (slug) => ELECTED_SLUGS.includes(slug);

export const GENDERS = [
  { value: 'male', label: 'पुरुष (Male)' },
  { value: 'female', label: 'स्त्री (Female)' },
];
export const MARITAL = [
  { value: 'married', label: 'विवाहित (Married)' },
  { value: 'unmarried', label: 'अविवाहित (Unmarried)' },
];
export const BLOOD_GROUPS = ['A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-'].map((b) => ({ value: b, label: b }));
export const CSC_STATUS = [
  { value: 'true', label: 'सक्रिय (Active)' },
  { value: 'false', label: 'निष्क्रिय (Inactive)' },
];

const len = (v) => (v ? String(v).length : '');
const mid = (v, from, to) => (v ? String(v).slice(from, to) : '');

/**
 * Derived read-only values computed exactly like the legacy form:
 * PAN mid = chars 6–9, PAN last = char 10, CSC mid = chars 5–8, IFSC left = chars 1–4,
 * IFSC mid = chars 5–11 (legacy did not document it; server `derived` wins when present).
 */
export function computeDerived({ pan, aadhaar, cscId, ifsc } = {}) {
  return {
    panLength: len(pan),
    panMid: mid(pan, 5, 9),
    panLast: mid(pan, 9, 10),
    aadhaarLength: len(aadhaar),
    cscLength: len(cscId),
    cscMid: mid(cscId, 4, 8),
    ifscLength: len(ifsc),
    ifscLeft: mid(ifsc, 0, 4),
    ifscMid: mid(ifsc, 4, 11),
  };
}

export const OPERATOR_FIELDS = ['lgdId', 'percentage', 'uniqueNo', 'cscId', 'cscCreatedOn', 'cscActive', 'csc2Id', 'len1', 'len2', 'bankName', 'bankBranch', 'bankAccountNo', 'ifsc'];

const INPUT_KEYS = [
  'roleId', 'gpStatus', 'grampanchayatIds', 'email', 'mobile', 'fullName', 'firstName', 'middleName', 'mothersName', 'gender',
  'maritalStatus', 'dob', 'bloodGroup', 'permanentAddress', 'currentAddress', 'whatsapp', 'pan', 'aadhaar', ...OPERATOR_FIELDS,
  'pincode', 'state', 'districtName', 'taluka', 'officeName', 'address',
];

/** Turns a `User` from the API back into a complete `UserInput` (so partial forms never wipe other fields on PUT). */
export function userToInput(u) {
  const out = {};
  INPUT_KEYS.forEach((k) => {
    if (u[k] !== undefined) out[k] = u[k];
  });
  out.roleId = u.roleId ?? u.role?.id;
  out.grampanchayatIds = (u.grampanchayats || []).map((g) => g.id);
  out.gpStatus = u.gpStatus || (out.grampanchayatIds.length > 1 ? 'cluster' : 'single');
  if (out.dob) out.dob = String(out.dob).slice(0, 10);
  if (out.cscCreatedOn) out.cscCreatedOn = String(out.cscCreatedOn).slice(0, 10);
  return out;
}

export const gpLabel = (g) => {
  const where = [g.blockNameMr, g.districtNameMr].filter(Boolean).join(', ');
  return `${g.nameMr || g.nameEn}${where ? ` (${where})` : ''}`;
};

export const initials = (n = '') =>
  n
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((w) => w[0])
    .join('')
    .toUpperCase() || 'U';

/** Converts '' → null and trims strings, for request bodies. */
export const nz = (v) => {
  if (v === undefined || v === null) return null;
  if (typeof v === 'string') return v.trim() === '' ? null : v.trim();
  return v;
};
