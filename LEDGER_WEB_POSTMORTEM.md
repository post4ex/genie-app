# Ledger screen — web → React parity audit

Date: 2026-12-14
Web source: `WEBAPP/ledger.html`, `WEBAPP/jawaS/vault.js`, `WEBAPP/jawaS/vault-*.js`
React target: `REACT/screens/VaultScreen.js`, `REACT/screens/vault/*`

## 1. Tile grid

The web page is one grid of 32 tiles in 8 titled sections. React now uses the
same sections, the same order, the same labels and the same minimum role.

| # | Section | Tile id | Web label | Min role | React module |
|---|---------|---------|-----------|----------|--------------|
| 1 | Overview | summary | Summary | MANAGER | VaultSummaryTile |
| 2 | Overview | chart-of-accounts | Chart of Accounts | CLIENT | VaultCoaTile |
| 3 | Overview | trial-balance | Trial Balance | CLIENT | VaultTrialBalanceTile |
| 4 | Sales | billing | Billing | CLIENT | VaultLedgerTiles.Billing |
| 5 | Sales | billing-console | Billing Console | MANAGER | VaultLedgerTiles.BillingConsole |
| 6 | Sales | sales-invoices | Sales Invoices | CLIENT | VaultInvoicesTile |
| 7 | Sales | credit-notes | Credit Notes | CLIENT | VaultCreditNotesTile |
| 8 | Sales | customers | Customers | CLIENT | VaultCustomersTile |
| 9 | Purchases | purchase-bills | Purchase Bills | MANAGER | VaultPurchaseBillsTile |
| 10 | Purchases | debit-notes | Debit Notes | MANAGER | VaultDebitNotesTile |
| 11 | Purchases | suppliers | Suppliers & Vendors | MANAGER | VaultVendorsTile |
| 12 | Payments | receipts | Receipts | MANAGER | VaultReceiptsTile |
| 13 | Payments | payments | Payments | MANAGER | VaultPaymentsTile |
| 14 | Payments | cheques | Cheques & PDC | ACCOUNTANT | VaultLedgerTiles.Cheques |
| 15 | Payments | bank-accounts | Bank Accounts | ACCOUNTANT | VaultBankCashTile |
| 16 | Payments | wallet | Wallet | CLIENT | VaultLedgerTiles placeholder |
| 17 | Payroll & Expenses | employees | Employees | MANAGER | VaultLedgerTiles.Employees |
| 18 | Payroll & Expenses | payroll | Payroll | MANAGER | VaultLedgerTiles.Payroll |
| 19 | Payroll & Expenses | expense-claims | Expense Claims | STAFF | VaultLedgerTiles placeholder |
| 20 | Payroll & Expenses | petty-cash | Petty Cash | STAFF | VaultLedgerTiles placeholder |
| 21 | Payroll & Expenses | staff-advances | Staff Advances | STAFF | VaultLedgerTiles placeholder |
| 22 | Payroll & Expenses | branch-advances | Branch Advances | MANAGER | VaultLedgerTiles placeholder |
| 23 | Ledger & Journals | journal-entries | Journal Entries | ACCOUNTANT | VaultLedgerTiles placeholder |
| 24 | Ledger & Journals | recurring | Recurring | ACCOUNTANT | VaultLedgerTiles placeholder |
| 25 | Ledger & Journals | opening-balances | Opening Balances | ACCOUNTANT | VaultLedgerTiles placeholder |
| 26 | Ledger & Journals | pending-approvals | Pending Approvals | ACCOUNTANT | VaultLedgerTiles placeholder |
| 27 | Taxes & Master Catalogs | taxes | Taxes & GST | MANAGER | VaultTaxesTile (+GST summary) |
| 28 | Taxes & Master Catalogs | service-items | Services (SAC) | CLIENT | VaultServicesTile |
| 29 | Taxes & Master Catalogs | product-items | Products (HSN) | MANAGER | VaultProductsTile |
| 30 | Reports & Tools | close-fy | Close FY | ACCOUNTANT | VaultLedgerTiles.CloseFy |
| 31 | Reports & Tools | bank-recon | Bank Recon | ACCOUNTANT | VaultLedgerTiles.BankRecon |
| 32 | Reports & Tools | bulk-import | Bulk Import | ACCOUNTANT | VaultLedgerTiles placeholder |

Config file: `REACT/screens/vault/ledgerTiles.js` (sections, labels, gates,
`ct-*` colours). One map drives both the grid and `openTile()` gating, so the
grid and the gate cannot drift.

## 2. Branch behaviour (web vault.js `_init`, `_activateTile`)

- Role above MANAGER: branch must be picked from branch tiles. Until then the
  tile list shows `Please select a branch to view data.` and no API call runs.
- CLIENT / STAFF / MANAGER: branch is fixed from `user.BRANCH`; no picker.
- One active branch → picked automatically, as web does.
- Active branch pill: green `Branch XX active` + Change, amber `Select branch`.
- Changing the branch reloads every ledger feed with `?branch=` / `?branch_code=`.

## 3. Data sources (same endpoints as the web modules)

