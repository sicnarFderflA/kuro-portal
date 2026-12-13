// routes/auth.js — Google OAuth sign-in + user lookup. Mounted at /api.
const express = require('express');
const jwt = require('jsonwebtoken');
const { OAuth2Client } = require('google-auth-library');
const TestEmail = require('../models/TestEmail');
const User = require('../models/User');
const Settings = require('../models/Settings');
const authMiddleware = require('../middleware/auth');
const router = express.Router();

const GOOGLE_CLIENT_ID = '1074730624717-8u9auss3uqp5grgs7e4padhothotmfrf.apps.googleusercontent.com';
const googleClient = new OAuth2Client(GOOGLE_CLIENT_ID);

async function getSuperAdminsList() {
    const setting = await Settings.findOne({ key: 'super_admins' });
    return setting?.value || ['200520181@my.xu.edu.ph'];
}

async function getAdminEmails() {
    const setting = await Settings.findOne({ key: 'admin_emails' });
    return setting?.value || ['200520181@my.xu.edu.ph'];
}

// Portal (login card) eligibility. KURO Admins may enter any portal;
// everyone else only their natural one. No portal requested = allowed
// (lands on highest role). Exported for testing.
function portalAllowed(email, userRole, isKuroAdminUser, role) {
    if (!role) return true;
    if (role === 'student') return isKuroAdminUser || userRole === 'student' || email.endsWith('@my.xu.edu.ph');
    if (role === 'faculty') return isKuroAdminUser || userRole === 'faculty' || email.endsWith('@xu.edu.ph');
    if (role === 'admin') return isKuroAdminUser;
    return false;
}

