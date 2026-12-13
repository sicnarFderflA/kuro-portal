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

// Submit the digitized external review form (FORM G). The reviewer must be
// an assigned reviewer on the application; identity comes from the token.
router.post('/external-review/:appId/submit', authMiddleware, async (req, res) => {
    try {
        const { evaluation, recommendation, narrativeFeedback, signature, revisionReasons } = req.body || {};
        const app = await Application.findOne({ id: req.params.appId });
        if (!app) return res.status(404).json({ error: 'Application not found' });

        const reviewer = (app.assignedReviewers || []).find(r => r.email === req.user.email)
            || (app.externalReview?.reviewers || []).find(r => r.email === req.user.email);
        if (!reviewer) {
            return res.status(403).json({ error: 'You are not assigned to review this application' });
        }

        reviewer.evaluation = {
            evaluations: evaluation || {},
            recommendation: recommendation || '',
            narrativeFeedback: narrativeFeedback || '',
            signature: signature || '',
            revisionReasons: revisionReasons || [],
            submittedAt: new Date().toISOString()
        };
        reviewer.status = 'completed';
        reviewer.reviewedAt = new Date().toISOString();

        // Mirror into the legacy externalReview.reviewers shape if present.
        const legacy = (app.externalReview?.reviewers || []).find(r => r.email === req.user.email);
        if (legacy) {
            legacy.evaluation = reviewer.evaluation;
            legacy.status = 'completed';
        }

        app.updatedAt = new Date();
        await app.save();
        res.json({ success: true });
    } catch (error) {
        console.error('Error submitting external review:', error);
        res.status(500).json({ error: error.message });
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
