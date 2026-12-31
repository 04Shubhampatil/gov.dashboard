const db = require('../../config/db');
const ApiError = require('../../utils/ApiError');

/**
 * नमुना ८ records made in the mobile app: saved inactive, listed on the website as "मंजुरी बाकी", and used
 * (dropdowns, tax, reports, मागणी) only after someone activates them on the website. Website records are active at once.
 */

/** नमुना ८ lists that follow this rule: key = path under /n8/. */
const ENTRIES = [
  { key: 'periods', table: 'gp_periods', label: 'कालावधी माहिती' },
  { key: 'wards', table: 'gp_wards', label: 'वार्ड माहिती' },
  { key: 'roads', table: 'gp_roads', label: 'रस्ते माहिती' },
  { key: 'persons', table: 'gp_persons', label: 'नवीन नाव नोंदणी' },
  { key: 'tax-rates', table: 'gp_tax_rates', label: 'मिळकत कर दर' },
  { key: 'light-health-rates', table: 'gp_light_health_rates', label: 'आरोग्य व दिवाबत्ती कर' },
  { key: 'water-rates', table: 'gp_water_rates', label: 'पाणीपट्टी दर' },
  { key: 'rr-rates', table: 'gp_rr_rates', label: 'रेडिरेकनर दर' },
  { key: 'properties', table: 'properties', label: 'मालमत्ता नोंदणी' },
];
const TABLES = new Set(ENTRIES.map((e) => e.table));

/** The app sends `X-Client: app`; app builds from before that header are recognised by the phone's network library. */
const isApp = (req) => req.get('x-client') === 'app' || /\b(okhttp|CFNetwork|Expo)\b/i.test(req.get('user-agent') || '');

/** Extra columns for a new record. */
const createdCols = (req) => (isApp(req) ? { created_via: 'app', is_active: false } : {});

/** Extra columns when the status changes; only the website may change it. */
function statusCols(req) {
  if (isApp(req)) throw ApiError.forbidden('नोंद सक्रिय / निष्क्रिय फक्त वेबसाइटवरून करता येते');
  return { approved_at: new Date() };
}

const isPending = (r) => r.created_via === 'app' && !r.is_active && !r.approved_at;
const wherePending = (qb, alias = 'x') => qb.where(`${alias}.created_via`, 'app').where(`${alias}.is_active`, 0).whereNull(`${alias}.approved_at`);

const whereNotPending = (qb, alias = 'x') => qb.where((q) => q.where(`${alias}.created_via`, 'web').orWhere(`${alias}.is_active`, 1).orWhereNotNull(`${alias}.approved_at`));

const countPending = async (table, gpId) => Number((await wherePending(db(`${table} as x`).where('x.grampanchayat_id', gpId).whereNull('x.deleted_at')).count({ c: '*' }).first()).c);

/** [{ key, label, count }] for the dashboard; only lists that have something waiting. */
async function pendingSummary(gpId) {
  const counts = await Promise.all(ENTRIES.map((e) => countPending(e.table, gpId)));
  return ENTRIES.map((e, i) => ({ key: e.key, label: e.label, count: counts[i] })).filter((e) => e.count > 0);
}

module.exports = { TABLES, isApp, createdCols, statusCols, isPending, wherePending, whereNotPending, countPending, pendingSummary };
