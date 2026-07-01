const requestService = require('../services/request/requestService');
const dispatchEngine = require('../services/dispatch/dispatchEngine');
const { success } = require('../utils/responseFormatter');
const logger = require('../config/logger');
const { NotFoundError, ValidationError } = require('../utils/errorClasses');
const wsServer = require('../websocket/wsServer');
const db = require('../config/database');
const auditService = require('../services/audit/auditService');
const haversine = require('../services/dispatch/haversine');

const createEmergency = async (req, res, next) => {
  try {
    const clientId = req.user.id;
    const { scene_lat, scene_lng, scene_accuracy_m, emergency_type, ambulances_needed, notes, accuracy_degraded, idempotencyKey } = req.body;

    const request = await requestService.createEmergencyRequest({
      clientId,
      scene_lat,
      scene_lng,
      scene_accuracy_m,
      emergency_type,
      ambulances_needed: ambulances_needed || 1,
      notes,
      accuracy_degraded: accuracy_degraded || false,
      idempotencyKey,
    });

    // Only run dispatch for a freshly created request. A de-duplicated replay
    // already has dispatch in flight — re-running it would double-dispatch.
    if (!request.deduplicated) {
      dispatchEngine.dispatch(request.id).catch(err => {
        logger.error('Dispatch engine error:', err);
      });
    }

    logger.info('Emergency request created', { requestId: request.id, clientId, deduplicated: !!request.deduplicated });

    // Notify all tenant admin connections that a new request arrived. Skip on a
    // de-duplicated re-fire — the request already exists, so re-broadcasting would
    // raise a phantom "new request" alert for an incident admins already see.
    if (!request.deduplicated) {
      wsServer.broadcast('request_created', { requestId: request.id, status: 'pending' });
    }

    return res.status(201).json(success({
      requestId: request.id,
      status: 'pending',
      message: 'Emergency request dispatched',
    }, 'Emergency request created', 201));
  } catch (err) {
    next(err);
  }
};

const createNonEmergency = async (req, res, next) => {
  try {
    const clientId = req.user.id;
    const {
      scene_lat, scene_lng, destination_lat, destination_lng, destination_address,
      pickup_at, notes, payment_method, contact_phone,
      preferred_tenant_id, preferred_plate_number, agreed_amount_ugx, ambulances_needed,
      idempotencyKey,
    } = req.body;

    // A non-emergency booking must route to a provider so a tenant admin can DISCOVER and
    // assign it (the scheduled-bookings queue is scoped to the client's home tenant OR an
    // explicit preferred_tenant_id). With neither, the booking is orphaned — no admin can
    // ever find it and the client waits forever. Both client UIs already require choosing a
    // provider; enforce the same here so a direct API call can't create an undiscoverable booking.
    if (!preferred_tenant_id && !req.user.tenantId) {
      return res.status(400).json({
        success: false,
        error: { code: 'PROVIDER_REQUIRED', message: 'Please select an ambulance service provider' },
      });
    }

    const request = await requestService.createNonEmergencyRequest({
      clientId,
      scene_lat,
      scene_lng,
      destination_lat,
      destination_lng,
      destination_address,
      pickup_at,
      notes,
      payment_method,
      contact_phone: contact_phone || null,
      preferred_tenant_id: preferred_tenant_id || null,
      preferred_plate_number: preferred_plate_number || null,
      agreed_amount_ugx: agreed_amount_ugx || null,
      ambulances_needed: ambulances_needed || 1,
      idempotencyKey: idempotencyKey || null,
    });

    logger.info('Non-emergency request created', { requestId: request.id, clientId });

    return res.status(201).json(success({
      requestId: request.id,
      status: 'pending',
      fare: request.fare_ugx,
      free: request.free ?? false,
      payment_method: request.payment_method,
      payment_status: request.payment_status,
    }, 'Booking created successfully', 201));
  } catch (err) {
    next(err);
  }
};

