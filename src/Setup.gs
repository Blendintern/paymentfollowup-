/**
 * Setup.gs
 * Run setupSpreadsheet() ONCE (via the custom menu or the script editor) on
 * a fresh Google Sheet to create every tab, header, formula, named range and
 * sample row described in the setup guide. Safe to re-run: it will not wipe
 * a tab that already has data in it, it only creates what's missing.
 */

function setupSpreadsheet() {
  var ss = SpreadsheetApp.getActiveSpreadsheet();

  // Settings first: it creates the named ranges (Stage1Threshold, etc.)
  // that the Invoices tab formulas below depend on.
  setupSettingsTab_(ss);
  setupStreamlineImportTab_(ss);
  setupCustomerDirectoryTab_(ss);
  setupExclusionsTab_(ss);
  setupInvoicesTab_(ss);
  setupFollowUpLogTab_(ss);
  setupTemplatesTab_(ss);
  setupPendingApprovalsTab_(ss);

  // Drop the default "Sheet1" if it's still empty and unused.
  var sheet1 = ss.getSheetByName('Sheet1');
  if (sheet1 && ss.getSheets().length > 1 && sheet1.getLastRow() === 0) {
    ss.deleteSheet(sheet1);
  }

  SpreadsheetApp.getUi().alert(
    'Setup complete. Review the "Settings" tab, fill in your team and ' +
    'escalation email, then paste a Streamline export into "Streamline Import".'
  );
}

/** Adds `days` (may be negative) to today and returns a Date. */
function addDays_(days) {
  var d = new Date();
  d.setDate(d.getDate() + days);
  return d;
}

function setupStreamlineImportTab_(ss) {
  var sheet = ss.getSheetByName(SHEET.IMPORT);
  var isNew = !sheet;
  if (isNew) sheet = ss.insertSheet(SHEET.IMPORT);
  if (sheet.getLastRow() > 0) return; // already populated, leave it alone

  sheet.getRange(1, 1, 1, IMPORT_HEADERS.length).setValues([IMPORT_HEADERS]).setFontWeight('bold');
  sheet.setFrozenRows(1);

  // Sample rows mimicking the real "On Account Receivables Detailed with
  // Ageing" export columns and formatting (Indian digit-grouped text
  // amounts with trailing .000, DD-MM-YYYY-style dates). Each row is built
  // from the overdue-days figure it's meant to demonstrate, so the demo
  // stays internally consistent as "today" moves.
  function bucket(amt, overDueDays) {
    // Puts the full amount in whichever ageing bucket it belongs in; this
    // mirrors what Streamline shows but isn't read by the script.
    if (overDueDays <= 0) return ['0.000', '0.000', '0.000', '0.000', '0.000'];
    if (overDueDays <= 30) return [amt, '0.000', '0.000', '0.000', '0.000'];
    if (overDueDays <= 45) return ['0.000', amt, '0.000', '0.000', '0.000'];
    if (overDueDays <= 90) return ['0.000', '0.000', amt, '0.000', '0.000'];
    if (overDueDays <= 360) return ['0.000', '0.000', '0.000', amt, '0.000'];
    return ['0.000', '0.000', '0.000', '0.000', amt];
  }

  function row(sNo, vno, account, executive, unit, creditPeriod, overDueDays, overDueAmt, ledgerBalance) {
    var dueDate = addDays_(-overDueDays);
    var invoiceDate = new Date(dueDate);
    invoiceDate.setDate(invoiceDate.getDate() - creditPeriod);
    var amtText = overDueAmt > 0 ? formatMoney(overDueAmt) + '.000' : '0.000';
    var ledgerText = formatMoney(ledgerBalance) + '.000';
    var debitText = formatMoney(Math.max(overDueAmt, ledgerBalance)) + '.000';
    return [sNo, vno, invoiceDate, overDueDays, account, debitText, amtText]
      .concat(bucket(amtText, overDueDays))
      .concat([creditPeriod + '.000', creditPeriod, dueDate, overDueDays, amtText, ledgerText, executive, unit]);
  }

  var rows = [
    row(1, 'SI-G-CV-CDV-398', '98 Latro Irrigation Systems', 'Nand Kumar', 'Unit-4', 30, 68, 426000, 426000), // Stage 3 + high value
    row(2, 'SI-G-BUR-4965', '47 Latro Irrigation Systems', 'Nand Kumar', 'Unit-4', 30, 9, 42380, 48720), // Stage 2
    row(3, 'SI-G-BUR-6042', '12 GreenField Agro', 'Priya Shah', 'Unit-3', 30, 2, 18500, 18500), // Stage 1
    row(4, 'SI-G-CV-CDV-410', '98 Latro Irrigation Systems', 'Nand Kumar', 'Unit-4', 30, -26, 0, 64000), // Not yet due (second invoice, same customer as row 1)
    row(5, 'SI-G-CV-CDV-420', '55 BlueWave Textiles', 'Priya Shah', 'Unit-3', 30, 40, 0, 0), // Fully paid
    row(6, 'SI-G-BUR-7000', '30 Orchid Hospitality', 'Nand Kumar', 'Unit-4', 30, 20, 95000, 95000), // Mark Disputed manually
    row(7, 'SI-G-BUR-7100', '21 Silverline Foods', 'Priya Shah', 'Unit-3', 30, 25, 60000, 60000), // Listed in Exclusions tab
    row(8, 'SI-G-CV-CDV-501', '66 Metro Hardware', 'Nand Kumar', 'Unit-4', 30, 5, 22000, 22000), // Missing email -> Needs attention
    row(9, 'SI-G-BUR-7200', '12 GreenField Agro', 'Priya Shah', 'Unit-3', 30, 60, 210000, 210000) // Second invoice for GreenField Agro -> backlog rule
  ];

  sheet.getRange(2, 1, rows.length, IMPORT_HEADERS.length).setValues(rows);
  sheet.getRange(2, 3, rows.length, 1).setNumberFormat('dd-mmm-yyyy'); // Date
  sheet.getRange(2, 15, rows.length, 1).setNumberFormat('dd-mmm-yyyy'); // DueDate
  sheet.autoResizeColumns(1, IMPORT_HEADERS.length);
}

