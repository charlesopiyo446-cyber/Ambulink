const axios = require('axios');
const config = require('../../config/env');
const db = require('../../config/database');
const logger = require('../../config/logger');

// Hard ceiling on every outbound MoMo call so a slow/hung gateway can never block a
// booking or cancel request indefinitely (env-overridable).
const MOMO_TIMEOUT_MS = parseInt(process.env.MOMO_TIMEOUT_MS || '10000', 10);

const holdFunds = async (phone, amount_ugx, requestId, clientId, tenantId) => {
  try {
    const referenceId = generateUUID();

    await axios.post(
      `${config.momo.apiUrl}/collection/v1_0/requesttopay`,
      {
        amount: amount_ugx.toString(),
        currency: 'UGX',
        externalId: `REQ-${requestId}-${Date.now()}`,
        payer: { partyIdType: 'MSISDN', partyId: phone },
        payerMessage: 'AMBULINK ambulance booking',
        payeeNote: 'Payment hold for ambulance service',
      },
      {
        headers: {
          'Authorization': `Bearer ${config.momo.apiKey}`,
          'X-Reference-Id': referenceId,
          'X-Target-Environment': config.momo.environment,
          'Ocp-Apim-Subscription-Key': config.momo.subscriptionKey,
        },
        // Bounded timeout: holdFunds is awaited inline in the booking handler. Without
        // it, a slow/unreachable MoMo endpoint would hang the request forever, holding
        // a DB pool connection → pool exhaustion → API-wide stall. (Matches the 5s Maps
        // / 8s SMS pattern; reliability invariant "external calls never block core flow".)
        timeout: MOMO_TIMEOUT_MS,
      }
    );

    await db.query(
      `INSERT INTO payments (request_id, client_id, tenant_id, transaction_type, amount_ugx, momo_reference, hold_id, status, created_at)
       VALUES (?, ?, ?, 'hold', ?, ?, ?, 'pending', NOW())`,
      [requestId, clientId, tenantId, amount_ugx, referenceId, referenceId]
    );

    logger.info('Funds held', { holdId: referenceId, requestId, amount_ugx });

    return { holdId: referenceId, status: 'pending' };
  } catch (error) {
    logger.error('MoMo hold funds error:', error.message);
    throw new Error('Payment processing failed');
  }
};

const releaseFunds = async (holdId, requestId, clientId, tenantId) => {
  try {
    const [holdPayment] = await db.query(
      'SELECT amount_ugx FROM payments WHERE hold_id = ? AND transaction_type = "hold" LIMIT 1',
      [holdId]
    );
    const amount_ugx = holdPayment ? holdPayment.amount_ugx : 0;

    const referenceId = generateUUID();

    await axios.post(
      `${config.momo.apiUrl}/disbursement/v1_0/transfer`,
      {
        amount: amount_ugx.toString(),
        currency: 'UGX',
        externalId: `RELEASE-${requestId}-${Date.now()}`,
        payee: { partyIdType: 'MSISDN', partyId: config.momo.hospitalAccount },
        payerMessage: 'AMBULINK service payment',
        payeeNote: 'Payment release',
      },
      {
        headers: {
          'Authorization': `Bearer ${config.momo.apiKey}`,
          'X-Reference-Id': referenceId,
          'X-Target-Environment': config.momo.environment,
          'Ocp-Apim-Subscription-Key': config.momo.subscriptionKey,
        },
        timeout: MOMO_TIMEOUT_MS,
      }
    );

    await db.query(
      `INSERT INTO payments (request_id, client_id, tenant_id, transaction_type, amount_ugx, momo_reference, hold_id, status, processed_at, created_at)
       VALUES (?, ?, ?, 'release', ?, ?, ?, 'success', NOW(), NOW())`,
      [requestId, clientId, tenantId, amount_ugx, referenceId, holdId]
    );

    await db.query('UPDATE dispatch_requests SET payment_status = "released" WHERE id = ?', [requestId]);

    logger.info('Funds released', { holdId, requestId });
  } catch (error) {
    logger.error('MoMo release funds error:', error.message);
    throw new Error('Payment release failed');
  }
};

const refundFunds = async (holdId, requestId, reason) => {
  try {
    const [payment] = await db.query(
      'SELECT * FROM payments WHERE hold_id = ? AND request_id = ? AND transaction_type = "hold"',
      [holdId, requestId]
    );

    if (!payment) {
      logger.warn('Payment not found for refund', { holdId, requestId });
      return;
    }

    const referenceId = generateUUID();

    await axios.post(
      `${config.momo.apiUrl}/collection/v1_0/refund`,
      {
        amount: payment.amount_ugx.toString(),
        currency: 'UGX',
        externalId: `REFUND-${requestId}-${Date.now()}`,
        payerMessage: `AMBULINK refund: ${reason}`,
        referenceIdToRefund: holdId,
      },
      {
        headers: {
          'Authorization': `Bearer ${config.momo.apiKey}`,
          'X-Reference-Id': referenceId,
          'X-Target-Environment': config.momo.environment,
          'Ocp-Apim-Subscription-Key': config.momo.subscriptionKey,
        },
        timeout: MOMO_TIMEOUT_MS,
      }
    );

    await db.query(
      `INSERT INTO payments (request_id, client_id, tenant_id, transaction_type, amount_ugx, momo_reference, hold_id, status, processed_at, created_at)
       VALUES (?, ?, ?, 'refund', ?, ?, ?, 'success', NOW(), NOW())`,
      [requestId, payment.client_id, payment.tenant_id, payment.amount_ugx, referenceId, holdId]
    );

    await db.query('UPDATE dispatch_requests SET payment_status = "refunded" WHERE id = ?', [requestId]);

    logger.info('Funds refunded', { holdId, requestId, reason });
  } catch (error) {
    logger.error('MoMo refund error:', error.message);
    throw new Error('Refund processing failed');
  }
};

const getPaymentById = async (paymentId) => {
  const [payment] = await db.query('SELECT * FROM payments WHERE id = ?', [paymentId]);
  return payment;
};

function generateUUID() {
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const r = Math.random() * 16 | 0;
    const v = c === 'x' ? r : (r & 0x3 | 0x8);
    return v.toString(16);
  });
}

module.exports = {
  holdFunds,
  releaseFunds,
  refundFunds,
  getPaymentById,
};