const getRequest = async (req, res, next) => {
  try {
    const { id } = req.params;
    const userId = req.user.id;
    const userRole = req.user.role;
    const tenantId = req.user.tenantId;

    const request = await requestService.getRequestById(id, userId, userRole, tenantId);

    if (!request) {
      throw new NotFoundError('Request not found');
    }

    return res.json(success(request, 'Request retrieved'));
  } catch (err) {
    next(err);
  }
};

const listRequests = async (req, res, next) => {
  try {
    const userId = req.user.id;
    const userRole = req.user.role;
    const tenantId = req.user.tenantId;
    const { status, page = 1, limit = 20, startDate, endDate, request_type } = req.query;

    const requests = await requestService.listRequests({
      userId,
      userRole,
      tenantId,
      status,
      page: parseInt(page),
      limit: parseInt(limit),
      startDate,
      endDate,
      requestType: request_type,
    });

    return res.json(success(requests, 'Requests retrieved'));
  } catch (err) {
    next(err);
  }
};

const acceptRequest = async (req, res, next) => {
  try {
    const { id } = req.params;
    const adminId = req.user.id;
    const adminTenantId = req.user.tenantId;
    const { ambulanceId, driverId } = req.body;

    const result = await requestService.acceptRequest(id, adminId, adminTenantId, ambulanceId, driverId);

    // Change Set A: approval-release outcome — close sibling admins' popups and
    // announce the Lead Admin (tenant-scoped). The driver was just notified.
    if (result?.mode === 'approved') {
      wsServer.pushToTenant(result.tenantId, 'approval_closed', {
        requestId: Number(id), tenantId: result.tenantId, leadAdminId: result.leadAdminId,
      });
      wsServer.pushToTenant(result.tenantId, 'lead_admin_assigned', {
        requestId: Number(id), leadAdminId: result.leadAdminId,
      });
      logger.info('Ambulance release approved', { requestId: id, adminId, tenantId: result.tenantId });
      return res.json(success(result, 'Ambulance release approved'));
    }

    logger.info('Request accepted', { requestId: id, adminId, ambulanceId });

    wsServer.broadcast('request_updated', { requestId: id, status: 'accepted' });

    return res.json(success(result, 'Request accepted'));
  } catch (err) {
    next(err);
  }
};

const declineRequest = async (req, res, next) => {
  try {
    const { id } = req.params;
    const adminId = req.user.id;
    const adminTenantId = req.user.tenantId;
    const { reason } = req.body;

    await requestService.declineRequest(id, adminId, adminTenantId, reason);

    logger.info('Request declined', { requestId: id, adminId });

    return res.json(success(null, 'Request declined'));
  } catch (err) {
    next(err);
  }
};

const updateDriverStatus = async (req, res, next) => {
  try {
    const { id } = req.params;
    const driverId = req.user.id;
    const { status, notes, vehicleIssues } = req.body;

    const result = await requestService.updateDriverStatus(id, driverId, status, notes, vehicleIssues);

    logger.info('Driver status updated', { requestId: id, driverId, status });

    wsServer.broadcast('request_updated', { requestId: id, status });

    return res.json(success(result, 'Status updated'));
  } catch (err) {
    next(err);
  }
};

const cancelRequest = async (req, res, next) => {
  try {
    const { id } = req.params;
    const userId = req.user.id;
    const userRole = req.user.role;
    const { reason } = req.body;

    await requestService.cancelRequest(id, userId, userRole, reason);

    logger.info('Request cancelled', { requestId: id, userId });

    wsServer.broadcast('request_updated', { requestId: id, status: 'cancelled' });

    return res.json(success(null, 'Request cancelled'));
  } catch (err) {
    next(err);
  }
};

const getRequestHistory = async (req, res, next) => {
  try {
    const { id } = req.params;
    const userId = req.user.id;
    const userRole = req.user.role;
    const tenantId = req.user.tenantId;

    const history = await requestService.getRequestHistory(id, userId, userRole, tenantId);

    return res.json(success(history, 'Request history retrieved'));
  } catch (err) {
    next(err);
  }
};

/**
 * Fleet manager / admin manually dispatches a specific ambulance to a request.
 * Bypasses the ranking algorithm; still respects per-ambulance locks.
 */
