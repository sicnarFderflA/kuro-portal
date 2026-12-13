// routes/student.js — student award applications (mounted at /api/student)
// Read/write endpoints for the student dashboard. The online forms for the
// individual student awards are not digitized yet, so the dashboard is
// read-only for now; POST exists for testing/seeding and future forms.
const express = require('express');
const router = express.Router();
const StudentApplication = require('../models/StudentApplication');

function toDateString(d) {
    return (d instanceof Date ? d : new Date(d)).toISOString().slice(0, 10);
}

// List the signed-in student's applications (email scoped, like faculty routes)
router.get('/applications', async (req, res) => {
    try {
        const userEmail = req.query.userEmail;
        if (!userEmail) {
            return res.status(400).json({ error: 'userEmail required' });
        }
        const apps = await StudentApplication.find({ userEmail })
            .sort({ submittedDate: -1, createdAt: -1 })
            .lean();
        res.json(apps);
    } catch (error) {
        console.error('Error in GET /student/applications:', error);
        res.status(500).json({ error: error.message });
    }
});

// Get a single student application by its display id
router.get('/applications/:id', async (req, res) => {
    try {
        const app = await StudentApplication.findOne({ id: req.params.id }).lean();
        if (!app) return res.status(404).json({ error: 'Not found' });
        res.json(app);
    } catch (error) {
        res.status(500).json({ error: error.message });
    }
});

// Create a student application (testing / future digitized forms)
router.post('/applications', async (req, res) => {
    try {
        const { userEmail, grantTitle, projectTitle } = req.body || {};
        if (!userEmail || !grantTitle || !projectTitle) {
            return res.status(400).json({ error: 'userEmail, grantTitle and projectTitle are required' });
        }
        const app = new StudentApplication({
            ...req.body,
            id: req.body.id || ('STU_' + Date.now()),
            studentName: req.body.studentName || req.body.name || '',
            submittedDate: req.body.submittedDate || toDateString(new Date()),
            status: req.body.status || 'Under Review',
            updatedAt: new Date()
        });
        await app.save();
        res.status(201).json(app);
    } catch (error) {
        res.status(500).json({ error: error.message });
    }
});

module.exports = router;
