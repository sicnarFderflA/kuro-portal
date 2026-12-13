// api.js - KURO API Client
const API_BASE_URL = ((window.KURO_CONFIG && window.KURO_CONFIG.API_BASE) || 'https://kuro-api-m4mb.onrender.com') + '/api';

// Helper function for API requests with authentication
async function apiRequest(endpoint, options = {}) {
    const token = sessionStorage.getItem('kuro_token');
    const user = JSON.parse(sessionStorage.getItem('kuro_user') || '{}');
    
    const headers = {
        'Content-Type': 'application/json',
        ...options.headers
    };
    
    if (token) {
        headers['Authorization'] = `Bearer ${token}`;
    }
    
    let url = `${API_BASE_URL}${endpoint}`;
    let body = options.body;
    
    // For GET requests, add userEmail to URL
    const isGetRequest = !options.method || options.method === 'GET';
    
    if (isGetRequest && user.email && !url.includes('userEmail')) {
        const separator = url.includes('?') ? '&' : '?';
        url += `${separator}userEmail=${encodeURIComponent(user.email)}`;
    }
    
    // For POST/PUT/DELETE requests, add userEmail to body if not already present
    if (!isGetRequest && user.email && body) {
        const bodyObj = JSON.parse(body);
        if (!bodyObj.userEmail && !bodyObj.addedBy && !bodyObj.removedBy) {
            bodyObj.userEmail = user.email;
            body = JSON.stringify(bodyObj);
        }
    }
    
    console.log('API Request:', url);
    
    const response = await fetch(url, {
        ...options,
        headers,
        body: body
    });
    
    if (!response.ok) {
        const error = await response.json().catch(() => ({ error: 'Request failed' }));
        throw new Error(error.error || `HTTP ${response.status}`);
    }
    
    if (response.status === 204) {
        return null;
    }
    
    return response.json();
}

// Helper to get current user email
function getCurrentUserEmail() {
    const user = JSON.parse(sessionStorage.getItem('kuro_user') || '{}');
    return user.email || '';
}

// ==================== AUTH API ====================
async function googleSignIn(credential, role) {
    const response = await fetch(`${API_BASE_URL}/auth/google`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ credential, role }),
    });
    
    if (!response.ok) {
        const error = await response.json();
        throw new Error(error.error || 'Authentication failed');
    }
    
    const data = await response.json();
    
    if (data.token) {
        sessionStorage.setItem('kuro_token', data.token);
    }
    sessionStorage.setItem('kuro_user', JSON.stringify(data.user));
    
    return data;
}

// ==================== NOTIFICATIONS API ====================
async function getNotifications(userEmail) {
    try {
        return await apiRequest(`/notifications?userEmail=${encodeURIComponent(userEmail)}`);
    } catch (error) {
        console.warn('Notifications API failed, returning empty array');
        return [];  // Return empty array instead of throwing
    }
}

async function createNotification(notification) {
    return apiRequest('/notifications', {
        method: 'POST',
        body: JSON.stringify(notification)
    });
}

async function markNotificationRead(id) {
    return apiRequest(`/notifications/${id}/read`, { method: 'PUT' });
}

async function markAllNotificationsRead(userEmail) {
    return apiRequest('/notifications/mark-all-read', {
        method: 'PUT',
        body: JSON.stringify({ userEmail })
    });
}

// ==================== APPLICATIONS API ====================
async function getApplication(appId) {
    return apiRequest(`/applications/${appId}`);
}

async function getFacultyApplications() {
    const user = JSON.parse(sessionStorage.getItem('kuro_user') || '{}');
    return apiRequest(`/my-submissions?userEmail=${encodeURIComponent(user.email)}`);
}
async function getAdminApplications() {
    return apiRequest('/admin/applications');
}

async function createApplication(application) {
    return apiRequest('/applications', {
        method: 'POST',
        body: JSON.stringify(application)
    });
}

async function updateApplication(appId, application) {
    return apiRequest(`/applications/${appId}`, {
        method: 'PUT',
        body: JSON.stringify(application)
    });
}

async function deleteApplication(appId) {
    return apiRequest(`/applications/${appId}`, { method: 'DELETE' });
}

