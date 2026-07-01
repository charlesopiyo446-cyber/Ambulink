const success = (data, message = 'Success', meta = null) => {
  const response = {
    success: true,
    message,
    data,
  };

  if (meta) {
    response.meta = meta;
  }

  return response;
};

const error = (message, code = 'ERROR', errors = null) => {
  const response = {
    success: false,
    error: {
      message,
      code,
    },
  };

  if (errors) {
    response.error.errors = errors;
  }

  return response;
};

const paginated = (data, page, limit, total) => {
  return {
    success: true,
    data,
    meta: {
      page: parseInt(page),
      limit: parseInt(limit),
      total: parseInt(total),
      totalPages: Math.ceil(total / limit),
    },
  };
};

module.exports = {
  success,
  error,
  paginated,
};
