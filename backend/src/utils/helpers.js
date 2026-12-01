const bool = (v) => v === 1 || v === true || v === '1';
const num = (v) => (v === null || v === undefined ? null : Number(v));
const isoOrNull = (v) => (v ? new Date(v).toISOString() : null);

/** Strip undefined keys so partial updates don't overwrite columns with NULL. */
const compact = (obj) => Object.fromEntries(Object.entries(obj).filter(([, v]) => v !== undefined));

module.exports = { bool, num, isoOrNull, compact };
