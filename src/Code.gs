/**
 * Code.gs
 * Entry points: the daily job, the trigger installer, and the sheet menu.
 *
 * Run order each day (see runDailyFollowUp):
 *   1. Process any Stage 3 escalations a human has approved since yesterday.
 *   2. Read Invoices, group by customer, work out who is due a reminder today.
 *   3. Send Stage 1/2 reminders directly. Queue Stage 3 for approval instead
 *      of sending it (see ASSUMPTIONS in README.md).
 *   4. Write the Follow-up Log rows and update the Invoices tab tracking
 *      columns.
 *   5. Email the team a daily summary, and separately alert the escalation
 *      recipient (Priyanka Ma'am) about anything Stage 3 or high-value.
 */

function onOpen() {
  SpreadsheetApp.getUi().createMenu('Payment Follow-up')
    .addItem('Run Now (Dry Run)', 'runDryRun')
    .addItem('Run Now (Live, per Settings tab)', 'runDailyFollowUp')
    .addSeparator()
    .addItem('Initialize Sheet Structure (first-time setup)', 'setupSpreadsheet')
    .addItem('Test Outlook Connection', 'testOutlookConnection')
    .addItem('Create/Reset Daily Trigger', 'createDailyTrigger')
    .addToUi();
}

/** Convenience entry point that forces dry-run regardless of the Settings tab. */
function runDryRun() {
  runDailyFollowUp({ forceDryRun: true });
}

/**
 * The main daily job. Safe to run manually any number of times per day;
 * the repeat-interval and backlog rules prevent duplicate sends.
 */
function runDailyFollowUp(opts) {
  opts = opts || {};
  var settings = readSettings();
  var dryRun = opts.forceDryRun || settings.dryRun;
  var testMode = settings.testMode;

  var summary = {
    dryRun: dryRun,
    testMode: testMode,
    sent: [],
    pendingApprovals: [],
    escalations: [], // new Stage 3 queues + high-value items raised this run
    excluded: [],
    disputed: [],
    needsAttention: [],
    closedAsPaid: [],
    errors: []
  };

  try {
    processApprovedEscalations_(settings, dryRun, testMode, summary);
    processReminders_(settings, dryRun, testMode, summary);
  } catch (fatal) {
    summary.errors.push({ customer: '(run)', message: 'Fatal error: ' + fatal.message });
    Logger.log('FATAL: ' + fatal.stack);
  }

  sendSummaryEmail_(settings.teamEmail, summary, dryRun);
  if (summary.escalations.length) {
    sendEscalationAlert_(settings.escalationEmail, summary, dryRun, testMode, settings.teamEmail);
  }
  return summary;
}

/**
 * Reads Invoices, groups open invoices by customer, decides who is due a
 * reminder today, and sends/queues/logs accordingly. One customer's failure
 * is caught and recorded so it never stops the rest of the run.
 */
function processReminders_(settings, dryRun, testMode, summary) {
  var invSheet = getOrCreateSheet_(SHEET.INVOICES);
  var rows = readSheetAsObjects(invSheet);
  var exclusions = readExclusionSet_();
  var today = new Date();

  var groups = {}; // customer name -> [rows]
  rows.forEach(function (row) {
    var status = String(row['Status'] || '').trim();
    var amount = parseIndianNumber(row['Outstanding Amount']);
    var customer = String(row['Customer'] || '').trim();
    var invoiceNo = String(row['Invoice No'] || '').trim();
    if (!customer) return;

    if (exclusions[invoiceNo] || exclusions[customer]) {
      if (amount > 0 && Number(row['Days Overdue']) > 0) {
        summary.excluded.push({ invoiceNo: invoiceNo, customer: customer, amount: amount });
      }
      return;
    }

    if (status === STATUS.PAID || status === STATUS.NOT_DUE || amount <= 0) return; // nothing owed yet, skip silently

    if (status === STATUS.DISPUTED) {
      summary.disputed.push({ invoiceNo: invoiceNo, customer: customer, amount: amount });
      return;
    }

    if (!groups[customer]) groups[customer] = [];
    groups[customer].push(row);
  });

  Object.keys(groups).forEach(function (customer) {
    try {
      handleCustomer_(customer, groups[customer], settings, dryRun, testMode, today, summary);
    } catch (err) {
      summary.errors.push({ customer: customer, message: err.message });
      Logger.log('Error processing ' + customer + ': ' + err.stack);
    }
  });
}

