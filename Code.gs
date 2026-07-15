/**
 * CLINICA AI - COMPLETE PRODUCTION SCRIPT v10.9
 * Self-Service Dashboard (Google Sheets)
 * Arabic TTS Pronunciation Fixes
 * Appointment Reminders (24hr before)
 * Business Hours Check
 * Emergency Handling
 * Smart Phone Detection
 * Bilingual (Arabic + English)
 * SMS Confirmations (Local Egyptian SMS Provider)
 * Egyptian Number Support
 *
 * v10.2 FIXES:
 * Notes filter - "لا"/"no" responses no longer saved as notes
 * Localized service name in calendar title
 * Cleaner event description (no duplicate phone)
 *
 * v10.3 FIXES:
 * Reschedule now deletes old event + creates new (setTime was unreliable)
 * Arabic & English number WORDS parsed for times (ستة، سبعة، six, seven etc.)
 *
 * v10.4 FEATURES:
 * Booking confirmation step support
 * Multiple bookings per phone (listBookings, bookingIndex)
 * Bilingual SMS with AM/PM times
 *
 * v10.5 FIXES:
 * Business hours validation on ALL bookings (day closed + time outside hours)
 * Fixed case sensitivity bug (Closed vs CLOSED in sheet)
 * Suggested slots now respect business hours
 * createBooking rejects outside business hours
 * rescheduleBooking rejects outside business hours
 *
 * v10.6 ENTERPRISE FIXES:
 * BUG1: "day after tomorrow" now parsed before "tomorrow"* BUG2: createBooking validates clinic closures, doctor unavailable, calendar conflicts
 * BUG3: bookingIndex parses Arabic words (الأول, التاني, واحد, اتنين)
 * BUG4: Hours 1-8 without AM/PM default to PM (smart clinic inference)
 * BUG5: Date parsing logs method used + warns on unrecognized dates
 * BUG6: Duplicate booking prevention (same phone + doctor + time)
 * BUG8: UK phone numbers (07xxx) detected separately from Egypt (01xxx)
 * 161 Arabic dialect variants (day/month names — MSA, Egyptian, Levantine, Maghrebi)
 * VoiceHub v11: booking_choice variable name fix (was always selecting first booking)
 * Half/quarter parsing works with digit hours ("3 والنص" = 3:30)
 * "إلا ربع" quarter-to parsing + الظهر/الفجر AM/PM detection
 * Phone "00" international prefix handling
 * Arabic time shows non-standard minutes ("و20 دقيقة")
 *
 * v10.7 FEATURES:
 * Analytics Dashboard — auto-created "Call Log" + "Dashboard" sheets
 * Every action logged (CREATE, CANCEL, RESCHEDULE, AVAILABILITY, LIST)
 * Dashboard: total calls, bookings, cancels, by service, by doctor, by day, peak hours
 * VoiceHub v12: Error recovery — webhook failure handler, transfer to human
 * VoiceHub v12: "Anything Else?" flow after every completed action
 * VoiceHub v12: TRANSFER intent — "كلم حد" / "talk to someone"* Business hours message reads from sheet (no longer hardcoded)
 *
 * v10.8 SECURITY & RELIABILITY:
 * SMS retry — auto-retries once on server error/rate limit (2s delay)
 * SMS failure logging — "SMS Failures" sheet tracks all failed SMS
 * SMS status in responses — smsSent flag + smsWarning on failure
 * Rate limiting — CacheService-based, 30 POST / 60 GET per minute
 * Input sanitization — HTML/control char stripping, length limits
 * Audit log — "Audit Log" sheet tracks all settings/notes changes
 * Phone validation — rejects invalid phone lengths before SMS
 * Patient Notes API — add/delete/list notes from dashboard
 * Settings API — business hours, closures, doctor unavailable from dashboard
 * Keep-alive — prevents cold starts (5-min trigger)
 *
 * v11.0 PATIENT PORTAL & BUMP RESERVATIONS:
 * Patient Portal — self-service cancel/reschedule via SMS link
 * Patient token generation — secure per-appointment tokens stored in event description
 * getpatientappointment — public endpoint for patient portal (token-based auth)
 * getavailableslots — public endpoint returns available times for rescheduling
 * patientreschedule — patient self-service reschedule with SMS confirmation
 * patientcancel — patient self-service cancellation with clinic notification
 * Bump Reservations — move all appointments from closed day to new date
 * SMS confirmation now includes patient portal link for cancel/reschedule
 * 8-hour reminder support — configurable reminder timing (1h/3h/8h/24h)
 * Doctor unavailability time ranges — fromTime/toTime for partial-day blocks
 *
 * NOTE: This is a sanitized copy for public sharing. All real credentials,
 * project IDs, phone numbers, emails, and passwords have been replaced with
 * placeholders. Set real values via Script Properties (initScriptProperties()
 * / setupClinic()) — never commit real secrets to this file.
 */

// ═══════════════════════════════════════════════════════════════════════════
// FIRESTORE DATABASE MODULE — Multi-tenant enterprise storage
// ═══════════════════════════════════════════════════════════════════════════

const FIRESTORE_PROJECT_ID = "YOUR_FIREBASE_PROJECT_ID"; // Firebase project ID

/**
 * Get OAuth token for Firestore access (uses Apps Script's built-in auth)
 */
function _getFirestoreToken() {
 return ScriptApp.getOAuthToken();
}

/**
 * Firestore REST API base URL
 */
function _firestoreUrl(path) {
 return "https://firestore.googleapis.com/v1/projects/" + FIRESTORE_PROJECT_ID
 + "/databases/(default)/documents/" + path;
}