const forceDispatch = async (req, res, next) => {
  try {
    const { id } = req.params;
    const adminId = req.user.id;
    const adminRole = req.user.role;
    const adminTenantId = req.user.tenantId; // null for super_admin
    const { ambulanceId, notes } = req.body;

    if (!ambulanceId) throw new ValidationError('ambulanceId is required');

    const result = await requestService.forceDispatch(id, adminId, adminRole, adminTenantId, parseInt(ambulanceId), notes);

    logger.info('Force dispatch issued', { requestId: id, ambulanceId, adminId });

    wsServer.broadcast('request_updated', { requestId: id, status: 'dispatched', ambulanceId });

    return res.json(success(result, 'Ambulance dispatched to request'));
  } catch (err) {
    next(err);
  }
};

/**
 * Returns requests that still need ambulances — coordination panel for fleet managers.
 */
const getPendingCoordination = async (req, res, next) => {
  try {
    const tenantId = req.user.tenantId; // null for super_admin → sees all

    const requests = await requestService.getPendingCoordination(tenantId);

    return res.json(success({ requests, count: requests.length }, 'Coordination requests retrieved'));
  } catch (err) {
    next(err);
  }
};

/**
 * NON-EMERGENCY: roadworthy, free ambulances a tenant can assign to a booking, each
 * annotated with a per-km price quote (free tenants → 0). No nearest-search.
 */
const getAssignableAmbulances = async (req, res, next) => {
  try {
    const { id } = req.params;
    const det = await requestService.getRequestById(id);
    if (det.request_type !== 'non_emergency') {
      return res.status(400).json({ success: false, error: { code: 'NOT_BOOKING', message: 'Only non-emergency bookings are manually assigned this way' } });
    }
    const tenantId = req.user.tenantId || det.preferred_tenant_id;
    const ambulances = await requestService.getAssignableForBooking(tenantId);
    const haveScene = det.scene_lat != null && det.scene_lng != null;
    const haveDest = det.destination_lat != null && det.destination_lng != null;
    const km = (haveScene && haveDest)
      ? haversine.calculateDistance(det.scene_lat, det.scene_lng, det.destination_lat, det.destination_lng)
      : 10; // fallback estimate when coords are missing (free-text destination)
    const withQuote = await Promise.all(
      ambulances.map(async (a) => ({ ...a, quote: await requestService.quoteBookingFare(tenantId, a.id, km) }))
    );
    return res.json(success({ ambulances: withQuote, count: withQuote.length, distanceKm: Math.round(km * 100) / 100 }, 'Assignable ambulances retrieved'));
  } catch (err) {
    next(err);
  }
};

/**
 * NON-EMERGENCY: admin/fleet assigns a chosen ambulance to a booking (manual, no
 * escalation). Optional agreed (bargained) amount. Notifies the client.
 */
const assignBooking = async (req, res, next) => {
  try {
    const { id } = req.params;
    const { ambulanceId, agreedAmountUgx } = req.body;
    if (!ambulanceId) {
      return res.status(400).json({ success: false, error: { code: 'VALIDATION_ERROR', message: 'ambulanceId is required' } });
    }
    const result = await requestService.assignBooking(id, parseInt(ambulanceId), {
      adminId: req.user.id, adminRole: req.user.role, adminTenantId: req.user.tenantId,
      agreedAmountUgx: agreedAmountUgx != null ? Number(agreedAmountUgx) : null,
    });
    if (result.clientId) wsServer.pushToUser(result.clientId, 'request_updated', { requestId: Number(id), status: 'assigned' });
    wsServer.broadcast('request_updated', { requestId: Number(id), status: 'assigned' });
    logger.info('Booking assigned', { requestId: id, ambulanceId, by: req.user.id });
    return res.json(success(result, 'Booking assigned'));
  } catch (err) {
    next(err);
  }
};

/**
 * Driver sets the DESTINATION HOSPITAL (auto-recommended or manually chosen). Persists
 * it and fans out 'destination_set' to the client + owning tenant so their tracking
 * maps switch the live route from scene → hospital and show the hospital + ETA.
 */
