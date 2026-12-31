# Ledger screen — web → React parity & architecture summary

Date: 2026-12-31 (replaces stale 2026-12-14 doc)
Web source: `WEBAPP/ledger.html`, `WEBAPP/jawaS/vault*.js`, `WEBAPP/utils/vault-print-templates.js`
React source: `REACT/screens/VaultScreen.js`, `REACT/screens/vault/*`
Backend source: `FASTAPI/core/ledger/*.py`
Companion doc: `REACT/LEDGER_TILE_AUDIT.md` (tile-by-tile matrix, 2026-12-31 fixes, open items)

## 1. Tile grid (32 tiles, 8 sections)

Both Web and React use the same 8 sections, order, labels, and minimum roles (`REACT/screens/vault/ledgerTiles.js`).

| # | Section | Tile id | Label | Min role | React module | Status |
|---|---------|---------|-------|----------|--------------|--------|
| 1 | Overview | `summary` | Summary | MANAGER | `VaultSummaryTile.js` | Live (ahead of Web) |
| 2 | Overview | `chart-of-accounts` | Chart of Accounts | CLIENT | `VaultCoaTile.js` | Live (CRUD + print) |
| 3 | Overview | `trial-balance` | Trial Balance | CLIENT | `VaultTrialBalanceTile.js` | Live (+ print) |
| 4 | Sales | `billing` | Billing | CLIENT | `VaultBillingTile.js` | Live (full desk) |
| 5 | Sales | `billing-console` | Billing Console | MANAGER | `VaultBillingConsoleTile.js` | Live (merge/split/shift/bulk) |
| 6 | Sales | `sales-invoices` | Sales Invoices | CLIENT | `VaultInvoicesTile.js` | Live (create/void/CN/print) |
| 7 | Sales | `credit-notes` | Credit Notes | CLIENT | `VaultCreditNotesTile.js` | Live (create/void/print) |
| 8 | Sales | `customers` | Customers | CLIENT | `VaultCustomersTile.js` | Live (statement/send/print) |
| 9 | Purchases | `purchase-bills` | Purchase Bills | MANAGER | `VaultPurchaseBillsTile.js` | Live (create/TDS/DN/void/print) |
| 10 | Purchases | `debit-notes` | Debit Notes | MANAGER | `VaultDebitNotesTile.js` | Live (create/void/print) |
| 11 | Purchases | `suppliers` | Suppliers & Vendors | MANAGER | `VaultVendorsTile.js` | Live (statement/send/print) |
| 12 | Payments | `receipts` | Receipts | MANAGER | `VaultReceiptsTile.js` | Live (create/alloc/void/print) |
| 13 | Payments | `payments` | Payments | MANAGER | `VaultPaymentsTile.js` | Live (create/alloc/void/print) |
| 14 | Payments | `cheques` | Cheques & PDC | ACCOUNTANT | `VaultChequesTile.js` | Live (all 4 lifecycle actions) |
| 15 | Payments | `bank-accounts` | Bank Accounts | ACCOUNTANT | `VaultBankCashTile.js` | Live (CRUD/contra/statement) |
| 16 | Payments | `wallet` | Wallet | CLIENT | `VaultExpensesTile.js` | Live (ahead of Web) |
| 17 | Payroll & Expenses | `employees` | Employees | MANAGER | `VaultPayrollTile.js` | Live (IDB + balance + KYC) |
| 18 | Payroll & Expenses | `payroll` | Payroll | MANAGER | `VaultPayrollTile.js` | Partial dashboard (no salary engine) |
| 19 | Payroll & Expenses | `expense-claims` | Expense Claims | STAFF | `VaultExpensesTile.js` | Live (ahead of Web) |
| 20 | Payroll & Expenses | `petty-cash` | Petty Cash | STAFF | `VaultExpensesTile.js` | Live (ahead of Web) |
| 21 | Payroll & Expenses | `staff-advances` | Staff Advances | STAFF | `VaultExpensesTile.js` | Live (ahead of Web) |
| 22 | Payroll & Expenses | `branch-advances` | Branch Advances | MANAGER | `VaultExpensesTile.js` | Live (ahead of Web) |
| 23 | Ledger & Journals | `journal-entries` | Journal Entries | ACCOUNTANT | `VaultJournalTile.js` | Live (ahead of Web) |
| 24 | Ledger & Journals | `recurring` | Recurring | ACCOUNTANT | `VaultLedgerTiles.js` | Placeholder |
| 25 | Ledger & Journals | `opening-balances` | Opening Balances | ACCOUNTANT | `VaultJournalTile.js` | Live (ahead of Web) |
| 26 | Ledger & Journals | `pending-approvals` | Pending Approvals | ACCOUNTANT | `VaultLedgerTiles.js` | Placeholder |
| 27 | Taxes & Master Catalogs | `taxes` | Taxes & GST | MANAGER | `VaultTaxesTile.js` | Live read-only (+ GST summary) |
| 28 | Taxes & Master Catalogs | `service-items` | Services (SAC) | CLIENT | `VaultServicesTile.js` | Live read-only |
| 29 | Taxes & Master Catalogs | `product-items` | Products (HSN) | MANAGER | `VaultProductsTile.js` | Live read-only |
| 30 | Reports & Tools | `close-fy` | Close FY | ACCOUNTANT | `VaultLedgerTiles.js` | Live (lock/unlock) |
| 31 | Reports & Tools | `bank-recon` | Bank Recon | ACCOUNTANT | `VaultLedgerTiles.js` | Parse-only (no matching) |
| 32 | Reports & Tools | `bulk-import` | Bulk Import | ACCOUNTANT | `VaultLedgerTiles.js` | Placeholder |