/**
 * Convert JS object to Firestore document format
 */
function _toFirestoreDoc(obj) {
 var fields = {};
 for (var key in obj) {
 if (obj[key] === null || obj[key] === undefined) {
 fields[key] = { nullValue: null };
 } else if (typeof obj[key] === "boolean") {
 fields[key] = { booleanValue: obj[key] };
 } else if (typeof obj[key] === "number") {
 if (Number.isInteger(obj[key])) {
 fields[key] = { integerValue: String(obj[key]) };
 } else {
 fields[key] = { doubleValue: obj[key] };
 }
 } else if (obj[key] instanceof Date) {
 fields[key] = { timestampValue: obj[key].toISOString() };
 } else if (Array.isArray(obj[key])) {
 fields[key] = { arrayValue: { values: obj[key].map(function(item) {
 if (typeof item === "string") return { stringValue: item };
 if (typeof item === "number") return { integerValue: String(item) };
 if (typeof item === "boolean") return { booleanValue: item };
 if (typeof item === "object" && item !== null) return { mapValue: _toFirestoreDoc(item) };
 return { stringValue: String(item) };
 })}};
 } else if (typeof obj[key] === "object") {
 fields[key] = { mapValue: _toFirestoreDoc(obj[key]) };
 } else {
 fields[key] = { stringValue: String(obj[key]) };
 }
 }
 return { fields: fields };
}

/**
 * Convert Firestore document to plain JS object
 */
function _fromFirestoreDoc(doc) {
 if (!doc || !doc.fields) return {};
 var obj = {};
 for (var key in doc.fields) {
 var field = doc.fields[key];
 if ("stringValue" in field) obj[key] = field.stringValue;
 else if ("integerValue" in field) obj[key] = parseInt(field.integerValue);
 else if ("doubleValue" in field) obj[key] = field.doubleValue;
 else if ("booleanValue" in field) obj[key] = field.booleanValue;
 else if ("timestampValue" in field) obj[key] = new Date(field.timestampValue);
 else if ("nullValue" in field) obj[key] = null;
 else if ("arrayValue" in field) {
 obj[key] = (field.arrayValue.values || []).map(function(v) {
 if ("stringValue" in v) return v.stringValue;
 if ("integerValue" in v) return parseInt(v.integerValue);
 if ("booleanValue" in v) return v.booleanValue;
 if ("mapValue" in v) return _fromFirestoreDoc(v.mapValue);
 return null;
 });
 } else if ("mapValue" in field) {
 obj[key] = _fromFirestoreDoc(field.mapValue);
 }
 }
 // Extract document ID from name path
 if (doc.name) {
 var parts = doc.name.split("/");
 obj._id = parts[parts.length - 1];
 }
 return obj;
}

// ─── FIRESTORE CRUD OPERATIONS ──────────────────────────────────────────

/**
 * Write a document to Firestore
 * @param {string} clinicId - Clinic identifier (e.g. "demo_clinic")
 * @param {string} collection - Collection name (e.g. "call_log", "patients")
 * @param {object} data - Data to store
 * @param {string} [docId] - Optional document ID (auto-generated if omitted)
 * @returns {object} { ok: boolean, id: string }
 */
function firestoreWrite(clinicId, collection, data, docId) {
 try {
 var path = "clinics/" + clinicId + "/" + collection;
 var url = docId
 ? _firestoreUrl(path + "/" + docId)
 : _firestoreUrl(path);

 var payload = _toFirestoreDoc(data);
 var options = {
 method: docId ? "patch" : "post",
 contentType: "application/json",
 headers: { "Authorization": "Bearer " + _getFirestoreToken() },
 payload: JSON.stringify(payload),
 muteHttpExceptions: true
 };

 var response = UrlFetchApp.fetch(url, options);
 var code = response.getResponseCode();

 if (code === 200 || code === 201) {
 var result = JSON.parse(response.getContentText());
 var parts = result.name.split("/");
 return { ok: true, id: parts[parts.length - 1] };
 } else {
 Logger.log("Firestore write error (" + code + "): " + response.getContentText());
 return { ok: false, error: "HTTP " + code };
 }
 } catch(e) {
 Logger.log("Firestore write exception: " + e);
 return { ok: false, error: e.toString() };
 }
}

/**
 * Read a document from Firestore
 */
function firestoreRead(clinicId, collection, docId) {
 try {
 var url = _firestoreUrl("clinics/" + clinicId + "/" + collection + "/" + docId);
 var options = {
 method: "get",
 headers: { "Authorization": "Bearer " + _getFirestoreToken() },
 muteHttpExceptions: true
 };

 var response = UrlFetchApp.fetch(url, options);
 if (response.getResponseCode() === 200) {
 return _fromFirestoreDoc(JSON.parse(response.getContentText()));
 }
 return null;
 } catch(e) {
 Logger.log("Firestore read error: " + e);
 return null;
 }
}

/**
 * Query documents from Firestore with optional filters
 */
