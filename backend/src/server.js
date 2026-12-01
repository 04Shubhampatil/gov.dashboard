const env = require('./config/env');
const app = require('./app');
const db = require('./config/db');

async function start() {
  try {
    await db.raw('select 1');
  } catch (err) {
    console.error(`Cannot connect to MySQL at ${env.db.host}:${env.db.port}/${env.db.database}: ${err.message}`);
    process.exit(1);
  }

  const server = app.listen(env.port, () => {
    console.log(`API listening on http://localhost:${env.port}${env.apiPrefix} (${env.nodeEnv})`);
  });

  const shutdown = (signal) => {
    console.log(`${signal} received, shutting down`);
    server.close(async () => {
      await db.destroy();
      process.exit(0);
    });
    setTimeout(() => process.exit(1), 10_000).unref();
  };
  process.on('SIGINT', () => shutdown('SIGINT'));
  process.on('SIGTERM', () => shutdown('SIGTERM'));
}

start();
