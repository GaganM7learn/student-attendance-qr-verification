export class AppError extends Error {
  constructor(status, message, { code = null, errors = null } = {}) {
    super(message);
    this.name = 'AppError';
    this.status = status;
    this.code = code;
    this.errors = errors;
  }
}

export function asyncHandler(fn) {
  return function wrappedRoute(req, res, next) {
    Promise.resolve(fn(req, res, next)).catch(next);
  };
}