function setupCustomerDirectoryTab_(ss) {
  var sheet = ss.getSheetByName(SHEET.DIRECTORY);
  if (!sheet) sheet = ss.insertSheet(SHEET.DIRECTORY);
  if (sheet.getLastRow() > 0) return;

  sheet.getRange(1, 1, 1, DIRECTORY_HEADERS.length).setValues([DIRECTORY_HEADERS]).setFontWeight('bold');
  sheet.setFrozenRows(1);
  // Keyed on the exact "Account" text from the Streamline export (leading
  // code + name). Paste new rows here as new accounts appear — see README.
  var rows = [
    ['98 Latro Irrigation Systems', 'accounts@latroirrigation.example'],
    ['47 Latro Irrigation Systems', 'accounts@latroirrigation.example'],
    ['12 GreenField Agro', 'billing@greenfieldagro.example'],
    ['55 BlueWave Textiles', 'finance@bluewavetextiles.example'],
    ['30 Orchid Hospitality', 'accounts@orchidhospitality.example'],
    ['21 Silverline Foods', 'payables@silverlinefoods.example']
    // '66 Metro Hardware' intentionally omitted -> exercises "Needs attention".
  ];
  sheet.getRange(2, 1, rows.length, DIRECTORY_HEADERS.length).setValues(rows);
  sheet.autoResizeColumns(1, DIRECTORY_HEADERS.length);
}

/**
 * Accounts or specific invoice numbers listed here are skipped entirely —
 * no reminder, no escalation, no stage — regardless of how overdue they are.
 * This is independent of marking an invoice "Disputed" in the Invoices tab:
 * Disputed is a per-invoice accounting call made inline; Exclusions is for
 * accounts/invoices someone has deliberately pulled out of the automation
 * (e.g. under legal review, VIP handled manually, known data error).
 */
function setupExclusionsTab_(ss) {
  var sheet = ss.getSheetByName(SHEET.EXCLUSIONS);
  if (!sheet) sheet = ss.insertSheet(SHEET.EXCLUSIONS);
  if (sheet.getLastRow() > 0) return;

  sheet.getRange(1, 1, 1, EXCLUSION_HEADERS.length).setValues([EXCLUSION_HEADERS]).setFontWeight('bold');
  sheet.setFrozenRows(1);
  var rows = [
    ['SI-G-BUR-7100', 'Under manual payment-plan review', 'Setup Sample', new Date()]
  ];
  sheet.getRange(2, 1, rows.length, EXCLUSION_HEADERS.length).setValues(rows);
  sheet.autoResizeColumns(1, EXCLUSION_HEADERS.length);
}

