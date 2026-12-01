/**
 * One-off copy of every table from the local MySQL database into PostgreSQL (Neon).
 *
 *   ENV_FILE=.env.neon node src/scripts/copyMysqlToPg.js          → dry run (row counts only)
 *   ENV_FILE=.env.neon node src/scripts/copyMysqlToPg.js --go     → copy (target tables must be empty, or pass --replace)
 *
 * MySQL settings come from .env (DB_HOST, DB_USER, …); PostgreSQL from the ENV_FILE's DATABASE_URL_UNPOOLED.
 * The schema must already exist on PostgreSQL (npm run migrate with ENV_FILE=.env.neon). Everything runs in one
 * transaction with foreign keys checked at commit, so a failure leaves PostgreSQL unchanged.
 */
const path = require('path');
const fs = require('fs');
const knex = require('knex');

const GO = process.argv.includes('--go');
const REPLACE = process.argv.includes('--replace');
const SKIP = new Set(['knex_migrations', 'knex_migrations_lock']);

// MySQL connection from .env (read separately so ENV_FILE can point at the Neon file)
const dotenv = require('dotenv');
const my = dotenv.parse(fs.readFileSync(path.join(__dirname, '../../.env')));
process.env.DB_MIGRATE = '1'; // direct (non-pooled) PostgreSQL connection
const pgCfg = require('../../knexfile');
if (pgCfg.client !== 'pg') throw new Error('Run with ENV_FILE pointing at the PostgreSQL env file');

const mysql = knex({
  client: 'mysql2',
  connection: { host: my.DB_HOST || '127.0.0.1', port: Number(my.DB_PORT || 3306), user: my.DB_USER, password: my.DB_PASSWORD || '', database: my.DB_NAME, charset: 'utf8mb4', dateStrings: ['DATE'], timezone: my.DB_TIMEZONE || '+05:30' },
  pool: { min: 0, max: 2 },
});
const pg = knex({ ...pgCfg, pool: { ...pgCfg.pool, max: 2 } });

(async () => {
  const pgTables = (await pg.raw(`select table_name from information_schema.tables where table_schema = current_schema() and table_type = 'BASE TABLE'`)).rows.map((r) => r.table_name).filter((t) => !SKIP.has(t));
  const myTables = new Set((await mysql.raw('select table_name as t from information_schema.tables where table_schema = database()'))[0].map((r) => r.t));
  const cols = {};
  for (const r of (await pg.raw(`select table_name, column_name, data_type from information_schema.columns where table_schema = current_schema()`)).rows) {
    (cols[r.table_name] ||= {})[r.column_name] = r.data_type;
  }

  const plan = [];
  for (const t of pgTables.sort()) {
    if (!myTables.has(t)) {
      plan.push([t, 'missing in MySQL', 0]);
      continue;
    }
    const n = Number((await mysql(t).count('* as n'))[0].n);
    const have = Number((await pg(t).count('* as n'))[0].n);
    plan.push([t, n, have]);
  }
  const nonEmpty = plan.filter((p) => p[2] > 0);
  console.log(`${plan.length} tables, ${plan.reduce((s, p) => s + (Number(p[1]) || 0), 0)} rows to copy`);
  if (nonEmpty.length && !REPLACE) console.log('already has rows:', nonEmpty.map((p) => `${p[0]}=${p[2]}`).join(', '));
  if (!GO) {
    plan.filter((p) => p[1]).forEach((p) => console.log(`  ${p[0].padEnd(34)} ${p[1]}`));
    console.log('DRY RUN — pass --go to copy');
    return;
  }
  if (nonEmpty.length && !REPLACE) throw new Error('PostgreSQL tables are not empty; pass --replace to empty them first');

  // foreign keys checked at the end of the transaction instead of per row
  const fks = (await pg.raw(`select tc.table_name, tc.constraint_name from information_schema.table_constraints tc
    where tc.table_schema = current_schema() and tc.constraint_type = 'FOREIGN KEY'`)).rows;
  for (const f of fks) await pg.raw('ALTER TABLE ?? ALTER CONSTRAINT ?? DEFERRABLE INITIALLY IMMEDIATE', [f.table_name, f.constraint_name]);

  await pg.transaction(async (trx) => {
    await trx.raw('SET CONSTRAINTS ALL DEFERRED');
    if (REPLACE) await trx.raw(`TRUNCATE ${pgTables.map((t) => `"${t}"`).join(', ')} RESTART IDENTITY CASCADE`);
    for (const [t, n] of plan) {
      if (!n || typeof n !== 'number') continue;
      const types = cols[t];
      const rows = await mysql(t).select('*');
      const fixed = rows.map((r) => {
        const o = {};
        for (const [k, v] of Object.entries(r)) {
          if (!(k in types)) continue; // column only in MySQL
          if (v !== null && (types[k] === 'json' || types[k] === 'jsonb')) o[k] = typeof v === 'string' ? v : JSON.stringify(v);
          else o[k] = v;
        }
        return o;
      });
      for (let i = 0; i < fixed.length; i += 300) await trx(t).insert(fixed.slice(i, i + 300));
      // serial id counters continue after the copied ids
      if (types.id && /integer|bigint/.test(types.id)) {
        await trx.raw(`SELECT setval(pg_get_serial_sequence(?, 'id'), GREATEST((SELECT COALESCE(MAX(id), 0) FROM ??), 1), (SELECT COUNT(*) > 0 FROM ??))`, [t, t, t]);
      }
      console.log(`  ${t.padEnd(34)} ${fixed.length}`);
    }
  });
  console.log('COPIED');
})()
  .catch((e) => {
    console.error('ERROR', e.message, e.detail || '');
    process.exitCode = 1;
  })
  .finally(async () => {
    await mysql.destroy();
    await pg.destroy();
  });
