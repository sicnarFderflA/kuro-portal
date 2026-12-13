// models/ResearchGrant.js
const mongoose = require('mongoose');

const researchGrantSchema = new mongoose.Schema({
    grantCode: { type: String, required: true, unique: true, uppercase: true },
    grantName: { type: String, required: true },
    category: { type: String, enum: ['grant', 'award', 'fellowship', 'other'], default: 'grant' },
    amountRange: String,
    // Optional total allocation for the grant/award (PHP). Left unset until
    // KURO provides allocation figures; utilization charts then show
    // requested vs approved amounts without inventing a cap.
    budgetCap: { type: Number },
    focus: String,
    eligibility: String,
    isActive: { type: Boolean, default: true },
    createdBy: { type: String },
    updatedBy: { type: String },
    createdAt: { type: Date, default: Date.now },
    updatedAt: { type: Date, default: Date.now }
});

const ResearchGrant = mongoose.models.ResearchGrant || mongoose.model('ResearchGrant', researchGrantSchema);

module.exports = { ResearchGrant };
