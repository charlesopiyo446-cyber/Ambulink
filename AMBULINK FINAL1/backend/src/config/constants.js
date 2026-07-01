module.exports = Object.freeze({
  ROLES: {
    CLIENT: 'client',
    DRIVER: 'driver',
    HOSPITAL_ADMIN: 'hospital_admin',
    HOSPITAL_SYSADMIN: 'hospital_sysadmin',
    FLEET_MANAGER: 'fleet_manager',
    DISPATCHER: 'dispatcher',
    REPORT_ANALYST: 'report_analyst',
    SUPER_ADMIN: 'super_admin',
  },

  REQUEST_STATUS: {
    PENDING: 'pending',
    PENDING_NO_UNITS: 'pending_no_units',
    PARTIALLY_ACCEPTED: 'partially_accepted', // multi-unit: some but not all slots filled
    ACCEPTED: 'accepted',
    IN_PROGRESS: 'in_progress',
    TRANSPORTING: 'transporting',
    COMPLETED: 'completed',
    CANCELLED: 'cancelled',
    CANCELLED_ADMIN: 'cancelled_admin',
    FAILED: 'failed',
  },

  ASSIGNMENT_STATUS: {
    NOTIFIED: 'notified',
    ACCEPTED: 'accepted',
    DECLINED: 'declined',
    EN_ROUTE: 'en_route',
    ON_SCENE: 'on_scene',
    TRANSPORTING: 'transporting',
    COMPLETED: 'completed',
    FAILED: 'failed',
    ESCALATED: 'escalated',
    SUPERSEDED: 'superseded', // slot filled by another tenant, this assignment cancelled
    CANCELLED: 'cancelled',
  },

  AMBULANCE_STATUS: {
    AVAILABLE: 'available',
    EN_ROUTE: 'en_route',
    TRANSPORTING: 'transporting',
    MAINTENANCE: 'maintenance',
    OFFLINE: 'offline',
  },

  EMERGENCY_TYPES: {
    ACCIDENT: 'accident',
    CARDIAC: 'cardiac',
    OBSTETRIC: 'obstetric',
    TRAUMA: 'trauma',
    GENERAL: 'general',
    OTHER: 'other',
  },

  MAX_AMBULANCES_PER_REQUEST: 10,
  AMBULANCE_LOCK_TTL_S: 7200, // 2 hours — covers full escalation window

  // Real Android devices (esp. indoors / Wi-Fi-only fixes) routinely report
  // accuracy of 30–150 m. A 50 m gate silently dropped most real pings, so the
  // ambulance never appeared on the fleet map. Default 150 m, env-overridable.
  GPS_ACCURACY_THRESHOLD_M: parseInt(process.env.GPS_ACCURACY_THRESHOLD_M || '150', 10),
  // Display ceiling for the FLEET MAP. The 150 m threshold above is the "high
  // confidence" bar; but rejecting every coarser fix means a deployed ambulance
  // whose phone only has a Wi-Fi/cell fix (common indoors, in a garage, or while the
  // GPS is still warming up) is STORED nowhere and therefore never gets a map pin —
  // even though the dashboard shows it as deployed/available. For fleet awareness an
  // approximate position is far better than no position, so positions up to this much
  // coarser ceiling are still stored + shown (flagged low-confidence via accuracy_m).
  // Dispatch eligibility is unaffected: the dispatch engine gates on staleness, not
  // accuracy, so a coarse fix never silently degrades dispatch decisions. Env-overridable.
  GPS_DISPLAY_ACCURACY_MAX_M: parseInt(process.env.GPS_DISPLAY_ACCURACY_MAX_M || '2000', 10),
  GPS_SPEED_THRESHOLD_KMH: 180,
  GPS_STALE_THRESHOLD_S: 120,
  // Per spec Section 4.5: staleness threshold is state-dependent
  DEPLOYMENT_GPS_STALE_THRESHOLD_S: 120, // available state: 120 s (pings every 15 s)
  // Max age of a DB last-known position that the fleet map will still surface as a
  // (stale-flagged) fallback marker when there's no live Redis GPS. Beyond this the
  // position is too old to represent "where the unit is now" — showing it would plant
  // a marker at a long-abandoned spot (e.g. a position left over from a past trip or a
  // test run), which is exactly what makes a deployed unit appear "far from its real
  // location". 15 min comfortably covers app-backgrounded gaps without resurrecting
  // ancient fixes. Env-overridable.
  FLEET_FALLBACK_MAX_AGE_S: parseInt(process.env.FLEET_FALLBACK_MAX_AGE_S || '900', 10),

  // Per spec Section 4.5: GPS ping interval by ambulance operational state
  GPS_INTERVALS: {
    EN_ROUTE: 5000,        // 5 s — driving to scene; high-frequency for ETA accuracy
    AVAILABLE: 15000,      // 15 s — deployed but idle; fleet awareness
    ON_SCENE: 15000,       // 15 s — at client location; ambulance stationary
    TRANSPORTING: 5000,    // 5 s — patient on board; hospital needs arrival prep
    COMPLETED: 30000,      // 30 s — trip done, between assignments; reduced frequency
    CLIENT_ACTIVE: 30000,  // 30 s while a client request is active
    CLIENT_IDLE: 60000,    // 60 s when client is logged in but idle
    IDLE: 60000,
    DEPLOYMENT: 15000,     // alias for AVAILABLE — used during self-deployment
  },

  // Per spec Section 4.5: staleness thresholds by ambulance state
  // Dispatch engine rejects GPS older than these values as stale
  GPS_STALENESS_BY_STATE: {
    available:    120, // 15-s pings — 120 s threshold
    en_route:      30, // 5-s pings  — 30 s threshold
    on_scene:     120, // 15-s pings — 120 s threshold
    transporting:  30, // 5-s pings  — 30 s threshold
    completed:    180, // 30-s pings — 180 s threshold
  },

  // Client session dormancy — stop GPS after 10 minutes of inactivity
  CLIENT_DORMANCY_S: 600,

  // Per spec Section 4.2.1 timing budget. Emergencies escalate fast so several
  // hops fit inside the 10-min SLA; non-emergency (scheduled) flows are relaxed.
  ESCALATION_DELAY_MS: 180000,            // 3 min — non-emergency / default driver window
  ESCALATION_DELAY_EMERGENCY_MS: 60000,   // 60 s — per-driver acceptance window (emergency)
  // Revised workflow §2.6 — bounded escalation. Max driver dispatch attempts per
  // incident before it lands in the human/call-centre fallback (NO_AMBULANCE /
  // MANUAL_DISPATCH). Capped at 5 nearest units so an emergency fails over to the
  // hotline promptly instead of crawling through ever-farther vehicles.
  ESCALATION_MAX_ATTEMPTS: 5,
  // Distance ceiling for emergency dispatch: a unit farther than this (straight-line
  // from the scene) is never offered, even as a "next nearest" escalation candidate —
  // a far-away ambulance is not a useful emergency response. Beyond this the request
  // falls to the no-units fallback. Haversine km (applied before the road-distance call).
  MAX_DISPATCH_DISTANCE_KM: 100,
  ADMIN_ACK_DELAY_EMERGENCY_MS: 60000,    // 60 s — admin approval (release) window (emergency, workflow Phase 3 siren)
  ADMIN_ACK_DELAY_SCHEDULED_MS: 300000,   // 5 min — admin acknowledgement window (scheduled)
  SLA_RESPONSE_LIMIT_S: 600, // 10 minutes

  JWT_ACCESS_EXPIRY: '15m',
  JWT_REFRESH_EXPIRY: '7d',

  BCRYPT_COST_FACTOR: 12,
  OTP_LENGTH: 6,
  OTP_EXPIRY_S: 600,

  FALSE_ALARM_SUSPEND_H: 24,
  FALSE_ALARM_THRESHOLD: 3,

  REDIS_KEYS: {
    AMBULANCE_GPS: 'ambulink:live:amb:',
    CLIENT_GPS: 'ambulink:live:client:',
    DISPATCH_LOCK: 'ambulink:dispatch:lock:',
    AMBULANCE_LOCK: 'ambulink:dispatch:amb:', // per-ambulance cross-request lock
    ACTIVE_DEPLOYMENT: 'ambulink:deploy:driver:',
    SESSION: 'ambulink:session:',
    OTP: 'ambulink:otp:',
    RATE_LIMIT: 'ambulink:ratelimit:',
  },

  REDIS_TTL: {
    GPS: 400,          // covers 5-min deployment interval + margin
    CLIENT_GPS: 700,   // covers client dormancy window
    SESSION: 900,
    OTP: 600,
    DEPLOYMENT: 86400, // 24 h — cleans up stale deployments from Redis
  },

  NOTIFICATION_CHANNELS: {
    FCM: 'fcm',
    SMS: 'sms',
  },

  PAYMENT_STATUS: {
    PENDING: 'pending',
    HELD: 'held',
    RELEASED: 'released',
    REFUNDED: 'refunded',
    FAILED: 'failed',
  },
});
