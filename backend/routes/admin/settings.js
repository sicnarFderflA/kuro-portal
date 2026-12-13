// admin/settings.js — super admins, admins, checker roles, test emails, audit log
const express = require('express');
const router = express.Router();
const Settings = require('../../models/Settings');
const AuditLog = require('../../models/AuditLog');
const ExternalReviewer = require('../../models/ExternalReviewer');
const TestEmail = require('../../models/TestEmail');
const { isSuperAdmin } = require('./middleware');
const authMiddleware = require('../../middleware/auth');
const { requireAdmin } = authMiddleware;

// ============ SUPER ADMIN SETTINGS MANAGEMENT ============

// Get all super admins
router.get('/super-admins', authMiddleware, isSuperAdmin, async (req, res) => {
    try {
        let setting = await Settings.findOne({ key: 'super_admins' });
        if (!setting) {
            // Initialize with default super admin
            setting = await Settings.create({
                key: 'super_admins',
                value: ['200520181@my.xu.edu.ph'],
                description: 'List of super admin emails with full system access'
            });
        }
        res.json(setting.value);
    } catch (error) {
        res.status(500).json({ error: error.message });
    }
});

// Add super admin
router.post('/super-admins', authMiddleware, isSuperAdmin, async (req, res) => {
    try {
        const { email, addedBy } = req.body;
        let setting = await Settings.findOne({ key: 'super_admins' });
        let list = setting?.value || ['200520181@my.xu.edu.ph'];
        
        if (!list.includes(email)) {
            list.push(email);
            await Settings.findOneAndUpdate(
                { key: 'super_admins' },
                { value: list, updatedAt: new Date(), updatedBy: addedBy },
                { upsert: true }
            );
            
            await AuditLog.create({
                action: 'ADD_SUPER_ADMIN',
                changes: { email },
                performedBy: addedBy,
                timestamp: new Date()
            });
        }
        res.json({ success: true, superAdmins: list });
    } catch (error) {
        res.status(500).json({ error: error.message });
    }
});

// Remove super admin
router.delete('/super-admins/:email', authMiddleware, isSuperAdmin, async (req, res) => {
    try {
        const { email } = req.params;
        const { removedBy } = req.body;
        let setting = await Settings.findOne({ key: 'super_admins' });
        let list = setting?.value || ['200520181@my.xu.edu.ph'];
        
        list = list.filter(e => e !== email);
        await Settings.findOneAndUpdate(
            { key: 'super_admins' },
            { value: list, updatedAt: new Date(), updatedBy: removedBy },
            { upsert: true }
        );
        
        await AuditLog.create({
            action: 'REMOVE_SUPER_ADMIN',
            changes: { email },
            performedBy: removedBy,
            timestamp: new Date()
        });
        
        res.json({ success: true, superAdmins: list });
    } catch (error) {
        res.status(500).json({ error: error.message });
    }
});

// Get all KURO Admins (merged legacy lists: admin_emails ∪ super_admins)
router.get('/admins', authMiddleware, isSuperAdmin, async (req, res) => {
    try {
        let setting = await Settings.findOne({ key: 'admin_emails' });
        if (!setting) {
            setting = await Settings.create({
                key: 'admin_emails',
                value: ['200520181@my.xu.edu.ph'],
                description: 'List of KURO Admin emails with dashboard access'
            });
        }
        const superSetting = await Settings.findOne({ key: 'super_admins' });
        const merged = [...new Set([...(setting.value || []), ...(superSetting?.value || [])])];
        res.json(merged);
    } catch (error) {
        res.status(500).json({ error: error.message });
    }
});

// Add KURO Admin (stored in admin_emails; also removed from the legacy
// super_admins list so the merged view never double-counts)
router.post('/admins', authMiddleware, isSuperAdmin, async (req, res) => {
    try {
        const { email, addedBy } = req.body;
        let setting = await Settings.findOne({ key: 'admin_emails' });
        let list = setting?.value || ['200520181@my.xu.edu.ph'];
        
        if (!list.includes(email)) {
            list.push(email);
            await Settings.findOneAndUpdate(
                { key: 'admin_emails' },
                { value: list, updatedAt: new Date(), updatedBy: addedBy },
                { upsert: true }
            );
            
            await AuditLog.create({
                action: 'ADD_ADMIN',
                changes: { email },
                performedBy: addedBy,
                timestamp: new Date()
            });
        }

        const superSetting = await Settings.findOne({ key: 'super_admins' });
        if (superSetting?.value?.includes(email)) {
            await Settings.findOneAndUpdate(
                { key: 'super_admins' },
                { value: superSetting.value.filter(e => e !== email), updatedAt: new Date(), updatedBy: addedBy }
            );
        }
        res.json({ success: true, admins: [...new Set([...list, ...((await Settings.findOne({ key: 'super_admins' }))?.value || [])])] });
    } catch (error) {
        res.status(500).json({ error: error.message });
    }
});

