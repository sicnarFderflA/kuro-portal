// models/StudentApplication.js
// Student award applications. Kept separate from the faculty Application
// pipeline: each student award has its own paper form (not yet digitized),
// so this collection stores the lightweight record the dashboard displays.
const mongoose = require('mongoose');

const studentApplicationSchema = new mongoose.Schema({
    id: { type: String, required: true, unique: true },
    userEmail: { type: String, required: true, index: true },
    studentName: { type: String },
    grantTitle: { type: String, required: true },
    grantCode: { type: String },
    projectTitle: { type: String, required: true },
    abstract: { type: String },
    budget: { type: Number },
    status: {
        type: String,
        // Student-facing statuses (mirrors the labels the dashboard has always shown)
        enum: ['Under Review', 'Approved', 'Returned'],
        default: 'Under Review'
    },
    feedback: { type: String },
    submittedDate: { type: String, required: true },
    createdAt: { type: Date, default: Date.now },
    updatedAt: { type: Date, default: Date.now }
}, { strict: false });

studentApplicationSchema.index({ userEmail: 1, submittedDate: -1 });

const StudentApplication = mongoose.models.StudentApplication || mongoose.model('StudentApplication', studentApplicationSchema);

module.exports = StudentApplication;
