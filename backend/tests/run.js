/**
 * npm test: runs the smoke tests on a database of their own, so the working database is never touched.
 * Makes <DB_NAME>_test (MySQL only), migrates and seeds it, starts the API on a free port, runs the tests and drops it.
 */
const { spawn } = require('node:child_process');
const net = require('node:net');
const os = require('node:os');
const fs = require('node:fs');
const path = require('node:path');

// the passwords here are for the throw-away database only
Object.assign(process.env, { SEED_ADMIN_PASSWORD: 'Smoke@Test1', SEED_ADMIN_EMAIL: 'superadmin@example.com', NODE_ENV: 'test' });
const env = require('../src/config/env');

const ROOT = path.join(__dirname, '..');
const NAME = `${env.db.database}_test`;

const freePort = () =>
  new Promise((resolve, reject) => {
    const s = net.createServer();
    s.on('error', reject);
    s.listen(0, () => {
      const { port } = s.address();
      s.close(() => resolve(port));
    });
  });
const run = (args, vars) =>
  new Promise((resolve) => {
    spawn(process.execPath, args, { cwd: ROOT, env: vars, stdio: 'inherit' }).on('exit', (code) => resolve(code ?? 1));
  });

async function main() {
  if (env.db.client !== 'mysql2') throw new Error('The tests run on local MySQL only; unset DATABASE_URL / ENV_FILE.');
  const { host, port: dbPort, user, password } = env.db;
  const server = require('knex')({ client: 'mysql2', connection: { host, port: dbPort, user, password } });
  const uploads = fs.mkdtempSync(path.join(os.tmpdir(), 'gd-test-'));
  const port = await freePort();
  const vars = { ...process.env, DB_NAME: NAME, PORT: String(port), UPLOAD_DIR: uploads, API_URL: `http://localhost:${port}/api/v1` };
  let api;
  try {
    await server.raw('DROP DATABASE IF EXISTS ??', [NAME]);
    await server.raw('CREATE DATABASE ?? CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci', [NAME]);
    const knexCli = require.resolve('knex/bin/cli.js');
    for (const step of ['migrate:latest', 'seed:run']) {
      if (await run([knexCli, '--knexfile', 'knexfile.js', step], vars)) throw new Error(`${step} failed`);
    }
    api = spawn(process.execPath, ['src/server.js'], { cwd: ROOT, env: vars, stdio: ['ignore', 'ignore', 'inherit'] });
    for (let i = 0; ; i += 1) {
      if (await fetch(`${vars.API_URL}/health`).then((r) => r.ok, () => false)) break;
      if (i > 60 || api.exitCode !== null) throw new Error('The test API did not start');
      await new Promise((r) => { setTimeout(r, 500); });
    }
    return await run(['--test', 'tests/smoke.test.js'], vars);
  } finally {
    if (api && api.exitCode === null) {
      const gone = new Promise((r) => { api.on('exit', r); });
      api.kill();
      await gone;
    }
    await server.raw('DROP DATABASE IF EXISTS ??', [NAME]);
    await server.destroy();
    fs.rmSync(uploads, { recursive: true, force: true });
  }
}

main().then(
  (code) => { process.exitCode = code; },
  (err) => { console.error(err.message); process.exitCode = 1; },
);
