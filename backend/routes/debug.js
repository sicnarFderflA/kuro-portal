// routes/debug.js — diagnostics (connection info + EmailJS test). Mounted at /api/debug.
const express = require('express');
const mongoose = require('mongoose');
const { sendTemplate, EMAILJS_SERVICE_ID, EMAILJS_CHAIR_TEMPLATE, EMAILJS_DEAN_TEMPLATE, EMAILJS_PUBLIC_KEY, EMAILJS_PRIVATE_KEY } = require('../utils/mailer');
const authMiddleware = require('../middleware/auth');
const router = express.Router();

// Diagnostics only — admins only.
router.use(authMiddleware, authMiddleware.requireAdmin);

router.get('/connection-info', (req, res) => {
    const state = mongoose.connection.readyState;
    const stateText = {
        0: 'disconnected',
        1: 'connected',
        2: 'connecting',
        3: 'disconnecting'
    };
    res.json({
        connectionState: stateText[state] || 'unknown',
        connectionStateCode: state,
        host: mongoose.connection.host,
        databaseName: mongoose.connection.name,
        modelsLoaded: mongoose.modelNames()
    });
});

router.get('/emailjs-detailed', async (req, res) => {
    try {
        const results = {
            config: {
                serviceId: EMAILJS_SERVICE_ID || 'missing',
                chairTemplate: EMAILJS_CHAIR_TEMPLATE || 'missing',
                deanTemplate: EMAILJS_DEAN_TEMPLATE || 'missing',
                publicKey: EMAILJS_PUBLIC_KEY ? 'present' : 'missing',
                privateKey: EMAILJS_PRIVATE_KEY ? 'present' : 'missing',
            },
            testResults: {}
        };
        const chairParams = {
            to_email: "200520181@my.xu.edu.ph",
            to_name: "Test User",
            chair_name: "Test Chair",
            signature_link: "https://test.com",
            expiry_days: 7
        };
        const deanParams = {
            to_email: "200520181@my.xu.edu.ph",
            to_name: "Test User",
            dean_name: "Test Dean",
            signature_link: "https://test.com",
            expiry_days: 7
        };
        const chairResult = await sendTemplate(EMAILJS_CHAIR_TEMPLATE, chairParams);
        results.testResults.chair = chairResult.success
            ? { success: true, status: 200 }
            : { success: false, error: chairResult.error };
        const deanResult = await sendTemplate(EMAILJS_DEAN_TEMPLATE, deanParams);
        results.testResults.dean = deanResult.success
            ? { success: true, status: 200 }
            : { success: false, error: deanResult.error };
        res.json(results);
    } catch (error) {
        res.status(500).json({ error: error.message });
    }
});

module.exports = router;
