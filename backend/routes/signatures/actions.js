// signatures/actions.js — generate links, status sync, complete, token lookup
const express = require('express');
const router = express.Router();
const { OAuth2Client } = require('google-auth-library');
const Application = require('../../models/Application');
const SignatureRequest = require('../../models/SignatureRequest');
const Notification = require('../../models/Notification');
const { SIGNATURE_EXPIRY_MS, makeToken, signatureLink } = require('./shared');
const authMiddleware = require('../../middleware/auth');
const { optionalAuth } = authMiddleware;

const GOOGLE_CLIENT_ID = '1074730624717-8u9auss3uqp5grgs7e4padhothotmfrf.apps.googleusercontent.com';
const googleClient = new OAuth2Client(GOOGLE_CLIENT_ID);

function isAdmin(user) {
    return !!user && (user.isSuperAdmin || user.role === 'admin');
}

function canManageSignatures(user, app) {
    return !!user && !!app && (isAdmin(user) || app.userEmail === user.email);
}

// POST /api/applications/:appId/generate-signatures
router.post('/applications/:appId/generate-signatures', authMiddleware, async (req, res) => {
    try {
        const { appId } = req.params;
        const application = await Application.findOne({ id: appId });
        if (!application) {
            return res.status(404).json({ error: 'Application not found' });
        }
        if (!canManageSignatures(req.user, application)) {
            return res.status(403).json({ error: 'Access denied' });
        }
        const chairEmail = application.chairEmail;
        const chairName = application.fromChair;
        const deanEmail = application.deanEmail;
        const deanName = application.deanName;
        if (!chairEmail || !deanEmail) {
            console.error('❌ Missing email addresses in database:', { chairEmail, deanEmail });
            return res.status(400).json({
                error: 'Missing email addresses',
                message: 'Chair and Dean email addresses are missing in the application. Please update them in Form 2 first.'
            });
        }
        const chairToken = makeToken('chair');
        const deanToken = makeToken('dean');
        const signatureRequest = new SignatureRequest({
            appId: appId,
            chairToken: chairToken,
            deanToken: deanToken,
            chairEmail: chairEmail,
            chairName: chairName,
            deanEmail: deanEmail,
            deanName: deanName,
            chairCompleted: false,
            deanCompleted: false,
            createdAt: new Date(),
            expiresAt: new Date(Date.now() + SIGNATURE_EXPIRY_MS)
        });
        await SignatureRequest.findOneAndUpdate(
            { appId: appId },
            signatureRequest,
            { upsert: true }
        );
        await Application.findOneAndUpdate(
            { id: appId },
            { $set: { signatureRequests: {
                chairToken: chairToken,
                deanToken: deanToken,
                sentAt: new Date().toISOString(),
                emailsSent: false,
                resendCount: 0
            } } }
        );
        console.log(`✅ Generated signature links for app: ${appId}`);
        res.json({
            success: true,
            chairLink: signatureLink(chairToken, 'chair', appId),
            deanLink: signatureLink(deanToken, 'dean', appId),
            chairToken: chairToken,
            deanToken: deanToken
        });
    } catch (error) {
        console.error('Error generating signature links:', error);
        res.status(500).json({ error: error.message });
    }
});


// GET /api/applications/:appId/signature-status
// Authorized for signed-in users, or anyone holding the signature-link token.
router.get('/applications/:appId/signature-status', optionalAuth, async (req, res) => {
    try {
        const { appId } = req.params;
        const signatureRequest = await SignatureRequest.findOne({ appId: appId });
        if (!req.user) {
            const t = req.query.token;
            const validToken = t && signatureRequest && (t === signatureRequest.chairToken || t === signatureRequest.deanToken);
            if (!validToken) {
                return res.status(401).json({ error: 'Authentication required' });
            }
        }
        const application = await Application.findOne({ id: appId });
        if (signatureRequest?.chairCompleted && signatureRequest?.deanCompleted) {
            if (application?.status === 'Awaiting Signatures') {
                await Application.updateOne(
                    { id: appId },
                    { $set: { status: 'Pending Eligibility Check' } }
                );
                console.log('✅ Status synchronized');
            }
        }
        res.json({
            chairCompleted: signatureRequest?.chairCompleted || false,
            deanCompleted: signatureRequest?.deanCompleted || false,
            chairSignedAt: signatureRequest?.chairSignedAt,
            deanSignedAt: signatureRequest?.deanSignedAt
        });
    } catch (error) {
        console.error('Error checking signature status:', error);
        res.status(500).json({ error: error.message });
    }
});


