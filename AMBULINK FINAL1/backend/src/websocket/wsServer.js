const { WebSocketServer } = require('ws');
const jwt = require('jsonwebtoken');
const config = require('../config/env');
const redis = require('../config/redis');
const db = require('../config/database');
const logger = require('../config/logger');
const { REDIS_KEYS } = require('../config/constants');

// userId  → Set<WebSocket>
const userClients = new Map();
// tenantId → Set<WebSocket>
const tenantClients = new Map();

let wss = null;

const attach = (server) => {
  // noServer mode so we can accept WebSocket upgrades on TWO paths that share the
  // same auth + handling below:
  //   '/'   — mobile app (getWsBaseUrl connects to the origin root)
  //   '/ws' — web dashboard when served same-origin by this backend (constants.ts
  //           derives wss://<host>/ws). In dev the Vite proxy rewrites /ws → /, so
  //           this also keeps the dev web app working.
  wss = new WebSocketServer({ noServer: true });

  server.on('upgrade', (req, socket, head) => {
    let pathname = '/';
    try { pathname = new URL(req.url, 'http://localhost').pathname; } catch (_) {}
    if (pathname === '/' || pathname === '/ws') {
      wss.handleUpgrade(req, socket, head, (ws) => wss.emit('connection', ws, req));
    } else {
      socket.destroy();
    }
  });

  wss.on('connection', async (ws, req) => {
    try {
      const url = new URL(req.url, 'http://localhost');
      const token = url.searchParams.get('token');
      if (!token) { ws.close(1008, 'Missing token'); return; }

      let decoded;
      try {
        decoded = jwt.verify(token, config.jwt.publicKey, {
          algorithms: ['RS256'],
          issuer: config.jwt.issuer,
        });
      } catch {
        ws.close(1008, 'Invalid token');
        return;
      }

      // Resolve user data: Redis session cache first, DB fallback on miss/expiry
      const cacheKey = `${REDIS_KEYS.SESSION}${decoded.userId}`;
      let userData = await redis.hgetall(cacheKey);

      if (!userData || !userData.role) {
        // Redis miss (session expired, Redis restarted, or first WS after login).
        // Fall back to DB — same approach as the HTTP auth middleware.
        try {
          const [rows] = await db.primaryPool.query(
            'SELECT id, role, tenant_id FROM users WHERE id = ? AND is_active = 1 LIMIT 1',
            [decoded.userId],
          );
          if (!rows.length) {
            ws.close(1008, 'User not found or inactive');
            return;
          }
          const row = rows[0];
          userData = { role: row.role, tenantId: row.tenant_id ? String(row.tenant_id) : '' };
          // Re-populate Redis so the next connection is served from cache
          await redis.hmset(cacheKey, userData);
          await redis.expire(cacheKey, 900);
        } catch (dbErr) {
          logger.error('WS: DB session fallback failed', { userId: decoded.userId, error: dbErr.message });
          ws.close(1011, 'Session lookup failed');
          return;
        }
      }

      ws.userId   = decoded.userId;
      ws.tenantId = userData.tenantId ? parseInt(userData.tenantId) : null;
      ws.role     = userData.role;
      ws.isAlive  = true;

      // Register in lookup maps
      if (!userClients.has(ws.userId)) userClients.set(ws.userId, new Set());
      userClients.get(ws.userId).add(ws);

      if (ws.tenantId) {
        if (!tenantClients.has(ws.tenantId)) tenantClients.set(ws.tenantId, new Set());
        tenantClients.get(ws.tenantId).add(ws);
      }

      ws.send(JSON.stringify({ type: 'connected', userId: ws.userId }));
      logger.info('WebSocket connected', { userId: ws.userId, role: ws.role, tenantId: ws.tenantId });

      ws.on('pong', () => { ws.isAlive = true; });

      // Inbound messages. The only supported client→server action is a super_admin
      // asking to "watch" a specific tenant's live channel: this joins the SA socket
      // to that tenant's room so tenant-scoped fan-outs (ambulance_moved, client_moved)
      // reach it. A normal tenant user's socket is already in its own tenant room, so
      // this is super_admin-only. Switching tenants leaves the previous room first.
      ws.on('message', (raw) => {
        let msg;
        try { msg = JSON.parse(raw.toString()); } catch { return; }
        if (!msg || typeof msg !== 'object') return;

        if (msg.action === 'watch_tenant' || msg.action === 'unwatch_tenant') {
          if (ws.role !== 'super_admin') return; // only the platform owner may cross tenants

          // Leave the previously-watched tenant room (if any and not its own tenant)
          if (ws.watchedTenantId && ws.watchedTenantId !== ws.tenantId) {
            const prev = tenantClients.get(ws.watchedTenantId);
            if (prev) { prev.delete(ws); if (!prev.size) tenantClients.delete(ws.watchedTenantId); }
          }
          ws.watchedTenantId = null;

          if (msg.action === 'watch_tenant') {
            const tid = parseInt(msg.tenantId, 10);
            if (Number.isInteger(tid) && tid > 0) {
              if (!tenantClients.has(tid)) tenantClients.set(tid, new Set());
              tenantClients.get(tid).add(ws);
              ws.watchedTenantId = tid;
            }
          }
        }
      });

      ws.on('close', () => {
        const uc = userClients.get(ws.userId);
        if (uc) { uc.delete(ws); if (!uc.size) userClients.delete(ws.userId); }

        if (ws.tenantId) {
          const tc = tenantClients.get(ws.tenantId);
          if (tc) { tc.delete(ws); if (!tc.size) tenantClients.delete(ws.tenantId); }
        }

        // Super-admin watched-tenant room (joined via watch_tenant) — clean up too.
        if (ws.watchedTenantId && ws.watchedTenantId !== ws.tenantId) {
          const wc = tenantClients.get(ws.watchedTenantId);
          if (wc) { wc.delete(ws); if (!wc.size) tenantClients.delete(ws.watchedTenantId); }
        }

        logger.info('WebSocket disconnected', { userId: ws.userId });
      });

      ws.on('error', (err) => {
        logger.error('WebSocket error', { userId: ws.userId, error: err.message });
        ws.close();
      });

    } catch (err) {
      logger.error('WebSocket connection setup failed', { error: err.message });
      ws.close(1011, 'Internal error');
    }
  });

  // Heartbeat — drop dead connections every 30 s
  const heartbeat = setInterval(() => {
    wss.clients.forEach((ws) => {
      if (!ws.isAlive) { ws.terminate(); return; }
      ws.isAlive = false;
      ws.ping();
    });
  }, 30000);

  wss.on('close', () => clearInterval(heartbeat));

  logger.info('✅ WebSocket server attached');
};

