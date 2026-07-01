const { ROLES } = require('../config/constants');

const tenantScope = (req, res, next) => {
  if (!req.user) {
    return next();
  }

  if (req.user.role === ROLES.SUPER_ADMIN || req.user.role === ROLES.CLIENT) {
    req.tenantScope = null;
  } else {
    req.tenantScope = req.user.tenantId;
  }

  next();
};

module.exports = tenantScope;
