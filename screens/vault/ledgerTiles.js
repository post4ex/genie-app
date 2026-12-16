// screens/vault/ledgerTiles.js — Ledger tile map (web ledger.html parity)
//
// Source of truth: WEBAPP/ledger.html (tile order, section order, labels,
// ct-* colour tokens) and WEBAPP/jawaS/vault.js (TILE_MIN_ROLE, TILE_LABELS).
// The 32 tiles below appear in exactly the same section order as the web page.

// ── Web .ct-* design tokens (WEBAPP/assets/css/style.css 4820-4833) ─────────
const CT = {
  blue:    { grad: ['#3b82f6', '#06b6d4'], bg: '#eff6ff', border: '#bfdbfe', accent: '#2563eb' },
  indigo:  { grad: ['#4338ca', '#6366f1'], bg: '#eef2ff', border: '#c7d2fe', accent: '#4f46e5' },
  amber:   { grad: ['#d97706', '#ef4444'], bg: '#fffbeb', border: '#fde68a', accent: '#d97706' },
  teal:    { grad: ['#0d9488', '#14b8a6'], bg: '#f0fdfa', border: '#99f6e4', accent: '#0d9488' },
  orange:  { grad: ['#ea580c', '#f97316'], bg: '#fff7ed', border: '#fed7aa', accent: '#ea580c' },
  slate:   { grad: ['#475569', '#64748b'], bg: '#f8fafc', border: '#cbd5e1', accent: '#475569' },
  purple:  { grad: ['#9333ea', '#c084fc'], bg: '#faf5ff', border: '#e9d5ff', accent: '#9333ea' },
  yellow:  { grad: ['#ca8a04', '#f59e0b'], bg: '#fefce8', border: '#fde047', accent: '#ca8a04' },
  green:   { grad: ['#16a34a', '#22c55e'], bg: '#f0fdf4', border: '#bbf7d0', accent: '#16a34a' },
  emerald: { grad: ['#059669', '#10b981'], bg: '#ecfdf5', border: '#a7f3d0', accent: '#059669' },
  sky:     { grad: ['#0284c7', '#38bdf8'], bg: '#f0f9ff', border: '#bae6fd', accent: '#0284c7' },
  red:     { grad: ['#dc2626', '#ef4444'], bg: '#fef2f2', border: '#fecaca', accent: '#dc2626' },
  rose:    { grad: ['#e11d48', '#fb7185'], bg: '#fff1f2', border: '#fecdd3', accent: '#e11d48' },
  // ledger.html uses ct-pink for Branch Advances, but style.css has no such
  // token. The web tile therefore renders in the plain base tile colours.
  pink:    { grad: ['#db2777', '#f472b6'], bg: '#fdf2f8', border: '#fbcfe8', accent: '#db2777' },
};

const tile = (id, label, icon, ct, minRole, source) => ({ id, label, icon, ...CT[ct], minRole, source });

