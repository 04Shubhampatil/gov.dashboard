const ApiError = require('../utils/ApiError');

const toDetails = (issues) => issues.map((i) => ({ field: i.path.join('.') || '_', message: i.message }));

/**
 * Validates req.body / req.query / req.params with zod schemas.
 * Parsed values are stored on req.valid.{body,query,params} (Express 5 makes req.query read-only).
 */
const validate = (schemas) => (req, _res, next) => {
  req.valid = req.valid || {};
  for (const part of ['params', 'query', 'body']) {
    if (!schemas[part]) continue;
    const result = schemas[part].safeParse(req[part] ?? {});
    if (!result.success) return next(ApiError.validation(toDetails(result.error.issues)));
    req.valid[part] = result.data;
  }
  return next();
};

module.exports = { validate, toDetails };