async function resubmitApplication(appId, data) {
    return apiRequest(`/applications/${appId}/resubmit`, {
        method: 'POST',
        body: JSON.stringify(data)
    });
}

async function getAdminApplicationsMetadata() {
    const user = JSON.parse(sessionStorage.getItem('kuro_user') || '{}');
    return apiRequest(`/admin/applications/metadata?userEmail=${encodeURIComponent(user.email)}`);
}

// For single application view - FULL data including CVs
async function getFullApplicationById(appId) {
    const user = JSON.parse(sessionStorage.getItem('kuro_user') || '{}');
    return apiRequest(`/applications/${appId}/full?userEmail=${encodeURIComponent(user.email)}`);
}

// For faculty dashboard - metadata only
async function getFacultyApplicationsMetadata() {
    const user = JSON.parse(sessionStorage.getItem('kuro_user') || '{}');
    return apiRequest(`/faculty/applications/metadata?userEmail=${encodeURIComponent(user.email)}`);
}

// ==================== CHECK STAGE API (ADMIN) ====================

// Check 1 (Eligibility Review)
async function approveCheck1(appId, feedback) {
    return apiRequest(`/admin/applications/${appId}/check1/approve`, {
        method: 'POST',
        body: JSON.stringify({ feedback, updatedBy: getCurrentUserEmail() })
    });
}

async function returnCheck1(appId, feedback) {
    return apiRequest(`/admin/applications/${appId}/check1/return`, {
        method: 'POST',
        body: JSON.stringify({ feedback, updatedBy: getCurrentUserEmail() })
    });
}

// Check 2 (Secondary Review)
async function approveCheck2(appId, feedback) {
    return apiRequest(`/admin/applications/${appId}/check2/approve`, {
        method: 'POST',
        body: JSON.stringify({ feedback, updatedBy: getCurrentUserEmail() })
    });
}

async function returnCheck2(appId, feedback) {
    return apiRequest(`/admin/applications/${appId}/check2/return`, {
        method: 'POST',
        body: JSON.stringify({ feedback, updatedBy: getCurrentUserEmail() })
    });
}

// Check 3 (Final Review)
async function approveCheck3(appId, feedback) {
    return apiRequest(`/admin/applications/${appId}/check3/approve`, {
        method: 'POST',
        body: JSON.stringify({ feedback, updatedBy: getCurrentUserEmail() })
    });
}

async function returnCheck3(appId, feedback) {
    return apiRequest(`/admin/applications/${appId}/check3/return`, {
        method: 'POST',
        body: JSON.stringify({ feedback, updatedBy: getCurrentUserEmail() })
    });
}

// ==================== RESET CHECK STAGE (SUPER ADMIN) ====================

async function resetCheckStage(appId, resetData) {
    return apiRequest(`/admin/applications/${appId}/reset-stage`, {
        method: 'POST',
        body: JSON.stringify({ ...resetData, updatedBy: getCurrentUserEmail() })
    });
}


// ==================== CV REVIEW API (ADMIN) ====================

async function updatePICVStatus(appId, status) {
    return apiRequest(`/applications/${appId}/cv/pi/status`, {
        method: 'PUT',
        body: JSON.stringify({ status, userEmail: getCurrentUserEmail() })
    });
}

async function updateTeamCVStatus(appId, index, status) {
    return apiRequest(`/applications/${appId}/cv/team/${index}/status`, {
        method: 'PUT',
        body: JSON.stringify({ status, userEmail: getCurrentUserEmail() })
    });
}

async function saveCVFeedback(appId, feedback) {
    return apiRequest(`/applications/${appId}/cv/feedback`, {
        method: 'PUT',
        body: JSON.stringify({ feedback, userEmail: getCurrentUserEmail() })
    });
}

// ==================== EXTERNAL REVIEWER API (ADMIN) ====================

async function getExternalReviewers(appId) {
    return apiRequest(`/admin/applications/${appId}/reviewers`);
}

