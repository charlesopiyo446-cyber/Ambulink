const express = require('express');
const router = express.Router();
const authenticate = require('../middleware/auth');
const rbac = require('../middleware/rbac');
const tenantScope = require('../middleware/tenantScope');
const { authenticatedLimiter, locationLimiter } = require('../middleware/rateLimiter');
const { startSession, endSession, updateLocation, getMyLocation } = require('../controllers/clientController');

router.use(authenticate, rbac(['client']), tenantScope);

router.post('/session/start', authenticatedLimiter, startSession);
router.post('/session/end', authenticatedLimiter, endSession);
router.post('/location', locationLimiter, updateLocation);
router.get('/location', authenticatedLimiter, getMyLocation);

module.exports = router;
