// dev-local.js - local development server (not used in production)
// Starts an in-memory MongoDB, points the existing server at it, and seeds sample data
// so the frontends can be developed while the Atlas cluster is offline.
// Usage: node backend/dev-local.js   (pages on localhost select this API automatically)
const { MongoMemoryServer } = require('mongodb-memory-server');

async function seed() {
    const mongoose = require('mongoose');
    for (let i = 0; i < 30 && mongoose.connection.readyState !== 1; i++) {
        await new Promise(r => setTimeout(r, 1000));
    }
    if (mongoose.connection.readyState !== 1) {
        console.log('[dev-seed] DB not ready, skipping seed');
        return;
    }
    try {
        const { ResearchGrant } = require('./models/ResearchGrant');
        const grants = [
            { grantCode: 'IR', grantName: 'Institutional Research (IR) Award', category: 'grant', amountRange: 'Php 20,000 - Php 75,000', budgetCap: 75000, focus: 'Research projects relevant to improve University policies, programs, teaching and learning systems', eligibility: 'Full-time regular higher education faculty member, holder of at least a master\'s degree', isActive: true },
            { grantCode: 'MBHR', grantName: 'Miguel Bernad Humanities Research (MBHR) Award', category: 'award', amountRange: 'up to Php 80,000', focus: 'Research in humanities focusing on Miguel A. Bernad, SJ\'s works or Mindanaoan consciousness', eligibility: 'Full-time regular higher education faculty member, holder of at least a master\'s degree', isActive: true },
            { grantCode: 'MR', grantName: 'Mindanao Research (MR) Award', category: 'grant', amountRange: 'Php 400,000 - Php 2,000,000', focus: 'Addresses issues in Mindanao, aligned to University Research Agenda', eligibility: 'Research team of full-time regular faculty members with master\'s degree from at least 2 disciplines', isActive: true },
            { grantCode: 'MRR', grantName: 'Matteo Ricci Research (MRR) Award', category: 'grant', amountRange: 'up to Php 200,000', focus: 'Research projects aligned to Xavier Ateneo Research Agenda', eligibility: 'Full-time regular higher education faculty member, holder of at least a master\'s degree', isActive: true },
            { grantCode: 'KSRA', grantName: 'Kinaadman Student Research Award (KSRA)', category: 'award', amountRange: 'up to Php 30,000', focus: 'Student research projects', eligibility: 'Currently enrolled undergraduate or graduate student', isActive: true }
        ];
        for (const g of grants) {
            await ResearchGrant.updateOne({ grantCode: g.grantCode }, { $set: g }, { upsert: true });
        }

        const Settings = require('./models/Settings');
        const settings = [
            { key: 'super_admins', value: ['200520181@my.xu.edu.ph'], description: 'List of super admin emails' },
            { key: 'admin_emails', value: ['200520181@my.xu.edu.ph'], description: 'List of admin emails' },
            { key: 'checker_roles', value: { check1: '', check2: '', check3: '' }, description: 'Assignment of check stage reviewers' }
        ];
        for (const s of settings) {
            await Settings.updateOne({ key: s.key }, { $set: s }, { upsert: true });
        }

        const Application = require('./models/Application');
        const daysAgo = n => { const d = new Date(); d.setDate(d.getDate() - n); return d; };
        const dateStr = n => daysAgo(n).toISOString().slice(0, 10);
        const count = await Application.countDocuments({});
        if (count === 0) {
            const today = new Date().toISOString().slice(0, 10);
            const base = {
                userEmail: 'dev-faculty@xu.edu.ph',
                piName: 'Dev Faculty',
                piEmail: 'dev-faculty@xu.edu.ph',
                dept: 'College of Computer Studies',
                school: 'Xavier University - Ateneo de Cagayan',
                duration: '12 months',
                rationale: 'Sample rationale for local dev seeding.',
                litReview: 'Sample literature review.',
                objectives: 'Sample objective for local dev seeding.',
                methodology: 'Sample methodology for local dev seeding.',
                outputs: 'Sample expected outputs for local dev seeding.',
                references: ['Sample reference 1'],
                teamMembers: [{ name: 'Sample Co-PI', role: 'Co-Principal Investigator' }],
                activities: [{ name: 'Data gathering', description: 'Collect data', objective: 'Gather', output: 'Dataset', startDate: today, endDate: today }],
                budgetItems: [{ category: 'I. MAINTENANCE AND OPERATING EXPENSES', subcategory: 'I.1 Transportation', itemName: 'Vehicle Rental', specs: '3 days', unitCost: 5000, qty: 2 }],
                fromChair: 'Sample Chair',
                chairEmail: 'chair@xu.edu.ph',
                deanName: 'Sample Dean',
                deanEmail: 'dean@xu.edu.ph',
                submittedDate: today,
                piCVStatus: 'pending'
            };
            await Application.create([
                { ...base, id: 'APP_DEV_001', grantTitle: 'Institutional Research (IR) Award', proposalTitle: '[DEV] Sample Proposal — Eligibility Review', status: 'Pending Eligibility Check', submittedDate: dateStr(45), createdAt: daysAgo(45), updatedAt: daysAgo(16) },
                { ...base, id: 'APP_DEV_002', grantTitle: 'Mindanao Research (MR) Award', proposalTitle: '[DEV] Sample Proposal — Secondary Review', status: 'Pending Secondary Check', submittedDate: dateStr(20), createdAt: daysAgo(20), updatedAt: daysAgo(3), budgetItems: [{ category: 'I. MAINTENANCE AND OPERATING EXPENSES', subcategory: 'I.1 Transportation', itemName: 'Fieldwork Transport', specs: 'Mindanao-wide', unitCost: 150000, qty: 2 }] },
                { ...base, id: 'APP_DEV_003', grantTitle: 'Miguel Bernad Humanities Research (MBHR) Award', proposalTitle: '[DEV] Sample Proposal — Approved', status: 'Approved', submittedDate: dateStr(60), createdAt: daysAgo(60), updatedAt: daysAgo(5), approvedAt: daysAgo(5) },
                { ...base, id: 'APP_DEV_004', grantTitle: 'Institutional Research (IR) Award', proposalTitle: '[DEV] Sample Proposal — Returned for Revision', status: 'Returned', submittedDate: dateStr(30), createdAt: daysAgo(30), updatedAt: daysAgo(2) }
            ]);
        }

        // TEMP/DEV TEST DATA: student award forms are not digitized yet, so the
        // student dashboard is populated with sample applications for testing.
        const StudentApplication = require('./models/StudentApplication');
        if ((await StudentApplication.countDocuments({})) === 0) {
            const ksra = 'Kinaadman Student Research Award (KSRA)';
            const studentBase = { userEmail: 'dev-student@my.xu.edu.ph', studentName: 'Dev Student', grantTitle: ksra, grantCode: 'KSRA' };
            await StudentApplication.create([
                { ...studentBase, id: 'STU_DEV_001', projectTitle: '[DEV] Solid Waste Audit of Xavier University Campuses', abstract: 'Sample abstract: characterizes recyclable and residual waste streams across campus buildings to inform a segregation program.', budget: 18000, status: 'Under Review', submittedDate: dateStr(10), createdAt: daysAgo(10), updatedAt: daysAgo(10) },
                { ...studentBase, id: 'STU_DEV_002', projectTitle: '[DEV] Community Pantry Practices in Uptown Barangays', abstract: 'Sample abstract: documents community mutual-aid practices in two barangays and their sustainability.', budget: 12000, status: 'Under Review', submittedDate: dateStr(4), createdAt: daysAgo(4), updatedAt: daysAgo(4) },
                { ...studentBase, id: 'STU_DEV_003', projectTitle: '[DEV] River Plastic Waste Mapping along the Cagayan River', abstract: 'Sample abstract: maps plastic accumulation points along the Cagayan de Oro riverbanks for LGU clean-up planning.', budget: 25000, status: 'Approved', submittedDate: dateStr(45), createdAt: daysAgo(45), updatedAt: daysAgo(6) },
                { ...studentBase, id: 'STU_DEV_004', projectTitle: '[DEV] Mobile Legends Tournament Attendance Study', abstract: 'Sample abstract: examines esports tournament attendance patterns among students.', budget: 8000, status: 'Returned', feedback: '[DEV] Please clarify the research objectives and add a data-gathering timeline before resubmitting.', submittedDate: dateStr(21), createdAt: daysAgo(21), updatedAt: daysAgo(3) }
            ]);
        }
        console.log('[dev-seed] Grants, settings, and sample applications seeded');
    } catch (e) {
        console.error('[dev-seed] Seed failed:', e.message);
    }
}

(async () => {
    // Enable the localhost-only dev auth bypass (never set in production).
    process.env.KURO_DEV = 'true';
    if (!process.env.JWT_SECRET) process.env.JWT_SECRET = 'dev-only-secret-not-for-production';
    console.log('[dev-local] Starting in-memory MongoDB (first run downloads the mongod binary)...');
    const mongod = await MongoMemoryServer.create();
    process.env.MONGODB_URI = mongod.getUri('kuro-dev');
    process.env.PORT = process.env.PORT || '5000';
    console.log('[dev-local] MONGODB_URI (in-memory):', process.env.MONGODB_URI.replace(/\/\/.*@/, '//***@'));
    console.log('[dev-local] Starting KURO API on port', process.env.PORT, '...');
    require('./server');
    setTimeout(seed, 3000);
})();
