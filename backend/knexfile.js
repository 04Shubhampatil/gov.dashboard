const env = require('./src/config/env');

module.exports = {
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
  migrations: { directory: './src/db/migrations', tableName: 'knex_migrations' },
  seeds: { directory: './src/db/seeds' },
};
