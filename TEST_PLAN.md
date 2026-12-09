# Test Plan

Work through these three phases in order. Don't move to the next phase
until the current one behaves as expected.

## Phase 1 — Dry run

Goal: confirm the stage logic and grouping are correct without sending or
logging anything.

1. Run **Initialize Sheet Structure**, leave `Dry Run = TRUE` on Settings.
2. From the menu, run **Run Now (Dry Run)**.
3. Open **Extensions → Apps Script → Executions**, open the latest run, and
   read the log. Confirm:
   - `Placeholder Customer A` appears once, listing both their invoices
     (INV-1001, INV-1005), Stage 1 (first-ever reminder — backlog rule,
     even though INV-1001 is 50 days old and would otherwise be Stage 3).
   - `Placeholder Customer B` Stage 1 (20 days old, first reminder).
   - `Placeholder Customer C`, `D`, `F` similarly Stage 1 on their first run.
   - `Placeholder Customer E` appears with Reminder, outstanding amount
     shown as 1,50,000 (AgeAmount), not the original 3,00,000 Debit.
   - `Placeholder Customer G` (INV-1008, AgeAmount 0) does **not** appear —
     fully paid.
   - `Placeholder Customer H` (INV-1009, marked Disputed) does **not**
     appear as a reminder — shows up under "Disputed" in the summary
     instead.
   - `Placeholder Customer F` has a blank email in Customer Directory —
     confirm they land under "Needs attention", not in "sent".
4. Confirm the `Follow-up Log`, `Invoices` tracking columns, and `Pending
   Approvals` tab are all **unchanged** — dry run must not write anything.
5. Re-run it again; output should be identical (idempotent).

## Phase 2 — Test mode (real sends, redirected)

Goal: confirm real emails go out, logging works, and escalation/backlog
work across multiple days, without risking a real customer inbox.

1. Set `Dry Run = FALSE`, keep `Test Mode = TRUE` on Settings.
2. Run **Run Now (Live, per Settings tab)**.
3. Check the team inbox (Team Notification Email):
   - One `[TEST - would go to customerA@example.com] ...` email per
     customer due today, each listing their invoice(s) and total.
   - One daily summary email.
4. Check `Follow-up Log`: one row per invoice sent, Stage 1, today's
   timestamp.
5. Check `Invoices` tab: `Last Reminder Date` = today, `Last Reminder
   Stage` = 1, `Reminder Count` = 1 for every invoice that was just
   reminded.
6. **Repeat-interval check**: run it again immediately. No new emails
   should go out (less than 7 days since last reminder) — confirm the
   summary shows 0 sent.
7. **Escalation check**: manually back-date a customer's `Last Reminder
   Date` (e.g. Placeholder Customer A, both rows) to 8+ days ago, keep
   `Last Reminder Stage = 1`, then run again. Confirm they now get Stage 2
   (not jumping to 3), `Reminder Count` increments, and the Stage 2
   template is used.
8. **Stage 3 approval check**: back-date again to 8+ days ago with `Last
   Reminder Stage = 2` for a customer whose raw `Stage` is 3 (e.g. INV-1001
   is old enough). Run again and confirm:
   - No email goes directly to the customer.
   - A row appears in `Pending Approvals` with their invoices and total.
   - The daily summary lists them under "Stage 3 escalations pending
     approval".
   - Tick `Approve` on that row, run again, and confirm the Stage 3 email
     now sends (redirected to the team address, since Test Mode is still
     on), `Sent` gets ticked, and the Follow-up Log/Invoices tab update.
9. **Status change check**: set an invoice's `Status` to `Paid` (or set
   Outstanding Amount to 0) and confirm it drops out of future runs
   immediately, with no code changes needed.

## Phase 3 — Go live

1. Replace the placeholder rows in `Streamline Import` and `Customer
   Directory` with real data (see README step 5).
2. Set `Test Mode = FALSE`.
3. Do one final **Run Now (Dry Run)** against the real data to sanity-check
   the customer list, stages, and "Needs attention" list before anything
   real goes out.
4. Set `Dry Run = FALSE`.
5. Run **Create/Reset Daily Trigger** once to (re)install the 9am daily job
   against the real Settings.
6. Monitor the daily summary email for the first few days, paying
   attention to "Needs attention" (fix missing emails in `Customer
   Directory`) and "Stage 3 escalations pending approval" (needs a human to
   tick Approve).
