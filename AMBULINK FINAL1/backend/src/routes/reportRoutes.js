const express = require('express');
const { query, param } = require('express-validator');
const reportController = require('../controllers/reportController');
const authenticate = require('../middleware/auth');
const rbac = require('../middleware/rbac');
const validate = require('../middleware/validate');
const { authenticatedLimiter } = require('../middleware/rateLimiter');

const router = express.Router();

router.get('/dashboard',
  authenticate,
  rbac(['hospital_admin', 'hospital_sysadmin', 'fleet_manager', 'report_analyst', 'super_admin']),
  authenticatedLimiter,
  reportController.getDashboardMetrics
);

router.get('/dispatch-metrics',
  authenticate,
  rbac(['hospital_admin', 'hospital_sysadmin', 'fleet_manager', 'report_analyst', 'super_admin']),
  authenticatedLimiter,
  [
    query('startDate').optional().isISO8601().withMessage('Invalid start date'),
    query('endDate').optional().isISO8601().withMessage('Invalid end date'),
  ],
  validate,
  reportController.getDispatchMetrics
);

router.get('/driver-performance/:driverId',
  authenticate,
  rbac(['hospital_admin', 'hospital_sysadmin', 'fleet_manager', 'report_analyst', 'super_admin']),
  authenticatedLimiter,
  [
    param('driverId').isInt().withMessage('Invalid driver ID'),
    query('startDate').optional().isISO8601().withMessage('Invalid start date'),
    query('endDate').optional().isISO8601().withMessage('Invalid end date'),
  ],
  validate,
  reportController.getDriverPerformance
);

router.get('/sla-violations',
  authenticate,
  rbac(['hospital_admin', 'hospital_sysadmin', 'report_analyst', 'super_admin']),
  authenticatedLimiter,
  [
    query('startDate').optional().isISO8601().withMessage('Invalid start date'),
    query('endDate').optional().isISO8601().withMessage('Invalid end date'),
  ],
  validate,
  reportController.getSLAViolations
);

router.get('/driver-earnings',
  authenticate,
  rbac(['hospital_admin', 'hospital_sysadmin', 'fleet_manager', 'driver', 'report_analyst', 'super_admin']),
  authenticatedLimiter,
  [
    query('driverId').optional().isInt().withMessage('Invalid driver ID'),
    query('startDate').optional().isISO8601().withMessage('Invalid start date'),
    query('endDate').optional().isISO8601().withMessage('Invalid end date'),
  ],
  validate,
  reportController.getDriverEarnings
);

router.get('/fleet-utilization',
  authenticate,
  rbac(['hospital_admin', 'hospital_sysadmin', 'fleet_manager', 'report_analyst', 'super_admin']),
  authenticatedLimiter,
  reportController.getFleetUtilization
);

router.get('/audit-log',
  authenticate,
  rbac(['hospital_sysadmin', 'report_analyst', 'super_admin']),
  authenticatedLimiter,
  async (req, res, next) => {
    try {
      const db = require('../config/database');
      const { page = 1, limit = 50, actor_role, action, start_date, end_date } = req.query;
      const offset = (parseInt(page) - 1) * parseInt(limit);
      const tenantId = req.user.role === 'super_admin' ? null : req.user.tenantId;

      let where = 'WHERE 1=1';
      const params = [];

      if (tenantId) {
        where += ' AND al.actor_id IN (SELECT id FROM users WHERE tenant_id = ? UNION SELECT id FROM users WHERE id = al.actor_id AND tenant_id = ?)';
        params.push(tenantId, tenantId);
      }
      if (actor_role) { where += ' AND al.actor_role = ?'; params.push(actor_role); }
      if (action) { where += ' AND al.action LIKE ?'; params.push(`%${action}%`); }
      if (start_date) { where += ' AND al.created_at >= ?'; params.push(start_date); }
      if (end_date) { where += ' AND al.created_at <= ?'; params.push(end_date); }

      const logs = await db.query(
        `SELECT al.*, u.full_name AS actor_name FROM audit_log al
         LEFT JOIN users u ON al.actor_id = u.id
         ${where} ORDER BY al.created_at DESC LIMIT ? OFFSET ?`,
        [...params, parseInt(limit), offset]
      );
      const [{ total }] = await db.query(
        `SELECT COUNT(*) AS total FROM audit_log al ${where}`, params
      );

      return res.json({ success: true, data: { logs, total, page: parseInt(page), limit: parseInt(limit), pages: Math.ceil(total / parseInt(limit)) } });
    } catch (err) { next(err); }
  }
);

router.get('/export',
  authenticate,
  rbac(['hospital_admin', 'hospital_sysadmin', 'fleet_manager', 'report_analyst', 'super_admin']),
  authenticatedLimiter,
  [
    query('reportType').isString().notEmpty().withMessage('Report type is required'),
    query('format').isIn(['csv', 'pdf']).withMessage('Format must be csv or pdf'),
    query('startDate').optional().isISO8601().withMessage('Invalid start date'),
    query('endDate').optional().isISO8601().withMessage('Invalid end date'),
  ],
  validate,
  reportController.exportReport
);

module.exports = router;
