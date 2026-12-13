// applications/crud.js — application CRUD + resubmit
const express = require('express');
const router = express.Router();
const Application = require('../../models/Application');
const User = require('../../models/User');
const Notification = require('../../models/Notification');

router.get('/', async (req, res) => {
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
router.get('/:id', async (req, res) => {
    try {
        const app = await Application.findOne({ id: req.params.id });
        if (!app) return res.status(404).json({ error: 'Not found' });
        res.json(app);
    } catch (error) {
        res.status(500).json({ error: error.message });
    }
});

// Create application
router.post('/', async (req, res) => {
    try {
        const newApp = new Application({
            ...req.body,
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
router.put('/:id', async (req, res) => {
    try {
        const app = await Application.findOneAndUpdate(
            { id: req.params.id },
            { $set: { ...req.body, updatedAt: new Date() } },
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
router.delete('/:id', async (req, res) => {
    try {
        await Application.findOneAndDelete({ id: req.params.id });
        res.json({ message: 'Deleted' });
    } catch (error) {
        res.status(500).json({ error: error.message });
    }
});

// ========== RESUBMIT RETURNED APPLICATION ==========
router.post('/:id/resubmit', async (req, res) => {
    try {
        const { id } = req.params;
        const { returnedFeedback, submittedDate } = req.body;  // Remove 'status' parameter
        
        console.log(`📤 Resubmitting application: ${id}`);
        
        let application = await Application.findOne({ id: id });
        
        if (!application) {
            return res.status(404).json({ error: 'Application not found' });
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