| Feed | Endpoint |
|------|----------|
| Chart of Accounts | `GET /api/ledger/accounts` |
| Trial Balance | `GET /api/accounting/reports/trial-balance` |
| Sales invoices | `GET /api/accounting/invoices` |
| Receipts | `GET /api/accounting/receipts` |
| Credit notes | `GET /api/accounting/credit-notes` |
| Purchase bills | `GET /api/accounting/vendor-bills` |
| Vendor payments | `GET /api/accounting/vendor-payments` |
| Debit notes | `GET /api/accounting/debit-notes` |
| Customers | `GET /api/accounting/clients` |
| Suppliers | `GET /api/accounting/vendors` |
| Taxes | `GET /api/accounting/taxes` |
| Services / Products | `GET /api/accounting/catalog/services`, `.../products` |
| Bank accounts | `GET /api/accounting/bank-accounts` |
| Cheques | `GET /api/accounting/cheques` |
| Summary KPI | `GET /api/accounting/summary` |
| FY locks | `GET /api/ledger/fy/locks` |
| Invoice statuses | `GET /api/ledger/billing/invoice-statuses` |
| Employees / payroll | local `STAFF` sheet (`getAppData`), as web |

Each request is `Promise.allSettled`. A failed feed does not blank the screen;
the count shows nothing and a short warning names the failed feed count.

## 4. Tile actions that now work

- Billing: unbilled batch → **Issue Invoice** → `POST /api/issueInvoice`
  (`invoice_id`, `inv_date`, no mail/settle flags, same as web).
- Cheques: Deposit / Clear / Bounce / Cancel per status → `POST
  /api/accounting/cheques/{id}/{action}`.
- Close FY: Lock (`POST /api/ledger/fy/lock`) and admin Unlock
  (`POST /api/ledger/fy/unlock`).
- Bank Recon: paste TSV/JSON statement, Parse & Match.
- Taxes & GST: adds live Output / ITC / Net GST from
  `GET /api/accounting/reports/gst-summary`, as web `vault-taxes.js` does.
- Existing modules keep their actions: invoice credit note, receipt void,
  vendor payment void, purchase bill debit note, contra settlement.

## 5. Deliberate differences from web

1. **Visual style is React's**: `Tray` cards, `GradientGlyph` (MaterialCommunity
   Icons), two tiles per row. Web uses `classy-tile` + Font Awesome + up to
   7 columns. Tile colours and section order come from web.
2. **Page title** is `Ledger / Accounting & Finance` (web title). The React
   screen used to say "The Vault".
3. **Counts on tiles** are a React extra. The web ledger tiles carry no count.
   Counts come from loaded feeds; tiles with no count show the clock glyph.
4. **Old React-only tiles were removed from the grid** because the web ledger
   page has no such tiles: Profit & Loss, GST Summary, TDS Summary, Contra
   Voucher, Vendor Payments label, "Vendors (Carriers)". Their modules are
   still exported and aliased in `screens/vault/index.js` (e.g. `invoices`,
   `contra`, `profit-and-loss`) so nothing is deleted.
5. **Wallet** opens the same empty petty-cash view as web `showWallet()`.
6. **Branch Advances** uses `ct-pink`, which the web page references but
   `style.css` does not define. React defines a pink token for it.
7. Web keeps the branch filter in `localStorage`; React does not persist it yet.

## 6. Web modules that are still placeholders, and are placeholders here too

These are **not** missing React work. The web modules themselves are empty:

- `vault-expenses.js` — "pending — not yet wired to the accounting engine",
  empty `_glRows`, empty claims list.
- `vault-journal.js` — pending; recurring templates and opening balances empty.
- `vault-pending-approvals.js` — pending; empty queue.
- `vault-summary.js` bank recon — payment matching awaits the engine
  (`const payments = []`), so 0 matched.
- `vault-summary.js` bulk import — "Bulk Import is not wired up yet."
- `vault-payroll.js` salary structures and payslips — pending. React shows the
  same KPIs from `STAFF` (total, active, salaries set = 0, payroll = ₹0.00).

## 7. Not verified

- Live UI: no browser session or Chrome on this machine. The grid, branch
  gating, tile colours and split view were not looked at on a device.
- Live API: no login token here, so no feed, count, action (issue invoice,
  cheque clear, FY lock) was run against the server.
- Build checks passed: Babel parse of all changed files, and
  `npx expo export --platform web` → exit 0.

## 8. Manual checks to run with a login

1. MASTER/ADMIN/ACCOUNTANT: grid shows `Select branch`, pick a branch, feeds
   load, pill turns green; open Summary, Chart of Accounts, Trial Balance.
2. CLIENT: grid has 8 tiles (Chart of Accounts, Trial Balance, Billing, Sales
   Invoices, Credit Notes, Customers, Wallet, Services); branch fixed to own code.
3. Sell: open Sales Invoices, Receipts, Billing; counts match web counts.
4. Payments: open Cheques, run Deposit/Clear on a RECEIVED cheque.
5. Reports: lock an open FY, try a backdated post, unlock as ADMIN.
6. Placeholder tiles: empty list text matches web.
