// admin/student.js — admin view of student award applications (read-only)
const express = require('express');
const router = express.Router();
const StudentApplication = require('../../models/StudentApplication');
const authMiddleware = require('../../middleware/auth');
const { requireAdmin } = authMiddleware;

router.get('/student-applications', authMiddleware, requireAdmin, async (req, res) => {
    try {
        const apps = await StudentApplication.find({})
            .sort({ submittedDate: -1, createdAt: -1 })
            .lean();
        res.json(apps);
    } catch (error) {
        res.status(500).json({ error: error.message });
    }
});

module.exports = router;
