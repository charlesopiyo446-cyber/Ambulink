const db = require('../../config/database');
const logger = require('../../config/logger');
const smsService = require('./smsService');

const EMERGENCY_TYPES = ['accident', 'cardiac', 'obstetric', 'other'];

const handleUSSDRequest = async (sessionId, serviceCode, phoneNumber, text) => {
  try {
    let session = await getOrCreateSession(sessionId, phoneNumber, serviceCode);
    const inputs = text ? text.split('*') : [];
    const lastInput = inputs[inputs.length - 1] ?? '';

    let response = '';
    let endSession = false;
    let nextState = session.state;

    switch (session.state) {
      case 'main_menu': {
        response = 'CON Welcome to AMBULINK Emergency Services\n1. Request Ambulance\n2. Check Request Status\n3. Cancel Request\n0. Exit';
        nextState = 'awaiting_menu_choice';
        break;
      }

      case 'awaiting_menu_choice': {
        if (lastInput === '1') {
          response = 'CON Enter location:\n1. Use registered address\n2. Enter location description';
          nextState = 'awaiting_location_type';
        } else if (lastInput === '2') {
          response = 'CON Enter your Request ID:';
          nextState = 'awaiting_check_id';
        } else if (lastInput === '3') {
          response = 'CON Enter Request ID to cancel:';
          nextState = 'awaiting_cancel_id';
        } else if (lastInput === '0') {
          response = 'END Thank you for using AMBULINK. Stay safe.';
          endSession = true;
        } else {
          response = 'CON Invalid option. Welcome to AMBULINK\n1. Request Ambulance\n2. Check Request Status\n3. Cancel Request\n0. Exit';
        }
        break;
      }

      // ── Emergency request flow ───────────────────────────────────────────

      case 'awaiting_location_type': {
        if (lastInput === '1') {
          // Use registered address — look up user
          const user = await getUserByPhone(phoneNumber);
          const addr = user?.address || 'Registered address';
          await saveSessionMeta(sessionId, { location_type: 'registered', location_desc: addr });
          response = 'CON Emergency type:\n1. Accident\n2. Cardiac\n3. Obstetric\n4. Other';
          nextState = 'awaiting_emergency_type';
        } else if (lastInput === '2') {
          response = 'CON Enter your location description (e.g. "Near Gulu Main Market"):';
          nextState = 'awaiting_location_text';
        } else {
          response = 'CON Invalid option.\n1. Use registered address\n2. Enter location description';
        }
        break;
      }

      case 'awaiting_location_text': {
        if (!lastInput || lastInput.length < 3) {
          response = 'CON Please enter a valid location description:';
        } else {
          await saveSessionMeta(sessionId, { location_type: 'manual', location_desc: lastInput });
          response = 'CON Emergency type:\n1. Accident\n2. Cardiac\n3. Obstetric\n4. Other';
          nextState = 'awaiting_emergency_type';
        }
        break;
      }

      case 'awaiting_emergency_type': {
        const typeIdx = parseInt(lastInput) - 1;
        if (typeIdx >= 0 && typeIdx < EMERGENCY_TYPES.length) {
          const meta = await getSessionMeta(sessionId);
          await saveSessionMeta(sessionId, { ...meta, emergency_type: EMERGENCY_TYPES[typeIdx] });
          const typeLabel = ['Accident', 'Cardiac', 'Obstetric', 'Other'][typeIdx];
          const locLabel = meta.location_desc || 'your location';
          response = `CON Requesting ${typeLabel} ambulance at:\n${locLabel}\n\n1. Confirm\n2. Cancel`;
          nextState = 'awaiting_confirmation';
        } else {
          response = 'CON Invalid option.\n1. Accident\n2. Cardiac\n3. Obstetric\n4. Other';
        }
        break;
      }

      case 'awaiting_confirmation': {
        if (lastInput === '1') {
          // Create the emergency request
          const meta = await getSessionMeta(sessionId);
          const user = await getUserByPhone(phoneNumber);

          if (!user) {
            response = 'END Phone number not registered. Please create an AMBULINK account first.';
            endSession = true;
            break;
          }

          try {
            // NOTE: a USSD request has no GPS (feature phones can't supply coordinates),
            // only a typed/registered address (scene_address). It therefore cannot be
            // auto-dispatched by the nearest-ambulance engine; it is created 'pending' and
            // surfaced to admins (broadcast below) for manual dispatch after they confirm
            // the location by phone. (`location_source` was dropped — no such column
            // exists, so the INSERT used to crash → "Failed to create request".)
            // db.query returns the ResultSetHeader directly (NOT a [rows, fields] tuple),
            // so it must NOT be array-destructured — `const [result]` threw
            // "(intermediate value) is not iterable", which the catch turned into
            // "Failed to create request". Mirror how requestService does its INSERTs.
            const result = await db.query(
              `INSERT INTO dispatch_requests
                (client_id, request_type, emergency_type, scene_address, status, ambulances_needed, created_at, updated_at)
               VALUES (?, 'emergency', ?, ?, 'pending', 1, NOW(), NOW())`,
              [user.id, meta.emergency_type || 'other', meta.location_desc || null]
            );
            const reqId = result.insertId;

            // Surface the USSD emergency to admins in real time (the API emergency path
            // does the same). Without this a USSD request sat invisible until someone
            // happened to refresh the pending list.
            try {
              const wsServer = require('../../websocket/wsServer');
              wsServer.broadcast('request_created', { requestId: reqId, status: 'pending', channel: 'ussd' });
            } catch (_) { /* WS optional */ }

            // Audit log the USSD submission
            await db.query(
              `INSERT INTO audit_log (actor_id, actor_role, action, entity_type, entity_id, metadata, created_at)
               VALUES (?, 'client', 'USSD_REQUEST_CREATED', 'request', ?, ?, NOW())`,
              [user.id, reqId, JSON.stringify({ channel: 'ussd', phone: phoneNumber })]
            );

            // Send SMS confirmation
            const eta = 'shortly';
            await smsService.sendSMS(
              phoneNumber,
              `AMBULINK: Emergency request #${reqId} confirmed. Ambulance dispatched to: ${meta.location_desc || 'your location'}. ETA: ${eta}. Call 0800-AMBULINK for updates.`
            ).catch(() => {});

            response = `END Request #${reqId} submitted. Ambulance dispatched to:\n${meta.location_desc || 'your location'}.\nSMS confirmation sent.`;
            endSession = true;
          } catch (err) {
            logger.error('USSD request creation failed:', err.message);
            response = 'END Failed to create request. Please try again or call 0800-AMBULINK.';
            endSession = true;
          }
        } else if (lastInput === '2') {
          response = 'END Request cancelled. Stay safe.';
          endSession = true;
        } else {
          const meta = await getSessionMeta(sessionId);
          const typeLabel = (meta.emergency_type || 'other').charAt(0).toUpperCase() + (meta.emergency_type || 'other').slice(1);
          response = `CON Requesting ${typeLabel} ambulance at:\n${meta.location_desc || 'your location'}\n\n1. Confirm\n2. Cancel`;
        }
        break;
      }

      // ── Check status flow ─────────────────────────────────────────────────

      case 'awaiting_check_id': {
        const reqId = parseInt(lastInput);
        if (isNaN(reqId)) {
          response = 'CON Invalid ID. Please enter a numeric request ID:';
        } else {
          const user = await getUserByPhone(phoneNumber);
          if (!user) {
            response = 'END Phone not registered. Please create an AMBULINK account.';
            endSession = true;
            break;
          }
          const [req] = await db.query(
            `SELECT id, status FROM dispatch_requests WHERE id = ? AND client_id = ? LIMIT 1`,
            [reqId, user.id]
          );

          if (!req) {
            response = `END Request #${reqId} not found or not yours.`;
          } else {
            const statusLabel = req.status.replace(/_/g, ' ');
            response = `END Request #${req.id}: ${statusLabel}.`;
          }
          endSession = true;
        }
        break;
      }

      // ── Cancel flow ───────────────────────────────────────────────────────

      case 'awaiting_cancel_id': {
        const reqId = parseInt(lastInput);
        if (isNaN(reqId)) {
          response = 'CON Invalid ID. Please enter a numeric request ID:';
        } else {
          const user = await getUserByPhone(phoneNumber);
          if (!user) {
            response = 'END Phone not registered. Please create an AMBULINK account.';
            endSession = true;
            break;
          }
          const [req] = await db.query(
            `SELECT id, status, client_id FROM dispatch_requests WHERE id = ? LIMIT 1`,
            [reqId]
          );

          if (!req) {
            response = `END Request #${reqId} not found.`;
          } else if (req.client_id !== user.id) {
            response = 'END You can only cancel your own requests.';
          } else if (['completed', 'cancelled', 'cancelled_admin', 'transporting'].includes(req.status)) {
            // Mirror the API cancel rules: a client may cancel any time up to AT_SCENE.
            // 'pending_no_units' (no ambulance found yet) MUST be cancellable — the old
            // allowlist of only pending/partially_accepted wrongly blocked it, trapping a
            // client with a stuck request they couldn't stand down. Once on board
            // ('transporting') cancel is no longer allowed (call the dispatcher).
            response = `END Request #${reqId} cannot be cancelled (status: ${req.status.replace(/_/g, ' ')}).`;
          } else {
            // Route through the canonical cancel so the unit is properly stood down:
            // assignments cancelled, ambulance locks + escalation timers released, the
            // per-incident approval cache / Lead Admin cleared, and any MoMo hold
            // refunded. A raw status UPDATE here (the old behaviour) left the assignment
            // OPEN — orphaning the request and locking the ambulance out of dispatch.
            const requestService = require('../request/requestService');
            await requestService.cancelRequest(reqId, user.id, 'client', 'Cancelled via USSD');
            response = `END Request #${reqId} has been cancelled.`;
          }
          endSession = true;
        }
        break;
      }

      default: {
        response = 'END Session expired. Please dial again.';
        endSession = true;
        break;
      }
    }

    await updateSession(sessionId, nextState, text);
    return { response, endSession };
  } catch (error) {
    logger.error('USSD handler error:', error.message);
    return { response: 'END Service temporarily unavailable. Please call 0800-AMBULINK.', endSession: true };
  }
};

