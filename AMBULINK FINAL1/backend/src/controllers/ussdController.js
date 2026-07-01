const ussdService = require('../services/notification/ussdService');
const logger = require('../config/logger');

const handleUSSD = async (req, res, next) => {
  try {
    const { sessionId, serviceCode, phoneNumber, text } = req.body;

    const response = await ussdService.handleUSSDRequest(sessionId, serviceCode, phoneNumber, text);

    logger.info('USSD request handled', { sessionId, phoneNumber });

    return res.set('Content-Type', 'text/plain').send(response.response);
  } catch (err) {
    logger.error('USSD error:', err);
    return res.set('Content-Type', 'text/plain').send('END Service temporarily unavailable');
  }
};

module.exports = {
  handleUSSD,
};
