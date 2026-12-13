// applications/cv.js — full application, edit data, CV fetch + status/feedback
const express = require('express');
const router = express.Router();
const Application = require('../../models/Application');
const Notification = require('../../models/Notification');
const authMiddleware = require('../../middleware/auth');

// NOTE: no router.use(authMiddleware) here — signature-status requests fall
// through this router to the signatures router, which also accepts a
// signature-link token. Each CV route guards itself instead.
function isAdmin(user) {
    return !!user && (user.isSuperAdmin || user.role === 'admin');
}

function isChecker(user) {
    return !!user && ['check1', 'check2', 'check3'].includes(user.checkerRole);
}

function isAssignedReviewer(user, app) {
    if (!user || !app) return false;
    return app.assignedReviewers?.some(r => r.email === user.email)
        || app.externalReview?.reviewers?.some(r => r.email === user.email);
}

function canAccessApplication(user, app) {
    if (!user || !app) return false;
    return isAdmin(user) || isChecker(user)
        || app.userEmail === user.email
        || isAssignedReviewer(user, app);
}

router.get('/:id/full', authMiddleware, async (req, res) => {
    try {
        const { id } = req.params;

        const application = await Application.findOne({ id: id });
        if (!application) {
            return res.status(404).json({ error: 'Application not found' });
        }

        if (!canAccessApplication(req.user, application)) {
            return res.status(403).json({ error: 'Access denied' });
        }
        
        // Return FULL application data (including CVs)
        res.json(application);
        
    } catch (error) {
        console.error('Error in GET /applications/:id/full:', error);
        res.status(500).json({ error: error.message });
    }
});

// GET /api/admin/applications/metadata - Lightweight metadata for admin dashboard

// ========== CV DATA + STATUS (consolidated from former server.js inline routes) ==========

function isAdminOrChecker(user) {
    return isAdmin(user) || isChecker(user);
}

// GET /api/applications/:id/edit — full application for editing (faculty edit flow)
router.get('/:id/edit', authMiddleware, async (req, res) => {
    try {
        const { id } = req.params;
        const application = await Application.findOne({ id: id });
        if (!application) {
            return res.status(404).json({ error: 'Application not found' });
        }
        if (!isAdmin(req.user) && application.userEmail !== req.user.email) {
            return res.status(403).json({ error: 'Access denied' });
        }
        res.json(application);
    } catch (error) {
        res.status(500).json({ error: error.message });
    }
});

// GET /api/applications/:id/cv?type=pi|team&index=n — lazy-load CV file data
router.get('/:id/cv', authMiddleware, async (req, res) => {
    try {
        const { id } = req.params;
        const { type, index } = req.query;
        const application = await Application.findOne({ id: id });
        if (!application) {
            return res.status(404).json({ error: 'Application not found' });
        }
        if (!canAccessApplication(req.user, application)) {
            return res.status(403).json({ error: 'Access denied' });
        }
        let cvData = null;
        let cvName = null;
        if (type === 'pi') {
            cvData = application.piCVData;
            cvName = application.piCVName;
        } else if (type === 'team' && index !== undefined) {
            const idx = parseInt(index);
            cvData = application.teamCVs?.[idx]?.data;
            cvName = application.teamCVs?.[idx]?.name;
        }
        if (!cvData) {
            return res.status(404).json({ error: 'CV not found' });
        }
        res.json({ cvData, cvName });
    } catch (error) {
        res.status(500).json({ error: error.message });
    }
});

// PUT /api/applications/:id/cv/pi/status
router.put('/:id/cv/pi/status', authMiddleware, async (req, res) => {
    try {
        const { id } = req.params;
        const { status } = req.body;
        if (!isAdminOrChecker(req.user)) {
            return res.status(403).json({ error: 'Permission denied' });
        }
        const application = await Application.findOne({ id: id });
        if (!application) {
            return res.status(404).json({ error: 'Application not found' });
        }
        application.piCVStatus = status;
        application.updatedAt = new Date();
        await application.save();
        const statusText = status === 'eligible' ? '✅ Eligible' : (status === 'ineligible' ? '❌ Ineligible' : '⏳ Pending');
        await Notification.create({
            userEmail: application.userEmail,
            type: 'cv_status_update',
            title: '📄 CV Status Updated',
            message: `Your CV has been marked as ${statusText} for "${application.proposalTitle?.substring(0, 50)}".`,
            appId: id,
            icon: status === 'eligible' ? '✅' : (status === 'ineligible' ? '❌' : '⏳'),
            color: status === 'eligible' ? '#2ecc71' : (status === 'ineligible' ? '#e74c3c' : '#f39c12'),
            isRead: false,
            createdAt: new Date()
        });
        console.log(`✅ Updated PI CV status for ${id} to ${status}`);
        res.json({ success: true, status: status });
    } catch (error) {
        console.error('Error updating PI CV status:', error);
        res.status(500).json({ error: error.message });
    }
});

// PUT /api/applications/:id/cv/team/:index/status
router.put('/:id/cv/team/:index/status', authMiddleware, async (req, res) => {
    try {
        const { id, index } = req.params;
        const { status } = req.body;
        const teamIndex = parseInt(index);
        if (!isAdminOrChecker(req.user)) {
            return res.status(403).json({ error: 'Permission denied' });
        }
        const application = await Application.findOne({ id: id });
        if (!application) {
            return res.status(404).json({ error: 'Application not found' });
        }
        if (!application.teamCVs) application.teamCVs = [];
        if (!application.teamCVs[teamIndex]) {
            application.teamCVs[teamIndex] = { name: null, status: 'pending' };
        }
        application.teamCVs[teamIndex].status = status;
        application.updatedAt = new Date();
        await application.save();
        const memberName = application.teamMembers?.[teamIndex]?.name || `Team Member ${teamIndex + 1}`;
        const statusText = status === 'eligible' ? '✅ Eligible' : (status === 'ineligible' ? '❌ Ineligible' : '⏳ Pending');
        await Notification.create({
            userEmail: application.userEmail,
            type: 'cv_status_update',
            title: '📄 Team CV Status Updated',
            message: `${memberName}'s CV has been marked as ${statusText} for "${application.proposalTitle?.substring(0, 50)}".`,
            appId: id,
            icon: status === 'eligible' ? '✅' : (status === 'ineligible' ? '❌' : '⏳'),
            color: status === 'eligible' ? '#2ecc71' : (status === 'ineligible' ? '#e74c3c' : '#f39c12'),
            isRead: false,
            createdAt: new Date()
        });
        console.log(`✅ Updated team CV status for ${id}, member ${teamIndex} to ${status}`);
        res.json({ success: true, status: status });
    } catch (error) {
        console.error('Error updating team CV status:', error);
        res.status(500).json({ error: error.message });
    }
});

// PUT /api/applications/:id/cv/feedback
router.put('/:id/cv/feedback', authMiddleware, async (req, res) => {
    try {
        const { id } = req.params;
        const { feedback } = req.body;
        if (!isAdminOrChecker(req.user)) {
            return res.status(403).json({ error: 'Permission denied' });
        }
        const application = await Application.findOne({ id: id });
        if (!application) {
            return res.status(404).json({ error: 'Application not found' });
        }
        application.uploadFeedback = feedback;
        application.updatedAt = new Date();
        await application.save();
        console.log(`✅ Saved CV feedback for ${id}`);
        res.json({ success: true, feedback: feedback });
    } catch (error) {
        console.error('Error saving CV feedback:', error);
        res.status(500).json({ error: error.message });
    }
});


module.exports = router;