async function assignExternalReviewer(appId, reviewerEmail, reviewerName) {
    return apiRequest(`/admin/applications/${appId}/reviewers`, {
        method: 'POST',
        body: JSON.stringify({ 
            reviewerEmail, 
            reviewerName: reviewerName || reviewerEmail.split('@')[0],
            assignedBy: getCurrentUserEmail() 
        })
    });
}

async function removeExternalReviewer(appId, reviewerEmail) {
    return apiRequest(`/admin/applications/${appId}/reviewers/${encodeURIComponent(reviewerEmail)}`, {
        method: 'DELETE'
    });
}

// ==================== CHECKER ROLES API (SUPER ADMIN) ====================

async function getCheckerRoles() {
    return apiRequest('/admin/checker-roles');
}

async function updateCheckerRoles(roles) {
    return apiRequest('/admin/checker-roles', {
        method: 'PUT',
        body: JSON.stringify({ ...roles, updatedBy: getCurrentUserEmail() })
    });
}

async function getAuditLog(params = {}) {
    const qs = new URLSearchParams();
    if (params.action) qs.set('action', params.action);
    if (params.q) qs.set('q', params.q);
    if (params.limit) qs.set('limit', params.limit);
    if (params.skip) qs.set('skip', params.skip);
    const suffix = qs.toString() ? '?' + qs.toString() : '';
    return apiRequest('/admin/audit-log' + suffix);
}

// ==================== ADMIN PIN (STEP-UP) API ====================
async function getPinStatus() {
    return apiRequest('/admin/settings/pin/status');
}

async function setAdminPin(currentPin, newPin) {
    return apiRequest('/admin/settings/pin/set', {
        method: 'POST',
        body: JSON.stringify({ currentPin, newPin })
    });
}

async function verifyAdminPin(pin) {
    return apiRequest('/admin/settings/pin/verify', {
        method: 'POST',
        body: JSON.stringify({ pin })
    });
}

// ==================== RESTORE POINTS API ====================
async function getRestorePoints() {
    return apiRequest('/admin/restore-points');
}

async function getRestorePoint(id) {
    return apiRequest(`/admin/restore-points/${id}`);
}

async function createRestorePoint(label) {
    return apiRequest('/admin/restore-points', {
        method: 'POST',
        body: JSON.stringify({ label })
    });
}

async function restoreRestorePoint(id) {
    return apiRequest(`/admin/restore-points/${id}/restore`, {
        method: 'POST',
        body: JSON.stringify({})
    });
}

// ==================== SIGNATURE API ====================
async function generateSignatureLinks(appId, data) {
    return apiRequest(`/applications/${appId}/generate-signatures`, {
        method: 'POST',
        body: JSON.stringify(data)
    });
}

async function sendSignatureEmails(appId, data) {
    return apiRequest(`/applications/${appId}/send-signature-emails`, {
        method: 'POST',
        body: JSON.stringify(data)
    });
}

async function resendSignatureRequests(appId, data) {
    return apiRequest(`/applications/${appId}/resend-signatures`, {
        method: 'POST',
        body: JSON.stringify(data)
    });
}

async function getSignatureStatus(appId) {
    const token = sessionStorage.getItem('kuro_token');
    
    const headers = { 'Content-Type': 'application/json' };
    if (token) {
        headers['Authorization'] = `Bearer ${token}`;
    }
    
    const url = `${API_BASE_URL}/applications/${appId}/signature-status`;
    
    console.log('Getting signature status:', url);
    
    const response = await fetch(url, { headers });
    
    if (!response.ok) {
        const error = await response.json().catch(() => ({ error: 'Request failed' }));
        throw new Error(error.error || `HTTP ${response.status}`);
    }
    
    return response.json();
}

async function markSignatureComplete(token, data) {
    return apiRequest(`/signatures/${token}/complete`, {
        method: 'PUT',
        body: JSON.stringify(data)
    });
}

// ==================== DRAFTS API ====================
async function saveFacultyDraft(draftData) {
    return apiRequest('/faculty/drafts', {
        method: 'POST',
        body: JSON.stringify(draftData)
    });
}

async function getFacultyDrafts() {
    return apiRequest('/faculty/drafts');
}