// Remove KURO Admin (from admin_emails and the legacy super_admins list)
router.delete('/admins/:email', authMiddleware, isSuperAdmin, async (req, res) => {
    try {
        const { email } = req.params;
        const { removedBy } = req.body;
        let setting = await Settings.findOne({ key: 'admin_emails' });
        let list = setting?.value || ['200520181@my.xu.edu.ph'];
        
        list = list.filter(e => e !== email);
        await Settings.findOneAndUpdate(
            { key: 'admin_emails' },
            { value: list, updatedAt: new Date(), updatedBy: removedBy },
            { upsert: true }
        );
        const superSetting = await Settings.findOne({ key: 'super_admins' });
        if (superSetting?.value?.includes(email)) {
            await Settings.findOneAndUpdate(
                { key: 'super_admins' },
                { value: superSetting.value.filter(e => e !== email), updatedAt: new Date(), updatedBy: removedBy }
            );
        }
        
        await AuditLog.create({
            action: 'REMOVE_ADMIN',
            changes: { email },
            performedBy: removedBy,
            timestamp: new Date()
        });
        
        const superAfter = await Settings.findOne({ key: 'super_admins' });
        res.json({ success: true, admins: [...new Set([...list, ...(superAfter?.value || [])])] });
    } catch (error) {
        res.status(500).json({ error: error.message });
    }
});

// Get checker roles
router.get('/checker-roles', authMiddleware, requireAdmin, async (req, res) => {
    try {
        let setting = await Settings.findOne({ key: 'checker_roles' });
        if (!setting) {
            setting = await Settings.create({
                key: 'checker_roles',
                value: { check1: '', check2: '', check3: '' },
                description: 'Assignment of check stage reviewers'
            });
        }
        res.json(setting.value);
    } catch (error) {
        res.status(500).json({ error: error.message });
    }
});

// Update checker roles
router.put('/checker-roles', authMiddleware, requireAdmin, async (req, res) => {
    try {
        const roles = { ...req.body };
        const { updatedBy } = req.body;
        
        // Remove non-role fields injected by clients/wrappers
        delete roles.updatedBy;
        delete roles.userEmail;

        const beforeDoc = await Settings.findOne({ key: 'checker_roles' });
        const before = beforeDoc ? beforeDoc.value : { check1: '', check2: '', check3: '' };

        
        await Settings.findOneAndUpdate(
            { key: 'checker_roles' },
            { value: roles, updatedAt: new Date(), updatedBy: updatedBy },
            { upsert: true }
        );
        
        await AuditLog.create({
            action: 'UPDATE_CHECKER_ROLES',
            changes: roles,
            before,
            after: roles,
            performedBy: updatedBy,
            timestamp: new Date()
        });
        
        res.json({ success: true });
    } catch (error) {
        res.status(500).json({ error: error.message });
    }
});

// Get external reviewers pool
router.get('/external-reviewers', authMiddleware, requireAdmin, async (req, res) => {
    try {
        const reviewers = await ExternalReviewer.find({ isActive: true }).sort({ name: 1 });
        res.json(reviewers);
    } catch (error) {
        res.status(500).json({ error: error.message });
    }
});

// Add external reviewer to pool
router.post('/external-reviewers', authMiddleware, requireAdmin, async (req, res) => {
    try {
        const { email, name, department, expertise, addedBy } = req.body;
        const expertiseList = Array.isArray(expertise)
            ? expertise.map(s => String(s).trim()).filter(Boolean)
            : (typeof expertise === 'string' && expertise.trim() ? expertise.split(',').map(s => s.trim()).filter(Boolean) : []);
        
        let reviewer = await ExternalReviewer.findOne({ email });
        if (reviewer) {
            reviewer.isActive = true;
            reviewer.name = name || reviewer.name;
            if (department !== undefined) reviewer.department = department;
            if (expertiseList.length) reviewer.expertise = expertiseList;
            await reviewer.save();
        } else {
            reviewer = new ExternalReviewer({
                email,
                name: name || email.split('@')[0],
                department: department || '',
                expertise: expertiseList,
                addedBy
            });
            await reviewer.save();
        }
        
        await AuditLog.create({
            action: 'ADD_EXTERNAL_REVIEWER',
            changes: { email, name, department: department || '', expertise: expertiseList },
            performedBy: addedBy,
            timestamp: new Date()
        });
        
        res.json({ success: true, reviewer });
    } catch (error) {
        res.status(500).json({ error: error.message });
    }
});

