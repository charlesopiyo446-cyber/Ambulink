const { body, param, query } = require('express-validator');

const emergency = [
  body('scene_lat').isFloat({ min: -90, max: 90 }).withMessage('Invalid latitude'),
  body('scene_lng').isFloat({ min: -180, max: 180 }).withMessage('Invalid longitude'),
  body('scene_accuracy_m').optional().isFloat({ min: 0, max: 10000 }).withMessage('Invalid accuracy'),
  body('emergency_type').optional().isIn(['accident', 'cardiac', 'obstetric', 'trauma', 'general', 'other']).withMessage('Invalid emergency type'),
  body('ambulances_needed').optional().isInt({ min: 1, max: 10 }).withMessage('Ambulances needed must be between 1 and 10'),
  body('notes').optional().isString().isLength({ max: 500 }).withMessage('Notes too long'),
  body('accuracy_degraded').optional().isBoolean().withMessage('Invalid accuracy_degraded flag'),
  body('idempotencyKey').optional().isString().isLength({ max: 100 }).withMessage('Invalid idempotency key'),
];

const nonEmergency = [
  // Change Set C: location is OPTIONAL for non-emergency bookings (validate range
  // only when present). Emergency requests still require scene_lat/lng above.
  body('scene_lat').optional({ nullable: true }).isFloat({ min: -90, max: 90 }).withMessage('Invalid scene latitude'),
  body('scene_lng').optional({ nullable: true }).isFloat({ min: -180, max: 180 }).withMessage('Invalid scene longitude'),
  body('destination_lat').optional().isFloat({ min: -90, max: 90 }).withMessage('Invalid destination latitude'),
  body('destination_lng').optional().isFloat({ min: -180, max: 180 }).withMessage('Invalid destination longitude'),
  body('destination_address').optional().isString().isLength({ max: 255 }).withMessage('Destination address too long'),
  body('pickup_at').optional().isISO8601().withMessage('Invalid pickup time'),
  body('notes').optional().isString().isLength({ max: 500 }).withMessage('Notes too long'),
  // Change Set B: payment_method is OPTIONAL — free-policy tenants need none.
  // 'none' is accepted explicitly (free service); paid tenants use momo|cash.
  body('payment_method').optional({ nullable: true }).isIn(['momo', 'cash', 'none']).withMessage('Payment method must be momo, cash or none'),
  body('contact_phone').optional({ nullable: true }).isString().isLength({ min: 7, max: 20 }).withMessage('Invalid contact phone'),
  body('preferred_tenant_id').optional().isInt({ min: 1 }).withMessage('Invalid tenant ID'),
  body('preferred_plate_number').optional().isString().isLength({ max: 20 }).withMessage('Plate number too long'),
  body('agreed_amount_ugx').optional().isFloat({ min: 0 }).withMessage('Agreed amount must be a positive number'),
  body('ambulances_needed').optional().isInt({ min: 1, max: 3 }).withMessage('Ambulances needed must be between 1 and 3 for non-emergency bookings'),
  body('idempotencyKey').optional().isString().isLength({ max: 100 }).withMessage('Invalid idempotency key'),
  // Change Set C soft guard: a booking must carry SOME locating/intent info so the
  // crew knows where to go — at least one of location, destination, address, or notes.
  body().custom((value) => {
    const hasScene = value.scene_lat != null && value.scene_lng != null;
    const hasDest = (value.destination_lat != null && value.destination_lng != null) || !!value.destination_address;
    const hasText = !!value.notes || !!value.pickup_at || !!value.preferred_plate_number;
    if (!hasScene && !hasDest && !hasText) {
      throw new Error('Provide a pickup location, destination, or details so the crew can locate the patient');
    }
    return true;
  }),
];

const acceptRequest = [
  param('id').isInt().withMessage('Invalid request ID'),
  body('ambulanceId').optional().isInt().withMessage('Invalid ambulance ID'),
  body('driverId').optional().isInt().withMessage('Invalid driver ID'),
];

const declineRequest = [
  param('id').isInt().withMessage('Invalid request ID'),
  body('reason').optional().isString().isLength({ max: 255 }).withMessage('Reason too long'),
];

const updateDriverStatus = [
  param('id').isInt().withMessage('Invalid request ID'),
  body('status').isIn(['en_route', 'on_scene', 'on_board', 'completed']).withMessage('Invalid status'),
  body('notes').optional().isString().isLength({ max: 500 }).withMessage('Notes too long'),
  body('vehicleIssues').optional().isString().isLength({ max: 500 }).withMessage('Vehicle issues too long'),
];

const cancelRequest = [
  param('id').isInt().withMessage('Invalid request ID'),
  // Reason is OPTIONAL: the client cancel UI (mobile confirm dialog / web confirm)
  // collects no free-text reason, so requiring it 400'd every client-side cancel.
  // Admins may still supply one for the audit log.
  body('reason').optional({ nullable: true }).isString().isLength({ max: 255 }).withMessage('Reason too long'),
];

const listRequests = [
  query('status').optional().isString().withMessage('Invalid status'),
  query('page').optional().isInt({ min: 1 }).withMessage('Invalid page number'),
  query('limit').optional().isInt({ min: 1, max: 100 }).withMessage('Invalid limit'),
  query('startDate').optional().isISO8601().withMessage('Invalid start date'),
  query('endDate').optional().isISO8601().withMessage('Invalid end date'),
];

module.exports = {
  emergency,
  nonEmergency,
  acceptRequest,
  declineRequest,
  updateDriverStatus,
  cancelRequest,
  listRequests,
};
