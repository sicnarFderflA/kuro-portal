// utils/restorePoints.js — full-state snapshots ("restore points") for
// Admin Settings / Grants / Reviewer pool, captured before every save.
const Settings = require('../models/Settings');
const TestEmail = require('../models/TestEmail');
const ExternalReviewer = require('../models/ExternalReviewer');
const RestorePoint = require('../models/RestorePoint');

const MAX_POINTS = 50;
const GRANT_FIELDS = ['grantCode', 'grantName', 'category', 'amountRange', 'budgetCap', 'focus', 'eligibility', 'isActive'];

async function getSettingValue(key, fallback) {
    const doc = await Settings.findOne({ key });
    return doc ? doc.value : fallback;
}

async function buildSnapshot() {
    const { ResearchGrant } = require('../models/ResearchGrant');

    const [adminEmails, superAdmins, checkerRoles, testEmails, grants, reviewers] = await Promise.all([
        getSettingValue('admin_emails', []),
        getSettingValue('super_admins', []),
        getSettingValue('checker_roles', { check1: '', check2: '', check3: '' }),
        TestEmail.find({ isActive: true }).lean(),
        ResearchGrant.find({}).lean(),
        ExternalReviewer.find({ isActive: true }).lean()
    ]);

    return {
        settings: {
            admin_emails: adminEmails || [],
            super_admins: superAdmins || [],
            checker_roles: checkerRoles || {}
        },
        testEmails: testEmails.map(t => ({
            email: t.email, role: t.role, roles: t.roles || [], name: t.name || '', description: t.description || ''
        })),
        grants: grants.map(g => {
            const out = {};
            for (const f of GRANT_FIELDS) out[f] = g[f] === undefined ? null : g[f];
            return out;
        }),
        reviewers: reviewers.map(r => ({
            email: r.email, name: r.name || '', department: r.department || '', expertise: r.expertise || [], isActive: true
        }))
    };
}

async function pruneRestorePoints() {
    const excess = await RestorePoint.countDocuments();
    if (excess > MAX_POINTS) {
        const oldest = await RestorePoint.find({}).sort({ createdAt: 1 }).limit(excess - MAX_POINTS).select('_id');
        await RestorePoint.deleteMany({ _id: { $in: oldest.map(p => p._id) } });
    }
}

// Capture a point. Fail-open: a snapshot problem must never block the save.
async function createRestorePoint(label, performedBy) {
    try {
        const snapshot = await buildSnapshot();
        const point = await RestorePoint.create({ label, performedBy, snapshot });
        await pruneRestorePoints();
        return point;
    } catch (error) {
        console.error('Restore point creation failed (continuing):', error.message);
        return null;
    }
}

