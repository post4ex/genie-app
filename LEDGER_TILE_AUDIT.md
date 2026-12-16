# Ledger — tile by tile, field by field audit

Date: 2026-12-14
Web source: `WEBAPP/ledger.html`, `WEBAPP/jawaS/vault-*.js`
React source: `REACT/screens/VaultScreen.js`, `REACT/screens/vault/*`
Companion doc: `REACT/LEDGER_WEB_POSTMORTEM.md` (build scope + manual test list)

## 1. Method

For each tile I read the web list renderer, the detail renderer and the action
handlers, then compared them with the React `Row` / `Detail` module. "Fixed"
means the code changed in this pass. "Gap" means the web field or action is
still missing in React, and is listed with a priority at the end.

Priority: **P1** wrong data or a broken call, **P2** missing field a user reads
every day, **P3** missing extra (print, mail, filters).

## 2. Field-level fixes applied in this pass

| # | Fix | Where |
|---|-----|-------|
| 1 | Document normaliser now keeps `metadata`, `client`, `vendor`, `branch_name`, `created_by`, `taxable_amount`, `cgst`, `sgst`, `igst`, `total_tax`, `batch_id`, `orders_count`, original invoice/bill no | `VaultScreen.js` `asDoc()` |
| 2 | Wrong badge fixed: invoices and purchase bills showed `OPEN` / `PAYABLE` because `cleared` was always false. Now `POSTED` / `DRAFT` / `VOID`, exactly as web `_getStatusBadge` | `VaultInvoicesTile.js`, `VaultPurchaseBillsTile.js`, `VaultCreditNotesTile.js`, `VaultDebitNotesTile.js`, `VaultReceiptsTile.js`, `VaultPaymentsTile.js` |
| 3 | New shared `DocStatusBadge`, `DocEntries`, `VoidDocument` (reason + confirm) | `VaultLedgerTiles.js` |
| 4 | Double-entry GL table (account, entity, memo, Dr, Cr, totals) now in invoice, bill, credit note, debit note, receipt and payment detail | same 6 tiles, from `GET /api/ledger/transactions/{doc_no}` |
| 5 | Branch added to invoice and bill list rows; voided rows show struck amount | `VaultInvoicesTile.js`, `VaultPurchaseBillsTile.js` |
| 6 | Invoice detail fields added: Billed From (branch), Billed To, client code, client GSTIN, CGST/SGST/IGST, total tax, voucher status, created by, billing batch banner | `VaultInvoicesTile.js` |
| 7 | Bill detail fields added: vendor code, vendor bill no, branch, ITC from metadata, voucher status, created by | `VaultPurchaseBillsTile.js` |
| 8 | Broken call fixed: invoice credit note now `POST /api/accounting/credit-notes` (old path `/invoices/{id}/credit-note` did not exist) | `VaultInvoicesTile.js` |
| 9 | Broken call fixed: bill debit note now `POST /api/accounting/debit-notes` (old path `/vendor-bills/{id}/debit-note` did not exist) | `VaultPurchaseBillsTile.js` |
| 10 | Void / Reverse added for invoices, bills, credit notes and debit notes with a typed reason → `POST /api/ledger/transactions/{doc_no}/void?reason=` | 4 tiles |
| 11 | Taxes & GST detail adds live Output / ITC / Net GST (web `vault-taxes.js` loads GST summary beside the rates) | `VaultTaxesTile.js` |

Checks after the fixes: Babel parse of all 9 changed files OK; `npx expo export
--platform web` exit 0 (`/tmp/reactweb_ledger3`).

## 3. Tile-by-tile

### Overview

**summary**
- Web row: financial category chips (All / Banks / Cash) + summary entries.
- Web detail: KPI dashboard (revenue, expenses, profit, receivables, payables,
  cash & bank) + reports grid.
- Web actions: open category, open report.
- React: one row "Financial Summary"; detail shows 4 metrics + profit card.
- Gap: category chips (P3), reports grid (P3). Amounts are now live from
  `/api/accounting/summary`.

**chart-of-accounts**
- Web row: name, `#code`, type.
- Web detail: account profile, live statement, **create / edit / delete**.
- React: name, type, code, balance; detail profile + statement + Dr/Cr metrics.
- Gap: create / edit / delete account (P2 — write actions).

**trial-balance**
- Web row: code, name, Dr, Cr, net.
- Web detail: parity banner, Dr/Cr/net, account drill-down.
- Web actions: report period filter, print.
- React: same row fields, same parity banner.
- Gap: period filter (P3), print (P3), account drill-down (P3).

### Sales

