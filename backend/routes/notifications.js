// routes/notifications.js — mounted at /api. All routes require a signed-in
// user; reads/writes are scoped to the token's email (admins may pass userEmail).
const express = require('express');
const Notification = require('../models/Notification');
const authMiddleware = require('../middleware/auth');
const router = express.Router();

// NOTE: no router.use(authMiddleware) here — this router is mounted at /api
// before the auth/signature routers, so a blanket guard would also block
// POST /api/auth/google and the public signature-link endpoints. Each
// notification route guards itself instead.
function isAdmin(user) {
    return !!user && (user.isSuperAdmin || user.role === 'admin');
}

router.get('/notifications', authMiddleware, async (req, res) => {
    try {
        const targetEmail = isAdmin(req.user) && req.query.userEmail ? req.query.userEmail : req.user.email;
        const notifications = await Notification.find({ userEmail: targetEmail })
            .sort({ createdAt: -1 })
            .limit(50);
        res.json(notifications);
    } catch (error) {
        console.error('Error fetching notifications:', error);
        res.status(500).json({ error: error.message });
    }
});

router.post('/notifications', authMiddleware, async (req, res) => {
    try {
        if (!req.body.userEmail) {
            return res.status(400).json({ error: 'userEmail required' });
        }
        const notification = new Notification(req.body);
        await notification.save();
        res.json(notification);
    } catch (error) {
        console.error('Error creating notification:', error);
        res.status(500).json({ error: error.message });
    }
});

// NOTE: registered before /notifications/:id/read so "mark-all-read" is not
// captured as an id.
router.put('/notifications/mark-all-read', authMiddleware, async (req, res) => {
    try {
        const targetEmail = isAdmin(req.user) && req.body && req.body.userEmail ? req.body.userEmail : req.user.email;
        await Notification.updateMany(
            { userEmail: targetEmail, isRead: false },
            { isRead: true, readAt: new Date() }
        );
        res.json({ success: true });
    } catch (error) {
        console.error('Error marking all read:', error);
        res.status(500).json({ error: error.message });
    }
});

router.put('/notifications/:id/read', authMiddleware, async (req, res) => {
    try {
        const { id } = req.params;
        const notification = await Notification.findById(id);
        if (!notification) {
            return res.status(404).json({ error: 'Notification not found' });
        }
        if (!isAdmin(req.user) && notification.userEmail !== req.user.email) {
            return res.status(403).json({ error: 'Access denied' });
        }
        await Notification.findByIdAndUpdate(id, { isRead: true, readAt: new Date() });
        res.json({ success: true });
    } catch (error) {
        console.error('Error marking notification read:', error);
        res.status(500).json({ error: error.message });
    }
});

router.delete('/notifications/:id', authMiddleware, async (req, res) => {
    try {
        const { id } = req.params;
        const notification = await Notification.findById(id);
        if (!notification) {
            return res.status(404).json({ error: 'Notification not found' });
        }
        if (!isAdmin(req.user) && notification.userEmail !== req.user.email) {
            return res.status(403).json({ error: 'Access denied' });
        }
        await Notification.findByIdAndDelete(id);
        res.json({ success: true });
    } catch (error) {
        console.error('Error deleting notification:', error);
        res.status(500).json({ error: error.message });
    }
});

module.exports = router;
