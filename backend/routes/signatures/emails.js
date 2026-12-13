// signatures/emails.js — send + resend signature emails
const express = require('express');
const router = express.Router();
const Application = require('../../models/Application');
const SignatureRequest = require('../../models/SignatureRequest');
const { sendTemplate, EMAILJS_CHAIR_TEMPLATE, EMAILJS_DEAN_TEMPLATE } = require('../../utils/mailer');
const { SIGNATURE_EXPIRY_MS, makeToken, signatureLink } = require('./shared');
const authMiddleware = require('../../middleware/auth');

function canManageSignatures(user, app) {
    return !!user && !!app && (user.isSuperAdmin || user.role === 'admin' || app.userEmail === user.email);
}

// POST /api/applications/:appId/send-signature-emails
router.post('/applications/:appId/send-signature-emails', authMiddleware, async (req, res) => {
    try {
        const { appId } = req.params;
        const { chairLink, deanLink, expiryDays } = req.body;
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
        const proposalTitle = application.proposalTitle || 'N/A';
        const piName = application.piName || 'N/A';
        const department = application.dept || application.endorseDept || 'N/A';
        const grantTitle = application.grantTitle || 'N/A';
        const duration = application.duration || 'N/A';
        console.log(`📧 Sending signature emails for: ${appId}`);

        const chairResult = chairEmail
            ? await sendTemplate(EMAILJS_CHAIR_TEMPLATE, {
                to_email: chairEmail, to_name: chairName, chair_name: chairName,
                pi_name: piName, department, proposal_title: proposalTitle,
                grant_title: grantTitle, duration,
                signature_link: chairLink, expiry_days: expiryDays || 7
            })
            : { success: false, error: null };
        const deanResult = deanEmail
            ? await sendTemplate(EMAILJS_DEAN_TEMPLATE, {
                to_email: deanEmail, to_name: deanName, dean_name: deanName,
                pi_name: piName, department, proposal_title: proposalTitle,
                grant_title: grantTitle, duration,
                signature_link: deanLink, expiry_days: expiryDays || 7
            })
            : { success: false, error: null };

        const chairSuccess = chairResult.success;
        const deanSuccess = deanResult.success;
        if (chairSuccess) console.log('✅ Chair email sent successfully');
        if (deanSuccess) console.log('✅ Dean email sent successfully');

        await Application.findOneAndUpdate(
            { id: appId },
            { $set: { 'signatureRequests.emailsSent': chairSuccess || deanSuccess } }
        );
        res.json({
            success: chairSuccess || deanSuccess,
            chairSent: chairSuccess,
            deanSent: deanSuccess,
            chairError: chairResult.error,
            deanError: deanResult.error,
            message: chairSuccess && deanSuccess ? 'Both emails sent' : 'Some emails failed'
        });
    } catch (error) {
        console.error('Error in send-signature-emails:', error);
        res.status(500).json({ error: error.message });
    }
});


