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
  DIRECTORY: 'Customer Directory'
};

// Column order for the Invoices tab (1-indexed to match Sheets ranges).
const INVOICE_COLS = {
  INVOICE_NO: 1,
  CUSTOMER: 2,
  CUSTOMER_EMAIL: 3,
  INVOICE_DATE: 4,
  DUE_DATE: 5,
  OUTSTANDING_AMOUNT: 6,
  STATUS: 7,
  DAYS_OVERDUE: 8,
  STAGE: 9,
  LAST_REMINDER_DATE: 10,
  LAST_REMINDER_STAGE: 11,
  REMINDER_COUNT: 12
};

const INVOICE_HEADERS = [
  'Invoice No', 'Customer', 'Customer Email', 'Invoice Date', 'Due Date',
  'Outstanding Amount', 'Status', 'Days Overdue', 'Stage',
  'Last Reminder Date', 'Last Reminder Stage', 'Reminder Count'
];

const LOG_HEADERS = [
  'Timestamp', 'Invoice No', 'Customer', 'Email To', 'Stage',
  'Template Used', 'Amount Outstanding', 'Sent By', 'Notes'
];

const APPROVAL_HEADERS = [
  'Queued Date', 'Customer', 'Email To', 'Invoice List', 'Total Outstanding',
  'Approve', 'Sent', 'Sent Date'
];

const DIRECTORY_HEADERS = ['Customer', 'Customer Email'];

const IMPORT_HEADERS = [
  'Vno', 'Date', 'Age', 'Account', 'Debit', 'AgeAmount', 'CreditPeriod', 'DueDate'
];

// Settings tab is a simple Key | Value sheet. Keys are looked up by name so
// rows can be reordered without breaking the script.
const SETTINGS_KEYS = {
  TEAM_EMAIL: 'Team Notification Email',
  SEND_TIME: 'Send Time (24h, e.g. 09:00)',
  STAGE1_THRESHOLD: 'Stage 1 Threshold (days overdue)',
  STAGE2_THRESHOLD: 'Stage 2 Threshold (days overdue)',
  STAGE3_THRESHOLD: 'Stage 3 Threshold (days overdue)',
  REPEAT_INTERVAL: 'Repeat Interval (days)',
  TEST_MODE: 'Test Mode (TRUE/FALSE)',
  DRY_RUN: 'Dry Run (TRUE/FALSE)',
  SENDER_NAME: 'Sender Display Name'
};

const STATUS = {
  PAID: 'Paid',
  PARTIAL: 'Partial',
  UNPAID: 'Unpaid',
  DISPUTED: 'Disputed'
};