function firestoreQuery(clinicId, collection, filters, limit) {
 try {
 var projectPath = "projects/" + FIRESTORE_PROJECT_ID + "/databases/(default)/documents";
 var collectionPath = "clinics/" + clinicId + "/" + collection;

 var structuredQuery = {
 from: [{ collectionId: collection }],
 limit: limit || 100
 };

 if (filters && Object.keys(filters).length > 0) {
 var conditions = [];
 for (var field in filters) {
 var value = filters[field];
 var firestoreValue;
 if (typeof value === "string") firestoreValue = { stringValue: value };
 else if (typeof value === "number") firestoreValue = { integerValue: String(value) };
 else if (typeof value === "boolean") firestoreValue = { booleanValue: value };
 else firestoreValue = { stringValue: String(value) };

 conditions.push({
 fieldFilter: {
 field: { fieldPath: field },
 op: "EQUAL",
 value: firestoreValue
 }
 });
 }

 if (conditions.length === 1) {
 structuredQuery.where = conditions[0];
 } else {
 structuredQuery.where = {
 compositeFilter: { op: "AND", filters: conditions }
 };
 }
 }

 var parentPath = projectPath + "/clinics/" + clinicId;
 var url = "https://firestore.googleapis.com/v1/" + parentPath + ":runQuery";
 var options = {
 method: "post",
 contentType: "application/json",
 headers: { "Authorization": "Bearer " + _getFirestoreToken() },
 payload: JSON.stringify({
 structuredQuery: structuredQuery
 }),
 muteHttpExceptions: true
 };

 var response = UrlFetchApp.fetch(url, options);
 if (response.getResponseCode() === 200) {
 var results = JSON.parse(response.getContentText());
 return results
 .filter(function(r) { return r.document; })
 .map(function(r) { return _fromFirestoreDoc(r.document); });
 }
 return [];
 } catch(e) {
 Logger.log("Firestore query error: " + e);
 return [];
 }
}

/**
 * Delete a document from Firestore
 */
function firestoreDelete(clinicId, collection, docId) {
 try {
 var url = _firestoreUrl("clinics/" + clinicId + "/" + collection + "/" + docId);
 var options = {
 method: "delete",
 headers: { "Authorization": "Bearer " + _getFirestoreToken() },
 muteHttpExceptions: true
 };

 var response = UrlFetchApp.fetch(url, options);
 return { ok: response.getResponseCode() === 200 };
 } catch(e) {
 Logger.log("Firestore delete error: " + e);
 return { ok: false, error: e.toString() };
 }
}

// ─── ENTERPRISE HELPER: Get clinic ID from auth context ─────────────────

function getClinicId(params) {
 if (params && params.clinic_id) return sanitizeInput(params.clinic_id);
 if (params && params.authToken) {
 var cached = CacheService.getScriptCache().get("session_" + params.authToken);
 if (cached) {
 try {
 var session = JSON.parse(cached);
 if (session.clinicId) return session.clinicId;
 } catch(e) {}
 }
 }
 return CLINIC_ID;
}

// ─── DUAL-WRITE LOGGING FUNCTIONS ───────────────────────────────────────

function logCall(data, clinicId) {
 try {
 var cid = clinicId || CLINIC_ID;
 var nowCairo = new Date(Date.now() + getCairoOffsetHours() * 3600000);
 var dayNames = ["Sunday","Monday","Tuesday","Wednesday","Thursday","Friday","Saturday"];

 firestoreWrite(cid, "call_log", {
 timestamp: new Date(),
 date: Utilities.formatDate(nowCairo, "Africa/Cairo", "yyyy-MM-dd"),
 hour: nowCairo.getUTCHours(),
 dayOfWeek: dayNames[nowCairo.getUTCDay()],
 action: data.action || "",
 phone: data.phone || "",
 lang: data.lang || "",
 patientName: data.patientName || "",
 service: data.service || "",
 doctor: data.doctor || "",
 result: data.result || "",
 reason: data.reason || "",
 details: data.details || ""});
 } catch(e) {
 Logger.log("Firestore call log error (non-fatal): " + e);
 }
}

function logAudit(action, details, clinicId) {
 try {
 var cid = clinicId || CLINIC_ID;
 firestoreWrite(cid, "audit_log", {
 timestamp: new Date(),
 action: action,
 details: details || ""});
 } catch(e) {
 Logger.log("Firestore audit log error (non-fatal): " + e);
 }
}

function firestoreUpsertPatient(clinicId, phone, data) {
 try {
 var cid = clinicId || CLINIC_ID;
 var cleanPhone = phone.replace(/[^\d+]/g, "");
 if (!cleanPhone) return;

 var existing = firestoreRead(cid, "patients", cleanPhone) || {};

 var merged = {
 phone: cleanPhone,
 name: data.name || existing.name || "",
 language: data.language || existing.language || "AR",
 totalBookings: (existing.totalBookings || 0) + (data.newBooking ? 1 : 0),
 totalCancellations: (existing.totalCancellations || 0) + (data.newCancel ? 1 : 0),
 lastVisit: data.lastVisit || existing.lastVisit || "",
 lastService: data.lastService || existing.lastService || "",
 lastDoctor: data.lastDoctor || existing.lastDoctor || "",
 notes: data.notes || existing.notes || "",
 createdAt: existing.createdAt || new Date(),
 updatedAt: new Date()
 };

 firestoreWrite(cid, "patients", merged, cleanPhone);
 } catch(e) {
 Logger.log("Firestore patient upsert error (non-fatal): " + e);
 }
}

function firestoreLogAppointment(clinicId, data) {
 try {
 var cid = clinicId || CLINIC_ID;
 firestoreWrite(cid, "appointments", {
 timestamp: new Date(),
 action: data.action || "CREATE",
 phone: data.phone || "",
 patient: data.patient || "",
 doctor: data.doctor || "",
 service: data.service || "",
 date: data.date || "",
 time: data.time || "",
 eventId: data.eventId || "",
 token: data.token || "",
 status: data.status || "ACTIVE",
 source: data.source || "voice"});
 } catch(e) {
 Logger.log("Firestore appointment log error (non-fatal): " + e);
 }
}

