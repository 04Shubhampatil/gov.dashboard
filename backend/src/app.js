const express = require('express');
const helmet = require('helmet');
const cors = require('cors');
const compression = require('compression');
const morgan = require('morgan');
const rateLimit = require('express-rate-limit');
const env = require('./config/env');
const db = require('./config/db');
const { authenticate, requirePortal } = require('./middleware/auth');
const { notFound, errorHandler } = require('./middleware/errorHandler');
const { ok } = require('./utils/response');
const { serveUploads } = require('./config/uploads');
const { requestId, watchProcess } = require('./utils/errorLog');
const { batchedDbRateStore } = require('./utils/dbRateStore');

watchProcess();

const app = express();

app.set('trust proxy', 1);
app.disable('x-powered-by');
app.use(requestId);
app.use(helmet());
app.use(
  cors({
    // Browsers send an Origin; native mobile apps don't and are always allowed.
    origin: (origin, cb) => cb(null, !origin || env.corsOrigins.includes(origin)),
    credentials: false,
    maxAge: 600,
  }),
);
app.use(compression());
app.use(express.json({ limit: '1mb' }));
morgan.token('req-id', (req) => req.id);
if (env.nodeEnv !== 'test') app.use(morgan(env.isProd ? `:req-id ${morgan.combined}` : 'dev'));

const api = express.Router();

api.use(
  rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: 3000,
    store: batchedDbRateStore('api'),
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    handler: (_req, res) => res.status(429).json({ success: false, error: { code: 'RATE_LIMITED', message: 'Too many requests' } }),
  }),
);

api.get('/health', async (_req, res) => {
  let dbStatus = 'ok';
  try {
    await db.raw('select 1');
  } catch {
    dbStatus = 'down';
  }
  res.status(dbStatus === 'ok' ? 200 : 503);
  ok(res, { status: dbStatus === 'ok' ? 'ok' : 'degraded', db: dbStatus, time: new Date().toISOString() });
});

// Public: uploaded profile pictures (random, unguessable file names).
api.use(
  '/uploads',
  // uploaded images (random names) may be shown by the mobile app's web preview on another origin
  (_req, res, next) => {
    res.set('Cross-Origin-Resource-Policy', 'cross-origin');
    next();
  },
  serveUploads(express),
);

// Public
api.use('/auth', require('./modules/auth/auth.routes'));
// Mobile app: location pickers, guest view, OTP login (public) and the citizen API (own session token)
api.use('/mobile', require('./modules/mobile/public.routes').router);
api.use('/mobile/citizen', require('./modules/mobile/citizen.routes').router);

// Everything below requires a valid access token; each route checks its own permission.
api.use(authenticate);

// Two separate portals. Admin-panel APIs refuse gram panchayat tokens, except the read-only
// dropdown lists the नमुना ८ forms need; the e-Gram API refuses admin tokens.
const optionsOnly = (req) => req.method === 'GET' && /\/options\/?$/.test(req.path);
const admin = requirePortal('admin');
const errors = require('./modules/errors/errors.routes');
api.use('/client-errors', errors.report);
api.use('/error-logs', admin, errors.list);
api.use('/modules', admin, require('./modules/modules/modules.routes'));
api.use('/dashboard', admin, require('./modules/dashboard/dashboard.routes'));
api.use('/roles', admin, require('./modules/roles/roles.routes'));
api.use('/users', admin, require('./modules/users/users.routes'));
api.use('/masters', requirePortal('admin', optionsOnly), require('./modules/masters/masters.routes'));
api.use('/grampanchayats', admin, require('./modules/grampanchayats/grampanchayats.routes'));
api.use('/financial-years', requirePortal('admin', optionsOnly), require('./modules/rates/financialYears.routes'));
api.use('/construction-rates', admin, require('./modules/rates/constructionRates.routes'));
api.use('/depreciation-rates', admin, require('./modules/rates/depreciationRates.routes'));
api.use('/light-water-taxes', admin, require('./modules/rates/lightWaterTaxes.routes'));
api.use('/egram', requirePortal('gp'), require('./modules/egram/egram.routes'));
api.use('/pincode', admin, require('./modules/geo/pincode.routes'));
api.use('/', admin, require('./modules/geo/geo.routes'));

app.use(env.apiPrefix, api);
app.use(notFound);
app.use(errorHandler);

module.exports = app;
