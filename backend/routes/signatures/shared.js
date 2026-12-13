// signatures/shared.js — token/link helpers + constants shared by signature sub-routers
const FRONTEND_BASE_URL = (process.env.FRONTEND_BASE_URL || 'https://kuro-portal.vercel.app').replace(/\/$/, '');
const SIGNATURE_EXPIRY_MS = 7 * 24 * 60 * 60 * 1000;

function makeToken(role) {
    return 'sig_' + Date.now() + '_' + Math.random().toString(36).substr(2, 8) + '_' + role;
}
function signatureLink(token, role, appId) {
    return `${FRONTEND_BASE_URL}/signature-confirm.html?token=${token}&role=${role}&id=${appId}`;
}

module.exports = { FRONTEND_BASE_URL, SIGNATURE_EXPIRY_MS, makeToken, signatureLink };
