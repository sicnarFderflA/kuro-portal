// signatures/index.js — aggregator: mounts signature sub-routers (mounted at /api in server.js)
const express = require('express');
const router = express.Router();
router.use('/', require('./emails'));
router.use('/', require('./actions'));
module.exports = router;
