// applications/crud.js — application CRUD + resubmit
const express = require('express');
const router = express.Router();
const Application = require('../../models/Application');
const User = require('../../models/User');
const Notification = require('../../models/Notification');
const authMiddleware = require('../../middleware/auth');
const { requireAdmin } = authMiddleware;

// NOTE: no router.use(authMiddleware) here — requests for
// /api/applications/:id/signature-status fall through this router to the
// signatures router, which also accepts a signature-link token. Each CRUD
// route guards itself instead.
function isAdmin(user) {
    return !!user && (user.isSuperAdmin || user.role === 'admin');
}

function isChecker(user) {
    return !!user && ['check1', 'check2', 'check3'].includes(user.checkerRole);
}

function canAccessApplication(user, app) {
    if (!user || !app) return false;
    if (isAdmin(user) || isChecker(user)) return true;
    if (app.userEmail === user.email) return true;
    if (app.assignedReviewers?.some(r => r.email === user.email)) return true;
    if (app.externalReview?.reviewers?.some(r => r.email === user.email)) return true;
    return false;
}

router.get('/', authMiddleware, async (req, res) => {
    try {
        const { email, role } = req.user || {};
        let query = {};
        
        if (role === 'faculty') query.userEmail = email;
        else if (role === 'student') query.userEmail = email;
        
        const apps = await Application.find(query).sort({ submittedDate: -1 });
        res.json(apps);
    } catch (error) {
        console.error('Error in GET /applications:', error);
        res.status(500).json({ error: error.message });
    }
});

// Get single application
router.get('/:id', authMiddleware, async (req, res) => {
    try {
        const app = await Application.findOne({ id: req.params.id });
        if (!app) return res.status(404).json({ error: 'Not found' });
        if (!canAccessApplication(req.user, app)) {
            return res.status(403).json({ error: 'Access denied' });
        }
        res.json(app);
    } catch (error) {
        res.status(500).json({ error: error.message });
    }
});

// Create application
router.post('/', authMiddleware, async (req, res) => {
    try {
        const body = { ...req.body };
        delete body._id;
        // The owner is always the signed-in user, never a client-supplied email.
        body.userEmail = req.user.email;
        const newApp = new Application({
            ...body,
            id: 'APP_' + Date.now(),
            submittedDate: new Date().toISOString().slice(0, 10)
        });
        await newApp.save();
        res.json(newApp);
    } catch (error) {
        res.status(500).json({ error: error.message });
    }
});

// Update application
router.put('/:id', authMiddleware, async (req, res) => {
    try {
        const existing = await Application.findOne({ id: req.params.id });
        if (!existing) {
            return res.status(404).json({ error: 'Application not found' });
        }
        if (!canAccessApplication(req.user, existing)) {
            return res.status(403).json({ error: 'Access denied' });
        }
        const body = { ...req.body };
        delete body._id;
        delete body.id;
        if (!isAdmin(req.user)) delete body.userEmail;
        const app = await Application.findOneAndUpdate(
            { id: req.params.id },
            { $set: { ...body, updatedAt: new Date() } },
            { returnDocument: 'after' }
        );
        if (!app) {
            return res.status(404).json({ error: 'Application not found' });
        }
        res.json(app);
    } catch (error) {
        res.status(500).json({ error: error.message });
    }
});

// Delete application
router.delete('/:id', authMiddleware, requireAdmin, async (req, res) => {
    try {
        await Application.findOneAndDelete({ id: req.params.id });
        res.json({ message: 'Deleted' });
    } catch (error) {
        res.status(500).json({ error: error.message });
    }
});

// ========== RESUBMIT RETURNED APPLICATION ==========
router.post('/:id/resubmit', authMiddleware, async (req, res) => {
    try {
        const { id } = req.params;
        const { returnedFeedback, submittedDate } = req.body;  // Remove 'status' parameter
        
        console.log(`📤 Resubmitting application: ${id}`);
        
        let application = await Application.findOne({ id: id });

        if (!application) {
            return res.status(404).json({ error: 'Application not found' });
        }

        if (!isAdmin(req.user) && application.userEmail !== req.user.email) {
            return res.status(403).json({ error: 'Access denied' });
        }

        // Preserve existing signatures
        const existingSignatures = application.signatures || { chair: { signed: false }, dean: { signed: false } };
        
        let nextStatus;
        
        // ✅ CORRECT LOGIC
        const bothSigned = existingSignatures.chair?.signed && existingSignatures.dean?.signed;
        const atLeastOneSigned = existingSignatures.chair?.signed || existingSignatures.dean?.signed;
        
        if (bothSigned) {
            // Both signatures complete → ready for eligibility review
            nextStatus = 'Pending Eligibility Check';
            console.log('Both signatures complete, moving to Eligibility Check');
        } else if (atLeastOneSigned) {
            // Only one signature → wait for the other
            nextStatus = 'Awaiting Signatures';
            console.log('Partial signatures, staying in Awaiting Signatures');
        } else {
            // No signatures → wait for both
            nextStatus = 'Awaiting Signatures';
            console.log('No signatures, staying in Awaiting Signatures');
        }
        
        // Update application
        application.status = nextStatus;
        application.returnedFeedback = null;
        application.submittedDate = submittedDate || new Date().toISOString().slice(0, 10);
        application.updatedAt = new Date();
        
        await application.save();
        
        // Get admin users for notifications
        const adminUsers = await User.find({ role: 'admin' });
        
        for (const admin of adminUsers) {
            await Notification.create({
                userEmail: admin.email,
                type: 'resubmission',
                title: '📤 Application Resubmitted',
                message: `${application.piName || 'Faculty'} has resubmitted "${application.proposalTitle?.substring(0, 50)}" for review.`,
                appId: id,
                icon: '📤',
                color: '#2ecc71',
                isRead: false,
                createdAt: new Date()
            });
        }
        
        console.log(`✅ Application ${id} resubmitted with status: ${nextStatus}`);
        res.json({ success: true, application: application });
        
    } catch (error) {
        console.error('Resubmit failed:', error);
        res.status(500).json({ error: error.message });
    }
});


module.exports = router;
