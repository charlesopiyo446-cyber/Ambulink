const express = require('express');
const auth = require('../middleware/auth');
const { authenticatedLimiter } = require('../middleware/rateLimiter');
const inboxService = require('../services/notification/notificationInboxService');
const { success } = require('../utils/responseFormatter');

const router = express.Router();

router.get('/', auth, authenticatedLimiter, async (req, res, next) => {
  try {
    const { page = 1, limit = 30, unread_only } = req.query;
    const result = await inboxService.listForRecipient(req.user.id, {
      page: parseInt(page),
      limit: parseInt(limit),
      unreadOnly: unread_only === 'true',
    });
    return res.json(success(result, 'Notifications retrieved'));
  } catch (err) { next(err); }
});

router.patch('/:id/read', auth, authenticatedLimiter, async (req, res, next) => {
  try {
    await inboxService.markRead(req.params.id, req.user.id);
    return res.json(success(null, 'Marked as read'));
  } catch (err) { next(err); }
});

router.patch('/read-all', auth, authenticatedLimiter, async (req, res, next) => {
  try {
    await inboxService.markAllRead(req.user.id);
    return res.json(success(null, 'All notifications marked as read'));
  } catch (err) { next(err); }
});

module.exports = router;
