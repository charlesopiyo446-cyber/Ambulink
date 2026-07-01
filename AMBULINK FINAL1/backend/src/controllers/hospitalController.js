const hospitalService = require('../services/hospital/hospitalService');
const { success } = require('../utils/responseFormatter');

/** List receiving hospitals (optionally ranked by distance + can-treat for an origin/type). */
const listHospitals = async (req, res, next) => {
  try {
    const fromLat = req.query.lat != null ? parseFloat(req.query.lat) : null;
    const fromLng = req.query.lng != null ? parseFloat(req.query.lng) : null;
    const emergencyType = req.query.emergencyType || req.query.type || null;
    const hospitals = await hospitalService.listHospitals({ fromLat, fromLng, emergencyType });
    return res.json(success({ hospitals, count: hospitals.length }, 'Hospitals retrieved'));
  } catch (err) {
    next(err);
  }
};

/** The single recommended destination hospital for an emergency from a point. */
const recommendHospital = async (req, res, next) => {
  try {
    const fromLat = req.query.lat != null ? parseFloat(req.query.lat) : null;
    const fromLng = req.query.lng != null ? parseFloat(req.query.lng) : null;
    const emergencyType = req.query.emergencyType || req.query.type || null;
    const hospital = await hospitalService.recommendHospital(emergencyType, fromLat, fromLng);
    return res.json(success({ hospital }, hospital ? 'Recommended hospital' : 'No hospital found'));
  } catch (err) {
    next(err);
  }
};

module.exports = { listHospitals, recommendHospital };
