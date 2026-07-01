const express = require('express');
const { body } = require('express-validator');
const ussdController = require('../controllers/ussdController');
const validate = require('../middleware/validate');
const { publicLimiter } = require('../middleware/rateLimiter');

const router = express.Router();

router.post('/',
  publicLimiter,
  [
    body('sessionId').isString().notEmpty().withMessage('Session ID is required'),
    body('serviceCode').isString().notEmpty().withMessage('Service code is required'),
    body('phoneNumber').isMobilePhone('any').withMessage('Invalid phone number'),
    body('text').isString().withMessage('Text is required'),
  ],
  validate,
  ussdController.handleUSSD
);

module.exports = router;