router.post('/auth/google', async (req, res) => {
    console.log('📥 Received auth request');
    try {
        const { credential, role } = req.body;
        if (!credential) {
            return res.status(400).json({ error: 'No credential provided' });
        }
        const ticket = await googleClient.verifyIdToken({
            idToken: credential,
            audience: GOOGLE_CLIENT_ID,
        });
        const payload = ticket.getPayload();
        const email = payload.email;
        const name = payload.name;
        const picture = payload.picture;
        console.log(`✅ User authenticated: ${email}`);

        const testEmail = await TestEmail.findOne({ email, isActive: true });
        let user = await User.findOne({ email });
        const superAdmins = await getSuperAdminsList();
        const adminEmails = await getAdminEmails();
        const isSuperAdminUser = superAdmins.includes(email);
        const isAdminUser = adminEmails.includes(email);
        // Single privileged tier: KURO Admin. The legacy super-admins and
        // admin-emails lists are merged (either qualifies), as is an
        // existing DB admin role/flag.
        const isKuroAdminUser = isSuperAdminUser || isAdminUser || user?.role === 'admin' || !!user?.isSuperAdmin;

        // Only Xavier accounts (plus configured test/admin accounts) may sign
        // in. Widening this is a deliberate admin decision, not a default.
        const isXavierEmail = email.endsWith('@xu.edu.ph') || email.endsWith('@my.xu.edu.ph');
        if (!testEmail && !isKuroAdminUser && !isXavierEmail) {
            return res.status(403).json({ error: 'Access denied: this portal is for Xavier University accounts only.' });
        }

        if (testEmail) {
            // Multi-role test accounts: any configured role may be used as
            // the session role by picking that portal card. No portal picked
            // falls back to the primary role (roles[0] / legacy role).
            const effectiveRoles = (testEmail.roles && testEmail.roles.length) ? testEmail.roles : [testEmail.role];
            const allowedRoles = ['student', 'faculty', 'admin', 'check1', 'check2', 'check3'];
            if (role && allowedRoles.includes(role) && !effectiveRoles.includes(role)) {
                return res.status(403).json({
                    error: `This test account is configured as ${effectiveRoles.join(', ')}. Please sign in as one of those.`
                });
            }
            const sessionTestRole = (role && effectiveRoles.includes(role)) ? role : effectiveRoles[0];
            const sessionCheckerRole = ['check1', 'check2', 'check3'].includes(sessionTestRole) ? sessionTestRole : null;
            console.log(`📧 Test account login: ${email}, roles: ${effectiveRoles.join(', ')}, session role: ${sessionTestRole}`);
            if (!user) {
                user = new User({
                    email,
                    name: testEmail.name || name,
                    picture,
                    role: sessionTestRole,
                    isSuperAdmin: false,
                    checkerRole: sessionCheckerRole,
                    isTestAccount: true
                });
                await user.save();
                console.log(`✅ Created test user: ${email} with role ${sessionTestRole}`);
            } else {
                user.role = sessionTestRole;
                user.isTestAccount = true;
                user.checkerRole = sessionCheckerRole;
                await user.save();
                console.log(`✅ Updated test user: ${email} to role ${sessionTestRole}`);
            }
        } else {
            if (!user) {
                const userRole = email.endsWith('@xu.edu.ph') ? 'faculty' : 'student';
                user = new User({
                    email,
                    name,
                    picture,
                    role: userRole,
                    isSuperAdmin: isSuperAdminUser,
                    checkerRole: null,
                    isTestAccount: false
                });
                await user.save();
                console.log(`✅ Created new user: ${email} with role ${userRole}`);
            }

            // Portal (login card) eligibility: KURO Admins may enter any
            // portal; everyone else only their natural one. The portal is a
            // session view only — authorization always uses the DB role.
            const allowed = portalAllowed(email, user.role, isKuroAdminUser, role);
            if (!allowed) {
                return res.status(403).json({ error: `This account cannot enter the ${role} portal.` });
            }
        }

        // KURO Admin lists are the source of truth for admin access. Keep
        // the saved user in sync (DB role stays 'admin' for KURO Admins).
        // The requested portal is NOT written to the DB role — it only
        // chooses the session view below.
        if (isKuroAdminUser && !testEmail) {
            if (isSuperAdminUser) user.isSuperAdmin = true; // legacy flag
            user.role = 'admin';
        }
        await user.save();

        // Session role = requested portal for regular accounts (so a KURO
        // Admin picking the Students card lands on the student dashboard);
        // test accounts keep their configured role.
        const sessionRole = (!testEmail && ['student', 'faculty', 'admin'].includes(role)) ? role : user.role;
        const isKuroAdmin = isKuroAdminUser || user.role === 'admin' || sessionRole === 'admin';

        if (!process.env.JWT_SECRET) {
            return res.status(500).json({ error: 'JWT_SECRET is not configured' });
        }

        const token = jwt.sign({
            email: user.email,
            role: sessionRole,
            isAdmin: isKuroAdmin,
            isSuperAdmin: !!user.isSuperAdmin,
            checkerRole: user.checkerRole || null
        }, process.env.JWT_SECRET, { expiresIn: '7d' });

        res.json({
            success: true,
            token,
            user: {
                email: user.email,
                name: user.name,
                picture: user.picture || null,
                role: sessionRole,
                checkerRole: user.checkerRole,
                isAdmin: isKuroAdmin,
                isKuroAdmin: isKuroAdmin,
                isSuperAdmin: !!user.isSuperAdmin
            }
        });
    } catch (error) {
        console.error('❌ Auth error:', error);
        res.status(500).json({ error: 'Authentication failed: ' + error.message });
    }
});

router.get('/users/by-email', authMiddleware, async (req, res) => {
    try {
        const { email } = req.query;
        if (!email) {
            return res.status(400).json({ error: 'Email required' });
        }
        const user = await User.findOne({ email });
        if (user && user.name) {
            res.json({ name: user.name, email: user.email });
        } else {
            const fallbackName = email.split('@')[0].replace(/[._]/g, ' ');
            res.json({ name: fallbackName, email: email });
        }
    } catch (error) {
        console.error('Error fetching user:', error);
        res.status(500).json({ error: error.message });
    }
});

module.exports = router;
module.exports.portalAllowed = portalAllowed;