function handleCustomer_(customer, invoiceRows, settings, dryRun, testMode, today, summary) {
  var email = '';
  for (var i = 0; i < invoiceRows.length; i++) {
    if (isValidEmail(invoiceRows[i]['Customer Email'])) { email = invoiceRows[i]['Customer Email']; break; }
  }
  if (!email) {
    invoiceRows.forEach(function (row) {
      summary.needsAttention.push({ customer: customer, invoiceNo: row['Invoice No'], reason: 'Missing or invalid email' });
    });
    return;
  }

  var invoices = invoiceRows.map(function (row) {
    return {
      rowNum: row.rowNum,
      invoiceNo: row['Invoice No'],
      dueDate: toDateOrNull(row['Due Date']),
      daysOverdue: Number(row['Days Overdue']) || 0,
      amount: parseIndianNumber(row['Outstanding Amount']),
      ledgerBalance: parseIndianNumber(row['Ledger Balance']),
      rawStage: Number(row['Stage']) || 0,
      executive: String(row['Executive'] || '').trim(),
      unit: String(row['Unit'] || '').trim(),
      lastReminderDate: toDateOrNull(row['Last Reminder Date']),
      lastReminderStage: Number(row['Last Reminder Stage']) || 0,
      reminderCount: Number(row['Reminder Count']) || 0
    };
  });

  var rawStage = Math.max.apply(null, invoices.map(function (inv) { return inv.rawStage; }));
  if (rawStage <= 0) return; // nothing overdue enough yet for this customer

  // Customer-level last reminder = the most recent one across their invoices.
  var lastDate = null, lastStage = 0;
  invoices.forEach(function (inv) {
    if (inv.lastReminderDate && (!lastDate || inv.lastReminderDate > lastDate)) {
      lastDate = inv.lastReminderDate;
      lastStage = inv.lastReminderStage;
    }
  });

  var stageToSend;
  if (!lastDate) {
    // Backlog rule: first-ever reminder always starts at Stage 1, however
    // overdue the invoice already is.
    stageToSend = 1;
  } else {
    var daysSinceLast = daysBetween(lastDate, today);
    if (daysSinceLast < settings.repeatIntervalDays) return; // not due yet
    // Escalate at most one stage per run, never past what the age justifies.
    stageToSend = Math.min(lastStage + 1, rawStage, 3);
  }

  var totalOutstanding = invoices.reduce(function (sum, inv) { return sum + inv.amount; }, 0);
  var templates = getTemplates_();
  var template = templates[stageToSend];
  if (!template) throw new Error('No template found for Stage ' + stageToSend);

  var rendered = renderTemplate_(template, {
    customerName: customer,
    invoiceListText: buildInvoiceListText_(invoices),
    totalOutstanding: totalOutstanding,
    senderName: settings.senderName,
    invoiceCount: invoices.length,
    executive: distinctJoin_(invoices.map(function (i) { return i.executive; })),
    unit: distinctJoin_(invoices.map(function (i) { return i.unit; }))
  });

  var isHighValue = totalOutstanding >= settings.highValueThreshold;

  if (stageToSend === 3) {
    queueForApproval_(customer, email, invoices, totalOutstanding, summary);
    summary.escalations.push({ customer: customer, stage: 3, invoiceCount: invoices.length, totalOutstanding: totalOutstanding, reason: 'Stage 3 — queued for approval' });
    return;
  }

  var result = sendCustomerEmail_({
    to: email,
    subject: rendered.subject,
    body: rendered.body,
    testMode: testMode,
    dryRun: dryRun,
    teamEmail: settings.teamEmail,
    realCustomerEmail: email
  });

  recordReminderSent_(customer, invoices, stageToSend, result.to, today, dryRun);
  summary.sent.push({
    customer: customer, stage: stageToSend, to: result.to,
    invoiceCount: invoices.length, totalOutstanding: totalOutstanding
  });

  if (isHighValue) {
    summary.escalations.push({ customer: customer, stage: stageToSend, invoiceCount: invoices.length, totalOutstanding: totalOutstanding, reason: 'High-value overdue balance (Rs. ' + formatMoney(totalOutstanding) + ')' });
  }
}

/** Joins unique, non-blank values with ", " (e.g. multiple executives on one customer's invoices). */
function distinctJoin_(values) {
  var seen = {}, out = [];
  values.forEach(function (v) {
    v = String(v || '').trim();
    if (v && !seen[v]) { seen[v] = true; out.push(v); }
  });
  return out.join(', ');
}

/** Writes Follow-up Log rows (one per invoice) and updates the Invoices tab tracking columns. */
function recordReminderSent_(customer, invoices, stage, to, sentDate, dryRun) {
  if (dryRun) return; // dry run: nothing is persisted, only reported

  var logSheet = getOrCreateSheet_(SHEET.LOG);
  var invSheet = getOrCreateSheet_(SHEET.INVOICES);
  var templateName = 'Stage ' + stage;

  invoices.forEach(function (inv) {
    logSheet.appendRow([
      new Date(), inv.invoiceNo, customer, to, stage, templateName, inv.amount,
      inv.executive || '', inv.unit || '', 'script', ''
    ]);
    invSheet.getRange(inv.rowNum, INVOICE_COLS.LAST_REMINDER_DATE).setValue(sentDate);
    invSheet.getRange(inv.rowNum, INVOICE_COLS.LAST_REMINDER_STAGE).setValue(stage);
    invSheet.getRange(inv.rowNum, INVOICE_COLS.REMINDER_COUNT).setValue(inv.reminderCount + 1);
  });
}