// POST /api/applications/:appId/resend-signatures
router.post('/applications/:appId/resend-signatures', authMiddleware, async (req, res) => {
    try {
        const { appId } = req.params;
        const { resendChair, resendDean, chairEmail, chairName, deanEmail, deanName, proposalTitle, piName, department, grantTitle, duration } = req.body;
        const application = await Application.findOne({ id: appId });
        if (!application) {
            return res.status(404).json({ error: 'Application not found' });
        }
        if (!canManageSignatures(req.user, application)) {
            return res.status(403).json({ error: 'Access denied' });
        }
        const chairSigned = application.signatures?.chair?.signed || false;
        const deanSigned = application.signatures?.dean?.signed || false;
        const shouldResendChair = resendChair && !chairSigned;
        const shouldResendDean = resendDean && !deanSigned;
        if (!shouldResendChair && !shouldResendDean) {
            return res.status(400).json({
                error: 'No signatures to resend',
                message: 'Both signatures are already complete or no resend requested.'
            });
        }
        const finalChairEmail = chairEmail || application.chairEmail;
        const finalChairName = chairName || application.fromChair;
        const finalDeanEmail = deanEmail || application.deanEmail;
        const finalDeanName = deanName || application.deanName;

        const updateFields = {};
        let chairToken = null, deanToken = null, chairLink = null, deanLink = null;
        if (shouldResendChair) {
            chairToken = makeToken('chair');
            chairLink = signatureLink(chairToken, 'chair', appId);
            updateFields['signatureRequests.chairToken'] = chairToken;
        }
        if (shouldResendDean) {
            deanToken = makeToken('dean');
            deanLink = signatureLink(deanToken, 'dean', appId);
            updateFields['signatureRequests.deanToken'] = deanToken;
        }
        updateFields['signatureRequests.sentAt'] = new Date().toISOString();
        updateFields['signatureRequests.emailsSent'] = false;
        updateFields['signatureRequests.resendCount'] = (application.signatureRequests?.resendCount || 0) + 1;

        const existingSigRequest = await SignatureRequest.findOne({ appId: appId });
        if (existingSigRequest) {
            const sigUpdate = {};
            if (shouldResendChair) {
                sigUpdate.chairToken = chairToken;
                sigUpdate.chairCompleted = false;
                sigUpdate.chairSignedAt = null;
                sigUpdate.chairSignerName = null;
                sigUpdate.chairSignerEmail = null;
            }
            if (shouldResendDean) {
                sigUpdate.deanToken = deanToken;
                sigUpdate.deanCompleted = false;
                sigUpdate.deanSignedAt = null;
                sigUpdate.deanSignerName = null;
                sigUpdate.deanSignerEmail = null;
            }
            sigUpdate.expiresAt = new Date(Date.now() + SIGNATURE_EXPIRY_MS);
            await SignatureRequest.updateOne({ appId: appId }, { $set: sigUpdate });
        } else {
            await new SignatureRequest({
                appId: appId,
                chairToken: chairToken,
                deanToken: deanToken,
                chairEmail: finalChairEmail,
                chairName: finalChairName,
                deanEmail: finalDeanEmail,
                deanName: finalDeanName,
                chairCompleted: false,
                deanCompleted: false,
                createdAt: new Date(),
                expiresAt: new Date(Date.now() + SIGNATURE_EXPIRY_MS)
            }).save();
        }

        await Application.updateOne({ id: appId }, { $set: updateFields });

        let chairSent = false, deanSent = false;
        if (shouldResendChair && finalChairEmail) {
            const r = await sendTemplate(EMAILJS_CHAIR_TEMPLATE, {
                to_email: finalChairEmail, to_name: finalChairName, chair_name: finalChairName,
                pi_name: piName || application.piName,
                department: department || application.dept || application.endorseDept,
                proposal_title: proposalTitle || application.proposalTitle,
                grant_title: grantTitle || application.grantTitle,
                duration: duration || application.duration,
                signature_link: chairLink, expiry_days: 7
            });
            chairSent = r.success;
            if (chairSent) console.log('✅ Chair email resent successfully');
        }
        if (shouldResendDean && finalDeanEmail) {
            const r = await sendTemplate(EMAILJS_DEAN_TEMPLATE, {
                to_email: finalDeanEmail, to_name: finalDeanName, dean_name: deanName,
                pi_name: piName || application.piName,
                department: department || application.dept || application.endorseDept,
                proposal_title: proposalTitle || application.proposalTitle,
                grant_title: grantTitle || application.grantTitle,
                duration: duration || application.duration,
                signature_link: deanLink, expiry_days: 7
            });
            deanSent = r.success;
            if (deanSent) console.log('✅ Dean email resent successfully');
        }

        res.json({
            success: chairSent || deanSent,
            chairSent: chairSent,
            deanSent: deanSent,
            chairLink: chairLink,
            deanLink: deanLink,
            message: `${chairSent ? 'Chair email sent. ' : ''}${deanSent ? 'Dean email sent.' : ''}`
        });
    } catch (error) {
        console.error('Error resending signatures:', error);
        res.status(500).json({ error: error.message });
    }
});


module.exports = router;
