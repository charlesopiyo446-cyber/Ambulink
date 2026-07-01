const express = require('express');
const authRoutes = require('./authRoutes');
const requestRoutes = require('./requestRoutes');
const locationRoutes = require('./locationRoutes');
const ambulanceRoutes = require('./ambulanceRoutes');
const userRoutes = require('./userRoutes');
const tenantRoutes = require('./tenantRoutes');
const reportRoutes = require('./reportRoutes');
const paymentRoutes = require('./paymentRoutes');
const ussdRoutes = require('./ussdRoutes');
const healthRoutes = require('./healthRoutes');
const deploymentRoutes = require('./deploymentRoutes');
const clientRoutes = require('./clientRoutes');
const incidentRoutes = require('./incidentRoutes');
const notificationRoutes = require('./notificationRoutes');
const hospitalRoutes = require('./hospitalRoutes');

const router = express.Router();

router.use('/auth', authRoutes);
router.use('/requests', requestRoutes);
router.use('/location', locationRoutes);
router.use('/ambulances', ambulanceRoutes);
router.use('/users', userRoutes);
router.use('/tenants', tenantRoutes);
router.use('/reports', reportRoutes);
router.use('/payments', paymentRoutes);
router.use('/ussd', ussdRoutes);
router.use('/health', healthRoutes);
router.use('/deployment', deploymentRoutes);
router.use('/client', clientRoutes);
router.use('/incidents', incidentRoutes);
router.use('/notifications', notificationRoutes);
router.use('/hospitals', hospitalRoutes);

module.exports = router;
