// Mirrors the legacy `validate_form()` regex map (docs/PARITY.md §7).
export const RULES = {
  name: /^[a-zA-Z\s]+$/,
  marathiAlpha: /^[a-zA-Zऀ-ॿ\s\-,()/]+$/,
  marathiAlphaNumberic: /^[a-zA-Z0-9ऀ-ॿ\s\-,()/.]+$/,
  marathiAlphanumbericwithdash: /^[a-zA-Z0-9ऀ-ॿ\s\-,()/.&]+$/,
  marathiTextWithBrackets: /^[a-zA-Z0-9ऀ-ॿ\s\-,()[\]{}/.&]+$/,
  marathiname: /^[a-zA-Zऀ-ॿ\s.]+$/,
  numberCharacter: /^[a-zA-Z0-9_.-]+$/,
  pincode: /^\d{6}$/,
  text: /^[a-zA-Z0-9\-\s,.'()&/]+$/,
  date: /^[0-9]{4}-(0[1-9]|1[0-2])-(0[1-9]|[1-2][0-9]|3[0-1])$/,
  username: /^[a-zA-Z0-9_.@-]{3,100}$/,
  number: /^[0-9]+$/,
  decimal: /^\d+(\.\d{1,2})?$/,
  decimal4: /^\d+(\.\d{1,4})?$/,
  password: /^(?=.*[A-Za-z])(?=.*\d).{8,}$/,
  mobileNumber: /^[6-9]\d{9}$/,
  aadhaar: /^[0-9]{12}$/,
  pan: /^[A-Z]{5}[0-9]{4}[A-Z]$/,
  cscid: /^[0-9]{12}$/,
  ifsc: /^[A-Z]{4}0[A-Z0-9]{6}$/,
  email: /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/,
  slug: /^[a-z0-9-]+$/,
};

export const MSG = {
  required: '*हे क्षेत्र आवश्यक आहे',
  invalid: '*कृपया योग्य माहिती भरा',
  exists: '*माहिती अगोदर अस्तित्वात आहे',
  emailTaken: '*Email Already register — हा ई-मेल आधीच नोंदणीकृत आहे',
  mobileTaken: '*Mobile Already register — हा मोबाईल क्रमांक आधीच नोंदणीकृत आहे',
  mobile: '*६-९ ने सुरू होणारा १० अंकी मोबाईल क्रमांक भरा',
};

/**
 * Validates `values` against a schema `{ field: { required, rule, message, custom } }`.
 * Returns `{ field: message }` for every failing field.
 */
export function validate(values, schema) {
  const errors = {};
  Object.entries(schema).forEach(([field, cfg]) => {
    if (!cfg) return;
    const raw = values[field];
    const empty =
      raw === undefined || raw === null || (typeof raw === 'string' && raw.trim() === '') || (Array.isArray(raw) && raw.length === 0);
    if (empty) {
      if (cfg.required) errors[field] = cfg.requiredMessage || MSG.required;
      return;
    }
    if (cfg.rule) {
      const re = typeof cfg.rule === 'string' ? RULES[cfg.rule] : cfg.rule;
      if (re && !re.test(String(raw).trim())) errors[field] = cfg.message || MSG.invalid;
    }
    if (!errors[field] && cfg.custom) {
      const msg = cfg.custom(raw, values);
      if (msg) errors[field] = msg;
    }
  });
  return errors;
}

/** Maps API 422/409 `details` ([{ field, message }]) into a field → message object. */
export function detailsToErrors(details = []) {
  const out = {};
  details.forEach((d) => {
    if (d?.field) out[d.field] = '*' + (d.message || MSG.invalid);
  });
  return out;
}