// PUT /api/signatures/:token/complete
router.put('/signatures/:token/complete', async (req, res) => {
    try {
        const { token } = req.params;
        const { name, email } = req.body;
        console.log('🔐 Completing signature for token:', token);
        const signatureRequest = await SignatureRequest.findOne({
            $or: [{ chairToken: token }, { deanToken: token }]
        });
        if (!signatureRequest) {
            return res.status(404).json({ error: 'Signature request not found' });
        }
        if (signatureRequest.expiresAt && new Date() > new Date(signatureRequest.expiresAt)) {
            return res.status(410).json({ error: 'Link Expired' });
        }
        const isChair = token === signatureRequest.chairToken;
        const isDean = token === signatureRequest.deanToken;
        const alreadySigned = isChair ? signatureRequest.chairCompleted : signatureRequest.deanCompleted;
        if (alreadySigned) {
            return res.status(400).json({ error: 'Already signed' });
        }

        // The link token alone is not enough: the signer must prove, via a
        // verified Google credential, that they are the intended signer.
        // (Skipped only on the local dev server.)
        let signerName = name;
        let signerEmail = email;
        if (process.env.KURO_DEV !== 'true') {
            const { credential } = req.body;
            if (!credential) {
                return res.status(401).json({ error: 'Google sign-in required to sign.' });
            }
            try {
                const ticket = await googleClient.verifyIdToken({ idToken: credential, audience: GOOGLE_CLIENT_ID });
                const payload = ticket.getPayload();
                const expectedEmail = isChair ? signatureRequest.chairEmail : signatureRequest.deanEmail;
                if (!payload.email || payload.email.toLowerCase() !== String(expectedEmail || '').toLowerCase()) {
                    return res.status(403).json({ error: 'This signature link was sent to a different email address.' });
                }
                signerName = payload.name || signerName;
                signerEmail = payload.email;
            } catch (error) {
                return res.status(401).json({ error: 'Could not verify your Google sign-in.' });
            }
        }

        let updateField = {};
        let roleName = '';
        if (isChair) {
            updateField = { chairCompleted: true, chairSignedAt: new Date(), chairSignerName: signerName, chairSignerEmail: signerEmail };
            roleName = 'Department Chair';
        } else {
            updateField = { deanCompleted: true, deanSignedAt: new Date(), deanSignerName: signerName, deanSignerEmail: signerEmail };
            roleName = 'Dean';
        }
        await SignatureRequest.updateOne({ _id: signatureRequest._id }, { $set: updateField });

        const application = await Application.findOne({ id: signatureRequest.appId });
        if (application) {
            const existingSignatures = application.signatures || {};
            const updatedSignatures = { ...existingSignatures };
            if (isChair) {
                updatedSignatures.chair = { signed: true, signedDate: new Date(), signerEmail: signerEmail, signerName: signerName };
            } else {
                updatedSignatures.dean = { signed: true, signedDate: new Date(), signerEmail: signerEmail, signerName: signerName };
            }
            const updateData = { signatures: updatedSignatures };
            const updatedRequest = await SignatureRequest.findById(signatureRequest._id);
            if (updatedRequest.chairCompleted && updatedRequest.deanCompleted) {
                updateData.status = 'Pending Eligibility Check';
            } else {
                updateData.status = 'Awaiting Signatures';
            }
            await Application.updateOne({ id: signatureRequest.appId }, { $set: updateData });
        }

        const updatedRequest = await SignatureRequest.findById(signatureRequest._id);
        await Notification.create({
            userEmail: application.userEmail,
            type: 'signature_completed',
            title: '✅ Signature Received',
            message: `${roleName} has signed the endorsement letter for "${application.proposalTitle?.substring(0, 50)}".`,
            appId: signatureRequest.appId,
            icon: '✅',
            color: '#2ecc71',
            isRead: false,
            createdAt: new Date()
        });
        res.json({
            success: true,
            message: `${roleName} signature completed successfully`,
            bothSigned: updatedRequest.chairCompleted && updatedRequest.deanCompleted
        });
    } catch (error) {
        console.error('Error completing signature:', error);
        res.status(500).json({ error: error.message });
    }
});


// GET /api/signatures/:token
router.get('/signatures/:token', async (req, res) => {
    try {
        const { token } = req.params;
        const signatureRequest = await SignatureRequest.findOne({
            $or: [{ chairToken: token }, { deanToken: token }]
        });
        if (!signatureRequest) {
            return res.status(404).json({ error: 'Signature request not found' });
        }
        if (signatureRequest.expiresAt && new Date() > new Date(signatureRequest.expiresAt)) {
            return res.status(410).json({
                error: 'Link Expired',
                message: 'This signature link has expired (7 days). Please request a new link from the faculty member.'
            });
        }
        const isChair = token === signatureRequest.chairToken;
        const alreadySigned = isChair ? signatureRequest.chairCompleted : signatureRequest.deanCompleted;
        if (alreadySigned) {
            return res.status(400).json({ error: 'Already Signed', message: 'This document has already been signed.' });
        }
        const application = await Application.findOne({ id: signatureRequest.appId });
        res.json({
            appId: signatureRequest.appId,
            role: isChair ? 'chair' : 'dean',
            signerEmail: isChair ? signatureRequest.chairEmail : signatureRequest.deanEmail,
            signerName: isChair ? signatureRequest.chairName : signatureRequest.deanName,
            expiresAt: signatureRequest.expiresAt,
            application: {
                proposalTitle: application?.proposalTitle,
                piName: application?.piName,
                grantTitle: application?.grantTitle
            }
        });
    } catch (error) {
        console.error('Error getting signature details:', error);
        res.status(500).json({ error: error.message });
    }
});


module.exports = router;
