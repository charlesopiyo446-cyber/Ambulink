const db = require('../../config/database');
const logger = require('../../config/logger');

const calculateFare = async (tenantId, distance_km, duration_s, waitTime_s) => {
  let rateCard = { base_fare: 50000, per_km: 2000, waiting_charge_per_min: 500 };

  if (tenantId) {
    const [tenant] = await db.query('SELECT rate_card, type, service_billing_policy FROM tenants WHERE id = ?', [tenantId]);

    // Change Set B: a tenant whose policy is 'free' (or any government tenant)
    // provides the service at no charge — fare is always 0.
    if (tenant && (tenant.service_billing_policy === 'free' || tenant.type === 'government')) {
      return { fare_ugx: 0, free: true, breakdown: { base: 0, distance: 0, waiting: 0, surge: 0 } };
    }

    if (tenant && tenant.rate_card) {
      try {
        rateCard = JSON.parse(tenant.rate_card);
      } catch (err) {
        logger.warn('Invalid rate card JSON', { tenantId });
      }
    }
  }

  const baseFare = rateCard.base_fare || 50000;
  const distanceFare = (distance_km || 0) * (rateCard.per_km || 2000);
  const waitingFare = ((waitTime_s || 0) / 60) * (rateCard.waiting_charge_per_min || 500);

  let surgeMultiplier = 1.0;
  const [config] = await db.query('SELECT config_value FROM system_config WHERE config_key = "surge_enabled"');
  if (config && config.config_value === 'true') {
    const hour = new Date().getHours();
    if ((hour >= 7 && hour <= 9) || (hour >= 17 && hour <= 19)) {
      surgeMultiplier = 1.5;
    }
  }

  const subtotal = baseFare + distanceFare + waitingFare;
  const totalFare = Math.round(subtotal * surgeMultiplier);

  return {
    fare_ugx: totalFare,
    breakdown: {
      base: baseFare,
      distance: distanceFare,
      waiting: waitingFare,
      surge: totalFare - subtotal,
    },
  };
};

module.exports = {
  calculateFare,
};
