# Ledger — Current Status & Tile-by-Tile Audit

Date: 2026-12-31 (replaces stale 2026-12-14 audit)
Backend source: `FASTAPI/core/ledger/*.py` (10 files, 9,153 lines)
Web source: `WEBAPP/ledger.html`, `WEBAPP/jawaS/vault*.js`, `WEBAPP/utils/vault-print-templates.js` (27 JS files, 25,708 lines)
React source: `REACT/screens/VaultScreen.js`, `REACT/screens/vault/*.js` (30 JS files, 14,959 lines)

## 1. Summary

The 32-tile Ledger grid is shared across Web and React in 8 sections. **React is now ahead of Web on several modules** (`summary`, `wallet`, `petty-cash`, `expense-claims`, `staff-advances`, `branch-advances`, `journal-entries`, `opening-balances`, and live `employees` balances), because dedicated React modules have replaced the old placeholders.

Only **4 tiles** remain un-wired/stubbed in both apps: `recurring`, `pending-approvals`, `bulk-import` (placeholders), and `bank-recon` (parse-only, no backend matching). `payroll` shows live headcount/branch strength from `STAFF`, while salary structures and payslips are still pending.

## 2. Fixes Applied (2026-12-31 Pass)

| # | Layer | File | Fix |
|---|-------|------|-----|
| 1 | Backend | `FASTAPI/core/ledger/router.py` | Added missing `import json` and `from datetime import datetime` (fixed silent metadata wipe in `list_transactions` and 500 crash in `post_raw_transaction`) |
| 2 | Backend | `FASTAPI/core/ledger/notifier.py` | Changed `CARRIER_CODE` → `COMPANY_CODE` in `_resolve_party_and_branch()` (fixed supplier statement lookups) |
| 3 | Backend | `FASTAPI/core/ledger/router.py` | Fixed `/ledger/tile-counts`: `debit-notes` now uses `active_cnt` (`[0]`, excludes `VOID`) and `suppliers` matches `IN ('SUPPLIER', 'VENDOR', 'CARRIER')` |
| 4 | Backend | `FASTAPI/core/ledger/service.py` | Made `void_transaction()` and `void_invoice_and_reverse()` check FY lock on `date.today()` and post reversal `JRN` **before** marking original `VOID` |
| 5 | Backend | `FASTAPI/core/ledger/reports.py` | Applied `start_date`, `end_date`, `branch_code` filters to `get_trial_balance()` Postgres fallback |
| 6 | Backend | `FASTAPI/core/ledger/dynamic_metrics.py` | Changed `CASH_IN_HAND` from `'1020'` to `IN ('1000', '3002', '3003')` and fixed whitespace-sensitive JSON `LIKE` in `get_b2b_single_metrics()` |
| 7 | Backend | `FASTAPI/core/ledger/accounting_shim.py` | Blocked `CANCELLED` and `BOUNCED` cheques in `clear_accounting_cheque()` (HTTP 400) |
| 8 | Backend | `FASTAPI/core/ledger/router.py` | Gated unauthenticated localhost `MASTER` bypass in `get_ledger_user()` behind `ALLOW_LOCAL_DEV_AUTH=true` (defaults to `false`) |
| 9 | React | `REACT/screens/vault/VaultLedgerTiles.js` | Removed 7 live tile keys (`wallet`, `expense-claims`, `petty-cash`, `staff-advances`, `branch-advances`, `journal-entries`, `opening-balances`) from `PLACEHOLDER_COPY` |
| 10 | React | `REACT/screens/vault/VaultTrialBalanceTile.js` | Added `account_name`, `total_debit`, `total_credit` fallbacks in `categorySummary` and `buildTrialBalanceHtml` |
| 11 | React | `REACT/screens/vault/VaultBillingTile.js` | Fixed case-sensitive `s.TOPAY === 'Yes'` → `String(s.TOPAY || '').trim().toUpperCase() === 'YES'` |
| 12 | React | `REACT/screens/vault/VaultInvoicesTile.js` | Aligned `/api/unbillInvoice` payload to `{ inv_number: docNo, invoice_id: batchId, branch }` |
| 13 | React | `REACT/screens/vault/ledgerTiles.js` | Replaced stale `placeholder:*` source tags on `wallet`, `expense-claims`, `petty-cash`, `staff-advances`, `branch-advances` |
| 14 | React | `REACT/screens/vault/VaultBankCashTile.js`, `REACT/screens/VaultScreen.js` | Replaced hardcoded `26-27` / `25-26` FY labels and `2026-04-01`..`2027-03-31` dates with dynamic Indian FY (April–March) calculation |
| 15 | Webapp | `WEBAPP/jawaS/vault-summary.js` | Removed stray `showReports()` call in `load()` that immediately overwrote the dashboard |
| 16 | Webapp | `WEBAPP/jawaS/vault-customers.js`, `vault-suppliers.js`, `vault-trial-balance.js` | Replaced non-existent `VaultPage.selectTile` / `loadTile` / `openTile` with `VaultPage.activateTile` |
| 17 | Webapp | `WEBAPP/jawaS/vault-taxes.js` | Fixed `_activeItem = null` → `_activeTax = null` |
| 18 | Webapp | `WEBAPP/jawaS/vault-billing.js` | Fixed `x.key` → `x.CONSOLIDATION_KEY` in `printCurrentInvoice()` and `exportCurrentInvoice()` |
| 19 | Webapp | `WEBAPP/jawaS/vault-sales-invoices.js` | Aligned `/api/unbillInvoice` payload to `{ inv_number: docNo, invoice_id: batchId, branch }` |
| 20 | Webapp | `WEBAPP/jawaS/vault-trial-balance.js` | Made `fy_26_27` preset label and dates dynamic (`Current FY`) |