function setupInvoicesTab_(ss) {
  var sheet = ss.getSheetByName(SHEET.INVOICES);
  if (!sheet) sheet = ss.insertSheet(SHEET.INVOICES);
  if (sheet.getLastRow() > 0) return;

  sheet.getRange(1, 1, 1, INVOICE_HEADERS.length).setValues([INVOICE_HEADERS]).setFontWeight('bold');
  sheet.setFrozenRows(1);

  var importRows = 9; // keep in sync with setupStreamlineImportTab_
  var IMP = SHEET.IMPORT;
  var formulas = [];
  for (var i = 0; i < importRows; i++) {
    var r = i + 2; // sheet row, both tabs are aligned 1:1 for this demo
    var overdueAmtExpr = "IFERROR(VALUE(SUBSTITUTE('" + IMP + "'!Q" + r + ",\",\",\"\")),'" + IMP + "'!Q" + r + ")";
    var ledgerExpr = "IFERROR(VALUE(SUBSTITUTE('" + IMP + "'!R" + r + ",\",\",\"\")),'" + IMP + "'!R" + r + ")";
    formulas.push([
      "='" + IMP + "'!B" + r, // Invoice No <- Vno
      "='" + IMP + "'!E" + r, // Customer <- Account
      "=IFERROR(VLOOKUP(B" + r + ",'" + SHEET.DIRECTORY + "'!A:B,2,FALSE),\"\")", // Customer Email
      "='" + IMP + "'!C" + r, // Invoice Date <- Date
      "='" + IMP + "'!O" + r, // Due Date <- DueDate
      "=" + overdueAmtExpr, // Outstanding Amount <- OverDueAmt, comma-stripped
      "=" + ledgerExpr, // Ledger Balance <- LedgerBalance, comma-stripped
      "=IF(I" + r + "<=0,\"Not Due\",IF(F" + r + "<=0,\"Paid\",\"Unpaid\"))", // Status (suggested; overwrite manually for Disputed)
      "='" + IMP + "'!P" + r, // Days Overdue <- OverDueDays, used as-is from the report
      "=IF(OR(H" + r + "=\"Paid\",H" + r + "=\"Not Due\",H" + r + "=\"Disputed\"),0,IF(I" + r + ">=Stage3Threshold,3,IF(I" + r + ">=Stage2Threshold,2,IF(I" + r + ">=Stage1Threshold,1,0))))", // Stage (raw, by age)
      "='" + IMP + "'!S" + r, // Executive
      "='" + IMP + "'!T" + r, // Unit
      '', // Last Reminder Date - script-maintained
      '', // Last Reminder Stage - script-maintained
      0   // Reminder Count - script-maintained
    ]);
  }
  sheet.getRange(2, 1, formulas.length, INVOICE_HEADERS.length).setValues(formulas);
  sheet.getRange(2, 4, formulas.length, 2).setNumberFormat('dd-mmm-yyyy'); // Invoice/Due Date
  sheet.getRange(2, 13, formulas.length, 1).setNumberFormat('dd-mmm-yyyy'); // Last Reminder Date
  sheet.getRange(2, 6, formulas.length, 2).setNumberFormat('#,##,##0'); // Outstanding Amount, Ledger Balance

  // Mark row 7 (INV SI-G-BUR-7000, Orchid Hospitality) as Disputed to
  // demonstrate that path — this overwrites the suggested-Status formula
  // with a static value, exactly like an accountant would in normal use.
  sheet.getRange(7, INVOICE_COLS.STATUS).setValue('Disputed');

  // Data validation dropdown for Status so it's easy to set Disputed manually.
  var rule = SpreadsheetApp.newDataValidation()
    .requireValueInList(['Unpaid', 'Not Due', 'Paid', 'Disputed'], true)
    .setAllowInvalid(true)
    .build();
  sheet.getRange(2, INVOICE_COLS.STATUS, 500).setDataValidation(rule);

  sheet.autoResizeColumns(1, INVOICE_HEADERS.length);
}

function setupFollowUpLogTab_(ss) {
  var sheet = ss.getSheetByName(SHEET.LOG);
  if (!sheet) sheet = ss.insertSheet(SHEET.LOG);
  if (sheet.getLastRow() > 0) return;
  sheet.getRange(1, 1, 1, LOG_HEADERS.length).setValues([LOG_HEADERS]).setFontWeight('bold');
  sheet.setFrozenRows(1);
  sheet.autoResizeColumns(1, LOG_HEADERS.length);
}

function setupPendingApprovalsTab_(ss) {
  var sheet = ss.getSheetByName(SHEET.APPROVALS);
  if (!sheet) sheet = ss.insertSheet(SHEET.APPROVALS);
  if (sheet.getLastRow() > 0) return;
  sheet.getRange(1, 1, 1, APPROVAL_HEADERS.length).setValues([APPROVAL_HEADERS]).setFontWeight('bold');
  sheet.setFrozenRows(1);
  var rule = SpreadsheetApp.newDataValidation().requireCheckbox().build();
  sheet.getRange(2, 6, 500).setDataValidation(rule); // Approve column
  sheet.getRange(2, 7, 500).setDataValidation(rule); // Sent column
  sheet.autoResizeColumns(1, APPROVAL_HEADERS.length);
}

