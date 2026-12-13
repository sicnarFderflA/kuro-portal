// routes/reviewer.js — external reviewer tasks + reviewer display name. Mounted at /api.
const express = require('express');
const Application = require('../models/Application');
const User = require('../models/User');
const router = express.Router();

router.get('/reviewer/tasks', async (req, res) => {
    try {
        const userEmail = req.query.userEmail;
        if (!userEmail) {
            return res.status(400).json({ error: 'userEmail required' });
        }
        console.log('🔍 Fetching reviewer tasks for:', userEmail);
        const submissions = await Application.find({
            'assignedReviewers.email': userEmail
        });
        console.log(`✅ Found ${submissions.length} assigned applications for ${userEmail}`);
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
            checkerRole: null
        });
    } catch (error) {
        console.error('Error fetching reviewer tasks:', error);
        res.json({ assignedTasks: [] });
    }
});

router.put('/users/reviewer-name', async (req, res) => {
    try {
        const { email, name } = req.body;
        await User.findOneAndUpdate(
            { email },
            { name, updatedAt: new Date() }
        );
        res.json({ success: true });
    } catch (error) {
        console.error('Error updating reviewer name:', error);
        res.status(500).json({ error: error.message });
    }
});

module.exports = router;
