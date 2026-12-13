// admin/applications.js — admin application views, check stages, CV review, reset/stats, completeness
const express = require('express');
const mongoose = require('mongoose');
const router = express.Router();
const Application = require('../../models/Application');
const User = require('../../models/User');
const Notification = require('../../models/Notification');
const Settings = require('../../models/Settings');
const { isSuperAdmin } = require('./middleware');
const { ResearchGrant } = require('../../models/ResearchGrant');
const authMiddleware = require('../../middleware/auth');
const { requireStaff } = authMiddleware;

// Every admin application route requires a signed-in staff account. The
// check-stage routes remain available to checker roles; settings and grants
// use the stricter requireAdmin guard.
router.use(authMiddleware, requireStaff);

// ============ APPLICATION MANAGEMENT ============

// Get all applications (admin view)
router.get('/applications', async (req, res) => {
    let isResponded = false;
    
    const safeRespond = (statusCode, data) => {
        if (!isResponded && !res.headersSent) {
            isResponded = true;
            return res.status(statusCode).json(data);
        }
        return null;
    };
    
    try {
        console.log('📊 GET /admin/applications - START');
        
        const timeoutId = setTimeout(() => {
            if (!isResponded && !res.headersSent) {
                console.error('Request timeout - sending empty array');
                isResponded = true;
                res.status(200).json([]);
            }
        }, 15000);
        
        if (mongoose.connection.readyState !== 1) {
            console.error('Database not connected');
            clearTimeout(timeoutId);
            return safeRespond(200, []);
        }
        
        // ONLY GET APPLICATIONS THAT ARE FULLY SUBMITTED
        // Status should be one of these (not 'Awaiting Signatures')
        const validStatuses = [
            'Awaiting Signatures',
            'Pending Eligibility Check',
            'Pending Secondary Check', 
            'Pending Final Check',
            'Approved',
            'Returned'
        ];
        
        const apps = await Application.find({ 
            status: { $in: validStatuses }  // ← Only show submitted applications
        })
            .select('-piCVData -teamCVData')
            .sort({ submittedDate: -1 })
            .limit(100)
            .lean()
            .maxTimeMS(10000);
            
        console.log(`✅ Returning ${apps.length} submitted applications`);
        clearTimeout(timeoutId);
        return safeRespond(200, apps);
        
    } catch (error) {
        console.error('❌ Error in /admin/applications:', error);
        if (!isResponded && !res.headersSent) {
            return res.status(200).json([]);
        }
    }
});

// Get applications metadata (lightweight). Registered BEFORE /applications/:id so 'metadata' is not captured as an id.
router.get('/applications/metadata', async (req, res) => {
    try {
        const { userEmail } = req.query;
        const user = await User.findOne({ email: userEmail });
        const settings = await Settings.findOne({ key: 'super_admins' });
        const superAdmins = settings?.value || ['200520181@my.xu.edu.ph'];
        const isSuperAdmin = superAdmins.includes(userEmail);
        const isAdmin = user?.role === 'admin';
        if (!isAdmin && !isSuperAdmin) {
            return res.status(403).json({ error: 'Admin access required' });
        }
        const applications = await Application.find({})
            .select('id grantTitle proposalTitle status submittedDate userEmail piName piEmail dept school piCVName piCVStatus teamMembers teamCVs signatures chairEmail deanEmail fromChair deanName')
            .sort({ submittedDate: -1 });
        console.log(`✅ Admin metadata: returning ${applications.length} applications`);
        res.json(applications);
    } catch (error) {
        console.error('Error in /api/admin/applications/metadata:', error);
        res.status(500).json({ error: error.message });
    }
});

// Completeness report for all pending applications
router.get('/applications/completeness-report', isSuperAdmin, async (req, res) => {
    try {
        const Application = require('../../models/Application');
        const apps = await Application.find({
            status: { $in: ['Awaiting Signatures', 'Pending Eligibility Check', 'Pending Secondary Check', 'Pending Final Check'] }
        }).sort({ submittedDate: 1 }).lean();

        const report = [];
        for (const app of apps) {
            const issues = [];
            const requiredFields = ['grantTitle', 'proposalTitle', 'piName', 'piEmail', 'dept', 'school', 'duration', 'rationale', 'objectives', 'methodology', 'outputs'];
            for (const field of requiredFields) {
                const val = app[field];
                if (!val || (typeof val === 'string' && val.trim() === '')) {
                    issues.push(field);
                }
            }
            if (!app.piCVName) issues.push('piCV');
            if (!app.budgetItems || app.budgetItems.length === 0) issues.push('budgetItems');
            if (!app.signatures || !app.signatures.chair || !app.signatures.chair.signed) issues.push('chairSignature');
            if (!app.signatures || !app.signatures.dean || !app.signatures.dean.signed) issues.push('deanSignature');

            report.push({
                id: app.id,
                grantTitle: app.grantTitle,
                proposalTitle: app.proposalTitle,
                userEmail: app.userEmail,
                piName: app.piName,
                status: app.status,
                submittedDate: app.submittedDate,
                missingFields: issues,
                completenessScore: Math.max(0, Math.round((1 - issues.length / 15) * 100))
            });
        }

        report.sort((a, b) => a.completenessScore - b.completenessScore);
        res.json(report);
    } catch (error) {
        res.status(500).json({ error: error.message });
    }
});

