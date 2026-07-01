/**
 * Part A verification: super-admin tenant context (X-Act-As-Tenant), RBAC god-mode,
 * and the WebSocket watch_tenant realtime channel.
 *
 *  - SA without header  → global view (sees ambulances across >1 tenant)
 *  - SA with header     → scoped to that tenant only
 *  - god-mode           → SA can hit a tenant-admin-only mutating endpoint
 *  - header is SA-only  → a non-SA sending the header is ignored (stays own tenant)
 *  - WS watch_tenant    → SA receives ambulance_moved for the watched tenant
 */
const axios = require('axios');
const WebSocket = require('ws');

const PORT = process.env.TEST_PORT || 3000;
const API = `http://localhost:${PORT}/api/v1`;
const WS = `ws://localhost:${PORT}`;
let pass = 0, fail = 0; const fails = [];

const ok = (label, cond, extra = '') => {
  console.log(`  ${cond ? '✅' : '❌'} ${label}${extra ? ' — ' + extra : ''}`);
  if (cond) pass++; else { fail++; fails.push(label); }
};

const cfg = (t, tenant) => ({
  headers: {
    Authorization: `Bearer ${t}`,
    ...(tenant ? { 'X-Act-As-Tenant': String(tenant) } : {}),
  },
  timeout: 15000,
  validateStatus: () => true,
});

async function login(phone) {
  const r = await axios.post(`${API}/auth/login`, { phone, password: 'Password123!' }, { validateStatus: () => true });
  return { token: r.data?.data?.accessToken, user: r.data?.data?.user };
}

function tenantsOf(res) {
  const list = res.data?.data?.ambulances ?? [];
  return [...new Set(list.map(a => a.tenant_id))];
}

async function main() {
  console.log('\n=== SA TENANT-CONTEXT + GOD-MODE + WS WATCH ===\n');
  const SA = (await login('+256700000001')).token;
  const HA = (await login('+256771000001')).token; // hospital_admin, tenant 1
  ok('SA login', !!SA);
  ok('HA login', !!HA);
  if (!SA) { return done(); }

  console.log('\n— Tenant scoping via X-Act-As-Tenant —');
  const globalRes = await axios.get(`${API}/ambulances?limit=500`, cfg(SA));
  const globalTenants = tenantsOf(globalRes);
  ok('SA global /ambulances returns 200', globalRes.status === 200, `status ${globalRes.status}`);
  ok('SA global view spans multiple tenants', globalTenants.length > 1, `tenants=[${globalTenants.join(',')}]`);

  const scopedRes = await axios.get(`${API}/ambulances?limit=500`, cfg(SA, 1));
  const scopedTenants = tenantsOf(scopedRes);
  ok('SA scoped /ambulances returns 200', scopedRes.status === 200, `status ${scopedRes.status}`);
  ok('SA scoped view = only tenant 1', scopedTenants.length === 1 && scopedTenants[0] === 1, `tenants=[${scopedTenants.join(',')}]`);

  const fleetRes = await axios.get(`${API}/location/fleet`, cfg(SA, 1));
  ok('SA scoped /location/fleet returns 200', fleetRes.status === 200, `status ${fleetRes.status}`);

  console.log('\n— RBAC god-mode (SA hits tenant-admin-only endpoints) —');
  // /management/users list is hospital_sysadmin/super_admin; /users is the API path.
  const usersRes = await axios.get(`${API}/users?limit=5`, cfg(SA, 1));
  ok('SA can list users (god-mode, scoped)', usersRes.status === 200, `status ${usersRes.status}`);
  // A route whose RBAC list does NOT include super_admin (driver-only). Without
  // god-mode this returns 403; with god-mode the SA passes RBAC and gets a
  // 400/404/409 (business validation) instead — proving the bypass works.
  const driverOnly = await axios.post(`${API}/deployment/deploy/self`, { ambulanceId: 1 }, cfg(SA, 1));
  ok('SA passes a driver-only route (god-mode)', driverOnly.status !== 403, `status ${driverOnly.status}`);

  console.log('\n— Header is super-admin-only —');
  // A hospital_admin (tenant 1) sending a foreign tenant header must be IGNORED:
  // they should still only ever see their own tenant (1), never tenant 2.
  const haSpoof = await axios.get(`${API}/ambulances?limit=500`, cfg(HA, 2));
  const haTenants = tenantsOf(haSpoof);
  ok('non-SA header ignored (stays tenant 1)',
    haSpoof.status === 200 && haTenants.every(t => t === 1),
    `tenants=[${haTenants.join(',')}]`);

  console.log('\n— WebSocket watch_tenant realtime —');
  await wsWatchTest(SA);

  done();
}

async function wsWatchTest(SA) {
  const driver = await login('+256771000010'); // tenant-1 driver
  if (!driver.token) { ok('driver login for WS test', false); return; }

  await new Promise((resolve) => {
    const ws = new WebSocket(`${WS}/?token=${SA}`);
    let got = false;
    const timer = setTimeout(() => {
      ok('SA received ambulance_moved for watched tenant', got);
      try { ws.close(); } catch {}
      resolve();
    }, 6000);

    ws.on('open', () => {
      ws.send(JSON.stringify({ action: 'watch_tenant', tenantId: 1 }));
      // Give the server a moment to join the room, then have the driver post GPS.
      setTimeout(async () => {
        await axios.post(`${API}/location/update`, {
          ambulanceId: 1, lat: 2.8035, lng: 32.338, accuracy_m: 10, speed_kmh: 0, heading: 0,
          ts: Math.floor(Date.now() / 1000), driver_state: 'available',
        }, cfg(driver.token)).catch(() => {});
      }, 500);
    });

    ws.on('message', (raw) => {
      try {
        const msg = JSON.parse(raw.toString());
        if (msg.type === 'ambulance_moved') { got = true; clearTimeout(timer); ok('SA received ambulance_moved for watched tenant', true); try { ws.close(); } catch {}; resolve(); }
      } catch {}
    });

    ws.on('error', () => { ok('SA WS connection', false); clearTimeout(timer); resolve(); });
  });
}

function done() {
  console.log(`\n=== RESULT: ${pass} passed, ${fail} failed ===`);
  if (fails.length) console.log('FAILED:', fails.join(' | '));
  process.exit(fail ? 1 : 0);
}

main().catch(e => { console.error('FATAL', e.message); process.exit(1); });
