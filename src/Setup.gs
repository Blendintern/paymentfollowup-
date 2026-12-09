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
    'Setup complete. Review the "Settings" tab, fill in your team email, ' +
    'then paste a Streamline export into "Streamline Import".'
  );
}

function setupStreamlineImportTab_(ss) {
  var sheet = ss.getSheetByName(SHEET.IMPORT);
  var isNew = !sheet;
  if (isNew) sheet = ss.insertSheet(SHEET.IMPORT);
  if (sheet.getLastRow() > 0) return; // already populated, leave it alone

  sheet.getRange(1, 1, 1, IMPORT_HEADERS.length).setValues([IMPORT_HEADERS]).setFontWeight('bold');
  sheet.setFrozenRows(1);

  // Sample rows mimicking the "On Account Receivables Detailed with Ageing"
  // export, including Indian digit-grouped text amounts. Dates are relative
  // to today so the demo always shows a realistic overdue spread.
  var today = new Date();
  function d(daysAgo) {
    var dt = new Date(today);
    dt.setDate(dt.getDate() - daysAgo);
    return dt;
  }
  var rows = [
    ['INV-1001', d(50), 50, 'Placeholder Customer A', '5,00,000', '5,00,000', 30, d(50 - 30)],
    ['INV-1002', d(20), 20, 'Placeholder Customer B', '1,25,000', '1,25,000', 30, d(20 - 30)],
    ['INV-1003', d(10), 10, 'Placeholder Customer C', '17,81,800', '17,81,800', 30, d(10 - 30)],
    ['INV-1004', d(3), 3, 'Placeholder Customer D', '40,000', '40,000', 30, d(3 - 30)],
    ['INV-1005', d(2), 2, 'Placeholder Customer A', '2,10,000', '2,10,000', 30, d(2 - 30)],
    ['INV-1006', d(40), 40, 'Placeholder Customer E', '3,00,000', '1,50,000', 30, d(40 - 30)], // partially paid
    ['INV-1007', d(5), 5, 'Placeholder Customer F', '75,000', '75,000', 30, d(5 - 30)],
    ['INV-1008', d(35), 35, 'Placeholder Customer G', '60,000', '0', 30, d(35 - 30)], // fully paid
    ['INV-1009', d(18), 18, 'Placeholder Customer H', '95,000', '95,000', 30, d(18 - 30)] // will be marked Disputed
  ];
  // DueDate column above is already a real Date; the real export gives you
  // Date + CreditPeriod and lets you compute DueDate, but we fill it directly
  // here since it's just sample data.
  sheet.getRange(2, 1, rows.length, IMPORT_HEADERS.length).setValues(rows);
  sheet.getRange(2, 2, rows.length, 1).setNumberFormat('dd-mmm-yyyy');
  sheet.getRange(2, 8, rows.length, 1).setNumberFormat('dd-mmm-yyyy');
  sheet.autoResizeColumns(1, IMPORT_HEADERS.length);
}

function setupCustomerDirectoryTab_(ss) {
  var sheet = ss.getSheetByName(SHEET.DIRECTORY);
  if (!sheet) sheet = ss.insertSheet(SHEET.DIRECTORY);
  if (sheet.getLastRow() > 0) return;

  sheet.getRange(1, 1, 1, DIRECTORY_HEADERS.length).setValues([DIRECTORY_HEADERS]).setFontWeight('bold');
  sheet.setFrozenRows(1);
  var rows = [
    ['Placeholder Customer A', 'customerA@example.com'],
    ['Placeholder Customer B', 'customerB@example.com'],
    ['Placeholder Customer C', 'customerC@example.com'],
    ['Placeholder Customer D', 'customerD@example.com'],
    ['Placeholder Customer E', 'customerE@example.com'],
    ['Placeholder Customer F', ''], // intentionally blank -> exercises "Needs attention"
    ['Placeholder Customer G', 'customerG@example.com'],
    ['Placeholder Customer H', 'customerH@example.com']
  ];
  sheet.getRange(2, 1, rows.length, DIRECTORY_HEADERS.length).setValues(rows);
  sheet.autoResizeColumns(1, DIRECTORY_HEADERS.length);
}

