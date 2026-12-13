// admin/settings.js — super admins, admins, checker roles, test emails, audit log
const express = require('express');
const router = express.Router();
const Settings = require('../../models/Settings');
const AuditLog = require('../../models/AuditLog');
const ExternalReviewer = require('../../models/ExternalReviewer');
const TestEmail = require('../../models/TestEmail');
const { isSuperAdmin } = require('./middleware');

// ============ SUPER ADMIN SETTINGS MANAGEMENT ============

// Get all super admins
router.get('/super-admins', async (req, res) => {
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
router.post('/super-admins', async (req, res) => {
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
router.delete('/super-admins/:email', async (req, res) => {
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

// Get all admins
router.get('/admins', async (req, res) => {
    try {
        let setting = await Settings.findOne({ key: 'admin_emails' });
        if (!setting) {
            setting = await Settings.create({
                key: 'admin_emails',
                value: ['200520181@my.xu.edu.ph'],
                description: 'List of admin emails with dashboard access'
            });
        }
        res.json(setting.value);
    } catch (error) {
        res.status(500).json({ error: error.message });
    }
});

// Add admin
router.post('/admins', async (req, res) => {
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
        res.json({ success: true, admins: list });
    } catch (error) {
        res.status(500).json({ error: error.message });
    }
});

// Remove admin
router.delete('/admins/:email', async (req, res) => {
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
        
        await AuditLog.create({
            action: 'REMOVE_ADMIN',
            changes: { email },
            performedBy: removedBy,
            timestamp: new Date()
        });
        
        res.json({ success: true, admins: list });
    } catch (error) {
        res.status(500).json({ error: error.message });
    }
});

// Get checker roles
router.get('/checker-roles', async (req, res) => {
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
router.put('/checker-roles', async (req, res) => {
    try {
        const roles = req.body;
        const { updatedBy } = req.body;
        
        // Remove updatedBy from roles object
        delete roles.updatedBy;
        
        await Settings.findOneAndUpdate(
            { key: 'checker_roles' },
            { value: roles, updatedAt: new Date(), updatedBy: updatedBy },
            { upsert: true }
        );
        
        await AuditLog.create({
            action: 'UPDATE_CHECKER_ROLES',
            changes: roles,
            performedBy: updatedBy,
            timestamp: new Date()
        });
        
        res.json({ success: true });
    } catch (error) {
        res.status(500).json({ error: error.message });
    }
});

// Get external reviewers pool
router.get('/external-reviewers', async (req, res) => {
    try {
        const reviewers = await ExternalReviewer.find({ isActive: true }).sort({ name: 1 });
        res.json(reviewers);
    } catch (error) {
        res.status(500).json({ error: error.message });
    }
});

// Add external reviewer to pool
router.post('/external-reviewers', async (req, res) => {
    try {
        const { email, name, addedBy } = req.body;
        
        let reviewer = await ExternalReviewer.findOne({ email });
        if (reviewer) {
            reviewer.isActive = true;
            reviewer.name = name || reviewer.name;
            await reviewer.save();
        } else {
            reviewer = new ExternalReviewer({
                email,
                name: name || email.split('@')[0],
                addedBy
            });
            await reviewer.save();
        }
        
        await AuditLog.create({
            action: 'ADD_EXTERNAL_REVIEWER',
            changes: { email, name },
            performedBy: addedBy,
            timestamp: new Date()
        });
        
        res.json({ success: true, reviewer });
    } catch (error) {
        res.status(500).json({ error: error.message });
    }
});

// Remove external reviewer from pool
router.delete('/external-reviewers/:email', async (req, res) => {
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

// Get audit log
router.get('/audit-log', async (req, res) => {
    try {
        const logs = await AuditLog.find().sort({ timestamp: -1 }).limit(100);
        res.json(logs);
    } catch (error) {
        res.status(500).json({ error: error.message });
    }
});

// ============ TEST EMAILS MANAGEMENT ============

// Get all test emails (PUBLIC - for login validation)
router.get('/public/test-emails', async (req, res) => {
    try {
        const testEmails = await TestEmail.find({ isActive: true }).sort({ role: 1, email: 1 });
        res.json(testEmails);
    } catch (error) {
        console.error('Error fetching test emails:', error);
        res.status(500).json({ error: error.message });
    }
});

// Get all super admins (PUBLIC - for login validation)
router.get('/public/super-admins', async (req, res) => {
    try {
        let setting = await Settings.findOne({ key: 'super_admins' });
        if (!setting) {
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

// Get all admins (PUBLIC - for login validation)
router.get('/public/admins', async (req, res) => {
    try {
        let setting = await Settings.findOne({ key: 'admin_emails' });
        if (!setting) {
            setting = await Settings.create({
                key: 'admin_emails',
                value: ['200520181@my.xu.edu.ph'],
                description: 'List of admin emails with dashboard access'
            });
        }
        res.json(setting.value);
    } catch (error) {
        res.status(500).json({ error: error.message });
    }
});

// Get all test emails (protected)
router.get('/test-emails', isSuperAdmin, async (req, res) => {
    try {
        const testEmails = await TestEmail.find({ isActive: true }).sort({ role: 1, email: 1 });
        res.json(testEmails);
    } catch (error) {
        console.error('Error fetching test emails:', error);
        res.status(500).json({ error: error.message });
    }
});

// Add test email (protected)
router.post('/test-emails', isSuperAdmin, async (req, res) => {
    try {
        const { email, role, name, description, addedBy, userEmail } = req.body;
        
        // Use addedBy from request body, or fallback to the authenticated user's email
        const createdBy = addedBy || userEmail;
        
        // Check if email already exists
        const existing = await TestEmail.findOne({ email });
        if (existing) {
            // Reactivate if exists but inactive
            if (!existing.isActive) {
                existing.isActive = true;
                existing.role = role;
                existing.name = name || existing.name;
                existing.description = description || existing.description;
                existing.updatedBy = createdBy;
                existing.updatedAt = new Date();
                await existing.save();
                
                await AuditLog.create({
                    action: 'REACTIVATE_TEST_EMAIL',
                    changes: { email, role },
                    performedBy: createdBy,
                    timestamp: new Date()
                });
                
                return res.json({ success: true, testEmail: existing });
            }
            return res.status(400).json({ error: 'Email already exists in test emails' });
        }
        
        const testEmail = new TestEmail({
            email,
            role,
            name: name || email.split('@')[0],
            description: description || `Test ${role} account`,
            createdBy: createdBy
        });
        
        await testEmail.save();
        
        await AuditLog.create({
            action: 'ADD_TEST_EMAIL',
            changes: { email, role, name },
            performedBy: createdBy,
            timestamp: new Date()
        });
        
        res.status(201).json({ success: true, testEmail });
    } catch (error) {
        console.error('Error adding test email:', error);
        res.status(500).json({ error: error.message });
    }
});

// Delete test email (protected)
router.delete('/test-emails/:id', isSuperAdmin, async (req, res) => {
    try {
        const { id } = req.params;
        const { removedBy, userEmail } = req.body;
        
        const deletedBy = removedBy || userEmail;
        
        const testEmail = await TestEmail.findById(id);
        if (!testEmail) {
            return res.status(404).json({ error: 'Test email not found' });
        }
        
        testEmail.isActive = false;
        testEmail.updatedBy = deletedBy;
        testEmail.updatedAt = new Date();
        await testEmail.save();
        
        await AuditLog.create({
            action: 'DELETE_TEST_EMAIL',
            changes: { email: testEmail.email, role: testEmail.role },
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
