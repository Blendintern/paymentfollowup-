/**
 * EmailService.gs
 * Template rendering and the two kinds of email this project sends:
 * per-customer reminders and the daily team summary.
 */

function getTemplates_() {
  var sheet = getOrCreateSheet_(SHEET.TEMPLATES);
  var rows = readSheetAsObjects(sheet);
  var byStage = {};
  rows.forEach(function (r) {
    byStage[Number(r['Stage'])] = { subject: r['Subject'], body: r['Body'] };
  });
  return byStage;
}

/**
 * Builds the invoice list block used inside {{InvoiceList}}: one line per
 * invoice with number, due date, days overdue and outstanding amount.
 */
function buildInvoiceListText_(invoices) {
  return invoices.map(function (inv) {
    return '- ' + inv.invoiceNo + '  |  Due: ' + formatDate(inv.dueDate) +
      '  |  ' + inv.daysOverdue + ' days overdue  |  Rs. ' + formatMoney(inv.amount);
  }).join('\n');
}

function renderTemplate_(template, data) {
  function fill(text) {
    return String(text || '')
      .replace(/{{\s*CustomerName\s*}}/g, data.customerName)
      .replace(/{{\s*InvoiceList\s*}}/g, data.invoiceListText)
      .replace(/{{\s*TotalOutstanding\s*}}/g, formatMoney(data.totalOutstanding))
      .replace(/{{\s*SenderName\s*}}/g, data.senderName)
      .replace(/{{\s*InvoiceCount\s*}}/g, data.invoiceCount);
  }
  return { subject: fill(template.subject), body: fill(template.body) };
}

/**
 * Sends (or simulates) one customer reminder email.
 * @return {{subject:string, body:string, to:string}} what was/would be sent.
 */
function sendCustomerEmail_(opts) {
  var to = opts.to;
  var subject = opts.subject;
  var body = opts.body;

  if (opts.testMode) {
    subject = '[TEST - would go to ' + opts.realCustomerEmail + '] ' + subject;
    to = opts.teamEmail;
  }

  if (!opts.dryRun) {
    GmailApp.sendEmail(to, subject, body);
  }
  return { subject: subject, body: body, to: to };
}

function sendSummaryEmail_(teamEmail, summary, dryRun) {
  var lines = [];
  lines.push('Payment Follow-up Daily Summary - ' + formatDate(new Date()));
  lines.push(summary.dryRun ? '(DRY RUN - nothing was actually sent)' : '');
  lines.push('');
  lines.push('Reminders sent: ' + summary.sent.length);
  summary.sent.forEach(function (s) {
    lines.push('  - ' + s.customer + ' (Stage ' + s.stage + ', ' + s.invoiceCount +
      ' invoice(s), Rs. ' + formatMoney(s.totalOutstanding) + ') -> ' + s.to);
  });
  lines.push('');

  lines.push('Stage 3 escalations pending approval: ' + summary.pendingApprovals.length);
  summary.pendingApprovals.forEach(function (p) {
    lines.push('  - ' + p.customer + ' (' + p.invoiceCount + ' invoice(s), Rs. ' +
      formatMoney(p.totalOutstanding) + ') - approve in the "Pending Approvals" tab to send');
  });
  lines.push('');

  lines.push('Disputed invoices excluded from reminders: ' + summary.disputed.length);
  summary.disputed.forEach(function (d) {
    lines.push('  - ' + d.invoiceNo + ' / ' + d.customer + ' (Rs. ' + formatMoney(d.amount) + ')');
  });
  lines.push('');

  lines.push('Needs attention (missing/invalid email): ' + summary.needsAttention.length);
  summary.needsAttention.forEach(function (n) {
    lines.push('  - ' + n.customer + ', invoice ' + n.invoiceNo + ': ' + n.reason);
  });
  lines.push('');

  if (summary.errors.length) {
    lines.push('Errors encountered (run continued): ' + summary.errors.length);
    summary.errors.forEach(function (e) {
      lines.push('  - ' + e.customer + ': ' + e.message);
    });
    lines.push('');
  }

  var subject = (summary.dryRun ? '[DRY RUN] ' : '') + 'Payment Follow-up Summary - ' + formatDate(new Date()) +
    (summary.pendingApprovals.length ? ' - ' + summary.pendingApprovals.length + ' Stage 3 approval(s) needed' : '');

  if (!dryRun && teamEmail) {
    GmailApp.sendEmail(teamEmail, subject, lines.join('\n'));
  } else {
    Logger.log('[DRY RUN SUMMARY]\nSubject: ' + subject + '\n\n' + lines.join('\n'));
  }
}
