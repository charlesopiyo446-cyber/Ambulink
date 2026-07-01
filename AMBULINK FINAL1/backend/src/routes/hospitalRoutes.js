const express = require('express');
const router = express.Router();
const hospitalController = require('../controllers/hospitalController');
const authenticate = require('../middleware/auth');
const { authenticatedLimiter } = require('../middleware/rateLimiter');

// Destination hospital catalogue — available to any authenticated actor (driver picks,
// client/admin view). Ranked by can-treat + distance when lat/lng/emergencyType given.
router.get('/', authenticate, authenticatedLimiter, hospitalController.listHospitals);
router.get('/recommend', authenticate, authenticatedLimiter, hospitalController.recommendHospital);

module.exports = router;
