// routes/notifications.js — mounted at /api
const express = require('express');
const Notification = require('../models/Notification');
const router = express.Router();

router.get('/notifications', async (req, res) => {
    try {
        const { userEmail } = req.query;
        if (!userEmail) {
            return res.status(400).json({ error: 'userEmail required' });
        }
        const notifications = await Notification.find({ userEmail: userEmail })
            .sort({ createdAt: -1 })
            .limit(50);
        res.json(notifications);
    } catch (error) {
        console.error('Error fetching notifications:', error);
        res.status(500).json({ error: error.message });
    }
});

router.post('/notifications', async (req, res) => {
    try {
        const notification = new Notification(req.body);
        await notification.save();
        res.json(notification);
    } catch (error) {
        console.error('Error creating notification:', error);
        res.status(500).json({ error: error.message });
    }
});

router.put('/notifications/:id/read', async (req, res) => {
    try {
        const { id } = req.params;
        await Notification.findByIdAndUpdate(id, { isRead: true, readAt: new Date() });
        res.json({ success: true });
    } catch (error) {
        console.error('Error marking notification read:', error);
        res.status(500).json({ error: error.message });
    }
});

router.put('/notifications/mark-all-read', async (req, res) => {
    try {
        const { userEmail } = req.body;
        if (!userEmail) {
            return res.status(400).json({ error: 'userEmail required' });
        }
        await Notification.updateMany(
            { userEmail: userEmail, isRead: false },
            { isRead: true, readAt: new Date() }
        );
        res.json({ success: true });
    } catch (error) {
        console.error('Error marking all read:', error);
        res.status(500).json({ error: error.message });
    }
});

router.delete('/notifications/:id', async (req, res) => {
    try {
        const { id } = req.params;
        await Notification.findByIdAndDelete(id);
        res.json({ success: true });
    } catch (error) {
        console.error('Error deleting notification:', error);
        res.status(500).json({ error: error.message });
    }
});

module.exports = router;