// Get single application
router.get('/applications/:id', async (req, res) => {
    try {
        const app = await Application.findOne({ id: req.params.id });
        if (!app) return res.status(404).json({ error: 'Not found' });
        res.json(app);
    } catch (error) {
        res.status(500).json({ error: error.message });
    }
});

// Delete application
router.delete('/applications/:id', async (req, res) => {
    try {
        await Application.findOneAndDelete({ id: req.params.id });
        res.json({ success: true });
    } catch (error) {
        res.status(500).json({ error: error.message });
    }
});

// ============ CHECK STAGE MANAGEMENT ============

// Approve Check 1
router.post('/applications/:id/check1/approve', async (req, res) => {
    try {
        const { feedback, updatedBy } = req.body;
        const app = await Application.findOne({ id: req.params.id });
        if (!app) return res.status(404).json({ error: 'Not found' });
        
        app.status = 'Pending Secondary Check';
        app.check1Feedback = feedback;
        app.check1CompletedAt = new Date().toISOString();
        app.check1CompletedBy = updatedBy;
        await app.save();
        
        // Get checker settings
        const settings = await Settings.findOne({ key: 'checker_roles' });
        const checkerRoles = settings?.value || { check1: '', check2: '', check3: '' };
        
        // Notify Check 2
        if (checkerRoles.check2) {
            await Notification.create({
                userEmail: checkerRoles.check2,
                type: 'review_request',
                title: '📋 New Application for Review',
                message: `Application "${app.proposalTitle}" is ready for Secondary Review.`,
                appId: app.id,
                icon: '📋',
                color: '#3498db',
                tab: 'checks'
            });
        }
        
        // Notify faculty
        await Notification.create({
            userEmail: app.userEmail,
            type: 'check_completed',
            title: '✅ Check 1 Completed',
            message: `Your application "${app.proposalTitle}" has passed Eligibility Review.`,
            appId: app.id,
            icon: '✅',
            color: '#2ecc71'
        });
        
        res.json({ success: true, app });
    } catch (error) {
        res.status(500).json({ error: error.message });
    }
});

// Return Check 1
router.post('/applications/:id/check1/return', async (req, res) => {
    try {
        const { feedback, updatedBy } = req.body;
        const app = await Application.findOne({ id: req.params.id });
        if (!app) return res.status(404).json({ error: 'Not found' });
        
        app.status = 'Returned';
        app.returnedFeedback = feedback;
        app.returnedFromStage = 'check1';
        app.returnedAt = new Date().toISOString();
        app.returnedBy = updatedBy;
        await app.save();
        
        await Notification.create({
            userEmail: app.userEmail,
            type: 'application_returned',
            title: '↩️ Application Returned',
            message: `Your application requires revision: ${feedback.substring(0, 100)}...`,
            appId: app.id,
            icon: '↩️',
            color: '#e74c3c'
        });
        
        res.json({ success: true, app });
    } catch (error) {
        res.status(500).json({ error: error.message });
    }
});

// Approve Check 2
router.post('/applications/:id/check2/approve', async (req, res) => {
    try {
        const { feedback, updatedBy } = req.body;
        const app = await Application.findOne({ id: req.params.id });
        if (!app) return res.status(404).json({ error: 'Not found' });
        
        app.status = 'Pending Final Check';
        app.check2Feedback = feedback;
        app.check2CompletedAt = new Date().toISOString();
        app.check2CompletedBy = updatedBy;
        await app.save();
        
        const settings = await Settings.findOne({ key: 'checker_roles' });
        const checkerRoles = settings?.value || { check1: '', check2: '', check3: '' };
        
        if (checkerRoles.check3) {
            await Notification.create({
                userEmail: checkerRoles.check3,
                type: 'review_request',
                title: '📋 Final Review Required',
                message: `Application "${app.proposalTitle}" is ready for Final Review.`,
                appId: app.id,
                icon: '📋',
                color: '#9b59b6',
                tab: 'checks'
            });
        }
        
        await Notification.create({
            userEmail: app.userEmail,
            type: 'check_completed',
            title: '✅ Check 2 Completed',
            message: `Your application "${app.proposalTitle}" has passed Secondary Review.`,
            appId: app.id,
            icon: '✅',
            color: '#2ecc71'
        });
        
        res.json({ success: true, app });
    } catch (error) {
        res.status(500).json({ error: error.message });
    }
});

