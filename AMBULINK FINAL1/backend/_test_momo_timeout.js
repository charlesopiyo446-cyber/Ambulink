/**
 * System-failure guard — MoMo calls must be bounded by a timeout so a slow/unreachable
 * gateway can never hang a booking/cancel request (which would hold a DB pool
 * connection → pool exhaustion → API-wide stall).
 *
 * Points the MoMo base URL at a non-routable IP (black hole) and asserts holdFunds
 * REJECTS within the timeout window instead of hanging indefinitely.
 *
 *   node _test_momo_timeout.js
 */
process.env.MOMO_TIMEOUT_MS = '4000'; // shorter window for a fast test

const config = require('./src/config/env');
// Black-hole the gateway: TEST-NET / non-routable address that never answers.
config.momo.apiUrl = 'http://10.255.255.1:81';

const momo = require('./src/services/payment/momoService');

let pass = 0, fail = 0;
const ok = (n, c, extra) => { console.log(`  ${c ? 'PASS' : 'FAIL'}  ${n}${extra ? '  — ' + extra : ''}`); c ? pass++ : fail++; };

(async () => {
  console.log('=== MoMo timeout guard ===\n');
  const start = Date.now();
  let threw = false;
  try {
    await momo.holdFunds('+256700000000', 1000, 999999, 999999, 1);
  } catch (e) {
    threw = true;
  }
  const elapsed = Date.now() - start;
  ok('holdFunds rejected (did not hang)', threw, 'elapsed ' + elapsed + 'ms');
  ok('rejected within bounded window (< 8s, not infinite)', elapsed < 8000, 'elapsed ' + elapsed + 'ms');
  ok('actually waited ~the timeout (>= 3s, proves it tried the gateway)', elapsed >= 3000, 'elapsed ' + elapsed + 'ms');

  console.log(`\n=== ${pass} passed, ${fail} failed ===`);
  process.exit(fail ? 1 : 0);
})();