**billing**
- Web row: batch id / INV no, client (code), date, total, BILLED or UNBILLED.
- Web detail: shipment list of the batch, invoice date, totals, invoice status.
- Web actions: Issue Invoice, settle TOPAY, recover TOPAY, send reminder.
- React: batch segments from `ORDERS` (INVOICE_ID / INV_NUMBER / order), client,
  branch, date, total, shipments count, BILLED badge, Issue Invoice.
- Gap: shipment-level list inside the batch (P2), TOPAY settle/recover and
  reminder actions (P3), invoice date picker (uses document date, P3).

**billing-console**
- Web: invoice status console (PAID / PARTIAL / UNPAID / TOPAY SETTLED) with
  bulk settle tools.
- React: same status rows + amount + settled + due.
- Gap: settle TOPAY, recover TOPAY, cash-bill settle, send reminder (P3).

**sales-invoices**
- Web row: doc no, status badge, client name (code), amount, date, branch.
- Web detail: header + badge, Billed From (branch address, GSTIN, bank, UPI),
  Billed To (client address, GSTIN, mobile, email), tax split (taxable, CGST,
  SGST, IGST, total), GL entries table, batch origin banner.
- Web actions: Print, Void / Reverse (Manager+).
- React row: doc no, client, date, branch, amount, POSTED/DRAFT/VOID. ✔ fixed
- React detail: amounts, client, code, GSTIN, branch, date, tax split, tax
  total, narration, status, created by, batch banner, GL table, Void. ✔ fixed
- Gap: Print (P3), full postal addresses and bank/UPI block (P2), invoice line
  items (P2).

**credit-notes**
- Web row: CN no, status, client, amount, date.
- Web detail: credited-to party, original invoice, GL table, reason, totals.
- Web actions: Print, Void.
- React: same row + badge; detail has client, original invoice, reason, GL
  impact text, GL table, Void. ✔ fixed
- Gap: Print (P3), create credit note form (P2), address block (P3).

**customers**
- Web row: name, code, city or branch + GSTIN prefix, balance badge.
- Web detail: billing address, contact & alert (phone, email, status), credit
  limit / period / cycle, running statement with period filter.
- Web actions: Filter Period, Print, send statement mail.
- React: name, code, A/C, ledger txn hint, outstanding; detail metrics +
  statement rows.
- Gap: address / contact / credit block (P2), period filter (P2), print and
  mail statement (P3).

### Purchases

**purchase-bills**
- Web row: bill no, vendor, date, amount, status.
- Web detail: supplier, vendor bill no, branch, tax/ITC, GL table, narration.
- Web actions: Print, Void, Debit Note.
- React: same row + badge; detail now has vendor code, vendor bill no, branch,
  ITC, status, created by, GL table, Void, Debit Note. ✔ fixed
- Gap: Print (P3), line items (P3).

**debit-notes**
- Web row: DN no, vendor, amount, date.
- Web detail: vendor, original bill, GL table, reason.
- Web actions: Print, Void.
- React: same row + badge; detail + GL table + Void. ✔ fixed
- Gap: create debit note form (P2), Print (P3).

**suppliers**
- Web row: name, code, city + GSTIN prefix, payable badge.
- Web detail: supplier profile, payable statement with period filter.
- Web actions: Filter Period, Print, send statement.
- React: name, vendor code, payable; detail with vendor statement.
- Gap: profile block (P2), period filter (P2), print/mail (P3).

### Payments

**receipts**
- Web row: receipt no, client, date, amount, mode, branch.
- Web detail: party, mode/account, reference/UTR, narration, GL table.
- Web actions: + Record Receipt, Print, Void.
- React: same row + status badge; detail + GL table + Void. ✔ fixed
- Gap: Record Receipt form (P2), print (P3), mode from metadata (P2).

**payments**
- Web row: payment no, vendor, date, amount, account, branch.
- Web detail: vendor, disbursing account, UTR, narration, GL table.
- Web actions: + Record Payment, Print, Void.
- React: same row + status badge; detail + GL table + Void. ✔ fixed
- Gap: Record Payment form (P2), print (P3).

**cheques**
- Web row: cheque no, party, type/PDC, date, bank, amount, status.
- Web detail: all fields + linked GL audit table.
- Web actions: + Record Cheque, Deposit, Clear, Bounce, Cancel.
- Web filters: direction (ALL / INWARD / OUTWARD / PDC), date range, status.
- React: row + detail show the same fields; actions Deposit / Clear / Bounce /
  Cancel per status; GL audit table not included.
- Gap: Record Cheque form (P2), filters (P2), cheque GL audit table (P3).

