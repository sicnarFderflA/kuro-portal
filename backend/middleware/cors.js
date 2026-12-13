// middleware/cors.js - CORS allowlist: production site, Vercel previews, local dev
const cors = require('cors');

const ORIGINS = [
    'https://kuro-portal.vercel.app',
    'http://localhost:5500',
    'http://localhost:3000',
    'http://127.0.0.1:5500',
    'http://127.0.0.1:3000',
];

const LOCAL_ORIGIN = /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/i;
const VERCEL_PREVIEW = /^https:\/\/kuro-portal(-[a-z0-9]+)*-[a-z0-9]+-sicnar-fdefl-a-s-projects\.vercel\.app$/i;

function isAllowedOrigin(origin) {
    if (!origin) return true; // non-browser clients (curl, health checks)
    return ORIGINS.includes(origin) || LOCAL_ORIGIN.test(origin) || VERCEL_PREVIEW.test(origin);
}

function applyCors(app) {
    app.use(cors({
        origin: (origin, callback) => {
            if (isAllowedOrigin(origin)) {
                callback(null, true);
            } else {
                callback(null, false);
            }
        },
        credentials: true,
        methods: ['GET', 'POST', 'PUT', 'DELETE', 'OPTIONS', 'PATCH'],
        allowedHeaders: ['Content-Type', 'Authorization', 'X-Requested-With'],
        optionsSuccessStatus: 200
    }));
}

module.exports = { applyCors, ORIGINS };
