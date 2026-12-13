// admin/index.js — aggregator: mounts admin sub-routers (mounted at /api/admin in server.js)
const express = require('express');
const router = express.Router();
router.use('/', require('./applications'));
router.use('/', require('./reviewers'));
router.use('/', require('./settings'));
router.use('/', require('./grants'));
router.use('/', require('./analytics'));
router.use('/', require('./student'));
router.use('/', require('./restorePoints'));
module.exports = router;
