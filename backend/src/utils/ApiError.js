class ApiError extends Error {
  constructor(status, code, message, details) {
    super(message);
    this.status = status;
    this.code = code;
    this.details = details;
  }

  static badRequest(message = 'Bad request', details) { return new ApiError(400, 'BAD_REQUEST', message, details); }
  static validation(details, message = 'Validation failed') { return new ApiError(422, 'VALIDATION_ERROR', message, details); }
  static unauthorized(message = 'Authentication required', code = 'UNAUTHORIZED') { return new ApiError(401, code, message); }
  static forbidden(message = 'You do not have permission to perform this action') { return new ApiError(403, 'FORBIDDEN', message); }
  static notFound(message = 'Resource not found') { return new ApiError(404, 'NOT_FOUND', message); }
  static conflict(message = 'Record already exists', details) { return new ApiError(409, 'CONFLICT', message, details); }
}

module.exports = ApiError;
