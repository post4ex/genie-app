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
import VaultCustomersTile from './VaultCustomersTile';
import VaultVendorsTile from './VaultVendorsTile';
import VaultTaxesTile from './VaultTaxesTile';
import VaultGstTile from './VaultGstTile';
import VaultTdsTile from './VaultTdsTile';
import VaultServicesTile from './VaultServicesTile';
import VaultProductsTile from './VaultProductsTile';
import VaultBankCashTile from './VaultBankCashTile';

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
  VaultCustomersTile,
  VaultVendorsTile,
  VaultTaxesTile,
  VaultGstTile,
  VaultTdsTile,
  VaultServicesTile,
  VaultProductsTile,
  VaultBankCashTile,
};

export default {
  summary: VaultSummaryTile,
  'chart-of-accounts': VaultCoaTile,
  'trial-balance': VaultTrialBalanceTile,
  'profit-and-loss': VaultPnLTile,
  invoices: VaultInvoicesTile,
  'sales-invoices': VaultInvoicesTile,
  receipts: VaultReceiptsTile,
  'credit-notes': VaultCreditNotesTile,
  'purchase-bills': VaultPurchaseBillsTile,
  payments: VaultPaymentsTile,
  'debit-notes': VaultDebitNotesTile,
  contra: VaultContraTile,
  customers: VaultCustomersTile,
  vendors: VaultVendorsTile,
  suppliers: VaultVendorsTile,
  taxes: VaultTaxesTile,
  'gst-summary': VaultGstTile,
  'tds-summary': VaultTdsTile,
  services: VaultServicesTile,
  'service-items': VaultServicesTile,
  products: VaultProductsTile,
  'product-items': VaultProductsTile,
  'bank-cash': VaultBankCashTile,
  'bank-accounts': VaultBankCashTile,
};
