# Payment Follow-up Automation

A Google Sheets tracker + Apps Script that replaces manual "who hasn't paid"
checking with daily, stage-based email reminders, a full audit trail, and a
human approval gate before any final-notice escalation goes out — built
directly against Streamline CRM's **On Account Receivables Detailed with
Ageing** export.

## Assumptions (please flag anything you'd rather change)

1. **Streamline's export doesn't carry Customer Email**, so this design uses
   an extra `Streamline Import` tab for the raw paste (exact Streamline
   columns: `S No`, `Vno`, `Date`, `Age`, `Account`, `Debit`, `AgeAmount`,
   `<30`, `><45`, `><90`, `><360`, `>360`, `DueDays`, `CreditPeriod`,
   `DueDate`, `OverDueDays`, `OverDueAmt`, `LedgerBalance`, `Executive`,
   `Unit`) and the `Invoices` tab is formula-driven off it, pulling in email
   via a `Customer Directory` tab (Customer → Email) keyed on the exact
   `Account` text (leading account code + name, e.g. `98 Latro Irrigation
   Systems`). `Status` (Unpaid/Not Due/Paid) is suggested by formula from
   `OverDueDays`/`OverDueAmt` and can be overwritten by typing over the cell
   (e.g. to mark `Disputed`).
2. **Overdue age comes straight from Streamline's own `OverDueDays` /
   `OverDueAmt` columns**, not recomputed from due date — the report has
   already done that math, including handling partial payments. A negative
   `OverDueDays` (e.g. `-26`) means "not yet due" and is treated as `Not Due`,
   never as `Paid`.
