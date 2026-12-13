const mongoose = require('mongoose');

// A restore point is a full snapshot of the settings-relevant state
// (admin lists, checker roles, test emails, grants, reviewer pool),
// captured automatically before every save so any save can be undone
// wholesale by restoring the point taken before it.
const RestorePointSchema = new mongoose.Schema({
    label: { type: String, required: true },
    performedBy: { type: String, required: true },
    snapshot: { type: mongoose.Schema.Types.Mixed, required: true },
    createdAt: { type: Date, default: Date.now }
});

module.exports = mongoose.model('RestorePoint', RestorePointSchema);
