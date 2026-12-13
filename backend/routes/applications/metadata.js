// applications/metadata.js — admin/faculty metadata + faculty application list
// Identity always comes from the verified token (req.user), never userEmail params.
const express = require('express');
const router = express.Router();
const Application = require('../../models/Application');
const authMiddleware = require('../../middleware/auth');
const { requireAdmin } = authMiddleware;

router.get('/admin/applications/metadata', authMiddleware, requireAdmin, async (req, res) => {
    try {
        // Get all applications
        const applications = await Application.find({}).sort({ submittedDate: -1 });

        // Return ONLY metadata (exclude heavy fields)
        const metadata = applications.map(app => ({
            id: app.id,
            grantTitle: app.grantTitle,
            proposalTitle: app.proposalTitle,
            userEmail: app.userEmail,
            piName: app.piName,
            submittedDate: app.submittedDate,
            status: app.status,
            returnedFeedback: app.returnedFeedback,

            // CV summary (counts only, no actual data)
            piCVStatus: app.piCVStatus,
            piCVName: app.piCVName ? true : false,  // Just boolean if exists
            teamCVsCount: app.teamCVs?.length || 0,
            teamCVsUploaded: app.teamCVs?.filter(cv => cv && cv.name).length || 0,

            // Signature summary
            signatures: {
                chair: app.signatures?.chair?.signed || false,
                dean: app.signatures?.dean?.signed || false
            },

            // Dates
            createdAt: app.createdAt,
            updatedAt: app.updatedAt,
            check1CompletedAt: app.check1CompletedAt,
            check2CompletedAt: app.check2CompletedAt,
            check3CompletedAt: app.check3CompletedAt
        }));

        res.json(metadata);

    } catch (error) {
        console.error('Error in GET /admin/applications/metadata:', error);
        res.status(500).json({ error: error.message });
    }
});

// GET /api/faculty/applications/metadata - Lightweight metadata for faculty dashboard
router.get('/faculty/applications/metadata', authMiddleware, async (req, res) => {
    try {
        // Get only this faculty's applications
        const applications = await Application.find({ userEmail: req.user.email }).sort({ submittedDate: -1 });

        // Return ONLY metadata
        const metadata = applications.map(app => ({
            id: app.id,
            grantTitle: app.grantTitle,
            proposalTitle: app.proposalTitle,
            piName: app.piName,
            submittedDate: app.submittedDate,
            status: app.status,
            returnedFeedback: app.returnedFeedback,

            // CV summary
            piCVStatus: app.piCVStatus,
            piCVName: app.piCVName ? true : false,
            teamCVsCount: app.teamCVs?.length || 0,
            teamCVsUploaded: app.teamCVs?.filter(cv => cv && cv.name).length || 0,

            // Signature summary
            signatures: {
                chair: app.signatures?.chair?.signed || false,
                dean: app.signatures?.dean?.signed || false
            },

            signatureRequests: {
                sentAt: app.signatureRequests?.sentAt
            }
        }));

        res.json(metadata);

    } catch (error) {
        console.error('Error in GET /faculty/applications/metadata:', error);
        res.status(500).json({ error: error.message });
    }
});

// GET /api/faculty/applications - The signed-in user's own applications
router.get('/faculty/applications', authMiddleware, async (req, res) => {
    try {
        const applications = await Application.find({ userEmail: req.user.email })
            .select('id grantTitle proposalTitle status submittedDate piName piEmail signatures signatureRequests piCVName piCVStatus teamCVs teamMembers returnedFeedback uploadFeedback userEmail fromChair chairEmail deanName deanEmail')
            .sort({ submittedDate: -1 });

        res.json(applications);
    } catch (error) {
        res.status(500).json({ error: error.message });
    }
});

module.exports = router;
