// admin/middleware.js — shared admin route middleware
const mongoose = require('mongoose');
const Settings = require('../../models/Settings');

// Add a helper function to check database connection
const checkDbConnection = (req, res, next) => {
    if (mongoose.connection.readyState !== 1) {
        return res.status(503).json({ error: 'Database not connected' });
    }
    next();
};

// ============ MIDDLEWARE ============
// Single privileged tier: KURO Admin. The legacy super-admins and
// admin-emails lists are merged — membership in either, an existing DB
// admin role, or the legacy isSuperAdmin flag all qualify. (The export
// name is kept for compatibility with existing routes.)
const isSuperAdmin = async (req, res, next) => {
    try {
        if (!req.user) {
            return res.status(401).json({ error: 'Authentication required' });
        }

        if (req.user.isSuperAdmin || req.user.role === 'admin') {
            return next();
        }

        const [superSetting, adminSetting] = await Promise.all([
            Settings.findOne({ key: 'super_admins' }),
            Settings.findOne({ key: 'admin_emails' })
        ]);
        const kuroAdmins = [
            ...(superSetting?.value || []),
            ...(adminSetting?.value || [])
        ];

        if (!kuroAdmins.includes(req.user.email)) {
            return res.status(403).json({ error: 'Access denied. KURO Admin only.' });
        }
        next();
    } catch (error) {
        console.error('KURO admin check error:', error);
        res.status(500).json({ error: error.message });
    }
};

const isKuroAdmin = isSuperAdmin;

module.exports = { checkDbConnection, isSuperAdmin, isKuroAdmin };
