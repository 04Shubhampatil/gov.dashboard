const { z } = require('zod');
const ApiError = require('../../utils/ApiError');

/** Today in India, whatever the server's own time zone is (Vercel runs in UTC). */
const todayIst = () => new Date(Date.now() + 330 * 60 * 1000).toISOString().slice(0, 10);

/** False for dates that do not exist, e.g. 2027-02-31. */
function isRealDate(v) {
  const d = new Date(`${v}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === v;
}

/** Optional form date; '' and null become null. */
const optRealDate = z
  .preprocess((v) => (v === '' || v === null ? undefined : v), z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'दिनांक योग्य नाही').refine(isRealDate, 'दिनांक योग्य नाही').optional())
  .transform((v) => v ?? null);

/** A receipt / voucher date must exist, fall in its financial year and not be in the future; otherwise 422 on `field`. */
async function checkFyDate(trx, financialYearId, date, field, label) {
  const bad = (message) => ApiError.validation([{ field, message }]);
  if (!isRealDate(date)) throw bad(`${label} योग्य नाही`);
  if (date > todayIst()) throw bad(`${label} आजच्या पुढचा नसावा`);
  const fy = await trx('financial_years').where('id', financialYearId).first('start_date', 'end_date', 'label');
  if (fy && (date < String(fy.start_date).slice(0, 10) || date > String(fy.end_date).slice(0, 10))) throw bad(`${label} आर्थिक वर्ष ${fy.label} मधील हवा`);
}

module.exports = { checkFyDate, optRealDate };
