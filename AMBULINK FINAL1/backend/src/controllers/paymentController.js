const momoService = require('../services/payment/momoService');
const { success } = require('../utils/responseFormatter');
const logger = require('../config/logger');

const holdFunds = async (req, res, next) => {
  try {
    const { phone, amount_ugx, requestId } = req.body;
    const clientId = req.user.id;
    const tenantId = req.user.tenantId;

    const result = await momoService.holdFunds(phone, amount_ugx, requestId, clientId, tenantId);

    logger.info('Funds held', { requestId, holdId: result.holdId });

    return res.json(success(result, 'Funds held successfully'));
  } catch (err) {
    next(err);
  }
};

const releaseFunds = async (req, res, next) => {
  try {
    const { holdId, requestId } = req.body;
    const clientId = req.user.id;
    const tenantId = req.user.tenantId;

    await momoService.releaseFunds(holdId, requestId, clientId, tenantId);

    logger.info('Funds released', { requestId, holdId });

    return res.json(success(null, 'Funds released'));
  } catch (err) {
    next(err);
  }
};

const refundFunds = async (req, res, next) => {
  try {
    const { holdId, requestId, reason } = req.body;

    await momoService.refundFunds(holdId, requestId, reason);

    logger.info('Funds refunded', { requestId, holdId, reason });

    return res.json(success(null, 'Funds refunded'));
  } catch (err) {
    next(err);
  }
};

const getPayment = async (req, res, next) => {
  try {
    const { id } = req.params;

    const payment = await momoService.getPaymentById(id);

    return res.json(success(payment, 'Payment retrieved'));
  } catch (err) {
    next(err);
  }
};

module.exports = {
  holdFunds,
  releaseFunds,
  refundFunds,
  getPayment,
};
