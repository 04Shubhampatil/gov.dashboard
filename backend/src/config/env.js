const path = require('path');
// ENV_FILE picks another env file for local runs (e.g. ENV_FILE=.env.neon); on Vercel the variables come from the project settings.
require('dotenv').config({ path: path.join(__dirname, '../..', process.env.ENV_FILE || '.env'), quiet: true });

function required(name) {
  const v = process.env[name];
  if (v === undefined || v === '') throw new Error(`Missing required env var ${name}`);
  return v;
}

// PostgreSQL (Neon) when DATABASE_URL is set, otherwise the local MySQL settings.
const databaseUrl = process.env.DATABASE_URL || process.env.POSTGRES_URL || '';
const isPg = Boolean(databaseUrl);

const env = {
  nodeEnv: process.env.NODE_ENV || 'development',
  isProd: process.env.NODE_ENV === 'production',
  port: Number(process.env.PORT || 5000),
  apiPrefix: process.env.API_PREFIX || '/api/v1',
  db: {
    client: isPg ? 'pg' : 'mysql2',
    url: databaseUrl,
    // migrations need a direct (non-pooled) connection; the app uses the pooled one
    migrationUrl: process.env.DATABASE_URL_UNPOOLED || process.env.POSTGRES_URL_NON_POOLING || databaseUrl,
    host: process.env.DB_HOST || '127.0.0.1',
    port: Number(process.env.DB_PORT || 3306),
    user: isPg ? process.env.DB_USER || '' : required('DB_USER'),
    password: process.env.DB_PASSWORD || '',
    database: isPg ? process.env.DB_NAME || '' : required('DB_NAME'),
    poolMax: Number(process.env.DB_POOL_MAX || (process.env.VERCEL ? 3 : 10)),
    // UTC offset used for the DB session and for day/week boundaries in reports.
    timezone: /^[+-]\d{2}:\d{2}$/.test(process.env.DB_TIMEZONE || '') ? process.env.DB_TIMEZONE : '+05:30',
    // IANA zone for PostgreSQL (it reads "+05:30" with the opposite sign, so a zone name is used instead)
    pgTimezone: process.env.DB_TIMEZONE_NAME || 'Asia/Kolkata',
  },
  jwt: {
    accessSecret: required('JWT_ACCESS_SECRET'),
    accessExpiresIn: process.env.JWT_ACCESS_EXPIRES_IN || '15m',
    refreshTtlDays: Number(process.env.REFRESH_TOKEN_TTL_DAYS || 30),
  },
  // plus the site's own Vercel addresses (production and preview), when running on Vercel
  corsOrigins: [process.env.CORS_ORIGINS || '', process.env.VERCEL_URL ? `https://${process.env.VERCEL_URL}` : '', process.env.VERCEL_PROJECT_PRODUCTION_URL ? `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}` : '']
    .join(',')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean),
  seedAdminPassword: process.env.SEED_ADMIN_PASSWORD || 'Admin@123',
  // dev-only test logins, one per role (seeds/05_test_users.js); never created in production
  seedTestPassword: process.env.SEED_TEST_PASSWORD || '',
  seedAdminEmail: (process.env.SEED_ADMIN_EMAIL || 'superadmin@example.com').toLowerCase(),
};

if (env.isProd && env.jwt.accessSecret.length < 32) {
  throw new Error('JWT_ACCESS_SECRET must be at least 32 characters in production');
}

module.exports = env;
