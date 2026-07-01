const { body, param } = require('express-validator');
const { GPS_DISPLAY_ACCURACY_MAX_M } = require('../config/constants');

const updateLocation = [
  body('ambulanceId').isInt().withMessage('Invalid ambulance ID'),
  body('lat').isFloat({ min: -90, max: 90 }).withMessage('Invalid latitude'),
  body('lng').isFloat({ min: -180, max: 180 }).withMessage('Invalid longitude'),
  // Accept fixes up to the display ceiling so coarse (Wi-Fi/cell) positions still place
  // a fleet-map pin instead of being rejected at the gate. The service applies the same
  // ceiling; dispatch stays strict via server-side staleness, not accuracy.
  body('accuracy_m').isFloat({ min: 0, max: GPS_DISPLAY_ACCURACY_MAX_M })
    .withMessage(`Accuracy must be 0–${GPS_DISPLAY_ACCURACY_MAX_M} meters`),
  body('speed_kmh').isFloat({ min: 0, max: 180 }).withMessage('Speed must be between 0 and 180 km/h'),
  body('heading').isFloat({ min: 0, max: 360 }).withMessage('Heading must be between 0 and 360 degrees'),
  body('ts').isInt({ min: 0 }).withMessage('Invalid timestamp'),
];

const updateClientLocation = [
  body('requestId').isInt({ min: 1 }).withMessage('Invalid request ID'),
  body('lat').isFloat({ min: -90, max: 90 }).withMessage('Invalid latitude'),
  body('lng').isFloat({ min: -180, max: 180 }).withMessage('Invalid longitude'),
  // Same rationale as the ambulance gate: a coarse client fix should still drive the
  // live tracking map rather than 400-ing out.
  body('accuracy_m').isFloat({ min: 0, max: GPS_DISPLAY_ACCURACY_MAX_M }).withMessage('Accuracy out of range'),
  body('ts').isInt({ min: 0 }).withMessage('Invalid timestamp'),
];

const getAmbulanceLocation = [
  param('id').isInt().withMessage('Invalid ambulance ID'),
];

module.exports = {
  updateLocation,
  updateClientLocation,
  getAmbulanceLocation,
};
