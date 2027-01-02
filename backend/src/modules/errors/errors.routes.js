const { Router } = require('express');
const rateLimit = require('express-rate-limit');
const { z } = require('zod');
const db = require('../../config/db');
const { authorize } = require('../../middleware/auth');
const { validate } = require('../../middleware/validate');
const { ok } = require('../../utils/response');
const { listQuerySchema, runList } = require('../../utils/list');
const { dbRateStore } = require('../../utils/dbRateStore');
const { recordError } = require('../../utils/errorLog');

/** POST /client-errors: the website reports an error of one of its pages (any signed-in user). */
const report = Router();
report.post(
  '/',
  rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: 30,
    store: dbRateStore('cerr'),
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    handler: (_req, res) => res.status(429).json({ success: false, error: { code: 'RATE_LIMITED', message: 'Too many reports' } }),
  }),
  validate({ body: z.object({ message: z.string().trim().min(1).max(2000), stack: z.string().max(20_000).optional(), path: z.string().max(1000).optional() }) }),
  async (req, res) => {
    const b = req.valid.body;
    await recordError({ source: 'web', requestId: req.id, path: b.path, message: b.message, stack: b.stack, userId: req.user.id });
    ok(res, {});
  },
);

/** GET /error-logs: newest first. 'error-logs' is not in the privilege list, so only the super admin passes. */
const list = Router();
list.get('/', authorize('error-logs', 'list'), validate({ query: listQuerySchema }), async (req, res) => {
  const q = req.valid.query;
  const { data, meta } = await runList(
    {
      base: () => db('error_logs as e').leftJoin('users as u', 'u.id', 'e.user_id'),
      select: ['e.*', 'u.full_name', 'u.username'],
      searchColumns: ['e.message', 'e.path', 'e.request_id'],
      sortMap: { id: 'e.id', createdAt: 'e.created_at' },
      defaultSort: 'e.id',
      statusColumn: db.raw("(e.source = 'web')"),
      map: (r) => ({
        id: r.id,
        requestId: r.request_id,
        source: r.source,
        method: r.method,
        path: r.path,
        message: r.message,
        stack: r.stack,
        user: r.full_name || r.username || null,
        createdAt: r.created_at,
      }),
    },
    { ...q, status: 'all', sort: q.sort || 'id', order: q.order || 'desc' },
  );
  ok(res, data, meta);
});

module.exports = { report, list };
