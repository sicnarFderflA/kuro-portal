const jwt = require('jsonwebtoken');
const User = require('../models/User');
const Settings = require('../models/Settings');

const DEV_ORIGIN = /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/i;

function isDevRequest(req) {
    return process.env.KURO_DEV === 'true' && DEV_ORIGIN.test(req.headers.origin || '');
}

async function findOrCreateDevUser(req) {
    const email = req.query.userEmail || (req.body && req.body.userEmail);
    if (!email) return null;

    let user = await User.findOne({ email });
    if (!user) {
        user = await User.create({
            email,
            name: email.split('@')[0],
            role: email.endsWith('@xu.edu.ph') ? 'faculty' : 'student',
            isSuperAdmin: email === '200520181@my.xu.edu.ph',
            checkerRole: null
        });
    }
    return user;
}

async function userFromToken(req) {
    const token = req.header('Authorization')?.replace('Bearer ', '');
    if (!token) return null;
    const decoded = jwt.verify(token, process.env.JWT_SECRET);
    return User.findOne({ email: decoded.email });
}

const authMiddleware = async (req, res, next) => {
    const token = req.header('Authorization')?.replace('Bearer ', '');

    // Local-only convenience login. KURO_DEV is never set on Render.
    if (!token && isDevRequest(req)) {
        try {
            const user = await findOrCreateDevUser(req);
            if (user) {
                req.user = user;
                return next();
            }
        } catch (error) {
            console.error('Dev auth error:', error.message);
        }
    }

    if (!token) {
        return res.status(401).json({ error: 'No token provided' });
    }

    try {
        const user = await userFromToken(req);
        if (!user) {
            return res.status(401).json({ error: 'User not found' });
        }
        req.user = user;
        next();
    } catch (error) {
        res.status(401).json({ error: 'Invalid token' });
    }
};

// Like authMiddleware, but never rejects: sets req.user when a valid token
// (or the local dev bypass) is present and continues either way. Used by
// routes that also accept a signature-link token.
const optionalAuth = async (req, res, next) => {
    try {
        const user = await userFromToken(req);
        if (user) {
            req.user = user;
            return next();
        }
    } catch (error) {
        // Invalid/expired token: fall through unauthenticated.
    }

    if (isDevRequest(req)) {
        try {
            const user = await findOrCreateDevUser(req);
            if (user) req.user = user;
        } catch (error) {
            console.error('Dev auth error:', error.message);
        }
    }
    next();
};

function requireAdmin(req, res, next) {
    if (!req.user) {
        return res.status(401).json({ error: 'No token provided' });
    }
    if (req.user.isSuperAdmin || req.user.role === 'admin') {
        return next();
    }
    return res.status(403).json({ error: 'Admin access required' });
}

function requireStaff(req, res, next) {
    if (!req.user) {
        return res.status(401).json({ error: 'No token provided' });
    }
    const staffRoles = ['admin', 'faculty', 'check1', 'check2', 'check3'];
    const checkerRoles = ['check1', 'check2', 'check3'];
    if (req.user.isSuperAdmin || staffRoles.includes(req.user.role) || checkerRoles.includes(req.user.checkerRole)) {
        return next();
    }
    return res.status(403).json({ error: 'Staff access required' });
}

// Step-up guard for sensitive admin actions. When a KURO Admin PIN is set,
// the request must carry a short-lived step-up token (issued after PIN
// verification) in the X-StepUp-Token header. Before any PIN is set
// (bootstrap), requests pass through.
const requireStepUp = async (req, res, next) => {
    try {
        const pinDoc = await Settings.findOne({ key: 'admin_pin' });
        if (!pinDoc || !pinDoc.value || !pinDoc.value.hash) {
            return next();
        }
        const token = req.header('X-StepUp-Token');
        if (!token) {
            return res.status(403).json({ error: 'Step-up verification required', stepUpRequired: true });
        }
        const decoded = jwt.verify(token, process.env.JWT_SECRET);
        if (decoded.scope !== 'stepup' || decoded.email !== req.user.email) {
            return res.status(403).json({ error: 'Step-up verification required', stepUpRequired: true });
        }
        next();
    } catch (error) {
        return res.status(403).json({ error: 'Step-up verification required', stepUpRequired: true });
    }
};

module.exports = authMiddleware;
module.exports.requireAdmin = requireAdmin;
module.exports.requireStaff = requireStaff;
module.exports.optionalAuth = optionalAuth;
module.exports.requireStepUp = requireStepUp;