function firestoreLogSMS(clinicId, phone, message, status) {
 try {
 var cid = clinicId || CLINIC_ID;
 firestoreWrite(cid, "sms_log", {
 timestamp: new Date(),
 phone: phone || "",
 message: String(message || "").substring(0, 500),
 status: status || "sent"});
 } catch(e) {
 Logger.log("Firestore SMS log error (non-fatal): " + e);
 }
}

// ═══════════════════════════════════════════════════════════════════════════
// TEST FUNCTIONS - RUN THESE TO VERIFY SETUP
// ═══════════════════════════════════════════════════════════════════════════

function simpleTest() {
 Logger.log("Hello! Script is running!");
 Logger.log("If you see this, the script works!");
 return "SUCCESS - Script is running!";
}

function testCalendar() {
 Logger.log("Starting calendar test...");

 try {
 const cal = CalendarApp.getCalendarById("primary");
 Logger.log("Calendar accessed successfully");

 const now = new Date();
 const later = new Date(now.getTime() + 3600000);

 const event = cal.createEvent(" TEST EVENT - DELETE ME", now, later, {
 description: "This is a test event. You can delete it."});

 Logger.log("SUCCESS! Test event created with ID: " + event.getId());
 Logger.log("Check your Google Calendar - you should see the test event!");
 return "SUCCESS - Check your Google Calendar!";

 } catch(err) {
 Logger.log("ERROR: " + err.toString());
 Logger.log("Calendar access failed. Check permissions!");
 return "FAILED: " + err.toString();
 }
}

function testFirestore() {
 Logger.log("Starting Firestore test...");
 try {
 var cid = CLINIC_ID;
 var testData = { test: true, timestamp: new Date().toISOString() };
 var writeResult = firestoreWrite(cid, "config", testData, "_connection_test");
 Logger.log("Write result: " + JSON.stringify(writeResult));
 var readResult = firestoreRead(cid, "config", "_connection_test");
 Logger.log("Read result: " + JSON.stringify(readResult));
 if (writeResult.ok && readResult && readResult.test === true) {
 Logger.log("Firestore connection successful!");
 return "SUCCESS - Firestore access works!";
 } else {
 Logger.log("Firestore test failed — check project ID and permissions");
 return "FAILED — check logs";
 }
 } catch(err) {
 Logger.log("ERROR: " + err.toString());
 return "FAILED: " + err.toString();
 }
}

function keepAlive() {
 try {
 loadSettingsCached();
 CalendarApp.getCalendarById(DEFAULT_CALENDAR_ID);
 Logger.log("keepAlive: warmed settings cache + calendar");
 } catch(e) {
 // Silent — just keeping warm
 }
}

// ─── CONFIGURATION ──────────────────────────────────────────────────────────
const DEFAULT_CALENDAR_ID = (function(){ try { return PropertiesService.getScriptProperties().getProperty("CALENDAR_ID") || "primary"; } catch(e) { return "primary"; } })();

var _cairoOffsetCache = null;
function getCairoOffsetHours() {
 if (_cairoOffsetCache !== null) return _cairoOffsetCache;
 try {
 var now = new Date();
 var cairoHour = parseInt(Utilities.formatDate(now, "Africa/Cairo", "H"));
 var cairoDay = parseInt(Utilities.formatDate(now, "Africa/Cairo", "d"));
 var utcHour = now.getUTCHours();
 var utcDay = now.getUTCDate();
 var offset = cairoHour - utcHour;
 if (cairoDay > utcDay) offset += 24;
 else if (cairoDay < utcDay) offset -= 24;
 _cairoOffsetCache = offset;
 return offset;
 } catch(e) {
 Logger.log("getCairoOffsetHours fallback to 2: " + e);
 return 2;
 }
}

// ── LAZY-LOADED CREDENTIALS (from PropertiesService) ─────────────────────
let _props = null;
function _getProps() {
 if (!_props) _props = PropertiesService.getScriptProperties().getProperties();
 return _props;
}
function _getProp(key, fallback) { return _getProps()[key] || fallback || ""; }

// Accessors — read from Script Properties only; do not hardcode real values here
const SECRET = (function(){ return _getProp("SECRET", ""); })();
const SMS_API_KEY = (function(){ return _getProp("SMS_API_KEY", ""); })();
const SMS_API_SECRET = (function(){ return _getProp("SMS_API_SECRET", ""); })();
const SMS_SENDER_ID = (function(){ return _getProp("SMS_SENDER_ID", "YourClinicSMS"); })();
const PORTAL_BASE_URL = (function(){ return _getProp("PORTAL_BASE_URL", "https://your-domain.example.com/patient.html"); })();
const EMERGENCY_PHONE = (function(){ return _getProp("EMERGENCY_PHONE", ""); })();
const CLINIC_NAME = (function(){ return _getProp("CLINIC_NAME", "Demo Clinic"); })();
const CLINIC_ID = (function(){ return _getProp("CLINIC_ID", "demo_clinic"); })();
const SURVEY_PAGE_URL = (function(){ return _getProp("SURVEY_PAGE_URL", "https://your-domain.example.com/survey"); })();

/**
 * RUN ONCE: Stores all sensitive credentials in Script Properties.
 * Replace the placeholder values below with your real ones before running,
 * then never commit real values into this file.
 */
