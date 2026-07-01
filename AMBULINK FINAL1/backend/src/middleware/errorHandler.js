const logger = require('../config/logger');
const {
  ValidationError,
  AuthenticationError,
  AuthorizationError,
  NotFoundError,
  ConflictError,
  RateLimitError,
} = require('../utils/errorClasses');

const errorHandler = (err, req, res, next) => {
  let statusCode = 500;
  let message = 'Internal server error';
  let errors = null;

  if (err instanceof ValidationError) {
    statusCode = 400;
    message = err.message;
    errors = err.errors;
  } else if (err instanceof AuthenticationError) {
    statusCode = 401;
    message = err.message;
  } else if (err instanceof AuthorizationError) {
    statusCode = 403;
    message = err.message;
  } else if (err instanceof NotFoundError) {
    statusCode = 404;
    message = err.message;
  } else if (err instanceof ConflictError) {
    statusCode = 409;
    message = err.message;
  } else if (err instanceof RateLimitError) {
    statusCode = 429;
    message = err.message;
  } else if (err.name === 'JsonWebTokenError' || err.name === 'TokenExpiredError' || err.name === 'NotBeforeError') {
    // An invalid/expired/malformed JWT (e.g. on /auth/refresh) is an auth
    // failure, not a server error — return 401 rather than falling through to 500.
    statusCode = 401;
    message = err.name === 'TokenExpiredError' ? 'Token expired' : 'Invalid token';
  } else if (err.type === 'entity.parse.failed' || err instanceof SyntaxError && 'body' in err) {
    // Malformed JSON body — client error, not a server error.
    statusCode = 400;
    message = 'Malformed JSON in request body';
  }

  logger.error('Request error', {
    statusCode,
    message: err.message,
    stack: err.stack,
    path: req.path,
    method: req.method,
    userId: req.user?.id,
    ip: req.ip,
  });

  const response = {
    success: false,
    error: {
      message: process.env.NODE_ENV === 'production' && statusCode === 500 
        ? 'Internal server error' 
        : message,
      code: err.code || 'ERROR',
    },
  };

  if (errors) {
    response.error.errors = errors;
  }

  if (process.env.NODE_ENV === 'development' && err.stack) {
    response.error.stack = err.stack;
  }

  res.status(statusCode).json(response);
};

module.exports = errorHandler;
