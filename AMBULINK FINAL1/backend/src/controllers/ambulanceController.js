const ambulanceService = require('../services/ambulance/ambulanceService');
const { success } = require('../utils/responseFormatter');
const logger = require('../config/logger');

const createAmbulance = async (req, res, next) => {
  try {
    const tenantId = req.user.tenantId || (req.user.role === 'super_admin' ? req.body.tenant_id : null);
    if (!tenantId) {
      return res.status(400).json({ success: false, error: { message: 'tenant_id is required', code: 'VALIDATION_ERROR' } });
    }
    const { plate_number, model, year, capacity, equipment_notes, ambulance_type, fuel_level, insurance_expiry, maintenance_due_date } = req.body;

    const ambulance = await ambulanceService.createAmbulance({
      tenantId,
      plate_number,
      ambulance_type,
      model,
      year,
      capacity,
      equipment_notes,
      fuel_level,
      insurance_expiry,
      maintenance_due_date,
    });

    logger.info('Ambulance created', { ambulanceId: ambulance.id, tenantId });

    return res.status(201).json(success(ambulance, 'Ambulance created', 201));
  } catch (err) {
    next(err);
  }
};

const listAmbulances = async (req, res, next) => {
  try {
    const tenantId = req.user.tenantId;
    const { status, page = 1, limit = 20 } = req.query;

    const ambulances = await ambulanceService.listAmbulances({
      tenantId,
      status,
      page: parseInt(page),
      limit: parseInt(limit),
    });

    return res.json(success(ambulances, 'Ambulances retrieved'));
  } catch (err) {
    next(err);
  }
};

const getAmbulance = async (req, res, next) => {
  try {
    const { id } = req.params;
    const tenantId = req.user.tenantId;

    const ambulance = await ambulanceService.getAmbulanceById(id, tenantId);

    return res.json(success(ambulance, 'Ambulance retrieved'));
  } catch (err) {
    next(err);
  }
};

const updateAmbulance = async (req, res, next) => {
  try {
    const { id } = req.params;
    const tenantId = req.user.tenantId;
    const updates = req.body;

    const ambulance = await ambulanceService.updateAmbulance(id, tenantId, updates);

    logger.info('Ambulance updated', { ambulanceId: id, tenantId });

    return res.json(success(ambulance, 'Ambulance updated'));
  } catch (err) {
    next(err);
  }
};

const deleteAmbulance = async (req, res, next) => {
  try {
    const { id } = req.params;
    const tenantId = req.user.tenantId;

    await ambulanceService.deleteAmbulance(id, tenantId);

    logger.info('Ambulance deleted', { ambulanceId: id, tenantId });

    return res.json(success(null, 'Ambulance deleted'));
  } catch (err) {
    next(err);
  }
};

const assignDriver = async (req, res, next) => {
  try {
    const { id } = req.params;
    const tenantId = req.user.tenantId;
    const { driverId } = req.body;

    await ambulanceService.assignDriver(id, driverId, tenantId);

    logger.info('Driver assigned to ambulance', { ambulanceId: id, driverId, tenantId });

    return res.json(success(null, 'Driver assigned'));
  } catch (err) {
    next(err);
  }
};

const getAvailableAmbulances = async (req, res, next) => {
  try {
    const tenantId = req.user.tenantId;

    // Deployable pool = tenant units with NO active deployment (not the volatile
    // status='available' filter, which wrongly kept deployed units in the picker and
    // dropped just-undeployed 'offline' ones).
    const ambulances = await ambulanceService.listDeployableAmbulances(tenantId);

    return res.json(success(ambulances.ambulances, 'Available ambulances retrieved'));
  } catch (err) {
    next(err);
  }
};

const updateStatus = async (req, res, next) => {
  try {
    const { id } = req.params;
    const { status } = req.body;

    await ambulanceService.updateStatus(id, status);

    logger.info('Ambulance status updated', { ambulanceId: id, status });

    return res.json(success({ status }, 'Status updated'));
  } catch (err) {
    next(err);
  }
};

const getFleetHealth = async (req, res, next) => {
  try {
    const tenantId = req.user.tenantId;
    const db = require('../config/database');

    const fuelThreshold = 20;
    const maintenanceDaysWarning = 7;
    const insuranceDaysWarning = 30;

    const [lowFuel, maintenanceDue, insuranceExpiring, offline] = await Promise.all([
      db.query(
        `SELECT id, plate_number, fuel_level, status FROM ambulances
         WHERE tenant_id = ? AND is_active = 1 AND fuel_level IS NOT NULL AND fuel_level < ?
         ORDER BY fuel_level ASC`,
        [tenantId, fuelThreshold]
      ),
      db.query(
        `SELECT id, plate_number, maintenance_due_date, status FROM ambulances
         WHERE tenant_id = ? AND is_active = 1 AND maintenance_due_date IS NOT NULL
           AND maintenance_due_date <= DATE_ADD(CURDATE(), INTERVAL ? DAY)
         ORDER BY maintenance_due_date ASC`,
        [tenantId, maintenanceDaysWarning]
      ),
      db.query(
        `SELECT id, plate_number, insurance_expiry, status FROM ambulances
         WHERE tenant_id = ? AND is_active = 1 AND insurance_expiry IS NOT NULL
           AND insurance_expiry <= DATE_ADD(CURDATE(), INTERVAL ? DAY)
         ORDER BY insurance_expiry ASC`,
        [tenantId, insuranceDaysWarning]
      ),
      db.query(
        `SELECT id, plate_number, status FROM ambulances
         WHERE tenant_id = ? AND is_active = 1 AND status = 'offline'`,
        [tenantId]
      ),
    ]);

    return res.json(success({
      lowFuel,
      maintenanceDue,
      insuranceExpiring,
      offline,
      summary: {
        lowFuelCount: lowFuel.length,
        maintenanceDueCount: maintenanceDue.length,
        insuranceExpiringCount: insuranceExpiring.length,
        offlineCount: offline.length,
      },
    }, 'Fleet health retrieved'));
  } catch (err) { next(err); }
};

module.exports = {
  createAmbulance,
  listAmbulances,
  getAvailableAmbulances,
  getAmbulance,
  updateAmbulance,
  deleteAmbulance,
  assignDriver,
  updateStatus,
  getFleetHealth,
};