async function deleteFacultyDraft(draftId) {
    const user = JSON.parse(sessionStorage.getItem('kuro_user') || '{}');
    return apiRequest(`/faculty/drafts/${draftId}?userEmail=${encodeURIComponent(user.email)}`, { 
        method: 'DELETE' 
    });
}

// ==================== REVIEWER API ====================
async function getReviewerTasks() {
    const user = JSON.parse(sessionStorage.getItem('kuro_user') || '{}');
    return apiRequest(`/reviewer/tasks?userEmail=${encodeURIComponent(user.email)}`);
}

async function updateReviewerName(email, name) {
    return apiRequest('/users/reviewer-name', {
        method: 'PUT',
        body: JSON.stringify({ email, name })
    });
}

// ============ SUPER ADMIN MANAGEMENT ============

async function getSuperAdmins() {
    return apiRequest('/admin/super-admins');
}

async function addSuperAdmin(email) {
    return apiRequest('/admin/super-admins', {
        method: 'POST',
        body: JSON.stringify({ email, addedBy: getCurrentUserEmail() })
    });
}

async function removeSuperAdmin(email) {
    return apiRequest(`/admin/super-admins/${encodeURIComponent(email)}`, {
        method: 'DELETE',
        body: JSON.stringify({ removedBy: getCurrentUserEmail() })
    });
}

async function getAdmins() {
    return apiRequest('/admin/admins');
}

async function addAdmin(email) {
    return apiRequest('/admin/admins', {
        method: 'POST',
        body: JSON.stringify({ email, addedBy: getCurrentUserEmail() })
    });
}

async function removeAdmin(email) {
    return apiRequest(`/admin/admins/${encodeURIComponent(email)}`, {
        method: 'DELETE',
        body: JSON.stringify({ removedBy: getCurrentUserEmail() })
    });
}

async function getExternalReviewers() {
    return apiRequest('/admin/external-reviewers');
}

async function addExternalReviewerToPool(email, name) {
    return apiRequest('/admin/external-reviewers', {
        method: 'POST',
        body: JSON.stringify({ email, name, addedBy: getCurrentUserEmail() })
    });
}

async function removeExternalReviewerFromPool(email) {
    return apiRequest(`/admin/external-reviewers/${encodeURIComponent(email)}`, {
        method: 'DELETE',
        body: JSON.stringify({ removedBy: getCurrentUserEmail() })
    });
}

// ============ TEST EMAIL API ============

async function getTestEmails() {
    // GET requests need userEmail in query params
    const user = JSON.parse(sessionStorage.getItem('kuro_user') || '{}');
    return apiRequest(`/admin/test-emails?userEmail=${encodeURIComponent(user.email)}`);
}

async function addTestEmail(email, roles, name, description) {
    const user = JSON.parse(sessionStorage.getItem('kuro_user') || '{}');
    const rolesArray = Array.isArray(roles) ? roles : [roles];
    return apiRequest('/admin/test-emails', {
        method: 'POST',
        body: JSON.stringify({ 
            userEmail: user.email,
            email, 
            roles: rolesArray,
            role: rolesArray[0],
            name, 
            description, 
            addedBy: user.email 
        })
    });
}

async function updateTestEmail(id, data) {
    const user = JSON.parse(sessionStorage.getItem('kuro_user') || '{}');
    return apiRequest(`/admin/test-emails/${id}`, {
        method: 'PUT',
        body: JSON.stringify({ ...data, userEmail: user.email })
    });
}

async function deleteTestEmail(id) {
    const user = JSON.parse(sessionStorage.getItem('kuro_user') || '{}');
    return apiRequest(`/admin/test-emails/${id}`, {
        method: 'DELETE',
        body: JSON.stringify({ 
            userEmail: user.email,  // ← ADD THIS
            removedBy: user.email 
        })
    });
}

// ==================== GRANTS & AWARDS API (SUPER ADMIN) ====================

async function getGrants() {
    const user = JSON.parse(sessionStorage.getItem('kuro_user') || '{}');
    return apiRequest(`/admin/grants?userEmail=${encodeURIComponent(user.email)}`);
}

async function createGrant(grantData) {
    const user = JSON.parse(sessionStorage.getItem('kuro_user') || '{}');
    return apiRequest('/admin/grants', {
        method: 'POST',
        body: JSON.stringify({ ...grantData, addedBy: user.email, userEmail: user.email })
    });
}

