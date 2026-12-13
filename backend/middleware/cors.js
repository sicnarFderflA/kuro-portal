// middleware/cors.js — CORS allowlist + permissive echo fallback (dev-friendly)
const cors = require('cors');

const ORIGINS = [
    'https://kuro-portal.vercel.app',
    'https://kuro-portal-bolh5jg78-sicnar-fdefl-a-s-projects.vercel.app',
    'http://localhost:5500',
    'http://localhost:3000',
    'http://127.0.0.1:5500',
    'http://127.0.0.1:3000',
];

function applyCors(app) {
    app.use(cors({
        origin: ORIGINS,
        credentials: true,
        methods: ['GET', 'POST', 'PUT', 'DELETE', 'OPTIONS', 'PATCH'],
        allowedHeaders: ['Content-Type', 'Authorization', 'X-Requested-With'],
        optionsSuccessStatus: 200
    }));

    app.options('*', cors());

    app.use((req, res, next) => {
        // Echo the request origin (covers local dev origins; tighten for production)
        res.header('Access-Control-Allow-Origin', req.headers.origin || '*');
        res.header('Access-Control-Allow-Methods', 'GET, POST, PUT, DELETE, OPTIONS, PATCH');
        res.header('Access-Control-Allow-Headers', 'Content-Type, Authorization, X-Requested-With');
        res.header('Access-Control-Allow-Credentials', 'true');
        if (req.method === 'OPTIONS') {
            return res.sendStatus(200);
        }
        next();
    });
}

module.exports = { applyCors, ORIGINS };