3. **"Stage" on the Invoices tab is the raw, age-only eligibility stage**
   (what the invoice's age alone would justify): 1–3 days → Stage 1, 4–14
   days → Stage 2, 15+ days → Stage 3 by default (all three thresholds are
   editable on the `Settings` tab). The script separately tracks what to
   *actually* send per customer using Last Reminder Date/Stage/Count plus the
   backlog and repeat-interval rules — a customer can be eligible for Stage 3
   by age but still only be sent Stage 2 today because they're
   mid-escalation. This matches "escalate one stage per run."
4. **Reminders are decided and tracked per customer**, but Last Reminder
   Date/Stage/Count are written to *every open invoice row* for that
   customer after a send, so each invoice's history stays visible on the
   Invoices tab.
5. **Stage 3 approval queue**: a `Pending Approvals` tab holds one row per
   customer queued for a final notice. The daily summary lists these; a
   person ticks `Approve`, and the *next* run (or a manual "Run Now") sends
   it and marks `Sent`. Nothing is auto-emailed at Stage 3.
6. **Two separate exclusion mechanisms**, matching two separate real-world
   reasons:
   - `Disputed` — a per-invoice accounting call, set inline on the Invoices
     tab's `Status` column.
   - `Exclusions` tab — accounts or specific invoice numbers pulled out of
     the automation entirely (e.g. under legal/manual review), independent
     of their Status. Both are fully excluded from reminders, stage
     counting, and the overdue backlog, and both are listed separately in
     the daily summary.
7. **Escalation is two emails, not one**: the **Daily Summary** goes to the
   Financial Accounting team (`Team Notification Email`) every run
   regardless of what happened. A separate, shorter **Escalation Alert**
   goes to the escalation recipient (`Escalation Email`, i.e. Priyanka
   Ma'am) only when something needs her attention this run: a new Stage 3
   item queued for approval, or any reminder (any stage) whose total
   outstanding crosses the `High-Value Escalation Threshold` setting.
8. **Dry run vs. Test mode** are distinct and stackable:
   - Dry run: nothing is sent (customer, team, or escalation), nothing is
     written to the Follow-up Log or Invoices tracking columns — it only
     logs what *would* happen (Apps Script Executions log / `Logger.log`).
   - Test mode: real emails are sent, but every customer-destined email is
     redirected to the team address (subject prefixed `[TEST - would go to
     ...]`), and the Escalation Alert is likewise redirected to the team
     address instead of Priyanka Ma'am, so you can safely test the full
     pipeline including logging.
   - Both flags live on the `Settings` tab and default to `TRUE` until you
     turn them off for go-live.
9. **One email per customer per run**, even if multiple invoices qualify for
   different stages — the customer's reminder uses their single highest due
   stage, and the email lists every open invoice with its own due date,
   days overdue and amount.
10. **Stop-on-payment**: an invoice stops receiving reminders the moment
    either (a) `OverDueAmt` drops to 0 and `Status` recalculates to `Paid`,
    or (b) the invoice simply no longer appears in the `Streamline Import`
    paste at all (fully settled/written off) — since the `Invoices` tab is
    rebuilt from that paste each time, a dropped invoice has no live row to
    re-trigger a reminder from, while its full send history remains intact
    in the `Follow-up Log`.
11. **Timezone** is set to `Asia/Kolkata` in the manifest; change
    `appsscript.json` if your team is elsewhere.
12. Amounts are parsed by stripping commas/₹/whitespace before `Number()`,
    which correctly handles Indian digit grouping and the trailing `.000`
    Streamline appends (e.g. `2,60,780.000`), whether the cell is text or an
    already-numeric cell. Dates are matched explicitly as `DD-MM-YYYY` so a
    date like `31-08-2026` is never misread month-first.

If any of these don't match how your team actually works, say so and the
sheet/script can be adjusted — these are the only load-bearing judgment
calls in the build.

## Project layout

```
src/               Apps Script source (push with clasp, or paste into the
                    Script Editor manually)
  appsscript.json  Manifest: timezone + OAuth scopes (Sheets, external request, triggers)
  Constants.gs     Sheet/column names in one place
  Utils.gs         Number/date/email parsing, settings + exclusions reader
  Setup.gs         One-time: builds every tab, formula and sample row
  EmailService.gs  Template rendering + sending (customer, summary, escalation)
  Code.gs          Daily job, menu, trigger installer
sample-data/
  streamline_export_sample.csv   Example raw Streamline export (real columns)
```

## Setup guide

### 1. Create the Google Sheet and attach the script
1. Create a new Google Sheet (e.g. "Payment Follow-up Tracker").
2. Extensions → Apps Script. Delete the default `Code.gs` content.
3. Either:
   - **clasp** (recommended if you'll keep editing from this repo): copy
     `.clasp.json.example` to `.clasp.json`, run `clasp create --type
     sheet --title "Payment Follow-up Tracker"` or fill in the `scriptId`
     of the Apps Script project attached to the sheet you just made, then
     `clasp push` from this folder.
   - **Manual**: create one script file per file under `src/` (same names),
     paste the contents in, and paste `appsscript.json`'s content into the
     manifest via the gear icon → "Show appsscript.json" in the editor.
4. Reload the Sheet. A **Payment Follow-up** menu appears.

### 2. Initialize the sheet structure
1. From the sheet, click **Payment Follow-up → Initialize Sheet Structure
   (first-time setup)**.
2. Approve the Google permission prompts for Sheets access (Outlook/Graph
   access is a separate, non-Google setup — see step 4).
3. This creates all eight tabs with headers, formulas, named ranges, and
   placeholder sample data: `Streamline Import`, `Customer Directory`,
   `Exclusions`, `Invoices`, `Follow-up Log`, `Templates`, `Settings`,
   `Pending Approvals`.

### 3. Configure Settings
Open the `Settings` tab and fill in:
- **Team Notification Email** — where the daily summary goes.
- **Escalation Email (Priyanka Ma'am)** — where Stage 3 / high-value alerts
  go.
- **Send Time** — hour the daily trigger fires (24h, e.g. `09:00`).
- **Stage thresholds / High-Value threshold / Repeat Interval** — defaults
  are 1 / 4 / 15 days overdue for Stage 1/2/3, ₹2,00,000 high-value, 7-day
  repeat interval. Change only if your policy differs.
- **Test Mode** / **Dry Run** — leave both `TRUE` until you've worked
  through the test plan below.

### 4. Connect Outlook (Microsoft Graph)
Emails are sent through Outlook / Microsoft 365, not Gmail — Apps Script has
no native Outlook connector, so the script calls the Microsoft Graph
`sendMail` API directly as an app-only (unattended) client. This needs a
one-time Azure AD app registration:

1. In the [Entra admin center](https://entra.microsoft.com) (or Azure
   Portal → Microsoft Entra ID), go to **App registrations → New
   registration**.
   - Name: e.g. "Payment Follow-up Automation".
   - Supported account types: **Accounts in this organizational directory
     only (Single tenant)**.
   - Redirect URI: leave blank.
2. From the app's **Overview** page, note the **Application (client) ID**
   and **Directory (tenant) ID**.
3. Go to **Certificates & secrets → New client secret**. Copy the secret
   **value** immediately — it's shown once.
4. Go to **API permissions → Add a permission → Microsoft Graph →
   Application permissions → Mail → `Mail.Send`**, add it, then click
   **Grant admin consent** (needs a Global/Privileged Role Admin) so its
   status shows "Granted".
5. *(Recommended)* Scope the app down so it can only send as
   `intern@blendgroup.in`, not any mailbox in the tenant, via an Exchange
   Online **Application Access Policy** — ask whoever manages Exchange
   Online to run:
   ```powershell
   New-ApplicationAccessPolicy -AppId <client-id> `
     -PolicyScopeGroupId intern@blendgroup.in -AccessRight RestrictAccess `
     -Description "Payment Follow-up automation - sendMail only"
   ```
6. Back in the Apps Script editor: **Project Settings (gear icon) → Script
   Properties → Add script property**, and add all four:
   | Property | Value |
   |---|---|
   | `MS_TENANT_ID` | Directory (tenant) ID from step 2 |
   | `MS_CLIENT_ID` | Application (client) ID from step 2 |
   | `MS_CLIENT_SECRET` | Client secret value from step 3 |
   | `MS_SENDER_UPN` | `intern@blendgroup.in` |

   These live only in the deployed Apps Script project — never in this repo
   or in `clasp push` output.
7. From the sheet, click **Payment Follow-up → Test Outlook Connection**. A
   real email should land in `intern@blendgroup.in` within a few seconds;
   if it fails, the alert shows the Graph error to fix (common causes:
   admin consent not granted yet, or a typo in a Script Property).
8. Click **Payment Follow-up → Create/Reset Daily Trigger** once. This
   triggers the Google OAuth consent screen (approve Sheets + external
   request access) and installs the time-based trigger at the hour from
   Settings. Re-run it any time you change Send Time; it clears any
   previous trigger first so you never end up with duplicates.

### 5. Import your real data
1. Pull the "On Account Receivables Detailed with Ageing" report from
   Streamline as CSV/Excel.
2. Paste it (values only, keeping the header row as the exact Streamline
   column names) into `Streamline Import`, overwriting the sample rows from
   row 2 down.
3. Copy the `Invoices` tab's formula row (row 2) down to match however many
   data rows you pasted — the formulas pull from `Streamline Import` by row
   position, so both tabs need the same row count.
4. Fill in any missing emails in `Customer Directory`; add new customers as
   they appear.
5. Review `Invoices!Status` — the suggested Unpaid/Not Due/Paid is a
   starting point; overwrite a cell with `Disputed` for anything under
   dispute. Add a row to `Exclusions` for any account/invoice to pull out of
   the automation entirely.

### 6. Daily operation
Nothing further is needed — the trigger runs `runDailyFollowUp` daily. You
can also run **Payment Follow-up → Run Now (Dry Run)** or **Run Now (Live)**
any time from the menu for an on-demand check, and approve queued Stage 3
rows in `Pending Approvals` whenever you're ready.

## Email templates

See the `Templates` tab (seeded automatically by setup) for the exact
subject/body with placeholders. Summary below for reference:

| Stage | Trigger | Tone |
|---|---|---|
| 1 | 1–3 days overdue, first contact | Gentle reminder |
| 2 | 4–14 days overdue, already reminded once | Follow-up |
| 3 | 15+ days overdue, escalation | Final notice — queued for team approval, never auto-sent |

Placeholders: `{{CustomerName}}`, `{{InvoiceList}}`, `{{TotalOutstanding}}`,
`{{SenderName}}`, `{{InvoiceCount}}`, `{{Executive}}`, `{{Unit}}`.

The Daily Summary and Escalation Alert are generated directly in code (see
`sendSummaryEmail_` and `sendEscalationAlert_` in `EmailService.gs`) rather
than from the Templates tab, since their content is a run report, not a
per-customer message.

## Test plan

See `TEST_PLAN.md`.
