// routes/auth.js — Google OAuth sign-in + user lookup. Mounted at /api.
const express = require('express');
const { OAuth2Client } = require('google-auth-library');
const TestEmail = require('../models/TestEmail');
const User = require('../models/User');
const Settings = require('../models/Settings');
const router = express.Router();

const GOOGLE_CLIENT_ID = '1074730624717-8u9auss3uqp5grgs7e4padhothotmfrf.apps.googleusercontent.com';
const googleClient = new OAuth2Client(GOOGLE_CLIENT_ID);

async function getSuperAdminsList() {
    const setting = await Settings.findOne({ key: 'super_admins' });
    return setting?.value || ['200520181@my.xu.edu.ph'];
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
        const isSuperAdminUser = superAdmins.includes(email);

        if (testEmail) {
            console.log(`📧 Test account login: ${email}, role from test email: ${testEmail.role}`);
            if (!user) {
                user = new User({
                    email,
                    name: testEmail.name || name,
                    picture,
                    role: testEmail.role,
                    isSuperAdmin: false,
                    checkerRole: testEmail.role === 'check1' ? 'check1' :
                               (testEmail.role === 'check2' ? 'check2' :
                               (testEmail.role === 'check3' ? 'check3' : null)),
                    isTestAccount: true
                });
                await user.save();
                console.log(`✅ Created test user: ${email} with role ${testEmail.role}`);
            } else {
                user.role = testEmail.role;
                user.isTestAccount = true;
                if (testEmail.role === 'check1') user.checkerRole = 'check1';
                else if (testEmail.role === 'check2') user.checkerRole = 'check2';
                else if (testEmail.role === 'check3') user.checkerRole = 'check3';
                await user.save();
                console.log(`✅ Updated test user: ${email} to role ${testEmail.role}`);
            }

            const allowedRoles = ['student', 'faculty', 'admin', 'check1', 'check2', 'check3'];
            const requestedRoleMatches = (role === testEmail.role) ||
                                       (role === 'admin' && testEmail.role === 'admin');
            if (!requestedRoleMatches && allowedRoles.includes(role)) {
                return res.status(403).json({
                    error: `This test account is configured as ${testEmail.role}. Please sign in as ${testEmail.role}.`
                });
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

            let allowed = false;
            if (role === 'student') allowed = (user.role === 'student' || isSuperAdminUser);
            else if (role === 'faculty') allowed = (user.role === 'faculty' || isSuperAdminUser);
            else if (role === 'admin') allowed = (isSuperAdminUser || user.role === 'admin');
            if (!allowed) {
                return res.status(403).json({ error: `You cannot sign in as ${role}` });
            }
        }

        res.json({
            success: true,
            token: 'jwt_token_' + Date.now(),
            user: {
                email: user.email,
                name: user.name,
                picture: user.picture || null,
                role: testEmail ? testEmail.role : role,
                checkerRole: user.checkerRole,
                isSuperAdmin: isSuperAdminUser
            }
        });
    } catch (error) {
        console.error('❌ Auth error:', error);
        res.status(500).json({ error: 'Authentication failed: ' + error.message });
    }
});

router.get('/users/by-email', async (req, res) => {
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
