// routes/faculty.js — drafts, my-submissions, faculty metadata. Mounted at /api (full paths inside).
// Every route is scoped to the verified token's email (req.user).
const express = require('express');
const Draft = require('../models/Draft');
const Application = require('../models/Application');
const authMiddleware = require('../middleware/auth');
const router = express.Router();

// NOTE: no router.use(authMiddleware) here — this router shares the /api
// mount with the reviewer/signature routers, so a blanket guard would block
// their public endpoints. Each faculty route guards itself instead.
router.get('/faculty/drafts', authMiddleware, async (req, res) => {
    try {
        const drafts = await Draft.find({ userEmail: req.user.email }).sort({ lastSaved: -1 });
        res.json(drafts);
    } catch (error) {
        console.error('Error:', error);
        res.status(500).json({ error: error.message });
    }
});

router.post('/faculty/drafts', authMiddleware, async (req, res) => {
    try {
        const draftData = { ...req.body, userEmail: req.user.email };
        if (draftData._id) {
            delete draftData._id;
        }
        const result = await Draft.findOneAndUpdate(
            { draftId: draftData.draftId, userEmail: draftData.userEmail },
            { $set: draftData },
            { upsert: true, returnDocument: 'after' }
        );
        res.json({ success: true, draftId: result.draftId });
    } catch (error) {
        console.error('Error saving draft:', error);
        res.status(500).json({ error: error.message });
    }
});

router.delete('/faculty/drafts/:draftId', authMiddleware, async (req, res) => {
    try {
        const { draftId } = req.params;
        const result = await Draft.findOneAndDelete({
            draftId: draftId,
            userEmail: req.user.email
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

router.get('/my-submissions', authMiddleware, async (req, res) => {
    try {
        const userSubmissions = await Application.find({ userEmail: req.user.email })
            .select('id grantTitle proposalTitle status submittedDate piName userEmail piCVName piCVStatus teamMembers teamCVs signatures chairEmail deanEmail fromChair deanName');
        res.json(userSubmissions);
    } catch (error) {
        console.error('❌ Error fetching my submissions:', error);
        res.status(500).json({ error: error.message });
    }
});

// Lightweight metadata for faculty dashboard (canonical path: /api/faculty/applications/metadata)
router.get('/faculty/applications/metadata', authMiddleware, async (req, res) => {
    try {
        const applications = await Application.find({ userEmail: req.user.email })
            .select('id grantTitle proposalTitle status submittedDate piName userEmail piCVName piCVStatus teamMembers teamCVs signatures chairEmail deanEmail fromChair deanName')
            .sort({ submittedDate: -1 });
        res.json(applications);
    } catch (error) {
        console.error('Error in /api/faculty/applications/metadata:', error);
        res.status(500).json({ error: error.message });
    }
});

module.exports = router;