const setDestination = async (req, res, next) => {
  try {
    const { id } = req.params;
    const driverId = req.user.id;
    const { hospitalTenantId, destinationLat, destinationLng, destinationAddress } = req.body;
    const result = await requestService.setDestination(id, driverId, {
      hospitalTenantId, destinationLat, destinationLng, destinationAddress,
    });
    if (result.clientId) wsServer.pushToUser(result.clientId, 'destination_set', result);
    if (result.tenantId) wsServer.pushToTenant(result.tenantId, 'destination_set', result);
    wsServer.broadcast('request_updated', { requestId: Number(id), status: 'destination_set' });
    logger.info('Destination hospital set', { requestId: id, driverId, hospital: result.hospitalName || result.destinationAddress });
    return res.json(success(result, 'Destination set'));
  } catch (err) {
    next(err);
  }
};

/**
 * Admin APPROVAL QUEUE — emergencies awaiting an APPROVE RELEASE decision by this
 * admin's tenant, oldest-first. Feeds the prioritized approval queue UI so the
 * 60 s window is met even under concurrent load.
 */
const getPendingApprovals = async (req, res, next) => {
  try {
    const tenantId = req.user.tenantId;
    const approvals = await requestService.getPendingApprovals(tenantId);
    return res.json(success({ approvals, count: approvals.length }, 'Pending approvals retrieved'));
  } catch (err) {
    next(err);
  }
};

