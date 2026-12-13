// admin/restorePoints.js — restore-point list/detail/create/restore.
// Points are captured automatically before every settings/grant/reviewer
// save (see utils/restorePoints.js); restoring applies a full snapshot.
const express = require('express');
const router = express.Router();
const RestorePoint = require('../../models/RestorePoint');
const AuditLog = require('../../models/AuditLog');
const { isSuperAdmin } = require('./middleware');
const authMiddleware = require('../../middleware/auth');
const { requireStepUp } = authMiddleware;
const { createRestorePoint, applySnapshot, summarizeSnapshot } = require('../../utils/restorePoints');

router.get('/restore-points', authMiddleware, isSuperAdmin, async (req, res) => {
    try {
        const points = await RestorePoint.find({}).sort({ createdAt: -1 }).limit(50).lean();
        res.json(points.map(p => ({
            _id: p._id,
            label: p.label,
            performedBy: p.performedBy,
            createdAt: p.createdAt,
            summary: summarizeSnapshot(p.snapshot || {})
        })));
    } catch (error) {
        res.status(500).json({ error: error.message });
    }
});

router.get('/restore-points/:id', authMiddleware, isSuperAdmin, async (req, res) => {
    try {
        const point = await RestorePoint.findById(req.params.id);
        if (!point) return res.status(404).json({ error: 'Restore point not found' });
        res.json(point);
    } catch (error) {
        res.status(500).json({ error: error.message });
    }
});

router.post('/restore-points', authMiddleware, isSuperAdmin, async (req, res) => {
    try {
        const label = (req.body && req.body.label) || 'Manual restore point';
        const point = await createRestorePoint(label, req.user.email);
        if (!point) return res.status(500).json({ error: 'Failed to create restore point' });
        res.status(201).json({ success: true, restorePoint: point });
    } catch (error) {
        res.status(500).json({ error: error.message });
    }
});

router.post('/restore-points/:id/restore', authMiddleware, isSuperAdmin, requireStepUp, async (req, res) => {
    try {
        const point = await RestorePoint.findById(req.params.id);
        if (!point) return res.status(404).json({ error: 'Restore point not found' });

        // Safety first: snapshot the current state so this restore is undoable.
        await createRestorePoint(`Before restore to ${new Date(point.createdAt).toLocaleString()}`, req.user.email);

        const diff = await applySnapshot(point.snapshot, req.user.email);

        await AuditLog.create({
            action: 'RESTORE_POINT',
            changes: { restorePointId: String(point._id), label: point.label, pointCreatedAt: point.createdAt, diff },
            performedBy: req.user.email,
            timestamp: new Date()
        });

        res.json({ success: true, diff });
    } catch (error) {
        console.error('Restore failed:', error);
        res.status(500).json({ error: error.message });
    }
});

module.exports = router;