/**
 * Stage 3 is never emailed automatically. Add/refresh one row per customer
 * in "Pending Approvals" so a person can tick Approve to release it.
 */
function queueForApproval_(customer, email, invoices, totalOutstanding, summary) {
  var sheet = getOrCreateSheet_(SHEET.APPROVALS);
  var rows = readSheetAsObjects(sheet);
  var existing = rows.find(function (r) {
    return r['Customer'] === customer && !r['Sent'];
  });

  var invoiceListText = invoices.map(function (i) { return i.invoiceNo; }).join(', ');
  if (existing) {
    sheet.getRange(existing.rowNum, 4).setValue(invoiceListText);
    sheet.getRange(existing.rowNum, 5).setValue(totalOutstanding);
  } else {
    sheet.appendRow([new Date(), customer, email, invoiceListText, totalOutstanding, false, false, '']);
  }

  summary.pendingApprovals.push({ customer: customer, invoiceCount: invoices.length, totalOutstanding: totalOutstanding });
}

/** Sends any Stage 3 escalation a human has ticked "Approve" for and not yet marked "Sent". */
function processApprovedEscalations_(settings, dryRun, testMode, summary) {
  var sheet = getOrCreateSheet_(SHEET.APPROVALS);
  var rows = readSheetAsObjects(sheet);
  var templates = getTemplates_();
  var invSheet = getOrCreateSheet_(SHEET.INVOICES);
  var invoiceRows = readSheetAsObjects(invSheet);

  rows.forEach(function (row) {
    if (!row['Approve'] || row['Sent']) return;
    try {
      var customer = row['Customer'];
      var email = row['Email To'];
      var invoiceNos = String(row['Invoice List'] || '').split(',').map(function (s) { return s.trim(); }).filter(Boolean);
      var matching = invoiceRows.filter(function (r) { return invoiceNos.indexOf(String(r['Invoice No'])) !== -1; });
      var invoices = matching.map(function (r) {
        return {
          rowNum: r.rowNum, invoiceNo: r['Invoice No'], dueDate: toDateOrNull(r['Due Date']),
          daysOverdue: Number(r['Days Overdue']) || 0, amount: parseIndianNumber(r['Outstanding Amount']),
          ledgerBalance: parseIndianNumber(r['Ledger Balance']),
          executive: String(r['Executive'] || '').trim(), unit: String(r['Unit'] || '').trim(),
          reminderCount: Number(r['Reminder Count']) || 0
        };
      });
      var totalOutstanding = invoices.reduce(function (s, i) { return s + i.amount; }, 0);
      var rendered = renderTemplate_(templates[3], {
        customerName: customer, invoiceListText: buildInvoiceListText_(invoices),
        totalOutstanding: totalOutstanding, senderName: settings.senderName, invoiceCount: invoices.length,
        executive: distinctJoin_(invoices.map(function (i) { return i.executive; })),
        unit: distinctJoin_(invoices.map(function (i) { return i.unit; }))
      });
      var result = sendCustomerEmail_({
        to: email, subject: rendered.subject, body: rendered.body,
        testMode: testMode, dryRun: dryRun, teamEmail: settings.teamEmail, realCustomerEmail: email
      });
      recordReminderSent_(customer, invoices, 3, result.to, new Date(), dryRun);
      if (!dryRun) {
        sheet.getRange(row.rowNum, 7).setValue(true); // Sent
        sheet.getRange(row.rowNum, 8).setValue(new Date()); // Sent Date
      }
      summary.sent.push({ customer: customer, stage: 3, to: result.to, invoiceCount: invoices.length, totalOutstanding: totalOutstanding });
    } catch (err) {
      summary.errors.push({ customer: row['Customer'], message: 'Approval send failed: ' + err.message });
    }
  });
}

/** Creates (or recreates) the 9am-by-default daily trigger. Run once manually. */
function createDailyTrigger() {
  ScriptApp.getProjectTriggers().forEach(function (t) {
    if (t.getHandlerFunction() === 'runDailyFollowUp') ScriptApp.deleteTrigger(t);
  });
  var settings = readSettings();
  var hour = Number(String(settings.sendTime).split(':')[0]) || 9;
  ScriptApp.newTrigger('runDailyFollowUp')
    .timeBased()
    .everyDays(1)
    .atHour(hour)
    .create();
  SpreadsheetApp.getUi().alert('Daily trigger created for ' + hour + ':00 (' + Session.getScriptTimeZone() + ').');
}
