# Test Plan

Work through these three phases in order. Don't move to the next phase
until the current one behaves as expected. All references below are to the
sample data seeded by **Initialize Sheet Structure**:

| Vno | Account | OverDueDays | OverDueAmt | Notes |
|---|---|---|---|---|
| SI-G-CV-CDV-398 | 98 Latro Irrigation Systems | 68 | 4,26,000 | Stage 3 + high-value |
| SI-G-BUR-4965 | 47 Latro Irrigation Systems | 9 | 42,380 | Stage 2 |
| SI-G-BUR-6042 | 12 GreenField Agro | 2 | 18,500 | Stage 1 |
| SI-G-CV-CDV-410 | 98 Latro Irrigation Systems | -26 | 0 | Not yet due |
| SI-G-CV-CDV-420 | 55 BlueWave Textiles | 40 | 0 | Fully paid |
| SI-G-BUR-7000 | 30 Orchid Hospitality | 20 | 95,000 | Marked Disputed |
| SI-G-BUR-7100 | 21 Silverline Foods | 25 | 60,000 | Listed in Exclusions |
| SI-G-CV-CDV-501 | 66 Metro Hardware | 5 | 22,000 | Missing email |
| SI-G-BUR-7200 | 12 GreenField Agro | 60 | 2,10,000 | 2nd invoice, GreenField Agro |

## Phase 0 — Outlook connection

Before anything else: run **Payment Follow-up → Test Outlook Connection**
and confirm a real email lands in `intern@blendgroup.in` within a few
seconds. This bypasses Dry Run and Test Mode entirely, so a failure here
means a Script Properties value is missing/wrong or admin consent hasn't
been granted yet — fix it before moving on, since every phase below depends
on it.

## Phase 1 — Dry run

Goal: confirm the stage logic, grouping, exclusions and escalation routing
are correct without sending or logging anything.

1. Run **Initialize Sheet Structure**, leave `Dry Run = TRUE` on Settings.
2. From the menu, run **Run Now (Dry Run)**.
3. Open **Extensions → Apps Script → Executions**, open the latest run, and
   read the log. Confirm:
   - `98 Latro Irrigation Systems` appears once, listing both their
     invoices (CDV-398, CDV-410), **Stage 1** (first-ever reminder — backlog
     rule, even though CDV-398 is 68 days old and would otherwise be Stage
     3). CDV-410 is `Not Due` and contributes nothing to the overdue total.
   - `47 Latro Irrigation Systems` Stage 1 (first reminder, despite raw age
     being Stage 2-eligible — backlog rule applies here too).
   - `12 GreenField Agro` appears once covering **both** their invoices
     (BUR-6042 and BUR-7200), Stage 1 on first run, total outstanding
     ₹2,28,500.
   - `30 Orchid Hospitality` (Disputed) does **not** appear as a reminder —
     shows up under "Disputed" in the summary instead.
   - `21 Silverline Foods` (listed in `Exclusions`) does **not** appear
     anywhere except the "Excluded" section of the summary.
   - `66 Metro Hardware` has no `Customer Directory` entry — confirm it
     lands under "Needs attention", not "sent".
   - `55 BlueWave Textiles` (OverDueAmt 0) does **not** appear — fully paid.
   - `98 Latro Irrigation Systems` still triggers an **Escalation Alert**
     even on this first run — high-value escalation is based on total
     outstanding (₹4,26,000, over the ₹2,00,000 threshold), independent of
     which stage was actually sent (here, Stage 1 via the backlog rule).
     Confirm the dry-run log shows the escalation reason as "High-value
     overdue balance", not "Stage 3".
4. Confirm the `Follow-up Log`, `Invoices` tracking columns, and `Pending
   Approvals` tab are all **unchanged** — dry run must not write anything.
5. Re-run it again; output should be identical (idempotent).

## Phase 2 — Test mode (real sends, redirected)

Goal: confirm real emails go out, logging works, and escalation/backlog
work across multiple days, without risking a real customer inbox.

1. Set `Dry Run = FALSE`, keep `Test Mode = TRUE` on Settings.
2. Run **Run Now (Live, per Settings tab)**.
3. Check the team inbox (Team Notification Email):
   - One `[TEST - would go to ...]` email per customer due today, each
     listing their invoice(s) and total.
   - One daily summary email.
4. Check `Follow-up Log`: one row per invoice sent, Stage 1, today's
   timestamp, with `Executive`/`Unit` populated.
5. Check `Invoices` tab: `Last Reminder Date` = today, `Last Reminder
   Stage` = 1, `Reminder Count` = 1 for every invoice that was just
   reminded.
6. **Repeat-interval check**: run it again immediately. No new emails
   should go out (less than 7 days since last reminder) — confirm the
   summary shows 0 sent.
7. **Escalation check**: manually back-date `98 Latro Irrigation Systems`'s
   `Last Reminder Date` (both rows) to 8+ days ago, keep `Last Reminder
   Stage = 1`, then run again. Confirm they now get **Stage 2** (not
   jumping to 3), `Reminder Count` increments, the Stage 2 template is
   used, and — because their total (₹4,26,000) is over the high-value
   threshold — they also appear in a **separate Escalation Alert** email
   (redirected to the team inbox since Test Mode is on) with reason
   "High-value overdue balance".
8. **Stage 3 approval check**: back-date again to 8+ days ago with `Last
   Reminder Stage = 2`. Run again and confirm:
   - No email goes directly to the customer.
   - A row appears in `Pending Approvals` with their invoices and total.
   - The daily summary lists them under "Stage 3 escalations pending
     approval", **and** the Escalation Alert fires with reason "Stage 3 —
     queued for approval".
   - Tick `Approve` on that row, run again, and confirm the Stage 3 email
     now sends (redirected to the team address), `Sent` gets ticked, and
     the Follow-up Log/Invoices tab update.
9. **Status change check**: set an invoice's `OverDueAmt` to 0 (or remove
   the row from `Streamline Import` entirely on the next paste) and confirm
   it drops out of future runs immediately, with no code changes needed.
10. **Exclusions check**: add a currently-reminding customer's account to
    the `Exclusions` tab and confirm the very next run stops reminding them
    and reports them under "Excluded" instead.

## Phase 3 — Go live

1. Replace the placeholder rows in `Streamline Import`, `Customer
   Directory`, and `Exclusions` with real data (see README step 5).
2. Set `Test Mode = FALSE`.
3. Do one final **Run Now (Dry Run)** against the real data to sanity-check
   the customer list, stages, exclusions and "Needs attention" list before
   anything real goes out.
4. Set `Dry Run = FALSE`.
5. Run **Create/Reset Daily Trigger** once to (re)install the 9am daily job
   against the real Settings.
6. Monitor the daily summary email for the first few days, paying attention
   to "Needs attention" (fix missing emails in `Customer Directory`),
   "Stage 3 escalations pending approval" (needs a human to tick Approve),
   and the Escalation Alert inbox (Priyanka Ma'am) for anything flagged
   high-value.
