const db = require('../config/db');
const { isPg } = require('../db/dialect');

/**
 * express-rate-limit store kept in the database (table rate_limits), so login / OTP limits hold across all
 * server instances (Vercel runs several, each with its own memory). PostgreSQL only; with MySQL the limiter
 * keeps its default in-memory store, as before.
 *   rateLimit({ ..., store: dbRateStore('otp') })
 */
class DbRateStore {
  constructor(prefix) {
    this.prefix = prefix;
    this.localKeys = false;
  }

  init(options) {
    this.windowMs = options.windowMs;
  }

  async increment(key) {
    const k = `${this.prefix}:${key}`.slice(0, 190);
    const { rows } = await db.raw(
      `INSERT INTO rate_limits (key, hits, reset_at) VALUES (?, 1, NOW() + (? * INTERVAL '1 millisecond'))
       ON CONFLICT (key) DO UPDATE SET
         hits = CASE WHEN rate_limits.reset_at <= NOW() THEN 1 ELSE rate_limits.hits + 1 END,
         reset_at = CASE WHEN rate_limits.reset_at <= NOW() THEN EXCLUDED.reset_at ELSE rate_limits.reset_at END
       RETURNING hits, reset_at`,
      [k, this.windowMs],
    );
    // now and then drop expired rows
    if (Math.random() < 0.01) db('rate_limits').where('reset_at', '<', db.fn.now()).del().catch(() => {});
    return { totalHits: Number(rows[0].hits), resetTime: new Date(rows[0].reset_at) };
  }

  async decrement(key) {
    await db('rate_limits').where('key', `${this.prefix}:${key}`.slice(0, 190)).where('hits', '>', 0).decrement('hits', 1);
  }

  async resetKey(key) {
    await db('rate_limits').where('key', `${this.prefix}:${key}`.slice(0, 190)).del();
  }
}

/** A database store on PostgreSQL, otherwise undefined (express-rate-limit then uses its memory store). */
const dbRateStore = (prefix) => (isPg(db) ? new DbRateStore(prefix) : undefined);

module.exports = { dbRateStore };
