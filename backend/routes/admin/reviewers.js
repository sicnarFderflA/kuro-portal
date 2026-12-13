// admin/reviewers.js — per-application external reviewers + reviewers pool
const express = require('express');
const router = express.Router();
const Application = require('../../models/Application');
const ExternalReviewer = require('../../models/ExternalReviewer');
const AuditLog = require('../../models/AuditLog');
const authMiddleware = require('../../middleware/auth');
const { requireAdmin } = authMiddleware;

router.use(authMiddleware, requireAdmin);

// ============ EXTERNAL REVIEWER MANAGEMENT ============

// Get external reviewers for an application
router.get('/applications/:id/reviewers', async (req, res) => {
    try {
        const app = await Application.findOne({ id: req.params.id });
        if (!app) return res.status(404).json({ error: 'Not found' });
        res.json(app.assignedReviewers || []);
    } catch (error) {
        res.status(500).json({ error: error.message });
    }
});

// Assign external reviewer
router.post('/applications/:id/reviewers', async (req, res) => {
    try {
        const { reviewerEmail, reviewerName, assignedBy } = req.body;
        console.log('📝 POST /applications/:id/reviewers');
        console.log('   App ID:', req.params.id);
        console.log('   Reviewer:', reviewerEmail);
        
        // Find by id (string field) NOT _id (MongoDB ObjectId)
        const app = await Application.findOne({ id: req.params.id });
        
        if (!app) {
            console.log('❌ Application not found with id:', req.params.id);
            return res.status(404).json({ error: 'Application not found' });
        }
        
        console.log('✅ Found application:', app.id);
        console.log('Current assignedReviewers:', app.assignedReviewers);
        
        if (!app.assignedReviewers) {
            app.assignedReviewers = [];
        }
        
        // Check if already assigned
        if (app.assignedReviewers.some(r => r.email === reviewerEmail)) {
            console.log('⚠️ Reviewer already assigned');
            return res.status(400).json({ error: 'Reviewer already assigned' });
        }
        
        // Add new reviewer
        const newReviewer = {
            email: reviewerEmail,
            name: reviewerName || reviewerEmail.split('@')[0],
            assignedAt: new Date().toISOString(),
            assignedBy: assignedBy,
            status: 'pending'
        };
        
        app.assignedReviewers.push(newReviewer);
        
        // Save and verify
        const savedApp = await app.save();
        console.log('💾 Saved application. assignedReviewers now:', savedApp.assignedReviewers);
        
        // Double-check with a fresh find
        const freshApp = await Application.findOne({ id: req.params.id });
        console.log('🔍 Fresh fetch assignedReviewers:', freshApp.assignedReviewers);
        
        res.json({ 
            success: true, 
            reviewer: newReviewer,
            reviewers: savedApp.assignedReviewers 
        });
        
    } catch (error) {
        console.error('❌ Error assigning reviewer:', error);
        res.status(500).json({ error: error.message, stack: error.stack });
    }
});

// Remove external reviewer
router.delete('/applications/:id/reviewers/:email', async (req, res) => {
    try {
        const app = await Application.findOne({ id: req.params.id });
        if (!app) return res.status(404).json({ error: 'Not found' });
        
        app.assignedReviewers = (app.assignedReviewers || []).filter(r => r.email !== req.params.email);
        await app.save();
        
        res.json({ success: true, reviewers: app.assignedReviewers });
    } catch (error) {
        res.status(500).json({ error: error.message });
    }
});


module.exports = router;
