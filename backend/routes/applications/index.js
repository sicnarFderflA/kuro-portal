// applications/index.js — aggregator: mounts application sub-routers (mounted at /api/applications in server.js)
const express = require('express');
const router = express.Router();
router.use('/', require('./metadata'));
router.use('/', require('./crud'));
router.use('/', require('./cv'));
module.exports = router;