// source keys tell VaultScreen which endpoint / local sheet feeds the tile.
export const SECTIONS = [
  {
    id: 'overview',
    label: 'Overview',
    icon: 'chart-pie',
    colors: ['#2563eb', '#3b82f6'],
    tiles: [
      tile('summary', 'Summary', 'chart-pie', 'blue', 'MANAGER', 'summary'),
      tile('chart-of-accounts', 'Chart of Accounts', 'book-open-page-variant', 'indigo', 'CLIENT', 'accounts'),
      tile('trial-balance', 'Trial Balance', 'scale-balance', 'purple', 'CLIENT', 'trial-balance'),
    ],
  },
  {
    id: 'sales',
    label: 'Sales',
    icon: 'cart-outline',
    colors: ['#d97706', '#f59e0b'],
    tiles: [
      tile('billing', 'Billing', 'calculator-variant', 'amber', 'CLIENT', 'billing'),
      tile('billing-console', 'Billing Console', 'tune-variant', 'indigo', 'MANAGER', 'billing-statuses'),
      tile('sales-invoices', 'Sales Invoices', 'receipt-text-outline', 'green', 'CLIENT', 'invoices'),
      tile('credit-notes', 'Credit Notes', 'credit-card-refund-outline', 'rose', 'CLIENT', 'credit-notes'),
      tile('customers', 'Customers', 'account-group', 'purple', 'CLIENT', 'customers'),
    ],
  },
  {
    id: 'purchases',
    label: 'Purchases',
    icon: 'store-outline',
    colors: ['#ea580c', '#f97316'],
    tiles: [
      tile('purchase-bills', 'Purchase Bills', 'file-document-outline', 'orange', 'MANAGER', 'bills'),
      tile('debit-notes', 'Debit Notes', 'note-outline', 'red', 'MANAGER', 'debit-notes'),
      tile('suppliers', 'Suppliers & Vendors', 'office-building-outline', 'yellow', 'MANAGER', 'vendors'),
    ],
  },
  {
    id: 'payments',
    label: 'Payments',
    icon: 'cash-multiple',
    colors: ['#4f46e5', '#6366f1'],
    tiles: [
      tile('receipts', 'Receipts', 'cash-multiple', 'emerald', 'MANAGER', 'receipts'),
      tile('payments', 'Payments', 'bank-transfer-out', 'amber', 'MANAGER', 'payments'),
      tile('cheques', 'Cheques & PDC', 'checkbook', 'indigo', 'ACCOUNTANT', 'cheques'),
      tile('bank-accounts', 'Bank Accounts', 'bank-outline', 'blue', 'ACCOUNTANT', 'bank-accounts'),
      tile('wallet', 'Wallet', 'wallet-outline', 'teal', 'CLIENT', 'placeholder:wallet'),
    ],
  },
  {
    id: 'payroll',
    label: 'Payroll & Expenses',
    icon: 'receipt',
    colors: ['#e11d48', '#fb7185'],
    tiles: [
      tile('employees', 'Employees', 'card-account-details-outline', 'slate', 'MANAGER', 'employees'),
      tile('payroll', 'Payroll', 'briefcase-outline', 'blue', 'MANAGER', 'payroll'),
      tile('expense-claims', 'Expense Claims', 'receipt', 'rose', 'STAFF', 'placeholder:expense-claims'),
      tile('petty-cash', 'Petty Cash', 'cash', 'yellow', 'STAFF', 'placeholder:petty-cash'),
      tile('staff-advances', 'Staff Advances', 'account-cog-outline', 'purple', 'STAFF', 'placeholder:staff-advances'),
      tile('branch-advances', 'Branch Advances', 'office-building-outline', 'pink', 'MANAGER', 'placeholder:branch-advances'),
    ],
  },
  {
    id: 'ledger',
    label: 'Ledger & Journals',
    icon: 'book-open-variant',
    colors: ['#059669', '#10b981'],
    tiles: [
      tile('journal-entries', 'Journal Entries', 'book-open-variant', 'emerald', 'ACCOUNTANT', 'journal'),
      tile('recurring', 'Recurring', 'repeat', 'purple', 'ACCOUNTANT', 'recurring'),
      tile('opening-balances', 'Opening Balances', 'scale-balance', 'amber', 'ACCOUNTANT', 'journal:OPENING'),
      tile('pending-approvals', 'Pending Approvals', 'history', 'red', 'ACCOUNTANT', 'placeholder:pending-approvals'),
    ],
  },
  {
    id: 'taxes',
    label: 'Taxes & Master Catalogs',
    icon: 'tag-multiple-outline',
    colors: ['#0d9488', '#14b8a6'],
    tiles: [
      tile('taxes', 'Taxes & GST', 'tag-multiple-outline', 'green', 'MANAGER', 'taxes'),
      tile('service-items', 'Services (SAC)', 'truck-fast-outline', 'teal', 'CLIENT', 'services'),
      tile('product-items', 'Products (HSN)', 'package-variant-closed', 'purple', 'MANAGER', 'products'),
    ],
  },
  {
    id: 'reports',
    label: 'Reports & Tools',
    icon: 'folder-open-outline',
    colors: ['#ca8a04', '#f59e0b'],
    tiles: [
      tile('close-fy', 'Close FY', 'folder-lock-outline', 'yellow', 'ACCOUNTANT', 'fy-locks'),
      tile('bank-recon', 'Bank Recon', 'bank-check', 'sky', 'ACCOUNTANT', 'bank-accounts'),
      tile('bulk-import', 'Bulk Import', 'file-import-outline', 'emerald', 'ACCOUNTANT', 'placeholder:bulk-import'),
    ],
  },
];

export const ALL_TILES = SECTIONS.reduce((acc, section) => acc.concat(section.tiles), []);
export const TILE_BY_ID = ALL_TILES.reduce((acc, t) => { acc[t.id] = t; return acc; }, {});
export const TILE_MIN_ROLE = ALL_TILES.reduce((acc, t) => { acc[t.id] = t.minRole; return acc; }, {});

export default SECTIONS;