## 3. Tile-by-Tile Status (32 Tiles)

| Section | Tile | FASTAPI | WEBAPP | REACT |
|---|---|---|---|---|
| Overview | `summary` | Live (`/ledger/summary`, `/accounting/summary`) | Stubbed (`ledger = []`) | **Live** (`VaultSummaryTile.js`) |
| Overview | `chart-of-accounts` | Full CRUD + statement | Full CRUD + statement + print | **Live** CRUD + statement + Tally print (`VaultCoaTile.js`) |
| Overview | `trial-balance` | Live (PG fallback now filtered) | Live + filters + print | **Live** + filters + Tally print (`VaultTrialBalanceTile.js`) |
| Sales | `billing` | Live (issue/unbill/TOPAY/cash/send/reminder) | Live (full desk + exports) | **Live** (`VaultBillingTile.js`) |
| Sales | `billing-console` | Live (merge/split/shift/bulk) | Live | **Live** (`VaultBillingConsoleTile.js`) |
| Sales | `sales-invoices` | Live (`INV`/`BOS`, void, PDF, send) | Live (create/void/print) | **Live** (create/void/CN/Tally print, `VaultInvoicesTile.js`) |
| Sales | `credit-notes` | Live (`CN`/`BCN`, void, PDF, send) | Live (create/void/print) | **Live** (create/void/Tally print, `VaultCreditNotesTile.js`) |
| Sales | `customers` | Live statements + PDF + send | Live (IDB + AR overlay + send/print) | **Live** (statements/send/Tally print, `VaultCustomersTile.js`) |
| Purchases | `purchase-bills` | Live (`BIL`, TDS 194C, void) | Live (create/void/print) | **Live** (create/TDS/DN/void/Tally print, `VaultPurchaseBillsTile.js`) |
| Purchases | `debit-notes` | Live (`DN`/`BDN`, void, PDF, send) | Live (create/void/print) | **Live** (create/void/Tally print, `VaultDebitNotesTile.js`) |
| Purchases | `suppliers` | Live statements + PDF + send | Live (IDB + AP overlay + send/print) | **Live** (statements/send/Tally print, `VaultVendorsTile.js`) |
| Payments | `receipts` | Live (`REC`, void) | Live (create/void/print) | **Live** (create/alloc/void/Tally print, `VaultReceiptsTile.js`) |
| Payments | `payments` | Live (`PAY`, void) | Live (create/void/print) | **Live** (create/alloc/void/Tally print, `VaultPaymentsTile.js`) |
| Payments | `cheques` | Live (`deposit`/`clear`/`bounce`/`cancel`) | Live (`cancel` has no UI button) | **Live** (all 4 actions + create + print, `VaultChequesTile.js`) |
| Payments | `bank-accounts` | Live JSON CRUD + `CON` | Live (tabs/CRUD/contra/statement) | **Live** (tabs/CRUD/contra/statement/print, `VaultBankCashTile.js`) |
| Payments | `wallet` | Via `3002`/`3003` | Placeholder | **Live** (`VaultExpensesTile.js`) |
| Payroll & Expenses | `employees` | Live `staff` balances | IDB-only (`_glRows = []`) | **Live** (IDB + live balance + KYC/bank, `VaultPayrollTile.js`) |
| Payroll & Expenses | `payroll` | No salary engine | KPIs only; writes stubbed | Partial dashboard (salary/payslips `0`, `VaultPayrollTile.js`) |
| Payroll & Expenses | `expense-claims` | Via `JRN` | Stubbed | **Live** (`VaultExpensesTile.js`) |
| Payroll & Expenses | `petty-cash` | Via `3002`/`3003` | Stubbed | **Live** (`VaultExpensesTile.js`) |
| Payroll & Expenses | `staff-advances` | Via `/ledger/balances/current?category=staff` | Stubbed | **Live** (`VaultExpensesTile.js`) |
| Payroll & Expenses | `branch-advances` | Via `/ledger/balances/current?category=branches` | Stubbed | **Live** (`VaultExpensesTile.js`) |
| Ledger & Journals | `journal-entries` | Live `JRN` posting & void | Stubbed | **Live** (`VaultJournalTile.js`) |
| Ledger & Journals | `opening-balances` | Via `JRN` | Stubbed | **Live** (`VaultJournalTile.js`) |
| Ledger & Journals | `recurring` | Not implemented | Stubbed | Placeholder (`VaultLedgerTiles.js`) |
| Ledger & Journals | `pending-approvals` | Not implemented | Stubbed | Placeholder (`VaultLedgerTiles.js`) |
| Taxes & Catalogs | `taxes` | Live read-only | Live read-only | **Live** read-only + GST summary (`VaultTaxesTile.js`) |
| Taxes & Catalogs | `service-items` | Live read-only | Live read-only | **Live** read-only (`VaultServicesTile.js`) |
| Taxes & Catalogs | `product-items` | Live read-only | Live read-only | **Live** read-only (`VaultProductsTile.js`) |
| Reports & Tools | `close-fy` | Live lock/unlock | Live lock/unlock | **Live** lock/unlock (`VaultLedgerTiles.js`) |
| Reports & Tools | `bank-recon` | Not implemented | Parse-only | Parse-only (`VaultLedgerTiles.js`) |
| Reports & Tools | `bulk-import` | Not implemented | Stubbed | Placeholder (`VaultLedgerTiles.js`) |

