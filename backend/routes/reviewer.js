// routes/reviewer.js — external reviewer tasks + reviewer display name. Mounted at /api.
// Identity comes from the verified token (req.user), never from params.
const express = require('express');
const Application = require('../models/Application');
const User = require('../models/User');
const authMiddleware = require('../middleware/auth');
const router = express.Router();

// NOTE: no router.use(authMiddleware) here — this router shares the /api
// mount and sits before the signatures router, so a blanket guard would
// block the public signature-link endpoints. Each route guards itself.
router.get('/reviewer/tasks', authMiddleware, async (req, res) => {
    try {
        const userEmail = req.user.email;
        const submissions = await Application.find({
            'assignedReviewers.email': userEmail
        });
        const assignedTasks = submissions.map(sub => {
            const myReview = sub.assignedReviewers?.find(r => r.email === userEmail);
            return {
                id: sub.id,
                grantTitle: sub.grantTitle,
                proposalTitle: sub.proposalTitle,
                userEmail: sub.userEmail,
                status: myReview?.status || 'pending',
                assignedAt: myReview?.assignedAt || sub.assignedAt
            };
        });
        res.json({
            assignedTasks: assignedTasks,
            checkerRole: req.user.checkerRole || null
        });
    } catch (error) {
        console.error('Error fetching reviewer tasks:', error);
        res.json({ assignedTasks: [] });
    }
});

router.put('/users/reviewer-name', authMiddleware, async (req, res) => {
    try {
        const { name } = req.body;
        await User.findOneAndUpdate(
            { email: req.user.email },
            { name, updatedAt: new Date() }
        );
        res.json({ success: true });
    } catch (error) {
        console.error('Error updating reviewer name:', error);
        res.status(500).json({ error: error.message });
    }
});

module.exports = router;