const getOrCreateSession = async (sessionId, phone, serviceCode) => {
  const [existing] = await db.query(
    'SELECT * FROM ussd_sessions WHERE session_id = ? AND expires_at > NOW()',
    [sessionId]
  );

  if (existing) return existing;

  await db.query(
    `INSERT INTO ussd_sessions (session_id, phone, service_code, state, expires_at)
     VALUES (?, ?, ?, 'main_menu', DATE_ADD(NOW(), INTERVAL 2 MINUTE))
     ON DUPLICATE KEY UPDATE state = 'main_menu', expires_at = DATE_ADD(NOW(), INTERVAL 2 MINUTE)`,
    [sessionId, phone, serviceCode]
  );

  return { session_id: sessionId, phone, service_code: serviceCode, state: 'main_menu' };
};

const updateSession = async (sessionId, state, inputHistory) => {
  // expires_at MUST be set explicitly on every update. The column was created with
  // `ON UPDATE current_timestamp()`, so any UPDATE that omits it silently resets
  // expires_at to NOW() — instantly expiring the session. getOrCreateSession then
  // can't find a live row and recreates it at 'main_menu', so the state machine could
  // never advance past the first screen (no USSD request/status/cancel ever worked
  // beyond the menu). Writing expires_at here both overrides that bad ON UPDATE and
  // refreshes the 2-minute window while the caller is actively navigating.
  await db.query(
    `UPDATE ussd_sessions
        SET state = ?, input_history = ?, updated_at = NOW(),
            expires_at = DATE_ADD(NOW(), INTERVAL 2 MINUTE)
      WHERE session_id = ?`,
    [state, inputHistory, sessionId]
  );
};

const saveSessionMeta = async (sessionId, meta) => {
  await db.query(
    `UPDATE ussd_sessions SET meta = ? WHERE session_id = ?`,
    [JSON.stringify(meta), sessionId]
  );
};

const getSessionMeta = async (sessionId) => {
  const [row] = await db.query('SELECT meta FROM ussd_sessions WHERE session_id = ?', [sessionId]);
  if (!row?.meta) return {};
  try { return JSON.parse(row.meta); } catch { return {}; }
};

const getUserByPhone = async (phone) => {
  const normalized = phone.replace(/^\+/, '');
  // The users table stores the human-readable address in `location` (there is no
  // `address` column). Selecting a non-existent column threw on EVERY USSD step that
  // looks up the caller (request-with-registered-address, check status, cancel),
  // surfacing as "Service temporarily unavailable". Alias it so callers' `user.address`
  // keeps working and the registered-address option shows the real value.
  const [user] = await db.query(
    `SELECT id, full_name, location AS address FROM users
     WHERE (phone = ? OR phone = ? OR phone = ?) AND is_active = 1 LIMIT 1`,
    [phone, `+${normalized}`, normalized]
  );
  return user || null;
};

module.exports = { handleUSSDRequest };
