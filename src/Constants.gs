/**
 * Constants.gs
 * Central place for sheet names and column layouts. If you rename a tab or
 * add/remove a column, update it here and the rest of the script follows.
 */

const SHEET = {
  IMPORT: 'Streamline Import',
  INVOICES: 'Invoices',
  LOG: 'Follow-up Log',
  TEMPLATES: 'Templates',
  SETTINGS: 'Settings',
  APPROVALS: 'Pending Approvals',
  DIRECTORY: 'Customer Directory',
  EXCLUSIONS: 'Exclusions'
};

// Column order for the Invoices tab (1-indexed to match Sheets ranges).
const INVOICE_COLS = {
  INVOICE_NO: 1,
  CUSTOMER: 2,
  CUSTOMER_EMAIL: 3,
  INVOICE_DATE: 4,
  DUE_DATE: 5,
  OUTSTANDING_AMOUNT: 6,
  LEDGER_BALANCE: 7,
  STATUS: 8,
  DAYS_OVERDUE: 9,
  STAGE: 10,
  EXECUTIVE: 11,
  UNIT: 12,
  LAST_REMINDER_DATE: 13,
  LAST_REMINDER_STAGE: 14,
  REMINDER_COUNT: 15
};

const INVOICE_HEADERS = [
  'Invoice No', 'Customer', 'Customer Email', 'Invoice Date', 'Due Date',
  'Outstanding Amount', 'Ledger Balance', 'Status', 'Days Overdue', 'Stage',
  'Executive', 'Unit', 'Last Reminder Date', 'Last Reminder Stage', 'Reminder Count'
];

const LOG_HEADERS = [
  'Timestamp', 'Invoice No', 'Customer', 'Email To', 'Stage',
  'Template Used', 'Amount Outstanding', 'Executive', 'Unit', 'Sent By', 'Notes'
];

const APPROVAL_HEADERS = [
  'Queued Date', 'Customer', 'Email To', 'Invoice List', 'Total Outstanding',
  'Approve', 'Sent', 'Sent Date'
];

const DIRECTORY_HEADERS = ['Customer', 'Customer Email'];

const EXCLUSION_HEADERS = ['Account or Invoice No', 'Reason', 'Added By', 'Date Added'];

// Exact column order of the Streamline "On Account Receivables Detailed with
// Ageing" export. Keep this in sync with whatever Streamline actually hands
// you — if a column gets added/removed/reordered, this is the only place
// that needs to change; everything downstream reads by header name via the
// Invoices tab formulas, not by position.
const IMPORT_HEADERS = [
  'S No', 'Vno', 'Date', 'Age', 'Account', 'Debit', 'AgeAmount',
  '<30', '><45', '><90', '><360', '>360',
  'DueDays', 'CreditPeriod', 'DueDate',
  'OverDueDays', 'OverDueAmt', 'LedgerBalance', 'Executive', 'Unit'
];

// Settings tab is a simple Key | Value sheet. Keys are looked up by name so
// rows can be reordered without breaking the script.
const SETTINGS_KEYS = {
  TEAM_EMAIL: 'Team Notification Email',
  ESCALATION_EMAIL: "Escalation Email (Priyanka Ma'am)",
  SEND_TIME: 'Send Time (24h, e.g. 09:00)',
  STAGE1_THRESHOLD: 'Stage 1 Threshold (days overdue)',
  STAGE2_THRESHOLD: 'Stage 2 Threshold (days overdue)',
  STAGE3_THRESHOLD: 'Stage 3 Threshold (days overdue)',
  HIGH_VALUE_THRESHOLD: 'High-Value Escalation Threshold (Rs.)',
  REPEAT_INTERVAL: 'Repeat Interval (days)',
  TEST_MODE: 'Test Mode (TRUE/FALSE)',
  DRY_RUN: 'Dry Run (TRUE/FALSE)',
  SENDER_NAME: 'Sender Display Name'
};

const STATUS = {
  PAID: 'Paid',
  NOT_DUE: 'Not Due',
  UNPAID: 'Unpaid',
  DISPUTED: 'Disputed'
};