const driverAccept = async (req, res, next) => {
  try {
    const { id } = req.params;
    const driverId = req.user.id;

    // Accept atomically. Two things must hold and they race with each other and
    // with the escalation worker, so we do it inside a transaction that locks the
    // request row (FOR UPDATE) to serialise all concurrent accepts for this request:
    //   1. This driver must actually have a 'notified' assignment (authorisation —
    //      without it any driver could flip their ambulance to en_route and fire a
    //      false "driver accepted" notification by POSTing to /:id/driver-accept).
    //   2. The request's needed ambulance slots must not already be filled. Without
    //      this cap, two drivers simultaneously 'notified' for a 1-unit request could
    //      both accept → two ambulances dispatched for one patient (double-dispatch).
    const outcome = await db.transaction(async (conn) => {
      // Lock the request row — serialises every concurrent accept for this request.
      const [reqRows] = await conn.query(
        `SELECT id, ambulances_needed FROM dispatch_requests WHERE id = ? FOR UPDATE`,
        [id]
      );
      if (!reqRows.length) return { notFound: true };
      const needed = reqRows[0].ambulances_needed || 1;

      const [aRows] = await conn.query(
        `SELECT id, ambulance_id, road_dist_km, road_duration_s, bullmq_job_id, status
           FROM dispatch_assignments
          WHERE request_id = ? AND driver_id = ? AND status IN ('notified', 'accepted')
          ORDER BY (status = 'notified') DESC
          LIMIT 1`,
        [id, driverId]
      );
      if (!aRows.length) return { notFound: true };
      const assignment = aRows[0];

      // Dual-confirmation: a Hospital Admin may have ALREADY accepted (Step 1) this
      // driver's assignment before the driver tapped Accept. In that case the slot is
      // already counted and the ambulance is already en_route, so the driver is simply
      // confirming (Step 2) — do NOT re-run the slot cap (it would supersede their own
      // unit) and do NOT 404. Just ensure the trip is active and fall through to fire
      // the Step-2 client notification.
      if (assignment.status === 'accepted') {
        await conn.query(
          `UPDATE dispatch_requests SET status = 'in_progress' WHERE id = ? AND status IN ('pending','partially_accepted','accepted')`,
          [id]
        );
        return { accepted: true, assignment };
      }

      // Count slots already taken by other accepted/active assignments.
      const [cRows] = await conn.query(
        `SELECT COUNT(*) AS taken FROM dispatch_assignments
          WHERE request_id = ? AND status IN ('accepted','en_route','on_scene','transporting')`,
        [id]
      );
      if (cRows[0].taken >= needed) {
        // Slots already filled by other unit(s) — this driver lost the race.
        await conn.query(
          `UPDATE dispatch_assignments SET status = 'superseded' WHERE id = ?`,
          [assignment.id]
        );
        return { superseded: true, assignment };
      }

      await conn.query(
        `UPDATE dispatch_assignments SET status = 'accepted', accepted_at = NOW() WHERE id = ?`,
        [assignment.id]
      );
      await conn.query(
        `UPDATE ambulances SET status = 'en_route' WHERE id = ?`,
        [assignment.ambulance_id]
      );
      await conn.query(
        `UPDATE dispatch_requests SET status = 'in_progress' WHERE id = ? AND status IN ('pending','partially_accepted','accepted')`,
        [id]
      );
      return { accepted: true, assignment };
    });

    if (outcome.notFound) {
      throw new NotFoundError('No pending assignment found for you on this request');
    }

    if (outcome.superseded) {
      // Release the lock so this ambulance returns to the available pool, and cancel
      // its escalation timer. Tell the driver the call was already taken.
      const { releaseAmbulanceLock } = require('../services/dispatch/collisionGuard');
      releaseAmbulanceLock(outcome.assignment.ambulance_id).catch(() => {});
      if (outcome.assignment.bullmq_job_id) {
        require('../services/dispatch/escalationManager')
          .cancelEscalation(outcome.assignment.bullmq_job_id).catch(() => {});
      }
      logger.info('Driver accept superseded — slots already filled', { requestId: id, driverId });
      return res.status(409).json({
        success: false,
        error: { message: 'This request has already been accepted by another unit', code: 'ALREADY_ACCEPTED' },
      });
    }

    const assignment = outcome.assignment;

    // Cancel the escalation timer now that this assignment is accepted.
    if (assignment.bullmq_job_id) {
      require('../services/dispatch/escalationManager').cancelEscalation(assignment.bullmq_job_id).catch(() => {});
    }

    wsServer.broadcast('request_updated', { requestId: id, status: 'in_progress' });
    logger.info('Driver accepted request', { requestId: id, driverId, assignmentId: assignment.id });

    // Gather driver name, plate, phone and ETA for UC-C19 (Step 2 dual-confirmation to client)
    const [requestRow] = await db.query(
      `SELECT dr.client_id, u.phone AS client_phone,
              du.full_name AS driver_name, du.phone AS driver_phone,
              a.plate_number
       FROM dispatch_requests dr
       JOIN users u ON dr.client_id = u.id
       LEFT JOIN users du ON du.id = ?
       LEFT JOIN ambulances a ON a.id = ?
       WHERE dr.id = ?`,
      [driverId, assignment?.ambulance_id ?? null, id]
    );

    if (requestRow) {
      const etaMin = assignment?.road_duration_s
        ? Math.round(assignment.road_duration_s / 60)
        : null;
      const roadKm = assignment?.road_dist_km
        ? parseFloat(assignment.road_dist_km).toFixed(1)
        : null;

      const bodyParts = [`Driver ${requestRow.driver_name || 'your driver'} is on the way.`];
      if (requestRow.plate_number) bodyParts.push(`Plate: ${requestRow.plate_number}.`);
      if (etaMin !== null) bodyParts.push(`ETA: ~${etaMin} min.`);
      if (requestRow.driver_phone) bodyParts.push(`Call driver: ${requestRow.driver_phone}.`);

      const fcmService = require('../services/notification/fcmService');
      // UC-C19 — Step 2: Driver has accepted; notify client with full driver details
      fcmService.sendPushNotification(requestRow.client_id, {
        notification: {
          title: 'Driver Accepted — Help Is On The Way',
          body: bodyParts.join(' '),
        },
        data: {
          requestId: id.toString(),
          action: 'driver_accepted',
          status: 'in_progress',
          confirmationStep: '2',
          driverName: requestRow.driver_name || '',
          driverPhone: requestRow.driver_phone || '',
          plateNumber: requestRow.plate_number || '',
          etaMinutes: etaMin !== null ? String(etaMin) : '',
          roadDistanceKm: roadKm || '',
        },
      }).catch(() => {});

      return res.json(success({
        accepted: true,
        client_phone: requestRow.client_phone ?? null,
        driver_name: requestRow.driver_name ?? null,
        plate_number: requestRow.plate_number ?? null,
        eta_minutes: etaMin,
        road_distance_km: roadKm,
      }, 'Request accepted'));
    }

    return res.json(success({ accepted: true, client_phone: null }, 'Request accepted'));
  } catch (err) {
    next(err);
  }
};

