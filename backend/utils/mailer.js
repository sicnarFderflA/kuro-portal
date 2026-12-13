// utils/mailer.js — EmailJS configuration + signature email sender.
// Credentials come from environment variables (see backend/.env.example).
require('dotenv').config({ path: require('path').join(__dirname, '..', '.env') });
const emailjs = require('@emailjs/nodejs');

const EMAILJS_SERVICE_ID = process.env.EMAILJS_SERVICE_ID;
const EMAILJS_CHAIR_TEMPLATE = process.env.EMAILJS_CHAIR_TEMPLATE;
const EMAILJS_DEAN_TEMPLATE = process.env.EMAILJS_DEAN_TEMPLATE;
const EMAILJS_PUBLIC_KEY = process.env.EMAILJS_PUBLIC_KEY;
const EMAILJS_PRIVATE_KEY = process.env.EMAILJS_PRIVATE_KEY;

function isConfigured() {
    return Boolean(EMAILJS_SERVICE_ID && EMAILJS_PUBLIC_KEY && EMAILJS_PRIVATE_KEY);
}

function initEmailJs() {
    if (!isConfigured()) {
        console.warn('EmailJS is not configured (missing environment variables); email sending is disabled.');
        return;
    }
    emailjs.init({
        publicKey: EMAILJS_PUBLIC_KEY,
        privateKey: EMAILJS_PRIVATE_KEY
    });
    console.log('EmailJS initialized');
}

// Send one templated email; never throws — returns { success, error }
async function sendTemplate(templateId, params) {
    if (!isConfigured() || !templateId) {
        return { success: false, error: 'EmailJS is not configured' };
    }
    try {
        await emailjs.send(EMAILJS_SERVICE_ID, templateId, params, {
            publicKey: EMAILJS_PUBLIC_KEY,
            privateKey: EMAILJS_PRIVATE_KEY
        });
        return { success: true, error: null };
    } catch (error) {
        console.error('EmailJS send failed:', error.message);
        return { success: false, error: error.message };
    }
}

module.exports = {
    initEmailJs,
    sendTemplate,
    EMAILJS_SERVICE_ID,
    EMAILJS_CHAIR_TEMPLATE,
    EMAILJS_DEAN_TEMPLATE,
    EMAILJS_PUBLIC_KEY,
    EMAILJS_PRIVATE_KEY
};
