const deploymentService = require('../services/deployment/deploymentService');
const { success } = require('../utils/responseFormatter');
const logger = require('../config/logger');
const { ValidationError, AuthorizationError } = require('../utils/errorClasses');

/** Driver deploys themselves to an ambulance for the day */
const deployDriver = async (req, res, next) => {
  try {
    const driverId = req.user.id;
    const tenantId = req.user.tenantId;
    const { ambulanceId, notes, deviceId, deviceModel, deviceOs } = req.body;

    if (!tenantId) throw new ValidationError('Driver must be attached to a tenant');

    const result = await deploymentService.deploy({
      driverId,
      ambulanceId: parseInt(ambulanceId),
      tenantId,
      deployedBy: driverId,
      deploymentSource: 'self',
      deviceInfo: { deviceId, deviceModel, deviceOs },
      notes,
    });

    logger.info('Self-deployment', { driverId, ambulanceId, tenantId });
    return res.status(201).json(success(result, 'Deployment started. GPS tracking active.', 201));
  } catch (err) {
    next(err);
  }
};

/** Fleet manager deploys a driver remotely (web or mobile) */
const deployDriverByManager = async (req, res, next) => {
  try {
    const managerId = req.user.id;
    const managerTenantId = req.user.tenantId;
    const { driverId, ambulanceId, notes } = req.body;

    if (!managerTenantId) throw new ValidationError('Fleet manager must be attached to a tenant');

    const result = await deploymentService.deploy({
      driverId: parseInt(driverId),
      ambulanceId: parseInt(ambulanceId),
      tenantId: managerTenantId,
      deployedBy: managerId,
      deploymentSource: 'fleet_manager',
      deviceInfo: null,
      notes,
    });

    // Notify driver's phone to start GPS tracking
    await deploymentService.notifyDriverToStartGps(parseInt(driverId), result.deploymentId, parseInt(ambulanceId));

    logger.info('Fleet manager deployment', { managerId, driverId, ambulanceId });
    return res.status(201).json(success(result, 'Driver deployed. Notification sent to driver.', 201));
  } catch (err) {
    next(err);
  }
};

/** Driver or fleet manager undeploys */
const undeployDriver = async (req, res, next) => {
  try {
    const userId = req.user.id;
    const userRole = req.user.role;
    const tenantId = req.user.tenantId;
    const { deploymentId } = req.body;
    // AVAILABILITY §4/§15 — only a Tenant System Admin / Super Admin can override
    // the floor; a driver self-undeploy can never override (force is ignored for them).
    const force = req.body?.force === true || req.body?.force === 'true';

    // Drivers can only undeploy themselves
    if (userRole === 'driver') {
      const current = await deploymentService.getActiveDeploymentForDriver(userId);
      if (current) {
        await deploymentService.undeploy({
          deploymentId: current.id,
          undeployedBy: userId,
          undeployedByRole: 'driver',
        });
      } else {
        // Idempotent: the deployment was already ended server-side (2-hour auto-cleanup
        // or a fleet reset) while the app still showed "deployed". Reconcile any leftover
        // state and succeed, instead of throwing "No active deployment found" and wedging
        // the driver (can't-undeploy → can't-redeploy).
        await deploymentService.reconcileUndeployedDriver(userId);
      }
    } else {
      if (!deploymentId) throw new ValidationError('deploymentId required');
      await deploymentService.undeploy({
        deploymentId: parseInt(deploymentId),
        undeployedBy: userId,
        undeployedByRole: userRole,
        force,
      });
    }

    return res.json(success(null, 'Deployment ended. GPS tracking stopped.'));
  } catch (err) {
    next(err);
  }
};

/** Get driver's own active deployment (mobile app calls this on startup) */
const getMyDeployment = async (req, res, next) => {
  try {
    const driverId = req.user.id;
    const deployment = await deploymentService.getActiveDeploymentForDriver(driverId);
    return res.json(success({ deployment }, deployment ? 'Active deployment found' : 'No active deployment'));
  } catch (err) {
    next(err);
  }
};

/** Get all active deployments for a tenant (fleet manager / admin) */
const getActiveDeployments = async (req, res, next) => {
  try {
    const tenantId = req.user.tenantId; // null for super_admin → sees all
    const deployments = await deploymentService.getActiveDeployments(tenantId);
    return res.json(success({ deployments, count: deployments.length }, 'Active deployments retrieved'));
  } catch (err) {
    next(err);
  }
};

/** Get deployment history for a tenant */
const getDeploymentHistory = async (req, res, next) => {
  try {
    const tenantId = req.user.tenantId;
    const { page = 1, limit = 20 } = req.query;
    const result = await deploymentService.getDeploymentHistory(tenantId, parseInt(page), parseInt(limit));
    return res.json(success(result, 'Deployment history retrieved'));
  } catch (err) {
    next(err);
  }
};

/** Get all active deployments across ALL tenants (fleet map cross-tenant view) */
const getFleetOverview = async (req, res, next) => {
  try {
    const deployments = await deploymentService.getActiveDeployments(null);
    return res.json(success({ deployments, count: deployments.length }, 'Fleet overview retrieved'));
  } catch (err) {
    next(err);
  }
};

module.exports = {
  deployDriver,
  deployDriverByManager,
  undeployDriver,
  getMyDeployment,
  getActiveDeployments,
  getDeploymentHistory,
  getFleetOverview,
};