// Apply a snapshot wholesale. Returns a human-countable diff summary.
async function applySnapshot(snapshot, performedBy) {
    const { ResearchGrant } = require('../models/ResearchGrant');
    const diff = {
        settingsChanged: [], testEmailsAdded: 0, testEmailsUpdated: 0, testEmailsRemoved: 0,
        grantsAdded: 0, grantsUpdated: 0, grantsRemoved: 0,
        reviewersAdded: 0, reviewersUpdated: 0, reviewersRemoved: 0
    };
    const now = new Date();

    // Settings keys
    for (const key of ['admin_emails', 'super_admins', 'checker_roles']) {
        const current = await getSettingValue(key, undefined);
        const target = snapshot.settings ? snapshot.settings[key] : undefined;
        if (JSON.stringify(current) !== JSON.stringify(target)) {
            await Settings.findOneAndUpdate(
                { key },
                { value: target, updatedAt: now, updatedBy: performedBy },
                { upsert: true }
            );
            diff.settingsChanged.push(key);
        }
    }

    // Test emails (match by email; absent ones are deactivated, not deleted)
    const snapTest = new Map((snapshot.testEmails || []).map(t => [t.email, t]));
    const dbTests = await TestEmail.find({});
    for (const t of snapTest.values()) {
        const existing = await TestEmail.findOne({ email: t.email });
        const roles = (t.roles && t.roles.length) ? t.roles : [t.role];
        if (!existing) {
            await TestEmail.create({ email: t.email, role: roles[0], roles, name: t.name, description: t.description, isActive: true, createdBy: performedBy });
            diff.testEmailsAdded++;
        } else {
            const changed = existing.role !== roles[0]
                || JSON.stringify(existing.roles || []) !== JSON.stringify(roles)
                || (existing.name || '') !== (t.name || '')
                || (existing.description || '') !== (t.description || '')
                || existing.isActive !== true;
            existing.role = roles[0];
            existing.roles = roles;
            existing.name = t.name;
            existing.description = t.description;
            existing.isActive = true;
            existing.updatedBy = performedBy;
            existing.updatedAt = now;
            await existing.save();
            if (changed) diff.testEmailsUpdated++;
        }
    }
    for (const db of dbTests) {
        if (db.isActive && !snapTest.has(db.email)) {
            db.isActive = false;
            db.updatedBy = performedBy;
            db.updatedAt = now;
            await db.save();
            diff.testEmailsRemoved++;
        }
    }

    // Grants (match by grantCode; absent ones are deactivated)
    const snapGrants = new Map((snapshot.grants || []).map(g => [g.grantCode, g]));
    const dbGrants = await ResearchGrant.find({});
    for (const g of snapGrants.values()) {
        const existing = await ResearchGrant.findOne({ grantCode: g.grantCode });
        if (!existing) {
            await ResearchGrant.create({ ...g, createdBy: performedBy, updatedBy: performedBy });
            diff.grantsAdded++;
        } else {
            const changed = GRANT_FIELDS.some(f => JSON.stringify(existing[f] ?? null) !== JSON.stringify(g[f] ?? null));
            for (const f of GRANT_FIELDS) existing[f] = g[f];
            existing.updatedBy = performedBy;
            existing.updatedAt = now;
            await existing.save();
            if (changed) diff.grantsUpdated++;
        }
    }
    for (const db of dbGrants) {
        if (db.isActive !== false && !snapGrants.has(db.grantCode)) {
            db.isActive = false;
            db.updatedBy = performedBy;
            db.updatedAt = now;
            await db.save();
            diff.grantsRemoved++;
        }
    }

    // External reviewer pool (match by email; absent ones deactivated)
    const snapReviewers = new Map((snapshot.reviewers || []).map(r => [r.email, r]));
    const dbReviewers = await ExternalReviewer.find({});
    for (const r of snapReviewers.values()) {
        const existing = await ExternalReviewer.findOne({ email: r.email });
        if (!existing) {
            await ExternalReviewer.create({ email: r.email, name: r.name, department: r.department, expertise: r.expertise, isActive: true, addedBy: performedBy });
            diff.reviewersAdded++;
        } else {
            const changed = (existing.name || '') !== (r.name || '')
                || (existing.department || '') !== (r.department || '')
                || JSON.stringify(existing.expertise || []) !== JSON.stringify(r.expertise || [])
                || existing.isActive !== true;
            existing.name = r.name;
            existing.department = r.department;
            existing.expertise = r.expertise;
            existing.isActive = true;
            await existing.save();
            if (changed) diff.reviewersUpdated++;
        }
    }
    for (const db of dbReviewers) {
        if (db.isActive && !snapReviewers.has(db.email)) {
            db.isActive = false;
            await db.save();
            diff.reviewersRemoved++;
        }
    }

    return diff;
}

function summarizeSnapshot(snapshot) {
    const admins = new Set([
        ...(((snapshot.settings || {}).admin_emails) || []),
        ...(((snapshot.settings || {}).super_admins) || [])
    ]);
    return {
        admins: admins.size,
        testEmails: (snapshot.testEmails || []).length,
        grants: (snapshot.grants || []).length,
        reviewers: (snapshot.reviewers || []).length
    };
}

module.exports = { buildSnapshot, createRestorePoint, applySnapshot, summarizeSnapshot, MAX_POINTS };
