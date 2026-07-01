const express = require('express');
const healthController = require('../controllers/healthController');
const { publicLimiter } = require('../middleware/rateLimiter');

const router = express.Router();

router.get('/', publicLimiter, healthController.basicHealth);
router.get('/detailed', publicLimiter, healthController.detailedHealth);

module.exports = router;
