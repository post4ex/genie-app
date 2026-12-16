import VaultSummaryTile from './VaultSummaryTile';
import VaultCoaTile from './VaultCoaTile';
import VaultTrialBalanceTile from './VaultTrialBalanceTile';
import VaultPnLTile from './VaultPnLTile';
import VaultInvoicesTile from './VaultInvoicesTile';
import VaultReceiptsTile from './VaultReceiptsTile';
import VaultCreditNotesTile from './VaultCreditNotesTile';
import VaultPurchaseBillsTile from './VaultPurchaseBillsTile';
import VaultPaymentsTile from './VaultPaymentsTile';
import VaultDebitNotesTile from './VaultDebitNotesTile';
import VaultContraTile from './VaultContraTile';
import VaultChequesTile from './VaultChequesTile';
import VaultCustomersTile from './VaultCustomersTile';
import VaultVendorsTile from './VaultVendorsTile';
import VaultTaxesTile from './VaultTaxesTile';
import VaultGstTile from './VaultGstTile';
import VaultTdsTile from './VaultTdsTile';
import VaultServicesTile from './VaultServicesTile';
import VaultProductsTile from './VaultProductsTile';
import VaultBankCashTile from './VaultBankCashTile';
import LedgerExtraTiles from './VaultLedgerTiles';
import VaultBillingTile from './VaultBillingTile';
import VaultBillingConsoleTile from './VaultBillingConsoleTile';
import VaultPayrollTile from './VaultPayrollTile';
import VaultExpensesTile from './VaultExpensesTile';
import VaultJournalTile from './VaultJournalTile';

// Web ledger.html tile ids → React module. The 15 original modules cover the
// sections that already existed; VaultLedgerTiles covers the web tiles React
// did not have (billing, cheques, payroll, close-fy, placeholders, …).
const VAULT_TILES = {
  // Overview
  summary: VaultSummaryTile,
  'chart-of-accounts': VaultCoaTile,
  'trial-balance': VaultTrialBalanceTile,

  // Sales
  billing: VaultBillingTile,
  'billing-console': VaultBillingConsoleTile,
  'sales-invoices': VaultInvoicesTile,
  'credit-notes': VaultCreditNotesTile,
  customers: VaultCustomersTile,

  // Purchases
  'purchase-bills': VaultPurchaseBillsTile,
  'debit-notes': VaultDebitNotesTile,
  suppliers: VaultVendorsTile,

  // Payments
  receipts: VaultReceiptsTile,
  payments: VaultPaymentsTile,
  cheques: VaultChequesTile,
  'bank-accounts': VaultBankCashTile,
  wallet: { Row: VaultExpensesTile.PettyCashRow, Detail: VaultExpensesTile.PettyCashDetail },

  // Payroll & Expenses
  employees: { Row: VaultPayrollTile.EmployeesRow, Detail: VaultPayrollTile.EmployeesDetail },
  payroll: { Row: VaultPayrollTile.PayrollRow, Detail: VaultPayrollTile.PayrollDetail },
  'expense-claims': { Row: VaultExpensesTile.ExpenseClaimsRow, Detail: VaultExpensesTile.ExpenseClaimsDetail },
  'petty-cash': { Row: VaultExpensesTile.PettyCashRow, Detail: VaultExpensesTile.PettyCashDetail },
  'staff-advances': { Row: VaultExpensesTile.StaffAdvancesRow, Detail: VaultExpensesTile.StaffAdvancesDetail },
  'branch-advances': { Row: VaultExpensesTile.BranchAdvancesRow, Detail: VaultExpensesTile.BranchAdvancesDetail },

  // Ledger & Journals
  'journal-entries': VaultJournalTile,
  recurring: LedgerExtraTiles.recurring,
  'opening-balances': VaultJournalTile,
  'pending-approvals': LedgerExtraTiles['pending-approvals'],

  // Taxes & Master Catalogs
  taxes: VaultTaxesTile,
  'service-items': VaultServicesTile,
  'product-items': VaultProductsTile,

  // Reports & Tools
  'close-fy': LedgerExtraTiles['close-fy'],
  'bank-recon': LedgerExtraTiles['bank-recon'],
  'bulk-import': LedgerExtraTiles['bulk-import'],

  // Legacy aliases (older saved state / deep links)
  invoices: VaultInvoicesTile,
  contra: VaultContraTile,
  vendors: VaultVendorsTile,
  services: VaultServicesTile,
  products: VaultProductsTile,
  'bank-cash': VaultBankCashTile,
  'profit-and-loss': VaultPnLTile,
  'gst-summary': VaultGstTile,
  'tds-summary': VaultTdsTile,
  service: VaultServicesTile,
};

export {
  VaultSummaryTile,
  VaultCoaTile,
  VaultTrialBalanceTile,
  VaultPnLTile,
  VaultInvoicesTile,
  VaultReceiptsTile,
  VaultCreditNotesTile,
  VaultPurchaseBillsTile,
  VaultPaymentsTile,
  VaultDebitNotesTile,
  VaultContraTile,
  VaultChequesTile,
  VaultCustomersTile,
  VaultVendorsTile,
  VaultTaxesTile,
  VaultGstTile,
  VaultTdsTile,
  VaultServicesTile,
  VaultProductsTile,
  VaultBankCashTile,
  VaultPayrollTile,
  VaultExpensesTile,
  VaultJournalTile,
  LedgerExtraTiles,
};

export default VAULT_TILES;