const driverDecline = async (req, res, next) => {
  try {
    const { id } = req.params;
    const driverId = req.user.id;

    const [assignment] = await db.query(
      `SELECT id, ambulance_id, bullmq_job_id FROM dispatch_assignments
       WHERE request_id = ? AND driver_id = ? AND status = 'notified'`,
      [id, driverId]
    );
    if (!assignment) {
      throw new NotFoundError('No pending assignment found for you on this request');
    }

    await db.query(
      `UPDATE dispatch_assignments SET status = 'declined' WHERE id = ?`,
      [assignment.id]
    );

    logger.info('Driver declined request', { requestId: id, driverId });

    // Cancel the escalation timer that was waiting and immediately re-dispatch
    {
      const { cancelEscalation } = require('../services/dispatch/escalationManager');
      if (assignment.bullmq_job_id) {
        cancelEscalation(assignment.bullmq_job_id).catch(() => {});
      }
      const { releaseAmbulanceLock } = require('../services/dispatch/collisionGuard');
      releaseAmbulanceLock(assignment.ambulance_id).catch(() => {});

      // Re-run dispatch immediately so the next nearest ambulance is notified —
      // but ONLY for emergencies. Scheduled (non_emergency) bookings are not
      // location/speed sensitive, so they must NOT trigger a nearest-ambulance
      // search; they fall back to pending for manual re-assignment by an admin.
      const [request] = await db.query(
        `SELECT status, request_type FROM dispatch_requests WHERE id = ? AND status IN ('pending','partially_accepted')`,
        [id]
      );
      if (request && request.request_type === 'emergency') {
        dispatchEngine.dispatch(parseInt(id)).catch(err =>
          logger.warn('Re-dispatch after driver decline failed', { requestId: id, err: err.message })
        );
      }
    }

    return res.json(success(null, 'Request declined'));
  } catch (err) {
    next(err);
  }
};