async function updateGrant(code, grantData) {
    const user = JSON.parse(sessionStorage.getItem('kuro_user') || '{}');
    return apiRequest(`/admin/grants/${encodeURIComponent(code)}`, {
        method: 'PUT',
        body: JSON.stringify({ ...grantData, addedBy: user.email, userEmail: user.email })
    });
}

async function deleteGrant(code) {
    const user = JSON.parse(sessionStorage.getItem('kuro_user') || '{}');
    return apiRequest(`/admin/grants/${encodeURIComponent(code)}`, {
        method: 'DELETE',
        body: JSON.stringify({ removedBy: user.email, userEmail: user.email })
    });
}

async function toggleGrant(code, isActive) {
    const user = JSON.parse(sessionStorage.getItem('kuro_user') || '{}');
    return apiRequest(`/admin/grants/${encodeURIComponent(code)}/toggle`, {
        method: 'PATCH',
        body: JSON.stringify({ isActive, addedBy: user.email, userEmail: user.email })
    });
}

// ==================== STUDENT AWARD APPLICATIONS ====================
// Student award forms are not digitized yet; these read/write helpers are
// used for seeded test data and future per-award forms.
async function getStudentApplications(email) {
    const user = JSON.parse(sessionStorage.getItem('kuro_user') || '{}');
    const targetEmail = email || user.email;
    return apiRequest(`/student/applications?userEmail=${encodeURIComponent(targetEmail || '')}`);
}

async function createStudentApplication(application) {
    return apiRequest('/student/applications', {
        method: 'POST',
        body: JSON.stringify(application)
    });
}

async function getAdminStudentApplications() {
    return apiRequest('/admin/student-applications');
}

async function getAdminAnalytics() {
    return apiRequest('/admin/analytics');
}

// ==================== EXPORT ====================
window.KURO_API = {
    // Auth
    googleSignIn,
    
    // Notifications
    getNotifications,
    createNotification,
    markNotificationRead,
    markAllNotificationsRead,
    
    // Applications
    getApplication,
    getFacultyApplications,
    getAdminApplications,
    createApplication,
    updateApplication,
    deleteApplication,
    resubmitApplication,

    getAdminApplicationsMetadata,
    getFullApplicationById,
    getFacultyApplicationsMetadata,
    
    // Check Stages (Admin)
    approveCheck1,
    returnCheck1,
    approveCheck2,
    returnCheck2,
    approveCheck3,
    returnCheck3,
     resetCheckStage,
    
    // CV Review (Admin)
    updatePICVStatus,
    updateTeamCVStatus,
    saveCVFeedback,
    
    // External Reviewers (Admin)
    getExternalReviewers,
    assignExternalReviewer,
    removeExternalReviewer,
    
    // Checker Roles (Super Admin)
    getCheckerRoles,
    updateCheckerRoles,
    getAuditLog,

    // Admin PIN (step-up) + Restore Points
    getPinStatus, setAdminPin, verifyAdminPin,
    getRestorePoints, getRestorePoint, createRestorePoint, restoreRestorePoint,
    
    // Signatures
    generateSignatureLinks,
    sendSignatureEmails,
    getSignatureStatus,
    resendSignatureRequests,
    markSignatureComplete,
    
    // Drafts
    saveFacultyDraft,
    getFacultyDrafts,
    deleteFacultyDraft,
    
    // Reviewer
    getReviewerTasks,
    updateReviewerName,

    // Admin Management
    getSuperAdmins, addSuperAdmin, removeSuperAdmin,
    getAdmins, addAdmin, removeAdmin,
    getExternalReviewers, addExternalReviewerToPool, removeExternalReviewerFromPool,
    getTestEmails, addTestEmail, updateTestEmail, deleteTestEmail,

    // Grants & Awards
    getGrants, createGrant, updateGrant, deleteGrant, toggleGrant,

    // Student Applications & Admin Analytics
    getStudentApplications, createStudentApplication, getAdminStudentApplications, getAdminAnalytics
};

console.log('KURO_API loaded successfully with admin methods');