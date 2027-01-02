const db = require('../config/db');

const HOUR = 3600e3;
const DAY = 24 * HOUR;
let last = 0;

/**
 * Deletes rows nothing reads any more: expired login tokens, old OTP codes and old error reports.
 * Called on login and on an OTP request, and does its work at most once an hour per server instance. Never fails the caller.
 */
async function sweepExpired(now = Date.now()) {
  if (now - last < HOUR) return;
  last = now;
  const olderThan = (table, column, age) =>
    db(table).where(column, '<', new Date(now - age)).del().catch((e) => console.error(`cleanup of ${table} failed: ${e.message}`));
  // a token must stay until it expires: a replaced one is still needed to notice that it was stolen
  await olderThan('refresh_tokens', 'expires_at', 0);
  await olderThan('otp_codes', 'expires_at', DAY);
  await olderThan('error_logs', 'created_at', 90 * DAY);
}

module.exports = { sweepExpired };
