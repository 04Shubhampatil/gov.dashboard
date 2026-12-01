const env = require('./src/config/env');

const common = {
  migrations: { directory: './src/db/migrations', tableName: 'knex_migrations' },
  seeds: { directory: './src/db/seeds' },
};

/* ------------------------------------------------------------------ */
/* PostgreSQL (Neon) — used when DATABASE_URL is set                   */
/* ------------------------------------------------------------------ */
function pgConfig() {
  const types = require('pg').types;
  // Keep the value shapes the code was written for (mysql2): DATE as 'YYYY-MM-DD' strings,
  // COUNT(*) / BIGINT as numbers, DECIMAL / NUMERIC as strings.
  types.setTypeParser(1082, (v) => v); // date
  types.setTypeParser(20, (v) => (v === null ? null : Number(v))); // int8 (count, bigint)
  // Yes/no columns are SMALLINT 0/1 (migration 41), as on MySQL; send JS true/false as 1/0 so the code can keep
  // writing `is_active: true`. (MySQL turns true into 1 on its own.)
  const pgUtils = require('pg/lib/utils');
  if (!pgUtils.prepareValue.boolAsInt) {
    const prepare = pgUtils.prepareValue;
    pgUtils.prepareValue = Object.assign((v) => (typeof v === 'boolean' ? (v ? '1' : '0') : prepare(v)), { boolAsInt: true });
  }
  const migrating = process.argv.some((a) => /knex|migrate/.test(a)) || process.env.DB_MIGRATE === '1';
  return {
    client: 'pg',
    connection: {
      // TLS settings come from `ssl` below (full certificate check), not from ?sslmode= in the URL
      connectionString: (migrating ? env.db.migrationUrl : env.db.url).replace(/([?&])(sslmode|channel_binding)=[^&]*&?/g, '$1').replace(/[?&]$/, ''),
      ssl: { rejectUnauthorized: true },
    },
    pool: {
      min: 0,
      max: env.db.poolMax,
      // India time for NOW(), CURRENT_DATE and date casts (the database default is also set by migration 41)
      afterCreate: (conn, done) => conn.query(`SET TIME ZONE '${env.db.pgTimezone}'`, (err) => done(err, conn)),
    },
    ...common,
  };
}

/* ------------------------------------------------------------------ */
/* MySQL — local development                                           */
/* ------------------------------------------------------------------ */
function mysqlConfig() {
  return {
    client: 'mysql2',
    connection: {
      host: env.db.host,
      port: env.db.port,
      user: env.db.user,
      password: env.db.password,
      database: env.db.database,
      charset: 'utf8mb4',
      dateStrings: ['DATE'],
      // Must match the session time zone set below, so TIMESTAMP values convert to correct instants.
      timezone: env.db.timezone,
    },
    pool: {
      min: 0,
      max: env.db.poolMax,
      // Pin every connection's time zone. Without this MySQL uses the server's zone, which can
      // differ from what the driver assumes and shifts every timestamp. India time by default so
      // "today" / "this week" boundaries in reports match the users' calendar.
      afterCreate: (conn, done) => {
        conn.query(`SET time_zone = '${env.db.timezone}'`, (err) => done(err, conn));
      },
    },
    ...common,
  };
}

module.exports = env.db.client === 'pg' ? pgConfig() : mysqlConfig();