// Return Check 2
router.post('/applications/:id/check2/return', async (req, res) => {
    try {
        const { feedback, updatedBy } = req.body;
        const app = await Application.findOne({ id: req.params.id });
        if (!app) return res.status(404).json({ error: 'Not found' });
        
        app.status = 'Returned';
        app.returnedFeedback = feedback;
        app.returnedFromStage = 'check2';
        app.returnedAt = new Date().toISOString();
        app.returnedBy = updatedBy;
        await app.save();
        
        await Notification.create({
            userEmail: app.userEmail,
            type: 'application_returned',
            title: '↩️ Application Returned',
            message: `Your application requires revision: ${feedback.substring(0, 100)}...`,
            appId: app.id,
            icon: '↩️',
            color: '#e74c3c'
        });
        
        res.json({ success: true, app });
    } catch (error) {
        res.status(500).json({ error: error.message });
    }
});

// Approve Check 3
router.post('/applications/:id/check3/approve', async (req, res) => {
    try {
        const { feedback, updatedBy } = req.body;
        const app = await Application.findOne({ id: req.params.id });
        if (!app) return res.status(404).json({ error: 'Not found' });
        
        app.status = 'Approved';
        app.check3Feedback = feedback;
        app.check3CompletedAt = new Date().toISOString();
        app.check3CompletedBy = updatedBy;
        app.approvedAt = new Date().toISOString();
        await app.save();
        
        await Notification.create({
            userEmail: app.userEmail,
            type: 'application_approved',
            title: '🎉 Application Approved!',
            message: `Your application "${app.proposalTitle}" has been approved!`,
            appId: app.id,
            icon: '🎉',
            color: '#2ecc71'
        });
        
        res.json({ success: true, app });
    } catch (error) {
        res.status(500).json({ error: error.message });
    }
});

// Return Check 3
router.post('/applications/:id/check3/return', async (req, res) => {
    try {
        const { feedback, updatedBy } = req.body;
        const app = await Application.findOne({ id: req.params.id });
        if (!app) return res.status(404).json({ error: 'Not found' });
        
        app.status = 'Returned';
        app.returnedFeedback = feedback;
        app.returnedFromStage = 'check3';
        app.returnedAt = new Date().toISOString();
        app.returnedBy = updatedBy;
        await app.save();
        
        await Notification.create({
            userEmail: app.userEmail,
            type: 'application_returned',
            title: '↩️ Application Returned',
            message: `Your application requires revision: ${feedback.substring(0, 100)}...`,
            appId: app.id,
            icon: '↩️',
            color: '#e74c3c'
        });
        
        res.json({ success: true, app });
    } catch (error) {
        res.status(500).json({ error: error.message });
    }
});

// ============ CV REVIEW MANAGEMENT ============

// Update PI CV status
router.put('/applications/:id/cv/pi', async (req, res) => {
    try {
        const { status, updatedBy } = req.body;
        const app = await Application.findOne({ id: req.params.id });
        if (!app) return res.status(404).json({ error: 'Not found' });
        
        app.piCVStatus = status;
        await app.save();
        
        await Notification.create({
            userEmail: app.userEmail,
            type: 'cv_status',
            title: '📄 CV Status Updated',
            message: `Your Principal Investigator CV has been marked as ${status}.`,
            appId: app.id,
            icon: status === 'eligible' ? '✅' : (status === 'ineligible' ? '❌' : '⏳'),
            color: status === 'eligible' ? '#2ecc71' : (status === 'ineligible' ? '#e74c3c' : '#f39c12'),
            tab: 'cv'
        });
        
        res.json({ success: true, app });
    } catch (error) {
        res.status(500).json({ error: error.message });
    }
});

