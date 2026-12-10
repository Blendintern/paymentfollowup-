/**
 * Utils.gs
 * Small stateless helpers shared by the rest of the project.
 */

/**
 * Parses a number that may be formatted with Indian digit grouping
 * (e.g. "2,60,780.000") or may already be a plain JS number (typical when
 * the cell is formatted as a number rather than text). Returns 0 for blanks.
 */
function parseIndianNumber(value) {
  if (value === '' || value === null || value === undefined) return 0;
  if (typeof value === 'number') return value;
  var cleaned = String(value).replace(/[,\s₹]/g, '').trim();
  if (cleaned === '' || cleaned === '-') return 0;
  var n = Number(cleaned);
  return isNaN(n) ? 0 : n;
}

function isValidEmail(value) {
  if (!value) return false;
  var s = String(value).trim();
  // Deliberately simple: good enough to catch blanks, typos and placeholder
  // text without rejecting legitimate business addresses.
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(s);
}

/**
 * Normalizes a cell value that should be a Date into a Date object, or null.
 * Handles both a real Sheets Date (common once pasted into a date-formatted
 * column) and a raw "DD-MM-YYYY" string exactly as Streamline exports it —
 * JS's own Date parser would misread "31-08-2026" as month 31 and fail, or
 * silently read it US-style, so the DD-MM-YYYY form is matched explicitly.
 */
function toDateOrNull(value) {
  if (!value) return null;
  if (value instanceof Date) return value;
  var s = String(value).trim();
  var m = s.match(/^(\d{1,2})-(\d{1,2})-(\d{4})$/);
  if (m) {
    var d = new Date(Number(m[3]), Number(m[2]) - 1, Number(m[1]));
    return isNaN(d.getTime()) ? null : d;
  }
  var generic = new Date(s);
  return isNaN(generic.getTime()) ? null : generic;
}

/** Whole days between two dates, ignoring time-of-day. */
function daysBetween(from, to) {
  var MS_PER_DAY = 24 * 60 * 60 * 1000;
  var a = new Date(from.getFullYear(), from.getMonth(), from.getDate());
  var b = new Date(to.getFullYear(), to.getMonth(), to.getDate());
  return Math.round((b - a) / MS_PER_DAY);
}

function formatDate(date) {
  if (!date) return '';
  return Utilities.formatDate(date, Session.getScriptTimeZone(), 'dd-MMM-yyyy');
}

function formatMoney(amount) {
  // en-IN locale gives the 2-2-3 Indian digit grouping (e.g. 2,60,780).
  return Number(amount || 0).toLocaleString('en-IN', { maximumFractionDigits: 0 });
}

/**
 * Reads a sheet into an array of row objects keyed by header name, plus the
 * 1-indexed sheet row number (rowNum) so callers can write updates back.
 * Assumes row 1 is the header row.
 */
function readSheetAsObjects(sheet) {
  var lastRow = sheet.getLastRow();
  var lastCol = sheet.getLastColumn();
  if (lastRow < 2) return [];
  var headers = sheet.getRange(1, 1, 1, lastCol).getValues()[0];
  var values = sheet.getRange(2, 1, lastRow - 1, lastCol).getValues();
  return values.map(function (row, i) {
    var obj = { rowNum: i + 2 };
    headers.forEach(function (h, idx) {
      obj[h] = row[idx];
    });
    return obj;
  });
}

/** Reads the Settings tab (Key | Value) into a plain object. */
function readSettings() {
  var sheet = getOrCreateSheet_(SHEET.SETTINGS);
  var values = sheet.getDataRange().getValues();
  var out = {};
  for (var i = 1; i < values.length; i++) {
    var key = values[i][0];
    if (key) out[key] = values[i][1];
  }
  return {
    teamEmail: out[SETTINGS_KEYS.TEAM_EMAIL],
    escalationEmail: out[SETTINGS_KEYS.ESCALATION_EMAIL],
    sendTime: out[SETTINGS_KEYS.SEND_TIME] || '09:00',
    stage1Threshold: Number(out[SETTINGS_KEYS.STAGE1_THRESHOLD]) || 1,
    stage2Threshold: Number(out[SETTINGS_KEYS.STAGE2_THRESHOLD]) || 4,
    stage3Threshold: Number(out[SETTINGS_KEYS.STAGE3_THRESHOLD]) || 15,
    highValueThreshold: Number(out[SETTINGS_KEYS.HIGH_VALUE_THRESHOLD]) || 200000,
    repeatIntervalDays: Number(out[SETTINGS_KEYS.REPEAT_INTERVAL]) || 7,
    testMode: String(out[SETTINGS_KEYS.TEST_MODE]).toUpperCase() === 'TRUE',
    dryRun: String(out[SETTINGS_KEYS.DRY_RUN]).toUpperCase() === 'TRUE',
    senderName: out[SETTINGS_KEYS.SENDER_NAME] || 'Accounts Team'
  };
}

function getOrCreateSheet_(name) {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var sheet = ss.getSheetByName(name);
  if (!sheet) sheet = ss.insertSheet(name);
  return sheet;
}

/**
 * Reads the Exclusions tab into a Set of trimmed account/invoice identifiers
 * so callers can do an O(1) lookup per invoice row.
 */
function readExclusionSet_() {
  var sheet = getOrCreateSheet_(SHEET.EXCLUSIONS);
  var rows = readSheetAsObjects(sheet);
  var set = {};
  rows.forEach(function (r) {
    var key = String(r['Account or Invoice No'] || '').trim();
    if (key) set[key] = true;
  });
  return set;
}
