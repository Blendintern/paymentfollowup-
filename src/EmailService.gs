/**
 * EmailService.gs
 * Template rendering and the three kinds of email this project sends:
 * per-customer reminders, the daily team summary, and the escalation alert
 * to the escalation recipient (Priyanka Ma'am) — all delivered through
 * Outlook / Microsoft 365 via the Microsoft Graph `sendMail` API, since
 * Apps Script has no native Outlook connector.
 *
 * Requires three values in Script Properties (Project Settings > Script
 * Properties in the Apps Script editor — never commit these to source):
 *   MS_TENANT_ID     Azure AD / Entra directory (tenant) ID
 *   MS_CLIENT_ID     App registration's Application (client) ID
 *   MS_CLIENT_SECRET App registration's client secret value
 *   MS_SENDER_UPN    Mailbox to send from, e.g. intern@blendgroup.in
 * See README.md "Connect Outlook (Microsoft Graph)" for how to create these.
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
      .replace(/{{\s*InvoiceCount\s*}}/g, data.invoiceCount)
      .replace(/{{\s*Executive\s*}}/g, data.executive || '')
      .replace(/{{\s*Unit\s*}}/g, data.unit || '');
  }
  return { subject: fill(template.subject), body: fill(template.body) };
}

/**
 * Fetches an app-only Microsoft Graph access token via the OAuth2 client
 * credentials flow. Cached in memory for the life of this script execution
 * (Apps Script executions are short-lived, so there's no need to persist it
 * across runs — each run just fetches its own token once, however many
 * emails it sends).
 */
var graphTokenCache_ = null;

function getGraphAccessToken_() {
  if (graphTokenCache_) return graphTokenCache_;

  var props = PropertiesService.getScriptProperties();
  var tenantId = props.getProperty('MS_TENANT_ID');
  var clientId = props.getProperty('MS_CLIENT_ID');
  var clientSecret = props.getProperty('MS_CLIENT_SECRET');
  if (!tenantId || !clientId || !clientSecret) {
    throw new Error('Missing MS_TENANT_ID / MS_CLIENT_ID / MS_CLIENT_SECRET in Script Properties ' +
      '(Apps Script editor > Project Settings > Script Properties). See README.md.');
  }

  var resp = UrlFetchApp.fetch('https://login.microsoftonline.com/' + tenantId + '/oauth2/v2.0/token', {
    method: 'post',
    payload: {
      client_id: clientId,
      client_secret: clientSecret,
      scope: 'https://graph.microsoft.com/.default',
      grant_type: 'client_credentials'
    },
    muteHttpExceptions: true
  });

  var json = JSON.parse(resp.getContentText());
  if (resp.getResponseCode() !== 200) {
    throw new Error('Failed to get Microsoft Graph access token (' + resp.getResponseCode() + '): ' +
      (json.error_description || resp.getContentText()));
  }
  graphTokenCache_ = json.access_token;
  return graphTokenCache_;
}

/** Sends one email via Microsoft Graph as MS_SENDER_UPN. Throws on failure. */
function sendViaOutlook_(to, subject, body) {
  var senderUpn = PropertiesService.getScriptProperties().getProperty('MS_SENDER_UPN');
  if (!senderUpn) throw new Error('Missing MS_SENDER_UPN in Script Properties. See README.md.');

  var resp = UrlFetchApp.fetch(
    'https://graph.microsoft.com/v1.0/users/' + encodeURIComponent(senderUpn) + '/sendMail',
    {
      method: 'post',
      contentType: 'application/json',
      headers: { Authorization: 'Bearer ' + getGraphAccessToken_() },
      payload: JSON.stringify({
        message: {
          subject: subject,
          body: { contentType: 'Text', content: body },
          toRecipients: [{ emailAddress: { address: to } }]
        },
        saveToSentItems: true
      }),
      muteHttpExceptions: true
    }
  );

  if (resp.getResponseCode() >= 300) {
    throw new Error('Outlook send failed (' + resp.getResponseCode() + '): ' + resp.getContentText());
  }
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
    sendViaOutlook_(to, subject, body);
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

  lines.push('Excluded accounts/invoices skipped (see Exclusions tab): ' + summary.excluded.length);
  summary.excluded.forEach(function (x) {
    lines.push('  - ' + x.invoiceNo + ' / ' + x.customer + ' (Rs. ' + formatMoney(x.amount) + ')');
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
    sendViaOutlook_(teamEmail, subject, lines.join('\n'));
  } else {
    Logger.log('[DRY RUN SUMMARY]\nSubject: ' + subject + '\n\n' + lines.join('\n'));
  }
}

/**
 * A separate, short alert for Stage 3 escalations and high-value overdue
 * balances, sent to the escalation recipient (Priyanka Ma'am) — distinct
 * from the daily summary so it doesn't get lost in routine reminder counts.
 * Only fires when summary.escalations has at least one item for this run.
 */
function sendEscalationAlert_(escalationEmail, summary, dryRun, testMode, teamEmail) {
  var lines = [];
  lines.push('Escalation alert - ' + formatDate(new Date()));
  lines.push(summary.dryRun ? '(DRY RUN - nothing was actually sent)' : '');
  lines.push('');
  lines.push(summary.escalations.length + ' item(s) need attention:');
  summary.escalations.forEach(function (e) {
    lines.push('  - ' + e.customer + ': ' + e.reason + ' (' + e.invoiceCount +
      ' invoice(s), Rs. ' + formatMoney(e.totalOutstanding) + ')');
  });
  lines.push('');
  lines.push('Stage 3 items are held in "Pending Approvals" and will not be emailed to the ' +
    'customer until someone ticks Approve there.');

  var subject = (summary.dryRun ? '[DRY RUN] ' : '') + 'Payment Follow-up: ' +
    summary.escalations.length + ' escalation(s) need review - ' + formatDate(new Date());

  var to = escalationEmail;
  if (testMode) {
    subject = '[TEST - would go to ' + escalationEmail + '] ' + subject;
    to = teamEmail;
  }

  if (!dryRun && to) {
    sendViaOutlook_(to, subject, lines.join('\n'));
  } else {
    Logger.log('[DRY RUN ESCALATION ALERT]\nSubject: ' + subject + '\n\n' + lines.join('\n'));
  }
}

/**
 * Menu-driven sanity check: fetches a Graph token and sends one real email
 * to MS_SENDER_UPN itself, bypassing dry run/test mode entirely. Use this
 * right after filling in Script Properties, before trusting the daily job.
 */
function testOutlookConnection() {
  try {
    var senderUpn = PropertiesService.getScriptProperties().getProperty('MS_SENDER_UPN');
    sendViaOutlook_(senderUpn, 'Payment Follow-up: Outlook connection test',
      'If you are reading this in ' + senderUpn + ', the Microsoft Graph connection is working.');
    SpreadsheetApp.getUi().alert('Success - test email sent to ' + senderUpn + '.');
  } catch (err) {
    SpreadsheetApp.getUi().alert('Outlook connection test failed: ' + err.message);
    throw err;
  }
}
