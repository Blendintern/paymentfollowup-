# Payment Follow-up Automation

A Google Sheets tracker + Apps Script that replaces manual "who hasn't paid"
checking with daily, stage-based email reminders, a full audit trail, and a
human approval gate before any final-notice escalation goes out.

## Assumptions (please flag anything you'd rather change)

1. **Streamline's export doesn't carry Customer Email or Status**, so this
   design uses an extra `Streamline Import` tab for the raw paste (exact
   Streamline columns: Vno, Date, Age, Account, Debit, AgeAmount,
   CreditPeriod, DueDate) and the `Invoices` tab is formula-driven off it,
   pulling in email via a new `Customer Directory` tab (Customer → Email)
   and a *suggested* Status (Paid/Partial/Unpaid) that the accounts team can
   overwrite by typing over the cell (e.g. to mark `Disputed`). This keeps
   the `Invoices` tab's columns exactly as you specified while making daily
   paste-and-go actually work.
2. **"Stage" on the Invoices tab is the raw, age-only eligibility stage**
   (what the invoice's age alone would justify). The script separately
   tracks what to *actually* send per customer using Last Reminder
   Date/Stage/Count plus the backlog and repeat-interval rules — a customer
   can be eligible for Stage 3 by age but still only be sent Stage 2 today
   because they're mid-escalation. This matches "escalate one stage per run."
3. **Reminders are decided and tracked per customer**, but Last Reminder
   Date/Stage/Count are written to *every open invoice row* for that
   customer after a send, so each invoice's history stays visible on the
   Invoices tab as you specified.
4. **Stage 3 approval queue**: a new `Pending Approvals` tab holds one row
   per customer queued for a final notice. The daily summary lists these;
   a person ticks `Approve`, and the *next* run (or a manual "Run Now")
   sends it and marks `Sent`. Nothing is auto-emailed at Stage 3.
5. **Disputed invoices** are fully excluded from reminders and from the
   overdue/backlog logic, and are listed in the daily summary.
6. **Dry run vs. Test mode** are distinct and stackable:
   - Dry run: nothing is sent (customer or team), nothing is written to the
     Follow-up Log or Invoices tracking columns — it only logs what *would*
     happen (Apps Script Executions log / `Logger.log`).
   - Test mode: real emails are sent, but every customer-destined email is
     redirected to the team address (subject prefixed `[TEST - would go to
     ...]`) so you can safely test the full pipeline including logging.
   - Both flags live on the `Settings` tab and default to `TRUE` until you
     turn them off for go-live.
7. **One email per customer per run**, even if multiple invoices qualify
   for different stages — the customer's reminder uses their single highest
   due stage, and the email lists every open invoice.
8. **Timezone** is set to `Asia/Kolkata` in the manifest; change
   `appsscript.json` if your team is elsewhere.
9. Amounts are parsed by stripping commas/₹/whitespace before `Number()`,
   which correctly handles Indian digit grouping whether the cell is text
   or an already-numeric cell.

If any of these don't match how your team actually works, say so and the
sheet/script can be adjusted — these are the only load-bearing judgment
calls in the build.

## Project layout

```
src/               Apps Script source (push with clasp, or paste into the
                    Script Editor manually)
  appsscript.json  Manifest: timezone + OAuth scopes (Sheets, Gmail, triggers)
  Constants.gs     Sheet/column names in one place
  Utils.gs         Number/date/email parsing, settings reader
  Setup.gs         One-time: builds every tab, formula and sample row
  EmailService.gs  Template rendering + sending (customer + summary emails)
  Code.gs          Daily job, menu, trigger installer
sample-data/
  streamline_export_sample.csv   Example raw Streamline export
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
2. Approve the Google permission prompts (this is also where Gmail send
   access and Sheets access get authorized — see step 4).
3. This creates all seven tabs with headers, formulas, named ranges, and
   placeholder sample data: `Streamline Import`, `Customer Directory`,
   `Invoices`, `Follow-up Log`, `Templates`, `Settings`, `Pending
   Approvals`.

### 3. Configure Settings
Open the `Settings` tab and fill in:
- **Team Notification Email** — where the daily summary and Stage 3
  approval queue notices go.
- **Send Time** — hour the daily trigger fires (24h, e.g. `09:00`).
- **Stage thresholds / Repeat Interval** — defaults match the spec (1 / 7 /
  15 days overdue, 7-day repeat interval). Change only if your policy
  differs.
- **Test Mode** / **Dry Run** — leave both `TRUE` until you've worked
  through the test plan below.

### 4. Authorize Gmail and set up the daily trigger
1. Click **Payment Follow-up → Create/Reset Daily Trigger** once. This both
   triggers the OAuth consent screen (approve Gmail send + Sheets access)
   and installs the time-based trigger at the hour from Settings.
2. You can re-run this any time you change Send Time; it clears any
   previous trigger first so you never end up with duplicates.

### 5. Import your real data
1. Pull the "On Account Receivables Detailed with Ageing" report from
   Streamline as CSV/Excel.
2. Paste it (values only, keeping the header row as the exact Streamline
   column names) into `Streamline Import`, overwriting the sample rows from
   row 2 down.
3. Copy the `Invoices` tab's formula row (row 2) down to match however many
   data rows you pasted — the formulas pull from `Streamline Import` by
   row position, so both tabs need the same row count.
4. Fill in any missing emails in `Customer Directory`; add new customers as
   they appear.
5. Review `Invoices!Status` — the suggested Paid/Partial/Unpaid is a
   starting point; overwrite a cell with `Disputed` for anything under
   dispute.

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
| 1 | ≥1 day overdue, first contact | Gentle reminder |
| 2 | ≥7 days overdue, already reminded once | Follow-up |
| 3 | ≥15 days overdue, escalation | Final notice — queued for team approval, never auto-sent |

Placeholders: `{{CustomerName}}`, `{{InvoiceList}}`, `{{TotalOutstanding}}`,
`{{SenderName}}`, `{{InvoiceCount}}`.

## Test plan

See `TEST_PLAN.md`.