// Remove external reviewer from pool
router.delete('/external-reviewers/:email', authMiddleware, requireAdmin, async (req, res) => {
    try {
        const { email } = req.params;
        const { removedBy } = req.body;
        
        await ExternalReviewer.findOneAndUpdate(
            { email },
            { isActive: false, updatedAt: new Date() }
        );
        
        await AuditLog.create({
            action: 'REMOVE_EXTERNAL_REVIEWER',
            changes: { email },
            performedBy: removedBy,
            timestamp: new Date()
        });
        
        res.json({ success: true });
    } catch (error) {
        res.status(500).json({ error: error.message });
    }
});

// Get audit log (filterable + paginated: ?action=&q=&limit=&skip=)
router.get('/audit-log', authMiddleware, requireAdmin, async (req, res) => {
    try {
        const limit = Math.min(Math.max(parseInt(req.query.limit) || 50, 1), 200);
        const skip = Math.max(parseInt(req.query.skip) || 0, 0);
        const filter = {};
        if (req.query.action) filter.action = req.query.action;
        if (req.query.q) {
            const rx = new RegExp(String(req.query.q).replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
            filter.$or = [{ performedBy: rx }, { action: rx }];
        }
        const [logs, total] = await Promise.all([
            AuditLog.find(filter).sort({ timestamp: -1 }).skip(skip).limit(limit),
            AuditLog.countDocuments(filter)
        ]);
        res.json({ logs, total, limit, skip });
    } catch (error) {
        res.status(500).json({ error: error.message });
    }
});

// ============ TEST EMAILS MANAGEMENT ============

// NOTE: admin/test-email lists are no longer exposed publicly. Login asks
// the server (POST /api/auth/google) who the user is; it returns the role.

// Get all test emails (protected)
router.get('/test-emails', authMiddleware, isSuperAdmin, async (req, res) => {
    try {
        const testEmails = await TestEmail.find({ isActive: true }).sort({ role: 1, email: 1 });
        res.json(testEmails);
    } catch (error) {
        console.error('Error fetching test emails:', error);
        res.status(500).json({ error: error.message });
    }
});

// Add test email (protected). Accepts `roles` (array, preferred) or a
// single legacy `role`; the first role is stored as the primary `role`.
router.post('/test-emails', authMiddleware, isSuperAdmin, async (req, res) => {
    try {
        const { email, roles, role, name, description, addedBy, userEmail } = req.body;

        const allowedTestRoles = ['student', 'faculty', 'admin', 'check1', 'check2', 'check3'];
        const requestedRoles = Array.isArray(roles) && roles.length ? roles : (role ? [role] : []);
        const effectiveRoles = [...new Set(requestedRoles.filter(r => allowedTestRoles.includes(r)))];
        if (!email || !effectiveRoles.length) {
            return res.status(400).json({ error: 'Email and at least one valid role are required' });
        }
        const primaryRole = effectiveRoles[0];
        
        // Use addedBy from request body, or fallback to the authenticated user's email
        const createdBy = addedBy || userEmail;

        
        // Check if email already exists
        const existing = await TestEmail.findOne({ email });
        if (existing) {
            // Reactivate if exists but inactive
            if (!existing.isActive) {
                const before = { email: existing.email, role: existing.role, roles: existing.roles || [], name: existing.name || '', isActive: existing.isActive };
                existing.isActive = true;
                existing.role = primaryRole;
                existing.roles = effectiveRoles;
                existing.name = name || existing.name;
                existing.description = description || existing.description;
                existing.updatedBy = createdBy;
                existing.updatedAt = new Date();
                await existing.save();
                
                await AuditLog.create({
                    action: 'REACTIVATE_TEST_EMAIL',
                    changes: { email, roles: effectiveRoles },
                    before,
                    after: { email: existing.email, role: existing.role, roles: existing.roles, name: existing.name || '', isActive: true },
                    performedBy: createdBy,
                    timestamp: new Date()
                });
                
                return res.json({ success: true, testEmail: existing });
            }
            return res.status(400).json({ error: 'Email already exists in test emails' });
        }
        
        const testEmail = new TestEmail({
            email,
            role: primaryRole,
            roles: effectiveRoles,
            name: name || email.split('@')[0],
            description: description || `Test ${effectiveRoles.join(', ')} account`,
            createdBy: createdBy
        });
        
        await testEmail.save();
        
        await AuditLog.create({
            action: 'ADD_TEST_EMAIL',
            changes: { email, roles: effectiveRoles, name },
            performedBy: createdBy,
            timestamp: new Date()
        });
        
        res.status(201).json({ success: true, testEmail });
    } catch (error) {
        console.error('Error adding test email:', error);
        res.status(500).json({ error: error.message });
    }
});

// Edit test email (protected)
router.put('/test-emails/:id', authMiddleware, isSuperAdmin, async (req, res) => {
    try {
        const { email, roles, role, name, description } = req.body || {};
        const allowedTestRoles = ['student', 'faculty', 'admin', 'check1', 'check2', 'check3'];

        const doc = await TestEmail.findById(req.params.id);
        if (!doc) {
            return res.status(404).json({ error: 'Test email not found' });
        }

        const before = { email: doc.email, role: doc.role, roles: doc.roles || [], name: doc.name || '', description: doc.description || '', isActive: doc.isActive };

        let effectiveRoles = (doc.roles && doc.roles.length) ? doc.roles : [doc.role];
        const requestedRoles = Array.isArray(roles) && roles.length ? roles : (role ? [role] : null);
        if (requestedRoles) {
            effectiveRoles = [...new Set(requestedRoles.filter(r => allowedTestRoles.includes(r)))];
            if (!effectiveRoles.length) {
                return res.status(400).json({ error: 'Select at least one valid role' });
            }
        }

        const newEmail = email ? String(email).trim() : doc.email;
        if (newEmail !== doc.email) {
            const clash = await TestEmail.findOne({ email: newEmail, _id: { $ne: doc._id } });
            if (clash) {
                return res.status(409).json({ error: 'Another test email already uses that address' });
            }
        }


        doc.email = newEmail;
        if (name !== undefined) doc.name = name;
        if (description !== undefined) doc.description = description;
        doc.roles = effectiveRoles;
        doc.role = effectiveRoles[0];
        doc.isActive = true;
        doc.updatedBy = req.user.email;
        doc.updatedAt = new Date();
        await doc.save();

        const after = { email: doc.email, role: doc.role, roles: doc.roles || [], name: doc.name || '', description: doc.description || '', isActive: doc.isActive };
        await AuditLog.create({
            action: 'EDIT_TEST_EMAIL',
            changes: { email: newEmail },
            before,
            after,
            performedBy: req.user.email,
            timestamp: new Date()
        });

        res.json({ success: true, testEmail: doc });
    } catch (error) {
        res.status(500).json({ error: error.message });
    }
});

// Delete test email (protected)
router.delete('/test-emails/:id', authMiddleware, isSuperAdmin, async (req, res) => {
    try {
        const { id } = req.params;
        const { removedBy, userEmail } = req.body;
        
        const deletedBy = removedBy || userEmail;
        
        const testEmail = await TestEmail.findById(id);
        if (!testEmail) {
            return res.status(404).json({ error: 'Test email not found' });
        }

        const before = { email: testEmail.email, role: testEmail.role, roles: testEmail.roles || [], name: testEmail.name || '', isActive: testEmail.isActive };
        

        testEmail.isActive = false;
        testEmail.updatedBy = deletedBy;
        testEmail.updatedAt = new Date();
        await testEmail.save();
        
        await AuditLog.create({
            action: 'DELETE_TEST_EMAIL',
            changes: { email: testEmail.email, role: testEmail.role, roles: testEmail.roles || [] },
            before,
            after: { email: testEmail.email, isActive: false },
            performedBy: deletedBy,
            timestamp: new Date()
        });
        
        res.json({ success: true });
    } catch (error) {
        console.error('Error deleting test email:', error);
        res.status(500).json({ error: error.message });
    }
});



module.exports = router;