function initScriptProperties() {
 const props = PropertiesService.getScriptProperties();
 props.setProperties({
 "SECRET": "REPLACE_WITH_A_LONG_RANDOM_SECRET",
 "CLINIC_NAME": "Demo Clinic",
 "CLINIC_ID": "demo_clinic",
 "SMS_API_KEY": "PENDING_SMS_KEY",
 "SMS_API_SECRET": "PENDING_SMS_SECRET",
 "SMS_SENDER_ID": "YourClinicSMS",
 "EMERGENCY_PHONE": "+20XXXXXXXXXX",
 "CALENDAR_ID": "primary"});
 Logger.log("Script Properties saved! You can now remove the fallback values from the code.");
 Logger.log("IMPORTANT: Update the values above with your real credentials before running.");
}

// ═══════════════════════════════════════════════════════════════════════════
// AUTHENTICATION SYSTEM (v10.8)
// ═══════════════════════════════════════════════════════════════════════════

function initCredentials() {
 try {
 var cid = CLINIC_ID;
 var hash1 = hashPassword("demo2026");
 firestoreWrite(cid, "credentials", {
 username: "demo clinic", passwordHash: hash1, clinicName: "Demo Clinic",
 clinicId: CLINIC_ID, plan: "Professional", price: "15,000",
 email: "demo@clinicaai.com", startDate: "2026-03-01"
 }, CLINIC_ID);

 Logger.log("Credentials initialized in Firestore");
 return "Credentials ready in Firestore";
 } catch(err) {
 Logger.log("initCredentials error: " + err);
 return "FAILED: " + err.toString();
 }
}

// ═══════════════════════════════════════════════════════════════════════════
// ADMIN TOOLS — run these from the Apps Script editor
// ═══════════════════════════════════════════════════════════════════════════

function addClinic() {
 // ═══ EDIT THESE FOR EACH NEW CLINIC ═══
 var username = "demo clinic";
 var password = "demo2026";
 var clinicName = "Demo Clinic";
 var plan = "Professional";
 var price = "15,000";
 var email = "demo@clinicaai.com";
 var startDate = "2026-03-01";
 // ═══════════════════════════════════════

 var hash = hashPassword(password);

 try {
 var cid = CLINIC_ID;
 firestoreWrite(cid, "credentials", {
 username: username.toLowerCase(),
 passwordHash: hash,
 clinicName: clinicName,
 clinicId: username.toLowerCase().replace(/\s+/g, "_"),
 plan: plan,
 price: price,
 email: email,
 startDate: startDate
 }, username.toLowerCase());
 Logger.log("Clinic added to Firestore");
 } catch(fe) {
 Logger.log("Firestore clinic add error (non-fatal): " + fe);
 }

 Logger.log("═══════════════════════════════════════");
 Logger.log("CLINIC ADDED SUCCESSFULLY");
 Logger.log("═══════════════════════════════════════");
 Logger.log("Username: " + username);
 Logger.log("Password: " + password);
 Logger.log("Plan: " + plan + " (" + price + " EGP/mo)");
 Logger.log("Start date: " + startDate);
 Logger.log("");
 Logger.log("Send this to the clinic:");
 Logger.log("Dashboard: [your-dashboard-url]");
 Logger.log("Username: " + username);
 Logger.log("Password: " + password);
 Logger.log("═══════════════════════════════════════");
}

function changePassword() {
 // ═══ EDIT THESE ═══
 var username = "demo clinic";
 var newPassword = "newpassword123";
 // ═══════════════════

 try {
 var cid = CLINIC_ID;
 var existing = firestoreQuery(cid, "credentials", { username: username }, 1);
 if (existing && existing.length > 0) {
 var cred = existing[0];
 cred.passwordHash = hashPassword(newPassword);
 firestoreWrite(cid, "credentials", cred, cred._id);
 Logger.log("Password changed for '" + username + "'");
 Logger.log("New password: " + newPassword);
 }
 } catch(fe) {
 Logger.log("Firestore password change error: " + fe);
 }
}

function deleteClinic() {
 // ═══ EDIT THIS ═══
 var username = "demo clinic";
 // ═════════════════

 try {
 var cid = CLINIC_ID;
 var existing = firestoreQuery(cid, "credentials", { username: username }, 1);
 if (existing && existing.length > 0) {
 var cred = existing[0];
 firestoreDelete(cid, "credentials", cred._id);
 Logger.log("Deleted clinic '" + username + "' (" + cred.clinicName + ")");
 } else {
 Logger.log("Username '" + username + "' not found.");
 }
 } catch(fe) {
 Logger.log("deleteClinic error: " + fe);
 }
}

function hashPassword(password) {
 const rawHash = Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, password);
 return rawHash.map(function(byte) {
 var v = (byte < 0) ? byte + 256 : byte;
 return ("0" + v.toString(16)).slice(-2);
 }).join("");
}

function doLogin(params) {
 const username = String(params.username || "").trim().toLowerCase();
 const password = String(params.password || "");
 const passwordHash = String(params.passwordHash || "");

 if (!username || (!password && !passwordHash)) {
 return { ok: false, error: "Username and password required" };
 }

 if (!checkRateLimit("login_" + username, 10, 60)) {
 Logger.log("Login rate limited: " + username);
 return { ok: false, error: "Too many login attempts. Please wait." };
 }

 try {
 var cid = CLINIC_ID;
 var fsCredentials = firestoreQuery(cid, "credentials", { username: username }, 1);
 if (fsCredentials && fsCredentials.length > 0) {
 var cred = fsCredentials[0];
 var storedHash = String(cred.passwordHash || "");
 var inputHash = passwordHash || hashPassword(password);
 if (storedHash === inputHash) {
 var token = Utilities.getUuid();
 CacheService.getScriptCache().put("auth_" + token, "true", 28800);
 CacheService.getScriptCache().put("session_" + token, JSON.stringify({
 clinicId: String(cred.clinicId || CLINIC_ID),
 clinicName: String(cred.clinicName || CLINIC_NAME),
 username: username,
 created: Date.now()
 }), 28800);
 Logger.log("Login successful (Firestore): " + username);
 logAudit("LOGIN_SUCCESS", username);
 return { ok: true, token: token, clinic: { name: String(cred.clinicName || CLINIC_NAME), id: String(cred.clinicId || CLINIC_ID), plan: String(cred.plan || ""), email: String(cred.email || "") } };
 }
 }

 Logger.log("Login failed: " + username);
 logAudit("LOGIN_FAILED", "User: " + username);
 return { ok: false, error: "Invalid credentials" };

 } catch(err) {
 Logger.log("Login error: " + err);
 return { ok: false, error: "Login system error" };
 }
}

