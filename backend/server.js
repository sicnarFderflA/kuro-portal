// server.js — KURO API entrypoint (revamped: route logic lives in backend/routes/*)
require('dotenv').config({ path: require('path').join(__dirname, '.env') });
const express = require('express');
const app = express();
const mongoose = require('mongoose');
const { connectWithRetry, startPingInterval } = require('./config/db');
const { applyCors } = require('./middleware/cors');
const { initEmailJs } = require('./utils/mailer');


// ========== MIDDLEWARE SETUP ==========
app.use(express.json({ limit: '50mb' }));
app.use(express.urlencoded({ extended: true, limit: '50mb' }));
const bodyParser = require('body-parser');
app.use(bodyParser.json({ limit: '50mb' }));
app.use(bodyParser.urlencoded({ limit: '50mb', extended: true }));

// ========== CORS CONFIGURATION ==========
applyCors(app);
app.use(express.json());

// ========== START SERVER ONLY AFTER DATABASE CONNECTION ==========
const startServer = async () => {
    const connected = await connectWithRetry();
    if (!connected) {
        console.error('❌ Failed to connect to database. Exiting...');
        process.exit(1);
    }
    startPingInterval();

    // Clear any cached models that might have been created with the wrong connection
    console.log('🔄 Clearing mongoose model cache...');
    const modelNames = Object.keys(mongoose.models);
    for (const name of modelNames) {
        delete mongoose.models[name];
        console.log(`   Cleared model: ${name}`);
    }
    if (mongoose.modelSchemas) {
        for (const name in mongoose.modelSchemas) {
            delete mongoose.modelSchemas[name];
        }
    }
    console.log('✅ Model cache cleared');

    // Load core models (routes require their own models as needed)
    console.log('📦 Loading models...');
    require('./models/TestEmail');
    require('./models/Application');
    require('./models/User');
    require('./models/Settings');
    require('./models/SignatureRequest');
    require('./models/Draft');
    require('./models/Notification');
    console.log('✅ Models loaded successfully');

    initEmailJs();

    // ========== HEALTH + ROOT ==========
    app.get('/health', (req, res) => {
        res.json({ status: 'OK', timestamp: new Date().toISOString() });
    });

    app.get('/', (req, res) => {
        res.json({
            message: 'KURO API is running!',
            status: 'online',
            mongodb: mongoose.connection.readyState === 1 ? 'connected' : 'disconnected',
            endpoints: {
                'POST /api/auth/google': 'Google OAuth login',
                'GET /health': 'Health check',
                'GET /api/faculty/applications': 'Get faculty applications',
                'GET /api/faculty/drafts': 'Get faculty drafts',
                'POST /api/faculty/drafts': 'Save faculty draft',
                'DELETE /api/faculty/drafts/:draftId': 'Delete faculty draft',
                'GET /api/my-submissions': 'Alias for faculty applications',
                'GET /api/applications/:id': 'Get single application',
                'POST /api/applications': 'Create application',
                'PUT /api/applications/:id': 'Update application',
                'DELETE /api/applications/:id': 'Delete application',
                'GET /api/admin/stats': 'Admin dashboard stats',
                'GET /api/admin/analytics': 'Admin analytics (flow, backlog, utilization)',
                'GET /api/admin/grants': 'Admin grants & awards',
                'GET /api/student/applications': 'Student award applications (by userEmail)',
                'GET /api/admin/applications': 'Admin view all applications',
                'PUT /api/admin/applications/:id/status': 'Update application status',
                'GET /api/notifications': 'Get notifications'
            }
        });
    });

    // ========== ROUTES ==========
    app.use('/api', require('./routes/notifications'));
    app.use('/api', require('./routes/auth'));
    app.use('/api/applications', require('./routes/applications'));
    app.use('/api/admin', require('./routes/admin'));
    app.use('/api', require('./routes/faculty'));
    app.use('/api/student', require('./routes/student'));
    app.use('/api', require('./routes/reviewer'));
    app.use('/api', require('./routes/signatures'));
    app.use('/api/debug', require('./routes/debug'));

    // ========== 404 HANDLER ==========
    app.use((req, res) => {
        res.status(404).json({ error: 'Route not found', path: req.url });
    });

    const PORT = process.env.PORT || 5000;
    app.listen(PORT, () => {
        console.log(`\n🚀 Server running on port ${PORT}`);
        console.log(`📍 API URL: https://kuro-api-m4mb.onrender.com`);
        console.log(`✅ Health check: https://kuro-api-m4mb.onrender.com/health\n`);
    });
};

// Start the server
startServer().catch(err => {
    console.error('Fatal error starting server:', err);
    process.exit(1);
});
