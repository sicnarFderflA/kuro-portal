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
const isSuperAdmin = async (req, res, next) => {
    try {
        if (!req.user) {
            return res.status(401).json({ error: 'Authentication required' });
        }

        if (req.user.isSuperAdmin || req.user.role === 'admin') {
            return next();
        }

        const settings = await Settings.findOne({ key: 'super_admins' });
        const superAdmins = settings?.value || ['200520181@my.xu.edu.ph'];

        if (!superAdmins.includes(req.user.email)) {
            return res.status(403).json({ error: 'Access denied. Super admin only.' });
        }
        next();
    } catch (error) {
        console.error('Super admin check error:', error);
        res.status(500).json({ error: error.message });
    }
};


module.exports = { checkDbConnection, isSuperAdmin };