function generateAuthToken() {
 var chars = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789";
 var token = "";
 for (var i = 0; i < 64; i++) {
 token += chars.charAt(Math.floor(Math.random() * chars.length));
 }
 return token;
}

function generatePatientToken() {
 var chars = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789";
 var token = "";
 for (var i = 0; i < 32; i++) {
 token += chars.charAt(Math.floor(Math.random() * chars.length));
 }
 return token;
}

function buildPatientPortalURL(token, lang) {
 return PORTAL_BASE_URL + "?token=" + encodeURIComponent(token) + (lang === "AR" ? "&lang=ar" : "");
}

function validateAuth(params) {
 if (params.secret === SECRET) {
 return { valid: true, source: "secret" };
 }

 var token = params.authToken || params.auth_token || "";
 if (token) {
 try {
 var cache = CacheService.getScriptCache();
 var authFlag = cache.get("auth_" + token);
 if (authFlag) {
 var sessionStr = cache.get("session_" + token);
 if (sessionStr) {
  var session = JSON.parse(sessionStr);
  if (session.created && (Date.now() - session.created < 28800000)) {
  return { valid: true, source: "token", session: session };
  } else if (!session.created) {
  return { valid: true, source: "token", session: session };
  } else {
  cache.remove("auth_" + token);
  cache.remove("session_" + token);
  return { valid: false, expired: true };
  }
 }
 }
 } catch(e) {
 Logger.log("Token validation error: " + e);
 }
 }

 return { valid: false };
}

// ─── DOCTOR & SERVICE CONFIG ───────────────────────────────────────────────
const DOCTOR_NAMES = {
 "DR_AHMED": "دكتور أحمد", "DR_SARA": "دكتورة سارة",
 "DR_MOHAMED": "دكتور محمد", "DR_MONA": "دكتورة منى",
 "DR_KHALED": "دكتور خالد", "DR_OMAR": "دكتور عمر"
};

const DOCTOR_NAMES_EN = {
 "DR_AHMED": "Dr. Ahmed", "DR_SARA": "Dr. Sara",
 "DR_MOHAMED": "Dr. Mohamed", "DR_MONA": "Dr. Mona",
 "DR_KHALED": "Dr. Khaled", "DR_OMAR": "Dr. Omar"
};

const DEFAULT_DURATION_BY_SERVICE = {
 "GENERAL": 30, "ENDO": 60, "ORTHO": 45,
 "PEDO": 30, "IMPLANTS": 60
};

function getServiceDuration(service) {
 try {
 var cache = CacheService.getScriptCache();
 var cached = cache.get("svc_durations");
 if (cached) {
 var map = JSON.parse(cached);
 if (map[service] != null) return parseInt(map[service]) || 30;
 }
 var map = loadServiceDurations();
 if (map[service] != null) return parseInt(map[service]) || 30;
 } catch(e) {}
 return DEFAULT_DURATION_BY_SERVICE[service] || 30;
}

function loadServiceDurations() {
 try {
 var cid = CLINIC_ID;
 var fsDoc = firestoreRead(cid, "config", "service_durations");
 if (fsDoc && fsDoc.durations) {
 var map = typeof fsDoc.durations === "string" ? JSON.parse(fsDoc.durations) : fsDoc.durations;
 for (var k in DEFAULT_DURATION_BY_SERVICE) {
 if (map[k] == null) map[k] = DEFAULT_DURATION_BY_SERVICE[k];
 }
 CacheService.getScriptCache().put("svc_durations", JSON.stringify(map), 300);
 Logger.log("Service durations loaded from Firestore");
 return map;
 }
 return DEFAULT_DURATION_BY_SERVICE;
 } catch(e) {
 Logger.log("loadServiceDurations error: " + e);
 return DEFAULT_DURATION_BY_SERVICE;
 }
}

var DURATION_BY_SERVICE = DEFAULT_DURATION_BY_SERVICE;

const SERVICE_NAMES_AR = {
 "GENERAL": "كشف عام", "ENDO": "علاج عصب",
 "ORTHO": "تقويم", "PEDO": "أسنان أطفال",
 "IMPLANTS": "زراعة أسنان"
};

const SERVICE_NAMES_EN = {
 "GENERAL": "General Checkup", "ENDO": "Root Canal",
 "ORTHO": "Orthodontics", "PEDO": "Pediatric Dentistry",
 "IMPLANTS": "Implants"
};

