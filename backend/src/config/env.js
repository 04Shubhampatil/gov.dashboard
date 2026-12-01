const path = require('path');
require('dotenv').config({ path: path.join(__dirname, '../../.env'), quiet: true });

function required(name) {
  const v = process.env[name];
  if (v === undefined || v === '') throw new Error(`Missing required env var ${name}`);
  return v;
}

const env = {
  nodeEnv: process.env.NODE_ENV || 'development',
  isProd: process.env.NODE_ENV === 'production',
  port: Number(process.env.PORT || 5000),
  apiPrefix: process.env.API_PREFIX || '/api/v1',
  db: {
    host: process.env.DB_HOST || '127.0.0.1',
    port: Number(process.env.DB_PORT || 3306),
    user: required('DB_USER'),
    password: process.env.DB_PASSWORD || '',
    database: required('DB_NAME'),
    poolMax: Number(process.env.DB_POOL_MAX || 10),
    // UTC offset used for the DB session and for day/week boundaries in reports.
    timezone: /^[+-]\d{2}:\d{2}$/.test(process.env.DB_TIMEZONE || '') ? process.env.DB_TIMEZONE : '+05:30',
  },
  jwt: {
    accessSecret: required('JWT_ACCESS_SECRET'),
    accessExpiresIn: process.env.JWT_ACCESS_EXPIRES_IN || '15m',
    refreshTtlDays: Number(process.env.REFRESH_TOKEN_TTL_DAYS || 30),
  },
  corsOrigins: (process.env.CORS_ORIGINS || '').split(',').map((s) => s.trim()).filter(Boolean),
  seedAdminPassword: process.env.SEED_ADMIN_PASSWORD || 'Admin@123',
  // dev-only test logins, one per role (seeds/05_test_users.js); never created in production
  seedTestPassword: process.env.SEED_TEST_PASSWORD || '',
  seedAdminEmail: (process.env.SEED_ADMIN_EMAIL || 'superadmin@example.com').toLowerCase(),
};

if (env.isProd && env.jwt.accessSecret.length < 32) {
  throw new Error('JWT_ACCESS_SECRET must be at least 32 characters in production');
}

module.exports = env;