**bank-accounts**
- Web: All / Banks / Cash chips, bank list with live balance, add bank, edit,
  toggle status, statement, contra transfer form.
- React: bank + cash list with live balance, statement detail.
- Gap: chips (P2), add / edit / status toggle (P2), contra form (P2).

**wallet**
- Web: `showWallet()` = petty-cash view, empty register.
- React: same empty placeholder. ✔

### Payroll & Expenses

**employees**
- Web row: initials, name, code, status, Dr/Cr balance, branch, department,
  role badge, mobile.
- Web detail: profile, staff ledger entries, opening/closing balance.
- React: name, code, role, branch, department, mobile, status; detail shows the
  profile fields.
- Gap: staff ledger balance and entries (P2) — needs an employee GL endpoint
  or `/balances/entity/{code}`.

**payroll**
- Web: KPI dashboard (total, active, salaries set, monthly payroll, payslips) +
  salary list + payslip list. Salary structures and payslips are pending in web.
- React: same 5 KPIs from `STAFF`; a note says the salary engine is pending. ✔
- Gap: salary list / payslip list shells (P3; both empty in web too).

**expense-claims, petty-cash, staff-advances, branch-advances**
- Web: empty ("pending — not yet wired to the accounting engine").
- React: same empty registers, same wording. ✔

### Ledger & Journals

**journal-entries, recurring, opening-balances, pending-approvals**
- Web: pending / empty.
- React: same empty registers. ✔

### Taxes & Master Catalogs

**taxes**
- Web row: tax name, code, rate.
- Web detail: rate, tax identifier, control account, applicable basis, GST
  summary card, compliance note.
- React: name, code, rate, Net/Dr/Cr, plus live Output / ITC / Net GST. ✔ fixed
- Gap: control account id and "applicable basis" text (P3).

**service-items**
- Web row: name, MODE badge, SAC, GST%, UOM.
- Web detail: description, SAC, tax, UOM, min weight, volumetric divisor,
  revenue ledger.
- React: name, mode code, SAC, rate, UOM; detail covers code, mode, min weight,
  divisor, revenue ledger.
- Gap: mode name badge vs code (P3), expense account (P3).

**product-items**
- Web row: name, SKU, HSN, GST%.
- Web detail: SKU, HSN, tax, UOM, units per pack, asset account.
- React: same fields (SKU, HSN, tax, asset).
- Gap: UOM / units per pack on detail if absent (P3).

### Reports & Tools

**close-fy**
- Web list: FY selector + branch selector + FY lock records with OPEN/LOCKED.
- Web detail: period card, totals summary, Lock / Unlock (Admin).
- React: FY lock rows + detail with status, dates, locked by, notes, Lock /
  Unlock (Admin gate).
- Gap: FY inspect summary totals (P2), branch selector (P3).

**bank-recon**
- Web: paste TSV/JSON statement → Parse & Match; matching list empty because
  payments are not wired.
- React: same input, same parse rules, 0 matched with the same note. ✔

**bulk-import**
- Web: "Bulk Import is not wired up yet."
- React: same text. ✔

## 4. Open gaps, grouped

**P1 — wrong / broken:** none known after fixes 2, 8, 9.

**P2 — missing field the user reads daily**
1. Customers / suppliers: address, contact, credit limit / period / cycle block.
2. Customers / suppliers: statement period filter.
3. Receipts: payment mode from metadata in list and detail.
4. Invoices: postal address block and bank / UPI block on the invoice detail.
5. Cheques: Record Cheque form + direction / date / status filters.
6. Bank accounts: All / Banks / Cash chips, add / edit / status toggle, contra form.
7. Create forms: credit note, debit note, receipt, payment.
8. Employees: staff ledger balance and entries.
9. Close FY: FY totals summary.
10. Billing: shipment-level list inside a batch.

**P3 — extra (print, mail, filters, reports)**
1. Print on invoices, bills, notes, receipts, payments, customers, suppliers,
   trial balance.
2. Mail statements (client / supplier).
3. Summary category chips and reports grid.
4. Billing / billing-console TOPAY settle, recover, reminder actions.
5. COA create / edit / delete.
6. Trial balance period filter and drill-down.
7. Cheque GL audit table, tax control account / basis, close-fy branch selector.

## 5. Not verified

- No live UI check. Chrome is not installed and there is no login session, so
  none of the rows, badges, GL tables or void dialogs were seen on screen.
- No live API check. The void path, credit-note / debit-note creation payloads
  and GL entry fetch were not run against the server; their request shapes come
  from reading `FASTAPI/core/ledger/models.py`, `router.py` and
  `accounting_shim.py`.
- Checks done: Babel parse OK for all changed files, web export exit 0.
