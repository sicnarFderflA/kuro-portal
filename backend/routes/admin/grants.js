// admin/grants.js — grants & awards CRUD
const express = require('express');
const router = express.Router();
const AuditLog = require('../../models/AuditLog');
const { ResearchGrant } = require('../../models/ResearchGrant');
const { isSuperAdmin } = require('./middleware');
const authMiddleware = require('../../middleware/auth');
const { requireAdmin, requireStepUp } = authMiddleware;
const { createRestorePoint } = require('../../utils/restorePoints');

router.use(authMiddleware, requireAdmin);

// Parse an optional allocation amount; blank/invalid clears it (null).
function parseBudgetCap(value) {
    if (value === undefined || value === null || value === '') return null;
    const n = Number(value);
    return isNaN(n) || n < 0 ? null : n;
}

// ============ GRANTS & AWARDS MANAGEMENT (SUPER ADMIN) ============

// List all grants
router.get('/grants', isSuperAdmin, async (req, res) => {
    try {
        const grants = await ResearchGrant.find({}).sort({ category: 1, grantName: 1 });
        res.json(grants);
    } catch (error) {
        res.status(500).json({ error: error.message });
    }
});

// Create a grant
router.post('/grants', isSuperAdmin, requireStepUp, async (req, res) => {
    try {
        const { grantCode, grantName, category, amountRange, budgetCap, focus, eligibility, isActive } = req.body;

        if (!grantCode || !grantName) {
            return res.status(400).json({ error: 'grantCode and grantName are required' });
        }

        await createRestorePoint(`Before creating grant ${grantCode}`, req.user.email);

        const grantData = {
            grantCode: grantCode.trim().toUpperCase(),
            grantName: grantName.trim(),
            category: category || 'grant',
            amountRange: amountRange || '',
            budgetCap: parseBudgetCap(budgetCap),
            focus: focus || '',
            eligibility: eligibility || '',
            isActive: isActive !== undefined ? isActive : true,
            createdBy: req.body.addedBy || req.body.userEmail || 'admin',
            updatedBy: req.body.addedBy || req.body.userEmail || 'admin'
        };

        const grant = await ResearchGrant.create(grantData);

        await AuditLog.create({
            action: 'CREATE_GRANT',
            changes: grantData,
            performedBy: grantData.createdBy,
            timestamp: new Date()
        });

        res.status(201).json({ success: true, grant });
    } catch (error) {
        if (error.code === 11000) {
            return res.status(400).json({ error: 'Grant code already exists' });
        }
        res.status(500).json({ error: error.message });
    }
});

// Update a grant
router.put('/grants/:code', isSuperAdmin, requireStepUp, async (req, res) => {
    try {
        const { code } = req.params;
        const { grantName, category, amountRange, budgetCap, focus, eligibility, isActive } = req.body;

        const grant = await ResearchGrant.findOne({ grantCode: code.toUpperCase() });
        if (!grant) {
            return res.status(404).json({ error: 'Grant not found' });
        }

        const pickFields = g => ({
            grantName: g.grantName, category: g.category, amountRange: g.amountRange,
            budgetCap: g.budgetCap, focus: g.focus, eligibility: g.eligibility, isActive: g.isActive
        });
        const before = pickFields(grant);

        await createRestorePoint(`Before updating grant ${code}`, req.user.email);

        if (grantName) grant.grantName = grantName.trim();
        if (category) grant.category = category;
        if (amountRange !== undefined) grant.amountRange = amountRange;
        if (budgetCap !== undefined) grant.budgetCap = parseBudgetCap(budgetCap);
        if (focus !== undefined) grant.focus = focus;
        if (eligibility !== undefined) grant.eligibility = eligibility;
        if (isActive !== undefined) grant.isActive = isActive;
        grant.updatedBy = req.body.addedBy || req.body.userEmail || 'admin';
        grant.updatedAt = new Date();

        await grant.save();

        await AuditLog.create({
            action: 'UPDATE_GRANT',
            changes: { grantCode: code, ...req.body },
            before,
            after: pickFields(grant),
            performedBy: grant.updatedBy,
            timestamp: new Date()
        });

        res.json({ success: true, grant });
    } catch (error) {
        res.status(500).json({ error: error.message });
    }
});

// Deactivate / delete a grant (soft delete via isActive)
router.delete('/grants/:code', isSuperAdmin, requireStepUp, async (req, res) => {
    try {
        const { code } = req.params;
        const { removedBy } = req.body;

        const grant = await ResearchGrant.findOne({ grantCode: code.toUpperCase() });
        if (!grant) {
            return res.status(404).json({ error: 'Grant not found' });
        }

        await createRestorePoint(`Before deactivating grant ${code}`, req.user.email);

        grant.isActive = false;
        grant.updatedBy = removedBy || 'admin';
        grant.updatedAt = new Date();
        await grant.save();

        await AuditLog.create({
            action: 'DELETE_GRANT',
            changes: { grantCode: code },
            performedBy: grant.updatedBy,
            timestamp: new Date()
        });

        res.json({ success: true });
    } catch (error) {
        res.status(500).json({ error: error.message });
    }
});

// Toggle grant active status
router.patch('/grants/:code/toggle', isSuperAdmin, requireStepUp, async (req, res) => {
    try {
        const { code } = req.params;
        const { isActive } = req.body;

        const grant = await ResearchGrant.findOne({ grantCode: code.toUpperCase() });
        if (!grant) {
            return res.status(404).json({ error: 'Grant not found' });
        }

        await createRestorePoint(`Before toggling grant ${code}`, req.user.email);

        grant.isActive = isActive !== undefined ? isActive : !grant.isActive;
        grant.updatedBy = req.body.addedBy || req.body.userEmail || 'admin';
        grant.updatedAt = new Date();
        await grant.save();

        await AuditLog.create({
            action: 'TOGGLE_GRANT',
            changes: { grantCode: code, isActive: grant.isActive },
            performedBy: grant.updatedBy,
            timestamp: new Date()
        });

        res.json({ success: true, grant });
    } catch (error) {
        res.status(500).json({ error: error.message });
    }
});


module.exports = router;
