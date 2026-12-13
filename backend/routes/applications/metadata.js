// applications/metadata.js — admin/faculty metadata + faculty application list
const express = require('express');
const router = express.Router();
const Application = require('../../models/Application');
const User = require('../../models/User');

router.get('/admin/applications/metadata', async (req, res) => {
    try {
        const { userEmail } = req.query;
        
        console.log(`📊 Fetching admin applications metadata for: ${userEmail}`);
        
        // Verify admin status
        const user = await User.findOne({ email: userEmail });
        const isAdmin = user?.role === 'admin';
        const isSuperAdmin = userEmail === '200520181@my.xu.edu.ph';
        
        if (!isAdmin && !isSuperAdmin) {
            return res.status(403).json({ error: 'Admin access required' });
        }
        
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
        
        console.log(`✅ Returning ${metadata.length} applications (metadata only)`);
        res.json(metadata);
        
    } catch (error) {
        console.error('Error in GET /admin/applications/metadata:', error);
        res.status(500).json({ error: error.message });
    }
});

// GET /api/faculty/applications/metadata - Lightweight metadata for faculty dashboard

router.get('/faculty/applications/metadata', async (req, res) => {
    try {
        const { userEmail } = req.query;
        
        console.log(`📊 Fetching faculty applications metadata for: ${userEmail}`);
        
        if (!userEmail) {
            return res.status(400).json({ error: 'userEmail required' });
        }
        
        // Get only this faculty's applications
        const applications = await Application.find({ userEmail: userEmail }).sort({ submittedDate: -1 });
        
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
        
        console.log(`✅ Returning ${metadata.length} applications for faculty`);
        res.json(metadata);
        
    } catch (error) {
        console.error('Error in GET /faculty/applications/metadata:', error);
        res.status(500).json({ error: error.message });
    }
});

// GET /api/faculty/applications - Simple email-based auth for faculty

router.get('/faculty/applications', async (req, res) => {
    try {
        const { userEmail } = req.query;
        
        if (!userEmail) {
            return res.status(400).json({ error: 'userEmail required' });
        }
        
        const applications = await Application.find({ userEmail: userEmail })
            .select('id grantTitle proposalTitle status submittedDate piName piEmail signatures signatureRequests piCVName piCVStatus teamCVs teamMembers returnedFeedback uploadFeedback userEmail fromChair chairEmail deanName deanEmail')
            .sort({ submittedDate: -1 });
        
        res.json(applications);
    } catch (error) {
        res.status(500).json({ error: error.message });
    }
});

// Get all applications (filtered by role)

module.exports = router;
