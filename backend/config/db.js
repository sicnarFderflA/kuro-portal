// config/db.js — MongoDB connection with retry + keepalive ping
const mongoose = require('mongoose');

const MONGODB_URI = process.env.MONGODB_URI;

function assertMongoUri() {
    if (!MONGODB_URI) {
        console.error('❌ CRITICAL: MONGODB_URI environment variable is not set!');
        process.exit(1);
    }
}

mongoose.connection.on('error', err => {
    console.error('MongoDB connection error:', err);
});
mongoose.connection.on('disconnected', () => {
    console.warn('⚠️ MongoDB disconnected! Attempting to reconnect...');
});
mongoose.connection.on('reconnected', () => {
    console.log('✅ MongoDB reconnected');
});

async function connectWithRetry(retries = 5, delay = 5000) {
    assertMongoUri();
    console.log('📡 Connecting to MongoDB Atlas...');
    for (let i = 0; i < retries; i++) {
        try {
            await mongoose.connect(MONGODB_URI, {
                maxPoolSize: 5,
                minPoolSize: 0,
                socketTimeoutMS: 60000,
                connectTimeoutMS: 60000,
                serverSelectionTimeoutMS: 60000,
                heartbeatFrequencyMS: 10000,
            });
            console.log('✅ MongoDB Connected successfully to:', mongoose.connection.host);
            console.log('📊 Database:', mongoose.connection.name);
            return true;
        } catch (err) {
            console.error(`Connection attempt ${i + 1} failed:`, err.message);
            if (i < retries - 1) {
                console.log(`Retrying in ${delay / 1000} seconds...`);
                await new Promise(resolve => setTimeout(resolve, delay));
            } else {
                console.error('All connection attempts failed');
                return false;
            }
        }
    }
    return false;
}

let pingInterval;
function startPingInterval() {
    if (pingInterval) clearInterval(pingInterval);
    pingInterval = setInterval(async () => {
        if (mongoose.connection.readyState === 1) {
            try {
                await mongoose.connection.db.admin().ping();
                console.log('💓 Database ping successful');
            } catch (err) {
                console.error('Database ping failed:', err.message);
            }
        }
    }, 30000);
}

module.exports = { connectWithRetry, startPingInterval, MONGODB_URI };
