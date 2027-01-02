const ApiError = require('../utils/ApiError');
const env = require('../config/env');
const { recordError, messageOf } = require('../utils/errorLog');

function notFound(req, _res, next) {
  next(ApiError.notFound(`Route ${req.method} ${req.originalUrl} not found`));
}

// eslint-disable-next-line no-unused-vars
async function errorHandler(err, req, res, _next) {
  let e = err;
  let unexpected = false;

  if (!(e instanceof ApiError)) {
    // MySQL codes (ER_*) and their PostgreSQL equivalents (23505 unique, 23503 foreign key, 22P02 bad number/date)
    const pgFkInUse = e.code === '23503' && /still referenced/i.test(e.detail || '');
    if (e.code === 'ER_DUP_ENTRY' || e.code === '23505') {
      e = ApiError.conflict('A record with the same value already exists');
    } else if (e.code === 'ER_ROW_IS_REFERENCED_2' || e.code === 'ER_ROW_IS_REFERENCED' || pgFkInUse) {
      e = ApiError.conflict('Record is in use and cannot be removed');
    } else if (e.code === 'ER_NO_REFERENCED_ROW_2' || e.code === '23503') {
      e = ApiError.validation([{ field: '_', message: 'Referenced record does not exist' }]);
    } else if (e.code === '22P02' || e.code === '22007' || e.code === '22008') {
      e = ApiError.validation([{ field: '_', message: 'Invalid value' }]);
    } else if (e.type === 'entity.parse.failed') {
      e = ApiError.badRequest('Malformed JSON body');
    } else if (e.type === 'entity.too.large') {
      e = new ApiError(413, 'PAYLOAD_TOO_LARGE', 'Request body too large');
    } else if (e.name === 'MulterError') {
      e = ApiError.badRequest(e.message);
    } else {
      unexpected = true;
      console.error(`[${new Date().toISOString()}] ${req.id} ${req.method} ${req.originalUrl}`, err);
      e = new ApiError(500, 'INTERNAL_ERROR', env.isProd ? 'Something went wrong' : err.message);
    }
  }

  const body = { success: false, error: { code: e.code, message: e.message } };
  if (e.details) body.error.details = e.details;
  if (unexpected) {
    body.error.requestId = req.id;
    await recordError({ source: 'api', requestId: req.id, method: req.method, path: req.originalUrl, message: messageOf(err), stack: err.stack, userId: req.user?.id });
  }
  res.status(e.status || 500).json(body);
}

module.exports = { notFound, errorHandler };