## 2. Branch behaviour

- Role above `MANAGER`: must select a branch before tile feeds load.
- `CLIENT` / `STAFF` / `MANAGER`: branch is fixed from `user.BRANCH`.
- Single active branch is auto-selected.
- React fetches `/api/ledger/tile-counts[?branch_code=...]` on mount/branch change, then lazy-loads tile feeds via `TILE_FEED_KEYS` + `Promise.allSettled`.

## 3. Data sources

| Feed | Endpoint |
|------|----------|
| Tile counts | `GET /api/ledger/tile-counts` |
| Chart of Accounts | `GET /api/ledger/accounts` (fallback `/api/accounting/accounts`) |
| Trial Balance | `GET /api/ledger/reports/trial-balance` (fallback `/api/accounting/reports/trial-balance`) |
| Sales invoices / Credit notes | `GET /api/ledger/invoices`, `/api/ledger/credit-notes` (fallback `/api/accounting/*`) |
| Receipts / Bills / Payments / Debit notes | `GET /api/accounting/receipts`, `/vendor-bills`, `/vendor-payments`, `/debit-notes` |
| Customers / Suppliers | `GET /api/accounting/clients`, `/vendors` + local `B2B` / `CARRIERS` enrichment |
| Taxes / Services / Products | `GET /api/accounting/taxes`, `/catalog/services`, `/catalog/products` |
| Bank accounts / Cheques | `GET /api/accounting/bank-accounts`, `/cheques` |
| Summary KPI | `GET /api/accounting/summary` |
| FY locks | `GET /api/ledger/fy/locks` |
| Billing / Console | Local `ORDERS` + `GET /api/ledger/billing/invoice-statuses`, `/api/billing-console/unbilled` |
| Journal / Expenses / Opening Bal. | `GET /api/ledger/transactions?doc_type=JRN&limit=200` |
| Staff / Branch balances | `GET /api/ledger/balances/current?category=staff` / `branches` |

## 4. What changed since 2026-12-14

- Dedicated React modules replaced placeholders for `billing`, `billing-console`, `cheques`, `employees`, `payroll`, `wallet`, `petty-cash`, `expense-claims`, `staff-advances`, `branch-advances`, `journal-entries`, and `opening-balances`.
- 20 bug fixes and cleanups applied across `FASTAPI/core/ledger/`, `WEBAPP/jawaS/`, and `REACT/screens/` — see `REACT/LEDGER_TILE_AUDIT.md` section 2.
- Legacy unrouted tiles (`VaultContraTile.js`, `VaultPnLTile.js`, `VaultGstTile.js`, `VaultTdsTile.js`) remain only as `index.js` aliases.

## 5. Manual checks recommended with a live login

1. `MASTER`/`ADMIN`/`ACCOUNTANT`: select branch, confirm tile counts (especially `debit-notes` excluding `VOID` and `suppliers` including `CARRIER`/`VENDOR`), open `summary`, `chart-of-accounts`, `trial-balance` with a date range that has 0 rows.
2. `CLIENT`: confirm fixed branch and scoped tile grid.
3. Void a posted invoice/bill in an open FY and verify the reversal `JRN` posts before `status` flips to `VOID`.
4. Confirm `clear` is rejected (`400`) on a `CANCELLED` or `BOUNCED` cheque.
5. Confirm empty `expense-claims` / `journal-entries` / `opening-balances` show *"No records found"* instead of *"not wired yet"*.
6. Test `ALLOW_LOCAL_DEV_AUTH` behavior (default `false` should require Bearer token even on localhost).
