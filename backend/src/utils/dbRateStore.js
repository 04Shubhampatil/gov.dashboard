const db = require('../config/db');
const { isPg } = require('../db/dialect');

/**
 * express-rate-limit store kept in the database (table rate_limits), so the limits hold across all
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

  /** Adds `n` hits and returns the total of all server instances. */
  async add(key, n) {
    const k = `${this.prefix}:${key}`.slice(0, 190);
    const { rows } = await db.raw(
      `INSERT INTO rate_limits (key, hits, reset_at) VALUES (?, ?, NOW() + (? * INTERVAL '1 millisecond'))
       ON CONFLICT (key) DO UPDATE SET
         hits = CASE WHEN rate_limits.reset_at <= NOW() THEN EXCLUDED.hits ELSE rate_limits.hits + EXCLUDED.hits END,
         reset_at = CASE WHEN rate_limits.reset_at <= NOW() THEN EXCLUDED.reset_at ELSE rate_limits.reset_at END
       RETURNING hits, reset_at`,
      [k, n, this.windowMs],
    );
    // now and then drop expired rows
    if (Math.random() < 0.01) db('rate_limits').where('reset_at', '<', db.fn.now()).del().catch(() => {});
    return { totalHits: Number(rows[0].hits), resetTime: new Date(rows[0].reset_at) };
  }

  increment(key) {
    return this.add(key, 1);
  }

  async decrement(key) {
    await db('rate_limits').where('key', `${this.prefix}:${key}`.slice(0, 190)).where('hits', '>', 0).decrement('hits', 1);
  }

  async resetKey(key) {
    await db('rate_limits').where('key', `${this.prefix}:${key}`.slice(0, 190)).del();
  }
}

/**
 * For limits that run on every request: each instance counts in memory and writes to the shared table only on the
 * first hit and then once per `step` hits, so the total may lag by up to `step` hits per instance. If the database
 * cannot be reached the instance goes on with its own count.
 */
class BatchedDbRateStore extends DbRateStore {
  constructor(prefix, step) {
    super(prefix);
    this.step = step;
    this.seen = new Map(); // key -> { total, unsent, first, resetTime }
  }

  async increment(key) {
    const now = Date.now();
    let e = this.seen.get(key);
    if (!e || e.resetTime.getTime() <= now) {
      if (this.seen.size > 5000) this.seen.clear();
      e = { total: 0, unsent: 0, first: true, resetTime: new Date(now + this.windowMs) };
      this.seen.set(key, e);
    }
    e.total += 1;
    e.unsent += 1;
    if (e.first || e.unsent >= this.step) {
      const n = e.unsent;
      e.first = false;
      e.unsent = 0;
      try {
        const all = await this.add(key, n);
        e.total = all.totalHits + e.unsent;
        e.resetTime = all.resetTime;
      } catch (err) {
        e.unsent += n;
        console.error(`rate limit counter not saved: ${err.message}`);
      }
    }
    return { totalHits: e.total, resetTime: e.resetTime };
  }
}

/** The same on PostgreSQL for limits that run on every request (see BatchedDbRateStore). */
const batchedDbRateStore = (prefix, step = 20) => (isPg(db) ? new BatchedDbRateStore(prefix, step) : undefined);

/** A database store on PostgreSQL, otherwise undefined (express-rate-limit then uses its memory store). */
const dbRateStore = (prefix) => (isPg(db) ? new DbRateStore(prefix) : undefined);

module.exports = { dbRateStore, batchedDbRateStore };
