const crypto = require('crypto');
const db = require('../config/db');

const WAIT_MS = 2000;

/** Gives every request a short number: sent back as X-Request-Id, written in the access log and in the error report. */
function requestId(req, res, next) {
  req.id = crypto.randomBytes(5).toString('hex');
  res.set('X-Request-Id', req.id);
  next();
}

/** The path without its query string (searches can hold names or mobile numbers). */
const pathOf = (url) => String(url || '').split(/[?#]/)[0];

/** Database errors repeat the whole query with the values people typed; only the database's own message is kept. */
function messageOf(err) {
  const text = String(err?.sqlMessage || err?.message || err || 'Unknown error');
  return err?.code && !err.sqlMessage ? text.split(' - ').pop() : text;
}

/** The lines that say where it happened, without the message line. */
const framesOf = (stack) =>
  String(stack || '')
    .split('\n')
    .filter((l) => /^\s*at |@.+:\d+/.test(l))
    .slice(0, 15)
    .join('\n');

/** Saves one error report. Waits at most two seconds and never throws: reporting must not make things worse. */
async function recordError({ source, requestId: rid, method, path, message, stack, userId }) {
  const save = db('error_logs')
    .insert({
      request_id: rid || null,
      source,
      method: method || null,
      path: path ? pathOf(path).slice(0, 255) : null,
      message: String(message || 'Unknown error').slice(0, 500),
      stack: framesOf(stack).slice(0, 4000) || null,
      user_id: userId || null,
    })
    .catch((e) => console.error(`error report not saved: ${messageOf(e)}`));
  let timer;
  await Promise.race([save, new Promise((done) => { timer = setTimeout(done, WAIT_MS); })]);
  clearTimeout(timer);
}

/** Errors outside any request. A forgotten promise is reported and the server goes on; anything else still stops it. */
function watchProcess() {
  process.on('unhandledRejection', (err) => {
    console.error('unhandledRejection', err);
    recordError({ source: 'process', message: messageOf(err), stack: err?.stack });
  });
  process.on('uncaughtException', async (err) => {
    console.error('uncaughtException', err);
    await recordError({ source: 'process', message: messageOf(err), stack: err?.stack });
    process.exit(1);
  });
}

module.exports = { requestId, recordError, messageOf, watchProcess };
