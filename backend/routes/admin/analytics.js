// admin/analytics.js — dashboard analytics: applicant flow, review backlog,
// grant utilization, and items needing attention. Computed from the
// Application collection (plus student counts) so charts stay accurate
// even when the dashboard's capped application list is filtered.
const express = require('express');
const router = express.Router();
const Application = require('../../models/Application');
const { ResearchGrant } = require('../../models/ResearchGrant');
const StudentApplication = require('../../models/StudentApplication');
const authMiddleware = require('../../middleware/auth');
const { requireAdmin } = authMiddleware;

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const DAY_MS = 24 * 60 * 60 * 1000;

const PENDING_STATUSES = ['Pending Eligibility Check', 'Pending Secondary Check', 'Pending Final Check'];
const STAGE_LABELS = {
    'Awaiting Signatures': 'Awaiting Signatures',
    'Pending Eligibility Check': 'Check 1 · Eligibility',
    'Pending Secondary Check': 'Check 2 · Secondary',
    'Pending Final Check': 'Check 3 · Final',
};

function parseDate(value) {
    if (!value) return null;
    const d = value instanceof Date ? value : new Date(value);
    return isNaN(d.getTime()) ? null : d;
}

// Best available "entered this stage" timestamp: updatedAt changes on every
// status transition; fall back to submittedDate / createdAt for older rows.
function stageSince(app, now) {
    return parseDate(app.updatedAt) || parseDate(app.submittedDate) || parseDate(app.createdAt) || now;
}

function daysInStage(app, now) {
    return Math.max(0, Math.floor((now - stageSince(app, now)) / DAY_MS));
}

function budgetOf(app) {
    if (!Array.isArray(app.budgetItems)) return 0;
    return app.budgetItems.reduce((sum, item) => {
        const unit = Number(item.unitCost) || 0;
        const qty = Number(item.qty) || 0;
        return sum + unit * qty;
    }, 0);
}

router.get('/analytics', authMiddleware, requireAdmin, async (req, res) => {
    try {
        const now = new Date();
        const year = now.getFullYear();

        const [apps, grants, students] = await Promise.all([
            Application.find({})
                .select('id grantTitle proposalTitle status submittedDate createdAt updatedAt approvedAt budgetItems piCVName')
                .lean(),
            ResearchGrant.find({}).lean(),
            StudentApplication.find({}).select('status').lean()
        ]);

        // ---- Applicant flow (submitted vs approved per month, current year) ----
        const submittedByMonth = new Array(12).fill(0);
        const approvedByMonth = new Array(12).fill(0);
        for (const app of apps) {
            const sub = parseDate(app.submittedDate);
            if (sub && sub.getFullYear() === year) submittedByMonth[sub.getMonth()]++;
            if (app.status === 'Approved') {
                const appr = parseDate(app.approvedAt) || parseDate(app.updatedAt) || sub;
                if (appr && appr.getFullYear() === year) approvedByMonth[appr.getMonth()]++;
            }
        }

        // ---- Review backlog (counts by stage + aging buckets) ----
        const stageCounts = {};
        Object.keys(STAGE_LABELS).forEach(s => { stageCounts[s] = 0; });
        const aging = { '0–7 days': 0, '8–14 days': 0, '15+ days': 0 };
        const awaitingSignatures = [];
        for (const app of apps) {
            if (Object.prototype.hasOwnProperty.call(stageCounts, app.status)) {
                stageCounts[app.status]++;
            }
            if (PENDING_STATUSES.includes(app.status)) {
                const d = daysInStage(app, now);
                if (d <= 7) aging['0–7 days']++;
                else if (d <= 14) aging['8–14 days']++;
                else aging['15+ days']++;
            }
            if (app.status === 'Awaiting Signatures') awaitingSignatures.push(app);
        }
        const stages = Object.keys(STAGE_LABELS).map(status => ({
            status,
            label: STAGE_LABELS[status],
            count: stageCounts[status]
        }));

        // ---- Grant utilization (requested vs approved budget per grant) ----
        const byGrant = new Map();
        for (const app of apps) {
            const key = app.grantTitle || 'Unassigned';
            if (!byGrant.has(key)) {
                byGrant.set(key, { grantTitle: key, count: 0, requested: 0, approvedBudget: 0, approvedCount: 0 });
            }
            const row = byGrant.get(key);
            row.count++;
            const amount = budgetOf(app);
            row.requested += amount;
            if (app.status === 'Approved') {
                row.approvedBudget += amount;
                row.approvedCount++;
            }
        }
        const grantByName = new Map(grants.map(g => [g.grantName, g]));
        const grantUtilization = Array.from(byGrant.values())
            .map(row => {
                const grant = grantByName.get(row.grantTitle);
                const budgetCap = grant && Number(grant.budgetCap) > 0 ? Number(grant.budgetCap) : null;
                return {
                    ...row,
                    grantCode: grant ? grant.grantCode : null,
                    budgetCap,
                    utilizationPct: budgetCap ? Math.round((row.approvedBudget / budgetCap) * 100) : null
                };
            })
            .sort((a, b) => b.requested - a.requested);

        // ---- Needs attention ----
        const needsAttention = [];
        for (const app of apps) {
            const days = daysInStage(app, now);
            if (PENDING_STATUSES.includes(app.status) && days >= 14) {
                needsAttention.push({
                    id: app.id,
                    proposalTitle: app.proposalTitle,
                    grantTitle: app.grantTitle,
                    status: app.status,
                    submittedDate: app.submittedDate,
                    days,
                    reason: `In review (${STAGE_LABELS[app.status]}) for ${days} days`
                });
            } else if (app.status === 'Awaiting Signatures' && days >= 7) {
                needsAttention.push({
                    id: app.id,
                    proposalTitle: app.proposalTitle,
                    grantTitle: app.grantTitle,
                    status: app.status,
                    submittedDate: app.submittedDate,
                    days,
                    reason: `Awaiting signatures for ${days} days`
                });
            }
            if (!app.piCVName && app.status !== 'Approved' && app.status !== 'Returned' && !needsAttention.some(n => n.id === app.id)) {
                needsAttention.push({
                    id: app.id,
                    proposalTitle: app.proposalTitle,
                    grantTitle: app.grantTitle,
                    status: app.status,
                    submittedDate: app.submittedDate,
                    days,
                    reason: 'Missing PI CV'
                });
            }
        }
        needsAttention.sort((a, b) => b.days - a.days);

        // ---- Student applications summary ----
        const studentSummary = {
            total: students.length,
            underReview: students.filter(s => s.status === 'Under Review').length,
            approved: students.filter(s => s.status === 'Approved').length,
            returned: students.filter(s => s.status === 'Returned').length
        };

        res.json({
            flow: { year, labels: MONTHS, submitted: submittedByMonth, approved: approvedByMonth },
            backlog: { stages, aging },
            grants: grantUtilization,
            needsAttention: needsAttention.slice(0, 10),
            needsAttentionCount: needsAttention.length,
            students: studentSummary,
            generatedAt: now.toISOString()
        });
    } catch (error) {
        console.error('Error in GET /admin/analytics:', error);
        res.status(500).json({ error: error.message });
    }
});

module.exports = router;
