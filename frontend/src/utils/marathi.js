const DIGITS = ['०', '१', '२', '३', '४', '५', '६', '७', '८', '९'];

/** Converts ASCII digits in any value to Devanagari (Marathi) digits. */
export function toMarathiDigits(value) {
  if (value === null || value === undefined) return '';
  return String(value).replace(/[0-9]/g, (d) => DIGITS[Number(d)]);
}

/** Converts Devanagari digits back to ASCII (useful for numeric inputs). */
export function fromMarathiDigits(value) {
  if (value === null || value === undefined) return '';
  return String(value).replace(/[०-९]/g, (d) => String(DIGITS.indexOf(d)));
}
