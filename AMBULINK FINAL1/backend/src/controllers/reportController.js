const reportService = require('../services/reporting/reportService');
const { success } = require('../utils/responseFormatter');

const getDashboardMetrics = async (req, res, next) => {
  try {
    const tenantId = req.user.tenantId;
    const metrics = await reportService.getDashboardMetrics(tenantId);
    return res.json(success(metrics, 'Dashboard metrics retrieved'));
  } catch (err) {
    next(err);
  }
};

const getDispatchMetrics = async (req, res, next) => {
  try {
    const tenantId = req.user.tenantId;
    const { startDate, endDate } = req.query;

    const metrics = await reportService.getDispatchMetrics(tenantId, startDate, endDate);

    return res.json(success(metrics, 'Dispatch metrics retrieved'));
  } catch (err) {
    next(err);
  }
};

const getDriverPerformance = async (req, res, next) => {
  try {
    const { driverId } = req.params;
    const { startDate, endDate } = req.query;

    const performance = await reportService.getDriverPerformance(driverId, startDate, endDate);

    return res.json(success(performance, 'Driver performance retrieved'));
  } catch (err) {
    next(err);
  }
};

const getSLAViolations = async (req, res, next) => {
  try {
    const tenantId = req.user.tenantId;
    const { startDate, endDate } = req.query;

    const violations = await reportService.getSLAViolations(tenantId, startDate, endDate);

    return res.json(success(violations, 'SLA violations retrieved'));
  } catch (err) {
    next(err);
  }
};

const getFleetUtilization = async (req, res, next) => {
  try {
    const tenantId = req.user.tenantId;

    const utilization = await reportService.getFleetUtilization(tenantId);

    return res.json(success(utilization, 'Fleet utilization retrieved'));
  } catch (err) {
    next(err);
  }
};

const getDriverEarnings = async (req, res, next) => {
  try {
    const tenantId = req.user.tenantId;
    const requestingUserId = req.user.id;
    const requestingRole = req.user.role;
    const { driverId, startDate, endDate } = req.query;

    const targetDriverId = driverId || (requestingRole === 'driver' ? requestingUserId : null);

    const earnings = await reportService.getDriverEarnings(targetDriverId, tenantId, startDate, endDate);

    return res.json(success(earnings, 'Driver earnings retrieved'));
  } catch (err) {
    next(err);
  }
};

const exportReport = async (req, res, next) => {
  try {
    const tenantId = req.user.tenantId;
    const { reportType, format, startDate, endDate } = req.query;

    const report = await reportService.exportReport({
      tenantId,
      reportType,
      format,
      startDate,
      endDate,
    });

    res.setHeader('Content-Type', format === 'pdf' ? 'application/pdf' : 'text/csv');
    res.setHeader('Content-Disposition', `attachment; filename=report-${Date.now()}.${format}`);
    
    return res.send(report);
  } catch (err) {
    next(err);
  }
};

module.exports = {
  getDispatchMetrics,
  getDriverPerformance,
  getDriverEarnings,
  getSLAViolations,
  getFleetUtilization,
  exportReport,
  getDashboardMetrics,
};
