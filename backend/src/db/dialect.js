/**
 * SQL that differs between MySQL (local development) and PostgreSQL (Neon, production).
 * Everything here takes the knex instance (or a transaction) so it follows the connection in use.
 */
const isPg = (k) => (k.client?.config?.client || k.client?.dialect || '') === 'pg' || k.client?.dialect === 'postgresql';

/** Default for updated_at. MySQL updates it itself; on PostgreSQL a trigger does (migration 41). */
const updatedAtDefault = (knex) => (isPg(knex) ? knex.fn.now() : knex.raw('CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP'));

/**
 * Inserts one row and returns its id (MySQL gives [id]; PostgreSQL needs RETURNING).
 *   const id = await insertId(trx('users').insert(row));
 */
const pgQb = (qb) => qb.client?.config?.client === 'pg';
async function insertId(qb, column = 'id') {
  const r = await (pgQb(qb) ? qb.returning(column) : qb);
  const v = Array.isArray(r) ? r[0] : r;
  return v && typeof v === 'object' ? v[column] : v;
}

/** Inserts several rows and returns their ids in order (PostgreSQL) / the first id (MySQL, as before). */
async function insertIds(qb, column = 'id') {
  const r = await (pgQb(qb) ? qb.returning(column) : qb);
  return (Array.isArray(r) ? r : [r]).map((v) => (v && typeof v === 'object' ? v[column] : v));
}

/** Case-insensitive LIKE operator ('like' in MySQL is already case-insensitive). */
const likeOp = (k) => (isPg(k) ? 'ilike' : 'like');

/** Sort key that orders "2", "10", "10A" numerically; text that has no digits sorts as 0. */
const numSql = (k, col) => (isPg(k) ? `COALESCE(NULLIF(regexp_replace(${col}::text, '[^0-9]', '', 'g'), '')::numeric, 0)` : `CAST(${col} AS UNSIGNED)`);

/** Any value as text (MySQL CHAR, PostgreSQL TEXT — PostgreSQL's CHAR is a single character). */
const textSql = (k, expr) => (isPg(k) ? `CAST(${expr} AS TEXT)` : `CAST(${expr} AS CHAR)`);

/** "now minus N days" with N bound as `?`. */
const daysAgoSql = (k) => (isPg(k) ? `NOW() - (? * INTERVAL '1 day')` : 'NOW() - INTERVAL ? DAY');

/** Count of rows where a condition holds (MySQL can sum booleans, PostgreSQL cannot). */
const countIf = (cond) => `SUM(CASE WHEN ${cond} THEN 1 ELSE 0 END)`;

/** Date as text in the given MySQL DATE_FORMAT pattern (only the parts used here: %Y %m %d %H %i). */
function dateFormatSql(k, expr, mysqlFmt) {
  if (!isPg(k)) return `DATE_FORMAT(${expr}, '${mysqlFmt}')`;
  const pg = mysqlFmt.replace(/%Y/g, 'YYYY').replace(/%m/g, 'MM').replace(/%d/g, 'DD').replace(/%H/g, 'HH24').replace(/%i/g, 'MI');
  return `to_char(${expr}, '${pg}')`;
}

/**
 * Lock for "highest number + 1" numbering inside a transaction. MySQL: the query keeps FOR UPDATE (`.modify(forUpdateMysql)`).
 * PostgreSQL does not allow FOR UPDATE with MAX(), so a transaction-scoped advisory lock on `key` (e.g. 'n18:3') is taken first.
 */
async function serialLock(trx, key) {
  if (isPg(trx)) await trx.raw('select pg_advisory_xact_lock(hashtext(?))', [key]);
}
const forUpdateMysql = (q) => {
  if (!isPg(q)) q.forUpdate();
};

/** Database error → same meaning on both databases. */
const isUniqueViolation = (e) => e?.code === 'ER_DUP_ENTRY' || e?.code === '23505';
const isFkViolation = (e) => ['ER_ROW_IS_REFERENCED_2', 'ER_ROW_IS_REFERENCED', 'ER_NO_REFERENCED_ROW_2', '23503'].includes(e?.code);

module.exports = { serialLock, forUpdateMysql, isPg, updatedAtDefault, insertId, insertIds, likeOp, numSql, textSql, daysAgoSql, countIf, dateFormatSql, isUniqueViolation, isFkViolation };
