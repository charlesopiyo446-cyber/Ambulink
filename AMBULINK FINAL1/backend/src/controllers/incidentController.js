const incidentService = require('../services/incident/incidentService');
const { success } = require('../utils/responseFormatter');

const createIncident = async (req, res, next) => {
  try {
    const { incident_type, severity, request_id, description, latitude, longitude, ambulance_id } = req.body;
    const incident = await incidentService.createIncident({
      driverId: req.user.id,
      tenantId: req.user.tenantId,
      incident_type,
      severity,
      request_id,
      description,
      latitude,
      longitude,
      ambulance_id,
    });
    return res.status(201).json(success(incident, 'Incident report submitted', 201));
  } catch (err) { next(err); }
};

const listIncidents = async (req, res, next) => {
  try {
    const { status, incident_type, driver_id, page = 1, limit = 20 } = req.query;
    const tenantId = req.user.tenantId;
    const driverId = req.user.role === 'driver' ? req.user.id : (driver_id || null);

    const result = await incidentService.listIncidents({
      tenantId,
      driverId,
      status,
      incident_type,
      page: parseInt(page),
      limit: parseInt(limit),
    });
    return res.json(success(result, 'Incidents retrieved'));
  } catch (err) { next(err); }
};

const getIncident = async (req, res, next) => {
  try {
    const incident = await incidentService.getIncidentById(req.params.id, req.user.tenantId);
    return res.json(success(incident, 'Incident retrieved'));
  } catch (err) { next(err); }
};

const updateStatus = async (req, res, next) => {
  try {
    const { resolution_status, resolution_notes } = req.body;
    const incident = await incidentService.updateIncidentStatus(
      req.params.id,
      req.user.tenantId,
      req.user.id,
      req.user.role,
      { resolution_status, resolution_notes }
    );
    return res.json(success(incident, 'Incident status updated'));
  } catch (err) { next(err); }
};

module.exports = { createIncident, listIncidents, getIncident, updateStatus };