function setupTemplatesTab_(ss) {
  var sheet = ss.getSheetByName(SHEET.TEMPLATES);
  if (!sheet) sheet = ss.insertSheet(SHEET.TEMPLATES);
  if (sheet.getLastRow() > 0) return;

  var headers = ['Stage', 'Subject', 'Body'];
  sheet.getRange(1, 1, 1, headers.length).setValues([headers]).setFontWeight('bold');
  sheet.setFrozenRows(1);

  var rows = [
    [1, 'Payment Reminder: Invoice(s) Outstanding - {{CustomerName}}',
      'Dear {{CustomerName}},\n\n' +
      'This is a friendly reminder that the following invoice(s) are now past their due date:\n\n' +
      '{{InvoiceList}}\n\n' +
      'Total outstanding: Rs. {{TotalOutstanding}}\n\n' +
      'If payment has already been made, please disregard this message and share the payment ' +
      'reference with us for our records. Otherwise, we would appreciate settlement at your ' +
      'earliest convenience.\n\n' +
      'Please reach out if you have any questions regarding these invoices.\n\n' +
      'Regards,\n{{SenderName}}\n{{Executive}} - {{Unit}}'],
    [2, 'Follow-up: Overdue Invoice(s) - {{CustomerName}}',
      'Dear {{CustomerName}},\n\n' +
      'We are following up on our earlier reminder regarding the following invoice(s), which ' +
      'remain outstanding:\n\n' +
      '{{InvoiceList}}\n\n' +
      'Total outstanding: Rs. {{TotalOutstanding}}\n\n' +
      'Kindly arrange payment at the earliest, or let us know if there is a concern we should be ' +
      'aware of so we can resolve it together.\n\n' +
      'Regards,\n{{SenderName}}\n{{Executive}} - {{Unit}}'],
    [3, 'Final Notice: Overdue Invoice(s) Require Immediate Attention - {{CustomerName}}',
      'Dear {{CustomerName}},\n\n' +
      'Despite previous reminders, the following invoice(s) remain unpaid and are now significantly ' +
      'overdue:\n\n' +
      '{{InvoiceList}}\n\n' +
      'Total outstanding: Rs. {{TotalOutstanding}}\n\n' +
      'This is a final notice. Please settle the outstanding amount within 7 days to avoid further ' +
      'action. If you are experiencing difficulty or dispute any of these invoices, please contact ' +
      'us immediately so we can discuss this.\n\n' +
      'Regards,\n{{SenderName}}\n{{Executive}} - {{Unit}}']
  ];
  sheet.getRange(2, 1, rows.length, 3).setValues(rows);
  sheet.getRange(2, 3, rows.length, 1).setWrap(true);
  sheet.setColumnWidth(3, 500);
  sheet.autoResizeColumns(1, 2);
}

function setupSettingsTab_(ss) {
  var sheet = ss.getSheetByName(SHEET.SETTINGS);
  if (!sheet) sheet = ss.insertSheet(SHEET.SETTINGS);
  if (sheet.getLastRow() > 0) return;

  sheet.getRange(1, 1, 1, 2).setValues([['Key', 'Value']]).setFontWeight('bold');
  sheet.setFrozenRows(1);
  var rows = [
    [SETTINGS_KEYS.TEAM_EMAIL, 'accounts-team@example.com'],
    [SETTINGS_KEYS.ESCALATION_EMAIL, 'priyanka@example.com'],
    [SETTINGS_KEYS.SEND_TIME, '09:00'],
    [SETTINGS_KEYS.STAGE1_THRESHOLD, 1],
    [SETTINGS_KEYS.STAGE2_THRESHOLD, 4],
    [SETTINGS_KEYS.STAGE3_THRESHOLD, 15],
    [SETTINGS_KEYS.HIGH_VALUE_THRESHOLD, 200000],
    [SETTINGS_KEYS.REPEAT_INTERVAL, 7],
    [SETTINGS_KEYS.TEST_MODE, 'TRUE'],
    [SETTINGS_KEYS.DRY_RUN, 'TRUE'],
    [SETTINGS_KEYS.SENDER_NAME, 'Accounts Team']
  ];
  sheet.getRange(2, 1, rows.length, 2).setValues(rows);
  sheet.autoResizeColumns(1, 2);

  // Named ranges so the Invoices tab formulas stay readable (Stage1Threshold
  // instead of Settings!$B$5).
  ss.setNamedRange('Stage1Threshold', sheet.getRange('B5'));
  ss.setNamedRange('Stage2Threshold', sheet.getRange('B6'));
  ss.setNamedRange('Stage3Threshold', sheet.getRange('B7'));
}