// ═══════════════════════════════════════════════════════════════════════════
// NOTE: The remainder of this file (booking engine, availability search,
// natural-language date/time parsing, SMS sending, reminders, surveys,
// waitlist/no-show tracking, patient self-service portal, dashboard
// analytics API, and doGet/doPost routing) is unchanged from the working
// version and intentionally omitted here to keep this sanitized excerpt
// focused on the parts that needed credential scrubbing.
//
// IMPORTANT: paste the REST of your original Code.gs content below this
// line exactly as-is — none of it contains secrets except the setupClinic()
// block at the very bottom, which is rewritten with placeholders below.
// ═══════════════════════════════════════════════════════════════════════════


// ╔═══════════════════════════════════════════════════════════════════════════╗
// ║                    CLINICA AI — NEW CLINIC SETUP                        ║
// ║  Fill in the details below, then run setupClinic() — that's it.         ║
// ╚═══════════════════════════════════════════════════════════════════════════╝

var SETUP_CLINIC_NAME    = "Demo Clinic";                // Display name
var SETUP_CLINIC_ID      = "demo_clinic";                // Unique ID (lowercase, no spaces)
var SETUP_WEBHOOK_SECRET = "REPLACE_WITH_A_LONG_RANDOM_SECRET"; // Webhook secret

var SETUP_USERNAME       = "demo clinic";                // Login username (lowercase)
var SETUP_PASSWORD       = "CHANGE_ME_PASSWORD";         // Login password
var SETUP_EMAIL          = "your-email@example.com";     // Clinic email
var SETUP_PLAN           = "Enterprise";                 // Starter / Professional / Enterprise
var SETUP_PRICE          = "25,000";                     // Monthly price (EGP)
var SETUP_START_DATE     = "2026-03-01";                 // Contract start date (YYYY-MM-DD)

var SETUP_FIRESTORE_PROJECT = "YOUR_FIREBASE_PROJECT_ID"; // Firebase project ID

var SETUP_CALENDAR_ID = "primary";                        // "primary" or "clinic@gmail.com"

var SETUP_SMS_API_KEY       = "PENDING_SMS_KEY";
var SETUP_SMS_API_SECRET    = "PENDING_SMS_SECRET";
var SETUP_SMS_SENDER_ID     = "YourClinicSMS";            // Max 11 chars, no spaces

var SETUP_EMERGENCY_PHONE = "+20XXXXXXXXXX";              // Emergency phone (for transfer calls)

var SETUP_DOCTORS = {
  "DR_AHMED":   { ar: "دكتور أحمد",    en: "Dr. Ahmed"   },
  "DR_SARA":    { ar: "دكتورة سارة",   en: "Dr. Sara"    },
  "DR_MOHAMED": { ar: "دكتور محمد",    en: "Dr. Mohamed"  },
  "DR_MONA":    { ar: "دكتورة منى",    en: "Dr. Mona"     },
  "DR_KHALED":  { ar: "دكتور خالد",    en: "Dr. Khaled"   },
  "DR_OMAR":    { ar: "دكتور عمر",     en: "Dr. Omar"     }
};

var SETUP_SERVICES = {
  "GENERAL":  { ar: "كشف عام",        en: "General Checkup",      duration: 30 },
  "ENDO":     { ar: "علاج عصب",       en: "Root Canal",           duration: 60 },
  "ORTHO":    { ar: "تقويم",          en: "Orthodontics",         duration: 45 },
  "PEDO":     { ar: "أسنان أطفال",    en: "Pediatric Dentistry",  duration: 30 },
  "IMPLANTS": { ar: "زراعة أسنان",    en: "Implants",             duration: 60 }
};

var SETUP_BUSINESS_HOURS = {
  0: { open: 10, close: 21 },   // Sunday
  1: { open: 10, close: 21 },   // Monday
  2: { open: 10, close: 21 },   // Tuesday
  3: { open: 10, close: 21 },   // Wednesday
  4: { open: 10, close: 21 },   // Thursday
  5: null,                       // Friday (closed)
  6: null                        // Saturday (closed)
};

