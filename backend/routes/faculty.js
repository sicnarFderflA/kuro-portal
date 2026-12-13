// routes/faculty.js — drafts, my-submissions, faculty metadata. Mounted at /api (full paths inside).
const express = require('express');
const Draft = require('../models/Draft');
const Application = require('../models/Application');
const router = express.Router();

router.get('/faculty/drafts', async (req, res) => {
    try {
        const userEmail = req.query.userEmail;
        console.log('📋 GET faculty drafts for:', userEmail);
        if (!userEmail) {
            return res.status(400).json({ error: 'userEmail required' });
        }
        const drafts = await Draft.find({ userEmail: userEmail }).sort({ lastSaved: -1 });
        console.log(`✅ Found ${drafts.length} drafts`);
        res.json(drafts);
    } catch (error) {
        console.error('Error:', error);
        res.status(500).json({ error: error.message });
    }
});

router.post('/faculty/drafts', async (req, res) => {
    try {
        const draftData = req.body;
        if (!draftData.userEmail) {
            return res.status(400).json({ error: 'userEmail required' });
        }
        if (draftData._id) {
            delete draftData._id;
        }
        const result = await Draft.findOneAndUpdate(
            { draftId: draftData.draftId, userEmail: draftData.userEmail },
            { $set: draftData },
            { upsert: true, returnDocument: 'after' }
        );
        console.log('✅ Saved draft:', result.draftId);
        res.json({ success: true, draftId: result.draftId });
    } catch (error) {
        console.error('Error saving draft:', error);
        res.status(500).json({ error: error.message });
    }
});

router.delete('/faculty/drafts/:draftId', async (req, res) => {
    try {
        const { draftId } = req.params;
        const userEmail = req.query.userEmail;
        console.log('🗑️ DELETE draft:', draftId, 'for user:', userEmail);
        if (!userEmail) {
            return res.status(400).json({ error: 'userEmail required' });
        }
        const result = await Draft.findOneAndDelete({
            draftId: draftId,
            userEmail: userEmail
        });
        if (!result) {
            return res.status(404).json({ error: 'Draft not found' });
        }
        res.json({ success: true });
    } catch (error) {
        console.error('Error deleting draft:', error);
        res.status(500).json({ error: error.message });
    }
});

router.get('/my-submissions', async (req, res) => {
    try {
        const userEmail = req.query.userEmail;
        console.log('📋 My submissions requested for:', userEmail);
        if (!userEmail) {
            return res.status(400).json({ error: 'userEmail required' });
        }
        const userSubmissions = await Application.find({ userEmail: userEmail })
            .select('id grantTitle proposalTitle status submittedDate piName userEmail piCVName piCVStatus teamMembers teamCVs signatures chairEmail deanEmail fromChair deanName');
        console.log(`✅ Found ${userSubmissions.length} submissions for ${userEmail}`);
        res.json(userSubmissions);
    } catch (error) {
        console.error('❌ Error fetching my submissions:', error);
        res.status(500).json({ error: error.message });
    }
});

// Lightweight metadata for faculty dashboard (canonical path: /api/faculty/applications/metadata)
router.get('/faculty/applications/metadata', async (req, res) => {
    try {
        const { userEmail } = req.query;
        if (!userEmail) {
            return res.status(400).json({ error: 'userEmail required' });
        }
        const applications = await Application.find({ userEmail: userEmail })
            .select('id grantTitle proposalTitle status submittedDate piName userEmail piCVName piCVStatus teamMembers teamCVs signatures chairEmail deanEmail fromChair deanName')
            .sort({ submittedDate: -1 });
        res.json(applications);
    } catch (error) {
        console.error('Error in /api/faculty/applications/metadata:', error);
        res.status(500).json({ error: error.message });
    }
});

module.exports = router;