## 4. Known Open Items

### Security / Policy Decisions Needed
1. **Missing `require_role` checks** on mutating routes in `router.py` (`/transactions`, `/invoices`, `/receipts`, `/bills`, `/payments`, `/contra`, `/credit-notes`, `/debit-notes`, `/journal`, `/gst/filings`, `/sync`, `/config/reload`, `*/send`) and `accounting_shim.py` (`/invoices`, `/receipts`, `/receipts/{doc_no}/void`, `/vendor-bills`, `/vendor-payments`, `/vendor-payments/{doc_no}/void`, `/credit-notes`, `/debit-notes`, `/journal`, `/cheques/*`).
2. **Inconsistent `CLIENT` tenant & branch scoping** — `CLIENT` is scoped on `/ledger/balances/*`, `/ledger/documents/{doc_no}/pdf`, and `/ledger/clients/{code}/statement/pdf`, but not on `/ledger/accounts/{code}/statement`, `/ledger/transactions`, `/ledger/invoices`, `/ledger/suppliers/{code}/statement/pdf`, or `/accounting/*`.
3. **2FA OTP `write_token` UI flow** — `/api/unbillInvoice` in `FASTAPI/core/handlers/orders.py` requires `otp_service.consume_write_token("invoice_revert", ...)`. Both `VaultInvoicesTile.js` and `vault-sales-invoices.js` now send the matching payload shape (`inv_number`, `invoice_id`, `branch`), but still need an OTP token prompt if voiding batch-origin invoices from those screens.

### Minor Technical Debt / Unbuilt Features
- `get_gst_summary()` hardcodes `total_rcm_liability: 0.0`.
- `ChequeBounce.bounce_charge` is accepted by the schema but never posted/stored.
- `append_to_client_invoice()` in `service.py` has no HTTP route.
- `accounting_shim.py` `invoices`, `credit-notes`, and `journal` list endpoints lack a Postgres fallback when SQLite is empty (`journal` also includes `VOID`).
- `WEBAPP/jawaS/vault.js`: `_buildReport()` hardcodes empty arrays; `stock-transfers` and `reports` are in `TILE_MIN_ROLE` with no route handler.
- `WEBAPP/jawaS/vault-trial-balance.js`: branch filter dropdown still hardcodes 9 hubs (missing `DDN`).
- `WEBAPP/jawaS/vault-credit-notes.js` sends `{ reason }` in JSON body on void, while invoices/bills/debit notes send `?reason=` query param.
- `REACT/screens/vault/VaultLedgerTiles.js` still retains superseded `Billing*`, `BillingConsole*`, `Cheques*`, `Employees*`, `Payroll*` exports (left intact to avoid breaking any external imports).
- Legacy unrouted React files (`VaultContraTile.js`, `VaultPnLTile.js`, `VaultGstTile.js`, `VaultTdsTile.js`) remain only as `index.js` aliases; `VaultGstTile.js` uses different summary field names than `VaultTaxesTile.js`.
- Stubbed modules awaiting backend engines: `recurring`, `pending-approvals`, `bulk-import`, `bank-recon` matching, `payroll` salary/payslip processing.

## 5. Verification Performed

- **Static syntax checks passed:**
  - `python3 -m py_compile` OK on `router.py`, `notifier.py`, `service.py`, `reports.py`, `dynamic_metrics.py`, `accounting_shim.py`.
  - `node --check` OK on `vault-summary.js`, `vault-customers.js`, `vault-suppliers.js`, `vault-trial-balance.js`, `vault-taxes.js`, `vault-billing.js`, `vault-sales-invoices.js`.
- **Not verified:** No live server/API calls, no browser/device UI testing, and no Expo export run in this pass.