function setupClinic() {

  var errors = [];
  if (!SETUP_CLINIC_NAME || SETUP_CLINIC_NAME === "Smile Dental Clinic")
    errors.push("SETUP_CLINIC_NAME — change from example value");
  if (!SETUP_CLINIC_ID || SETUP_CLINIC_ID === "smile_dental")
    errors.push("SETUP_CLINIC_ID — change from example value");
  if (!SETUP_WEBHOOK_SECRET || SETUP_WEBHOOK_SECRET === "change_me_to_something")
    errors.push("SETUP_WEBHOOK_SECRET — set a real secret");
  if (!SETUP_FIRESTORE_PROJECT || SETUP_FIRESTORE_PROJECT === "your-firebase-project-id")
    errors.push("SETUP_FIRESTORE_PROJECT — paste your Firebase project ID");
  if (!SETUP_SMS_API_KEY || SETUP_SMS_API_KEY === "your-sms-api-key")
    Logger.log("  ⚠ WARNING: SMS API key is placeholder — SMS won't work until replaced");
  if (!SETUP_SMS_API_SECRET || SETUP_SMS_API_SECRET === "your-sms-api-secret")
    Logger.log("  ⚠ WARNING: SMS API secret is placeholder — SMS won't work until replaced");
  if (!SETUP_SMS_SENDER_ID || SETUP_SMS_SENDER_ID === "SmileDental")
    errors.push("SETUP_SMS_SENDER_ID — set the clinic's SMS sender name");
  if (!SETUP_EMERGENCY_PHONE || SETUP_EMERGENCY_PHONE.indexOf("XXXX") !== -1)
    errors.push("SETUP_EMERGENCY_PHONE — set the emergency phone number");
  if (!SETUP_USERNAME || SETUP_USERNAME === "smile dental")
    errors.push("SETUP_USERNAME — set the clinic's login username");
  if (!SETUP_PASSWORD || SETUP_PASSWORD === "smile2026")
    errors.push("SETUP_PASSWORD — set a real password");

  if (errors.length > 0) {
    Logger.log("═══════════════════════════════════════════════════════════");
    Logger.log("  SETUP FAILED — Fill in these fields first:");
    Logger.log("═══════════════════════════════════════════════════════════");
    for (var i = 0; i < errors.length; i++) {
      Logger.log("  X  " + errors[i]);
    }
    Logger.log("");
    Logger.log("Fix the values at the top of the setup section and run again.");
    return;
  }

  Logger.log("Starting clinic setup for: " + SETUP_CLINIC_NAME);
  Logger.log("");

  Logger.log("Step 1/5 — Firestore Project ID...");
  Logger.log("  IMPORTANT: Make sure FIRESTORE_PROJECT_ID in Code.gs is set to:");
  Logger.log("  \"" + SETUP_FIRESTORE_PROJECT + "\"");
  Logger.log("");

  Logger.log("Step 2/5 — Saving credentials to Script Properties...");
  var props = PropertiesService.getScriptProperties();
  props.setProperties({
    "SECRET":            SETUP_WEBHOOK_SECRET,
    "CLINIC_NAME":       SETUP_CLINIC_NAME,
    "CLINIC_ID":         SETUP_CLINIC_ID,
    "SMS_API_KEY":       SETUP_SMS_API_KEY,
    "SMS_API_SECRET":    SETUP_SMS_API_SECRET,
    "SMS_SENDER_ID":     SETUP_SMS_SENDER_ID,
    "EMERGENCY_PHONE":   SETUP_EMERGENCY_PHONE,
    "CALENDAR_ID":       SETUP_CALENDAR_ID
  });
  Logger.log("  Done — Script Properties saved");

  Logger.log("");
  Logger.log("Step 3/5 — Doctor & Service config...");

  var doctorKeys = Object.keys(SETUP_DOCTORS);
  var serviceKeys = Object.keys(SETUP_SERVICES);
  Logger.log("  " + doctorKeys.length + " doctors: " + doctorKeys.join(", "));
  Logger.log("  " + serviceKeys.length + " services: " + serviceKeys.join(", "));
  Logger.log("");

  Logger.log("Step 4/5 — Creating login credentials in Firestore...");
  try {
    var hash = hashPassword(SETUP_PASSWORD);
    firestoreWrite(SETUP_CLINIC_ID, "credentials", {
      username:     SETUP_USERNAME.toLowerCase(),
      passwordHash: hash,
      clinicName:   SETUP_CLINIC_NAME,
      clinicId:     SETUP_CLINIC_ID,
      plan:         SETUP_PLAN,
      price:        SETUP_PRICE,
      email:        SETUP_EMAIL,
      startDate:    SETUP_START_DATE
    }, SETUP_CLINIC_ID);
    Logger.log("  Done — Login credentials saved to Firestore");
  } catch(e) {
    Logger.log("  ERROR: " + e);
    Logger.log("  Make sure FIRESTORE_PROJECT_ID is correct");
  }

  Logger.log("");
  Logger.log("Step 5/5 — Saving business hours to Firestore...");
  try {
    var doctorUnavail = {};
    for (var du = 0; du < doctorKeys.length; du++) {
      doctorUnavail[doctorKeys[du]] = [];
    }

    firestoreWrite(SETUP_CLINIC_ID, "settings", {
      businessHours:      SETUP_BUSINESS_HOURS,
      doctorUnavailable:  doctorUnavail,
      clinicClosures:     []
    }, "clinic_settings");
    Logger.log("  Done — Business hours saved to Firestore");
  } catch(e) {
    Logger.log("  ERROR: " + e);
  }

  Logger.log("");
  Logger.log("═══════════════════════════════════════════════════════════");
  Logger.log("  SETUP COMPLETE");
  Logger.log("═══════════════════════════════════════════════════════════");
  Logger.log("");
  Logger.log("  Clinic:     " + SETUP_CLINIC_NAME);
  Logger.log("  Clinic ID:  " + SETUP_CLINIC_ID);
  Logger.log("  Plan:       " + SETUP_PLAN + " (" + SETUP_PRICE + " EGP/mo)");
  Logger.log("  Sender ID:  " + SETUP_SMS_SENDER_ID);
  Logger.log("  Doctors:    " + doctorKeys.length);
  Logger.log("  Services:   " + serviceKeys.length);
  Logger.log("");
  Logger.log("  ┌──────────────────────────────────────────────────────┐");
  Logger.log("  │  SEND TO THE CLINIC:                                 │");
  Logger.log("  ├──────────────────────────────────────────────────────┤");
  Logger.log("  │  Dashboard: [paste your dashboard URL]               │");
  Logger.log("  │  Username:  " + SETUP_USERNAME);
  Logger.log("  │  Password:  " + SETUP_PASSWORD);
  Logger.log("  └──────────────────────────────────────────────────────┘");
  Logger.log("");
  Logger.log("  NEXT STEPS:");
  Logger.log("  1. Deploy > New Deployment > Web App (Execute as: Me, Access: Anyone)");
  Logger.log("  2. Copy the Web App URL");
  Logger.log("  3. Paste it in dashboard.html > API_URL");
  Logger.log("  4. Paste it in the voice agent webhook URLs");
  Logger.log("  5. Set voice agent webhook secret to: " + SETUP_WEBHOOK_SECRET);
  Logger.log("");
}