// Update Team CV status
router.put('/applications/:id/cv/team/:index', async (req, res) => {
    try {
        const { status, updatedBy } = req.body;
        const index = parseInt(req.params.index);
        const app = await Application.findOne({ id: req.params.id });
        if (!app) return res.status(404).json({ error: 'Not found' });
        
        if (!app.teamCVs) app.teamCVs = [];
        if (!app.teamCVs[index]) app.teamCVs[index] = {};
        app.teamCVs[index].status = status;
        await app.save();
        
        const memberName = app.teamMembers?.[index]?.name || `Team Member ${index + 1}`;
        
        await Notification.create({
            userEmail: app.userEmail,
            type: 'cv_status',
            title: '📄 CV Status Updated',
            message: `${memberName}'s CV has been marked as ${status}.`,
            appId: app.id,
            icon: status === 'eligible' ? '✅' : (status === 'ineligible' ? '❌' : '⏳'),
            color: status === 'eligible' ? '#2ecc71' : (status === 'ineligible' ? '#e74c3c' : '#f39c12'),
            tab: 'cv'
        });
        
        res.json({ success: true, app });
    } catch (error) {
        res.status(500).json({ error: error.message });
    }
});

// Save CV feedback
router.post('/applications/:id/cv/feedback', async (req, res) => {
    try {
        const { feedback, updatedBy } = req.body;
        const app = await Application.findOne({ id: req.params.id });
        if (!app) return res.status(404).json({ error: 'Not found' });
        
        app.uploadFeedback = feedback;
        await app.save();
        
        await Notification.create({
            userEmail: app.userEmail,
            type: 'feedback',
            title: '💬 New Feedback',
            message: `The research office has left feedback on your CV submissions.`,
            appId: app.id,
            icon: '💬',
            color: '#3498db',
            tab: 'cv'
        });
        
        res.json({ success: true, app });
    } catch (error) {
        res.status(500).json({ error: error.message });
    }
});

// ========== RESET CHECK STAGE ==========
router.post('/applications/:id/reset-stage', async (req, res) => {
    try {
        const { id } = req.params;
        const { status, check1CompletedAt, check1Feedback, check2CompletedAt, check2Feedback, check3CompletedAt, check3Feedback, assignedReviewers, updatedBy } = req.body;
        
        console.log(`🔄 Resetting stage for application: ${id} to status: ${status}`);
        
        // Find the application using the Application model (more consistent)
        let application = await Application.findOne({ id: id });
        
        if (!application) {
            return res.status(404).json({ error: 'Application not found' });
        }
        
        // Build update object
        const updateData = {
            status: status,
            updatedAt: new Date(),
            lastModifiedBy: updatedBy || 'admin'
        };
        
        // Add reset fields if provided
        if (check1CompletedAt !== undefined) updateData.check1CompletedAt = check1CompletedAt;
        if (check1Feedback !== undefined) updateData.check1Feedback = check1Feedback;
        if (check2CompletedAt !== undefined) updateData.check2CompletedAt = check2CompletedAt;
        if (check2Feedback !== undefined) updateData.check2Feedback = check2Feedback;
        if (check3CompletedAt !== undefined) updateData.check3CompletedAt = check3CompletedAt;
        if (check3Feedback !== undefined) updateData.check3Feedback = check3Feedback;
        if (assignedReviewers !== undefined) updateData.assignedReviewers = assignedReviewers;
        
        // Update using the model
        const updatedApp = await Application.findOneAndUpdate(
            { id: id },
            { $set: updateData },
            { new: true }
        );
        
        // Add notification for faculty
        await Notification.create({
            userEmail: application.userEmail,
            type: 'stage_reset',
            title: '🔄 Review Stage Reset',
            message: `Your application "${application.proposalTitle?.substring(0, 50)}" has been sent back for ${status === 'Pending Eligibility Check' ? 'Eligibility Review' : (status === 'Pending Secondary Check' ? 'Secondary Review' : 'Final Review')}.`,
            appId: id,
            icon: '🔄',
            color: '#f39c12',
            isRead: false,
            createdAt: new Date()
        });
        
        console.log(`✅ Stage reset for application ${id}`);
        res.json({ success: true, application: updatedApp });
        
    } catch (error) {
        console.error('Reset stage failed:', error);
        res.status(500).json({ error: error.message });
    }
});

