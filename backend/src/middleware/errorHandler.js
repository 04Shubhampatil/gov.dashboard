const ApiError = require('../utils/ApiError');
const env = require('../config/env');

function notFound(req, _res, next) {
  next(ApiError.notFound(`Route ${req.method} ${req.originalUrl} not found`));
}

// eslint-disable-next-line no-unused-vars
function errorHandler(err, req, res, _next) {
  let e = err;

  if (!(e instanceof ApiError)) {
    if (e.code === 'ER_DUP_ENTRY') {
      e = ApiError.conflict('A record with the same value already exists');
    } else if (e.code === 'ER_ROW_IS_REFERENCED_2' || e.code === 'ER_ROW_IS_REFERENCED') {
      e = ApiError.conflict('Record is in use and cannot be removed');
    } else if (e.code === 'ER_NO_REFERENCED_ROW_2') {
      e = ApiError.validation([{ field: '_', message: 'Referenced record does not exist' }]);
    } else if (e.type === 'entity.parse.failed') {
      e = ApiError.badRequest('Malformed JSON body');
    } else if (e.type === 'entity.too.large') {
      e = new ApiError(413, 'PAYLOAD_TOO_LARGE', 'Request body too large');
    } else if (e.name === 'MulterError') {
      e = ApiError.badRequest(e.message);
    } else {
      console.error(`[${new Date().toISOString()}] ${req.method} ${req.originalUrl}`, err);
      e = new ApiError(500, 'INTERNAL_ERROR', env.isProd ? 'Something went wrong' : err.message);
    }
  }

  const body = { success: false, error: { code: e.code, message: e.message } };
  if (e.details) body.error.details = e.details;
  res.status(e.status || 500).json(body);
}

module.exports = { notFound, errorHandler };