function setupInvoicesTab_(ss) {
  var sheet = ss.getSheetByName(SHEET.INVOICES);
  if (!sheet) sheet = ss.insertSheet(SHEET.INVOICES);
  if (sheet.getLastRow() > 0) return;

  sheet.getRange(1, 1, 1, INVOICE_HEADERS.length).setValues([INVOICE_HEADERS]).setFontWeight('bold');
  sheet.setFrozenRows(1);

  var importRows = 9; // keep in sync with setupStreamlineImportTab_
  var formulas = [];
  for (var i = 0; i < importRows; i++) {
    var r = i + 2; // sheet row, both tabs are aligned 1:1 for this demo
    formulas.push([
      "='" + SHEET.IMPORT + "'!A" + r, // Invoice No <- Vno
      "='" + SHEET.IMPORT + "'!D" + r, // Customer <- Account
      "=IFERROR(VLOOKUP(B" + r + ",'" + SHEET.DIRECTORY + "'!A:B,2,FALSE),\"\")", // Customer Email
      "='" + SHEET.IMPORT + "'!B" + r, // Invoice Date <- Date
      "='" + SHEET.IMPORT + "'!H" + r, // Due Date <- DueDate
      "=IFERROR(VALUE(SUBSTITUTE('" + SHEET.IMPORT + "'!F" + r + ",\",\",\"\")),'" + SHEET.IMPORT + "'!F" + r + ")", // Outstanding Amount <- AgeAmount, comma-stripped
      "=IF(F" + r + "<=0,\"Paid\",IF(F" + r + "<IFERROR(VALUE(SUBSTITUTE('" + SHEET.IMPORT + "'!E" + r + ",\",\",\"\")),'" + SHEET.IMPORT + "'!E" + r + "),\"Partial\",\"Unpaid\"))", // Status (suggested; overwrite manually for Disputed)
      "=IF(E" + r + "=\"\",\"\",TODAY()-E" + r + ")", // Days Overdue
      "=IF(OR(F" + r + "<=0,G" + r + "=\"Paid\",G" + r + "=\"Disputed\"),0,IF(H" + r + ">=Stage3Threshold,3,IF(H" + r + ">=Stage2Threshold,2,IF(H" + r + ">=Stage1Threshold,1,0))))", // Stage (raw, by age)
      '', // Last Reminder Date - script-maintained
      '', // Last Reminder Stage - script-maintained
      0   // Reminder Count - script-maintained
    ]);
  }
  sheet.getRange(2, 1, formulas.length, INVOICE_HEADERS.length).setValues(formulas);
  sheet.getRange(2, 4, formulas.length, 2).setNumberFormat('dd-mmm-yyyy'); // Invoice/Due Date
  sheet.getRange(2, 10, formulas.length, 1).setNumberFormat('dd-mmm-yyyy'); // Last Reminder Date
  sheet.getRange(2, 6, formulas.length, 1).setNumberFormat('#,##,##0'); // Outstanding Amount, Indian grouping

  // Mark row 9 (INV-1009, Placeholder Customer H) as Disputed to demonstrate
  // that path — this overwrites the suggested-Status formula with a static
  // value, exactly like an accountant would in normal use.
  sheet.getRange(9, INVOICE_COLS.STATUS).setValue('Disputed');

  // Data validation dropdown for Status so it's easy to set Disputed/Partial manually.
  var rule = SpreadsheetApp.newDataValidation()
    .requireValueInList(['Unpaid', 'Partial', 'Paid', 'Disputed'], true)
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
      'Regards,\n{{SenderName}}'],
    [2, 'Follow-up: Overdue Invoice(s) - {{CustomerName}}',
      'Dear {{CustomerName}},\n\n' +
      'We are following up on our earlier reminder regarding the following invoice(s), which ' +
      'remain outstanding:\n\n' +
      '{{InvoiceList}}\n\n' +
      'Total outstanding: Rs. {{TotalOutstanding}}\n\n' +
      'Kindly arrange payment at the earliest, or let us know if there is a concern we should be ' +
      'aware of so we can resolve it together.\n\n' +
      'Regards,\n{{SenderName}}'],
    [3, 'Final Notice: Overdue Invoice(s) Require Immediate Attention - {{CustomerName}}',
      'Dear {{CustomerName}},\n\n' +
      'Despite previous reminders, the following invoice(s) remain unpaid and are now significantly ' +
      'overdue:\n\n' +
      '{{InvoiceList}}\n\n' +
      'Total outstanding: Rs. {{TotalOutstanding}}\n\n' +
      'This is a final notice. Please settle the outstanding amount within 7 days to avoid further ' +
      'action. If you are experiencing difficulty or dispute any of these invoices, please contact ' +
      'us immediately so we can discuss this.\n\n' +
      'Regards,\n{{SenderName}}']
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
    [SETTINGS_KEYS.SEND_TIME, '09:00'],
    [SETTINGS_KEYS.STAGE1_THRESHOLD, 1],
    [SETTINGS_KEYS.STAGE2_THRESHOLD, 7],
    [SETTINGS_KEYS.STAGE3_THRESHOLD, 15],
    [SETTINGS_KEYS.REPEAT_INTERVAL, 7],
    [SETTINGS_KEYS.TEST_MODE, 'TRUE'],
    [SETTINGS_KEYS.DRY_RUN, 'TRUE'],
    [SETTINGS_KEYS.SENDER_NAME, 'Accounts Team']
  ];
  sheet.getRange(2, 1, rows.length, 2).setValues(rows);
  sheet.autoResizeColumns(1, 2);

  // Named ranges so the Invoices tab formulas stay readable (Stage1Threshold
  // instead of Settings!$B$3).
  ss.setNamedRange('Stage1Threshold', sheet.getRange('B3'));
  ss.setNamedRange('Stage2Threshold', sheet.getRange('B4'));
  ss.setNamedRange('Stage3Threshold', sheet.getRange('B5'));
}