// Dashboard stats endpoint
router.get('/stats', async (req, res) => {
    try {
        const Application = require('../../models/Application');
        
        const [total, pending, approved, returned] = await Promise.all([
            Application.countDocuments({}),
            Application.countDocuments({ status: 'Pending Eligibility Check' }),
            Application.countDocuments({ status: 'Approved' }),
            Application.countDocuments({ status: 'Returned' })
        ]);
        
        res.json({
            total,
            pending,
            approved,
            returned,
            check1: await Application.countDocuments({ status: 'Pending Eligibility Check' }),
            check2: await Application.countDocuments({ status: 'Pending Secondary Check' }),
            check3: await Application.countDocuments({ status: 'Pending Final Check' })
        });
    } catch (error) {
        console.error('Stats error:', error);
        // Return default stats instead of failing
        res.json({
            total: 0,
            pending: 0,
            approved: 0,
            returned: 0,
            check1: 0,
            check2: 0,
            check3: 0
        });
    }
});

// ============ COMPLETENESS PRE-SCREEN ============

// Check completeness of a single application
router.get('/applications/:id/completeness-check', isSuperAdmin, async (req, res) => {
    try {
        const Application = require('../../models/Application');
        const app = await Application.findOne({ id: req.params.id });
        if (!app) return res.status(404).json({ error: 'Application not found' });

        const issues = [];
        const checks = [];

        // Required fields
        const requiredFields = [
            { field: 'grantTitle', label: 'Grant / Award' },
            { field: 'proposalTitle', label: 'Proposal Title' },
            { field: 'piName', label: 'Principal Investigator Name' },
            { field: 'piEmail', label: 'PI Email' },
            { field: 'dept', label: 'Department' },
            { field: 'school', label: 'School / College' },
            { field: 'duration', label: 'Duration' },
            { field: 'rationale', label: 'Rationale' },
            { field: 'objectives', label: 'Objectives' },
            { field: 'methodology', label: 'Methodology' },
            { field: 'outputs', label: 'Expected Outputs' }
        ];

        for (const { field, label } of requiredFields) {
            const val = app[field];
            const missing = !val || (typeof val === 'string' && val.trim() === '');
            if (missing) {
                issues.push(`Missing ${label}`);
                checks.push({ field, label, status: 'missing' });
            } else {
                checks.push({ field, label, status: 'present' });
            }
        }

        // CV checks
        if (!app.piCVName) {
            issues.push('Missing PI CV');
            checks.push({ field: 'piCV', label: 'PI CV', status: 'missing' });
        } else {
            checks.push({ field: 'piCV', label: 'PI CV', status: app.piCVStatus || 'pending' });
        }

        if (app.teamMembers && app.teamMembers.length > 0) {
            const missingTeamCVs = app.teamCVs.filter((cv, idx) => !cv || !cv.name || (cv.status !== 'eligible' && cv.status !== 'ineligible'));
            if (missingTeamCVs.length > 0) {
                issues.push(`Missing ${missingTeamCVs.length} team member CV(s)`);
            }
        }

        // Budget check
        if (!app.budgetItems || app.budgetItems.length === 0) {
            issues.push('Missing budget items');
            checks.push({ field: 'budgetItems', label: 'Budget Items', status: 'missing' });
        } else {
            const totalBudget = app.budgetItems.reduce((sum, item) => sum + (item.unitCost || 0) * (item.qty || 0), 0);
            checks.push({ field: 'budgetItems', label: 'Budget Items', status: 'present', total: totalBudget });

            // Check against grant amount range (simple text check)
            const grant = await ResearchGrant.findOne({ grantCode: app.grantTitle });
            if (grant && grant.amountRange) {
                const rangeMatch = grant.amountRange.match(/([\d,]+)\s*-\s*([\d,]+)/);
                if (rangeMatch) {
                    const min = parseInt(rangeMatch[1].replace(/,/g, ''));
                    const max = parseInt(rangeMatch[2].replace(/,/g, ''));
                    if (totalBudget < min || totalBudget > max) {
                        issues.push(`Budget (Php ${totalBudget.toLocaleString()}) outside grant range (Php ${min.toLocaleString()} - Php ${max.toLocaleString()})`);
                    }
                }
            }
        }

        // Signature check
        const chairSigned = app.signatures && app.signatures.chair && app.signatures.chair.signed;
        const deanSigned = app.signatures && app.signatures.dean && app.signatures.dean.signed;
        if (!chairSigned) {
            issues.push('Missing Chair signature');
        }
        if (!deanSigned) {
            issues.push('Missing Dean signature');
        }

        const completenessScore = Math.max(0, Math.round((1 - issues.length / 15) * 100));

        res.json({
            appId: app.id,
            grantTitle: app.grantTitle,
            proposalTitle: app.proposalTitle,
            status: app.status,
            completenessScore,
            issues,
            checks,
            isComplete: issues.length === 0
        });
    } catch (error) {
        res.status(500).json({ error: error.message });
    }
});


module.exports = router;
