const { AuthorizationError } = require('../utils/errorClasses');
const auditService = require('../services/audit/auditService');
const logger = require('../config/logger');

const rbac = (allowedRoles) => {
  return async (req, res, next) => {
    try {
      if (!req.user) {
        throw new AuthorizationError('User not authenticated');
      }

      // Super-admin god-mode: the platform owner has full access to every
      // endpoint/function (optionally scoped to a tenant via the x-act-as-tenant
      // header — see auth.js). Allow through regardless of the route's role list.
      // Audit only MUTATING requests (POST/PATCH/PUT/DELETE) — logging every GET
      // would flood the audit table given high-frequency polling (e.g. the live map).
      if (req.user.role === 'super_admin') {
        if (req.method !== 'GET') {
          auditService.log({
            actorId: req.user.id,
            actorRole: req.user.role,
            action: 'SUPER_ADMIN_ACCESS',
            entityType: 'endpoint',
            entityId: req.user.actingTenantId || null,
            metadata: { path: req.path, method: req.method, actingTenantId: req.user.actingTenantId || null },
            ipAddress: req.ip,
          }).catch(() => {});
        }
        return next();
      }

      if (!allowedRoles.includes(req.user.role)) {
        await auditService.log({
          actorId: req.user.id,
          actorRole: req.user.role,
          action: 'ACCESS_DENIED',
          entityType: 'endpoint',
          entityId: null,
          metadata: {
            path: req.path,
            method: req.method,
            requiredRoles: allowedRoles,
          },
          ipAddress: req.ip,
        });

        logger.warn('Access denied', {
          userId: req.user.id,
          role: req.user.role,
          path: req.path,
          requiredRoles: allowedRoles,
        });

        throw new AuthorizationError('Insufficient permissions');
      }

      next();
    } catch (error) {
      next(error);
    }
  };
};

module.exports = rbac;