// ── Push helpers ──────────────────────────────────────────────────────────────

const send = (ws, type, data) => {
  if (ws.readyState === 1 /* OPEN */) {
    try { ws.send(JSON.stringify({ type, data, ts: Date.now() })); } catch (_) {}
  }
};

/** Push an event to all connections of a specific user. Returns # of sockets reached. */
const pushToUser = (userId, type, data) => {
  // Be robust to userId type drift (JWT may decode the id as a string while DB
  // queries return a number) — try the value as-is, then the numeric form.
  let sockets = userClients.get(userId);
  if (!sockets && typeof userId !== 'number') sockets = userClients.get(Number(userId));
  if (!sockets && typeof userId === 'number') sockets = userClients.get(String(userId));
  if (!sockets) return 0;
  let n = 0;
  sockets.forEach(ws => { send(ws, type, data); n++; });
  return n;
};

/** Push an event to all connections belonging to a tenant */
const pushToTenant = (tenantId, type, data) => {
  const sockets = tenantClients.get(tenantId);
  if (!sockets) return;
  sockets.forEach(ws => send(ws, type, data));
};

/** Push an event to every connected client (super admin broadcasts) */
const broadcast = (type, data) => {
  if (!wss) return;
  wss.clients.forEach(ws => send(ws, type, data));
};

/**
 * Is this user CURRENTLY connected over a live WebSocket?
 * Used by the dispatch auto-release safety net: an admin who isn't connected
 * cannot approve an emergency release in real time, so the system must not stall
 * waiting on them. Robust to userId string/number drift (same as pushToUser).
 */
const isUserConnected = (userId) => {
  let sockets = userClients.get(userId);
  if (!sockets && typeof userId !== 'number') sockets = userClients.get(Number(userId));
  if (!sockets && typeof userId === 'number') sockets = userClients.get(String(userId));
  if (!sockets || sockets.size === 0) return false;
  // A socket is only useful if it is actually OPEN (readyState 1).
  for (const ws of sockets) { if (ws.readyState === 1) return true; }
  return false;
};

module.exports = { attach, pushToUser, pushToTenant, broadcast, isUserConnected };
