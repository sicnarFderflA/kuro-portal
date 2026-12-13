// applications/cv.js — full application, edit data, CV fetch + status/feedback
const express = require('express');
const router = express.Router();
const Application = require('../../models/Application');
const User = require('../../models/User');
const Notification = require('../../models/Notification');

router.get('/:id/full', async (req, res) => {
    try {
        const { id } = req.params;
        const { userEmail } = req.query;
        
        console.log(`🔍 Fetching FULL application: ${id} for user: ${userEmail}`);
        
        const application = await Application.findOne({ id: id });
        if (!application) {
            return res.status(404).json({ error: 'Application not found' });
        }
        
        // Check permissions
        const user = await User.findOne({ email: userEmail });
        const isAdmin = user?.role === 'admin';
        const isSuperAdmin = userEmail === '200520181@my.xu.edu.ph';
        const isOwner = application.userEmail === userEmail;
        const isReviewer = user?.role === 'reviewer';
        
        if (!isAdmin && !isSuperAdmin && !isOwner && !isReviewer) {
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

function isAdminOrChecker(user, userEmail) {
    const isAdmin = user?.role === 'admin';
    const isSuperAdmin = userEmail === '200520181@my.xu.edu.ph';
    const isChecker = user?.checkerRole === 'check1' || user?.checkerRole === 'check2' || user?.checkerRole === 'check3';
    return isAdmin || isSuperAdmin || isChecker;
}

// GET /api/applications/:id/edit — full application for editing (faculty edit flow)
router.get('/:id/edit', async (req, res) => {
    try {
        const { id } = req.params;
        const application = await Application.findOne({ id: id });
        if (!application) {
            return res.status(404).json({ error: 'Application not found' });
        }
        res.json(application);
    } catch (error) {
        res.status(500).json({ error: error.message });
    }
});

// GET /api/applications/:id/cv?type=pi|team&index=n — lazy-load CV file data
router.get('/:id/cv', async (req, res) => {
    try {
        const { id } = req.params;
        const { type, index } = req.query;
        const application = await Application.findOne({ id: id });
        if (!application) {
            return res.status(404).json({ error: 'Application not found' });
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
router.put('/:id/cv/pi/status', async (req, res) => {
    try {
        const { id } = req.params;
        const { status, userEmail } = req.body;
        const user = await User.findOne({ email: userEmail });
        if (!isAdminOrChecker(user, userEmail)) {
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
router.put('/:id/cv/team/:index/status', async (req, res) => {
    try {
        const { id, index } = req.params;
        const { status, userEmail } = req.body;
        const teamIndex = parseInt(index);
        const user = await User.findOne({ email: userEmail });
        if (!isAdminOrChecker(user, userEmail)) {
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
router.put('/:id/cv/feedback', async (req, res) => {
    try {
        const { id } = req.params;
        const { feedback, userEmail } = req.body;
        const user = await User.findOne({ email: userEmail });
        if (!isAdminOrChecker(user, userEmail)) {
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