const submitFeedback = async (req, res, next) => {
  try {
    const clientId = req.user.id;
    const { id: requestId } = req.params;
    const { rating, comment, response_time_rating, driver_conduct_rating, vehicle_condition_rating } = req.body;

    if (!rating || rating < 1 || rating > 5) {
      return res.status(400).json({ success: false, error: { message: 'Rating must be between 1 and 5', code: 'VALIDATION_ERROR' } });
    }

    const [request] = await db.query(
      'SELECT id, client_id, status FROM dispatch_requests WHERE id = ? AND client_id = ?',
      [requestId, clientId]
    );
    if (!request) throw new NotFoundError('Request not found');
    if (request.status !== 'completed') {
      return res.status(400).json({ success: false, error: { message: 'Feedback can only be submitted for completed trips', code: 'VALIDATION_ERROR' } });
    }

    const [existing] = await db.query(
      'SELECT id FROM feedback_ratings WHERE request_id = ? AND client_id = ?',
      [requestId, clientId]
    );
    if (existing) {
      return res.status(409).json({ success: false, error: { message: 'Feedback already submitted for this trip', code: 'CONFLICT' } });
    }

    const [assignment] = await db.query(
      'SELECT driver_id FROM dispatch_assignments WHERE request_id = ? AND status = "completed" LIMIT 1',
      [requestId]
    );
    const driverId = assignment ? assignment.driver_id : null;

    const result = await db.query(
      `INSERT INTO feedback_ratings (request_id, client_id, driver_id, rating, comment, response_time_rating, driver_conduct_rating, vehicle_condition_rating)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      [requestId, clientId, driverId, rating, comment || null, response_time_rating || null, driver_conduct_rating || null, vehicle_condition_rating || null]
    );

    logger.info('Feedback submitted', { requestId, clientId, rating });
    return res.status(201).json(success({ id: result.insertId, rating }, 'Feedback submitted', 201));
  } catch (err) { next(err); }
};

const getClientMedicalData = async (req, res, next) => {
  try {
    const { id: requestId } = req.params;
    const tenantId = req.user.tenantId;

    const [request] = await db.query(
      `SELECT dr.id, dr.client_id, dr.status, dr.request_type
       FROM dispatch_requests dr
       WHERE dr.id = ?`,
      [requestId]
    );

    if (!request) throw new NotFoundError('Request not found');

    // Only allow access for active/in-progress emergencies
    const allowedStatuses = ['pending', 'accepted', 'in_progress', 'transporting'];
    if (!allowedStatuses.includes(request.status)) {
      return res.status(403).json({ success: false, error: { message: 'Medical data only accessible for active emergencies', code: 'FORBIDDEN' } });
    }

    const [client] = await db.query(
      `SELECT u.id, u.full_name, u.phone, u.age, u.sex, u.blood_group, u.allergies, u.chronic_conditions,
              u.emergency_contact_name, u.emergency_contact_phone
       FROM users u WHERE u.id = ?`,
      [request.client_id]
    );

    if (!client) throw new NotFoundError('Client not found');

    await auditService.log({
      actorId: req.user.id,
      actorRole: req.user.role,
      action: 'CLIENT_MEDICAL_DATA_ACCESSED',
      entityType: 'request',
      entityId: requestId,
      metadata: { clientId: request.client_id },
      ipAddress: req.ip,
    });

    return res.json(success({
      clientId: client.id,
      fullName: client.full_name,
      phone: client.phone,
      age: client.age,
      sex: client.sex,
      bloodGroup: client.blood_group,
      allergies: client.allergies,
      chronicConditions: client.chronic_conditions,
      emergencyContactName: client.emergency_contact_name,
      emergencyContactPhone: client.emergency_contact_phone,
    }, 'Client medical data retrieved'));
  } catch (err) { next(err); }
};

// Returns scene coordinates of all pending/active requests for admin map pins
const getMapPins = async (req, res, next) => {
  try {
    const tenantId = req.user.tenantId;
    let rows;
    if (tenantId) {
      rows = await db.readQuery(
        `SELECT DISTINCT r.id, r.request_type, r.emergency_type, r.status,
                r.scene_lat, r.scene_lng, r.created_at, r.ambulances_needed,
                u.full_name as client_name
         FROM dispatch_requests r
         JOIN users u ON r.client_id = u.id
         LEFT JOIN dispatch_assignments da ON da.request_id = r.id AND da.tenant_id = ?
         WHERE r.status IN ('pending','partially_accepted','accepted','in_progress')
           AND r.scene_lat IS NOT NULL
           AND (da.id IS NOT NULL OR (r.request_type = 'non_emergency' AND (u.tenant_id = ? OR r.preferred_tenant_id = ?)))`,
        [tenantId, tenantId, tenantId]
      );
    } else {
      rows = await db.readQuery(
        `SELECT r.id, r.request_type, r.emergency_type, r.status,
                r.scene_lat, r.scene_lng, r.created_at, r.ambulances_needed,
                u.full_name as client_name
         FROM dispatch_requests r
         JOIN users u ON r.client_id = u.id
         WHERE r.status IN ('pending','partially_accepted','accepted','in_progress')
           AND r.scene_lat IS NOT NULL
         ORDER BY r.created_at DESC LIMIT 200`
      );
    }
    return res.json(success(rows, 'Map pins retrieved'));
  } catch (err) { next(err); }
};

module.exports = {
  createEmergency,
  createNonEmergency,
  getRequest,
  listRequests,
  acceptRequest,
  declineRequest,
  driverAccept,
  driverDecline,
  updateDriverStatus,
  cancelRequest,
  forceDispatch,
  getPendingCoordination,
  getPendingApprovals,
  setDestination,
  getAssignableAmbulances,
  assignBooking,
  getRequestHistory,
  submitFeedback,
  getClientMedicalData,
  getMapPins,
};
