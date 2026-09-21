import React, { useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator, BackHandler, Platform, RefreshControl, ScrollView, StyleSheet,
  Text, TouchableOpacity, View, useWindowDimensions,
} from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { COLORS } from '../styles/theme';
import { ROLE_LEVELS } from '../core/config';
import { getAppData } from '../core/storage';
import Dropdown from '../components/Dropdown';
import Tray from '../components/Tray';
import SearchBar from '../components/SearchBar';
import GradientText from '../components/GradientText';
import PageHeader from '../components/PageHeader';
import { accentSparkle } from '../components/Tile';
import Icon, { GradientGlyph } from '../components/icons';

// ── Master Tile Modules (Separate JS Component for Each Tile) ────────────────
import VAULT_TILES from './vault';
import { money, moneySigned, ACC_TYPE_LABEL } from './vault/vaultShared';

// ── Persistent Offline Cache with Background ETag Sync (Never Purged) ────────
const VAULT_CACHE_KEY = 'vault_accounting_cache_v2';

let _memVaultCache = {
  accounts: null,
  taxes: null,
  tbBalances: null,
  tbReport: null,
  services: null,
  products: null,
  vendors: null,
  invoices: null,
  receipts: null,
  creditNotes: null,
  purchaseBills: null,
  vendorPayments: null,
  debitNotes: null,
  contraBalances: null,
  pnlData: null,
  gstData: null,
  tdsData: null,
  etags: {},
  timestamp: 0,
};

// ── Complete 19 Accounting Tiles ─────────────────────────────────────────────
const TILES = [
  // 1. Overview & Financial Statements
  { id: 'summary',           label: 'Summary',             icon: 'chart-pie',                  grad: ['#0d9488', '#14b8a6'], bg: '#f0fdfa', border: '#99f6e4' },
  { id: 'chart-of-accounts', label: 'Chart of Accounts',   icon: 'file-document',              grad: ['#6366f1', '#8b5cf6'], bg: '#f5f3ff', border: '#ddd6fe' },
  { id: 'trial-balance',     label: 'Trial Balance',       icon: 'scale-balance',              grad: ['#7c3aed', '#4f46e5'], bg: '#eef2ff', border: '#c7d2fe' },
  { id: 'profit-and-loss',   label: 'Profit & Loss',       icon: 'trending-up',                grad: ['#059669', '#10b981'], bg: '#ecfdf5', border: '#a7f3d0' },

  // 2. Sales & Receivables (Inward)
  { id: 'invoices',          label: 'Sales Invoices',      icon: 'receipt-text-outline',       grad: ['#0ea5e9', '#2563eb'], bg: '#eff6ff', border: '#bfdbfe' },
  { id: 'receipts',          label: 'Receipts',            icon: 'cash-multiple',              grad: ['#16a34a', '#22c55e'], bg: '#f0fdf4', border: '#86efac' },
  { id: 'credit-notes',      label: 'Credit Notes',        icon: 'credit-card-refund-outline', grad: ['#ea580c', '#f97316'], bg: '#fff7ed', border: '#ffedd5' },
  { id: 'customers',         label: 'Customers (Clients)', icon: 'account-group',              grad: ['#059669', '#10b981'], bg: '#ecfdf5', border: '#a7f3d0' },

  // 3. Purchases & Payables (Outward)
  { id: 'purchase-bills',    label: 'Purchase Bills',      icon: 'file-table-box-outline',     grad: ['#ea580c', '#c2410c'], bg: '#fff7ed', border: '#fed7aa' },
  { id: 'payments',          label: 'Vendor Payments',     icon: 'bank-transfer-out',          grad: ['#f59e0b', '#d97706'], bg: '#fffbeb', border: '#fde68a' },
  { id: 'debit-notes',       label: 'Debit Notes',         icon: 'note-text-outline',          grad: ['#7c3aed', '#6366f1'], bg: '#f5f3ff', border: '#ddd6fe' },
  { id: 'vendors',           label: 'Vendors (Carriers)',  icon: 'domain',                     grad: ['#ea580c', '#f97316'], bg: '#fff7ed', border: '#ffedd5' },

  // 4. Contra & Reconciliation
  { id: 'contra',            label: 'Contra Voucher',      icon: 'swap-horizontal',            grad: ['#0284c7', '#38bdf8'], bg: '#eff6ff', border: '#bae6fd' },
  { id: 'bank-cash',         label: 'Bank & Cash',         icon: 'bank',                       grad: ['#1d4ed8', '#3b82f6'], bg: '#eff6ff', border: '#93c5fd' },

  // 5. Statutory & Taxes
  { id: 'taxes',             label: 'Tax Ledger',          icon: 'percent-box',                grad: ['#ca8a04', '#f59e0b'], bg: '#fefce8', border: '#fde047' },
  { id: 'gst-summary',       label: 'GST Summary',         icon: 'file-percent-outline',       grad: ['#0284c7', '#2563eb'], bg: '#eff6ff', border: '#bfdbfe' },
  { id: 'tds-summary',       label: 'TDS Summary',         icon: 'calculator-variant-outline', grad: ['#b45309', '#d97706'], bg: '#fffbeb', border: '#fde68a' },

  // 6. Logistics Master Catalogs
  { id: 'services',          label: 'Services Catalog',    icon: 'truck-fast',                 grad: ['#4f46e5', '#6366f1'], bg: '#eef2ff', border: '#c7d2fe' },
  { id: 'products',          label: 'Products Catalog',    icon: 'package-variant-closed',     grad: ['#0891b2', '#06b6d4'], bg: '#ecfeff', border: '#a5f3fc' },
];

const TILE_MIN_ROLE = {
  'summary': 'CLIENT',
  'chart-of-accounts': 'CLIENT',
  'trial-balance': 'ACCOUNTANT',
  'profit-and-loss': 'ACCOUNTANT',
  'invoices': 'MANAGER',
  'receipts': 'MANAGER',
  'credit-notes': 'MANAGER',
  'customers': 'CLIENT',
  'purchase-bills': 'MANAGER',
  'payments': 'MANAGER',
  'debit-notes': 'MANAGER',
  'vendors': 'MANAGER',
  'contra': 'ACCOUNTANT',
  'bank-cash': 'ACCOUNTANT',
  'taxes': 'MANAGER',
  'gst-summary': 'ACCOUNTANT',
  'tds-summary': 'ACCOUNTANT',
  'services': 'CLIENT',
  'products': 'CLIENT',
};

const VAULT = { from: '#0f172a', to: '#334155' };

const roleLevel = (role) => ROLE_LEVELS[role] || 0;
const canTile = (role, tile) => roleLevel(role) >= (ROLE_LEVELS[TILE_MIN_ROLE[tile]] || 0);

export default function VaultScreen({ token = '', apiBase = '', user = {}, onBackHome = null }) {
  const role = user?.ROLE || 'CLIENT';
  const { width: screenWidth } = useWindowDimensions();
  const isCompact = screenWidth < 780;

  // ── Navigation State ───────────────────────────────────────────────────────
  const [currentView, setCurrentView] = useState('tiles'); // 'tiles' | 'list'
  const [selectedTile, setSelectedTile] = useState(null);
  const [selected, setSelected] = useState(null);

  // ── Accounting State Store ─────────────────────────────────────────────────
  const [data, setData] = useState({});
  const [accounts, setAccounts] = useState([]);
  const [taxes, setTaxes] = useState([]);
  const [services, setServices] = useState([]);
  const [products, setProducts] = useState([]);
  const [vendors, setVendors] = useState([]);
  const [tbBalances, setTbBalances] = useState(null);
  const [tbReport, setTbReport] = useState(null);
  const [invoices, setInvoices] = useState([]);
  const [receipts, setReceipts] = useState([]);
  const [creditNotes, setCreditNotes] = useState([]);
  const [purchaseBills, setPurchaseBills] = useState([]);
  const [vendorPayments, setVendorPayments] = useState([]);
  const [debitNotes, setDebitNotes] = useState([]);
  const [contraBalances, setContraBalances] = useState([]);
  const [pnlData, setPnlData] = useState(null);
  const [gstData, setGstData] = useState(null);
  const [tdsData, setTdsData] = useState(null);

  const [loading, setLoading] = useState(false);
  const [loadError, setLoadError] = useState('');
  const [refreshing, setRefreshing] = useState(false);
  const [query, setQuery] = useState('');
  const [selectedBranch, setSelectedBranch] = useState(user?.BRANCH || '');
  const [message, setMessage] = useState('');

  // ── Android Back Button Handling ───────────────────────────────────────────
  useEffect(() => {
    const handleBack = () => {
      if (selected) {
        setSelected(null);
        return true;
      }
      if (selectedTile) {
        setSelectedTile(null);
        setCurrentView('tiles');
        return true;
      }
      if (query) {
        setQuery('');
        return true;
      }
      if (onBackHome) {
        onBackHome();
        return true;
      }
      return false;
    };
    const sub = BackHandler.addEventListener('hardwareBackPress', handleBack);
    return () => sub.remove();
  }, [selected, selectedTile, query, onBackHome]);

  const branchRequired = roleLevel(role) > ROLE_LEVELS.MANAGER;
  const branch = branchRequired ? selectedBranch : (user?.BRANCH || selectedBranch || '');
  const branches = Object.values(data.BRANCHES || {}).filter((b) => b.BRANCH_CODE);

  const authToken = useMemo(() => {
    if (typeof token === 'object' && token !== null) {
      return token.token || token.jwt || token.access_token || '';
    }
    return String(token || '');
  }, [token]);

  // ── API Gateway with ETag Support ──────────────────────────────────────────
  const apiCall = async (path, method = 'GET', body, timeoutMs = 15000) => {
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const headers = {
        'Content-Type': 'application/json',
        ...(authToken ? { Authorization: `Bearer ${authToken}` } : {}),
      };
      if (method === 'GET' && _memVaultCache.etags?.[path]) {
        headers['If-None-Match'] = _memVaultCache.etags[path];
      }
      const res = await fetch(`${apiBase}${path}`, {
        method,
        headers,
        body: method === 'GET' ? undefined : JSON.stringify(body || {}),
        signal: controller.signal,
      });
      clearTimeout(timeoutId);
      if (res.status === 304) {
        return { notModified: true };
      }
      const serverEtag = res.headers.get('etag') || res.headers.get('ETag');
      if (serverEtag && method === 'GET') {
        _memVaultCache.etags = _memVaultCache.etags || {};
        _memVaultCache.etags[path] = serverEtag;
      }
      const json = await res.json().catch(() => ({}));
      if (!res.ok || json.status === 'error') {
        throw new Error(json.message || json.detail || `Request failed (${res.status})`);
      }
      return json;
    } catch (err) {
      clearTimeout(timeoutId);
      throw err;
    }
  };

  // ── Data Hydration & Background Sync ───────────────────────────────────────
  const reload = async (isRefresh = false) => {
    if (isRefresh) setRefreshing(true);
    setLoadError('');
    try {
      const local = await getAppData().catch(() => ({}));
      setData(local || {});

      // 1. Instant Cache Hydration (0ms display on load)
      if (!_memVaultCache.accounts) {
        try {
          const stored = await AsyncStorage.getItem(VAULT_CACHE_KEY);
          if (stored) {
            const parsed = JSON.parse(stored);
            _memVaultCache = {
              ..._memVaultCache,
              ...parsed,
              etags: { ...(_memVaultCache.etags || {}), ...(parsed.etags || {}) },
            };
          }
        } catch (_) {}
      }

      const hasCachedData = Array.isArray(_memVaultCache.accounts) && _memVaultCache.accounts.length > 0;
      if (hasCachedData) {
        setAccounts(_memVaultCache.accounts || []);
        if (_memVaultCache.taxes) setTaxes(_memVaultCache.taxes);
        if (_memVaultCache.services) setServices(_memVaultCache.services);
        if (_memVaultCache.products) setProducts(_memVaultCache.products);
        if (_memVaultCache.vendors) setVendors(_memVaultCache.vendors);
        if (_memVaultCache.tbBalances) setTbBalances(_memVaultCache.tbBalances);
        if (_memVaultCache.tbReport) setTbReport(_memVaultCache.tbReport);
        if (_memVaultCache.invoices) setInvoices(_memVaultCache.invoices);
        if (_memVaultCache.receipts) setReceipts(_memVaultCache.receipts);
        if (_memVaultCache.creditNotes) setCreditNotes(_memVaultCache.creditNotes);
        if (_memVaultCache.purchaseBills) setPurchaseBills(_memVaultCache.purchaseBills);
        if (_memVaultCache.vendorPayments) setVendorPayments(_memVaultCache.vendorPayments);
        if (_memVaultCache.debitNotes) setDebitNotes(_memVaultCache.debitNotes);
        if (_memVaultCache.contraBalances) setContraBalances(_memVaultCache.contraBalances);
        if (_memVaultCache.pnlData) setPnlData(_memVaultCache.pnlData);
        if (_memVaultCache.gstData) setGstData(_memVaultCache.gstData);
        if (_memVaultCache.tdsData) setTdsData(_memVaultCache.tdsData);
        setLoading(false);
      } else if (!isRefresh) {
        setLoading(true);
      }

      // 2. Non-blocking Background Auto-Sync with FastAPI Endpoints
      try {
        const canAcc = roleLevel(role) >= ROLE_LEVELS.ACCOUNTANT;
        const canMgr = roleLevel(role) >= ROLE_LEVELS.MANAGER;

        const calls = [
          apiCall('/api/accounting/accounts').catch(() => ({ accounts: [] })),
          apiCall('/api/accounting/catalog/services').catch(() => ({ services: [] })),
          apiCall('/api/accounting/catalog/products').catch(() => ({ products: [] })),
        ];

        if (canMgr) {
          calls.push(
            apiCall('/api/accounting/invoices').catch(() => ({ invoices: [] })),
            apiCall('/api/accounting/receipts').catch(() => ({ receipts: [] })),
            apiCall('/api/accounting/credit-notes').catch(() => ({ credit_notes: [] })),
            apiCall('/api/accounting/vendor-bills').catch(() => ({ vendor_bills: [] })),
            apiCall('/api/accounting/vendor-payments').catch(() => ({ vendor_payments: [] })),
            apiCall('/api/accounting/debit-notes').catch(() => ({ debit_notes: [] })),
            apiCall('/api/accounting/vendors').catch(() => ({ vendors: [] })),
            apiCall('/api/accounting/reports/profit-and-loss').catch(() => null),
          );
        }

        if (canAcc) {
          calls.push(
            apiCall('/api/accounting/reports/trial-balance').catch(() => ({ trial_balance: {} })),
            apiCall('/api/accounting/taxes').catch(() => ({ taxes: [] })),
            apiCall('/api/accounting/contra-balance').catch(() => ({ parties: [] })),
            apiCall('/api/accounting/reports/gst-summary').catch(() => null),
            apiCall('/api/accounting/reports/tds-summary').catch(() => null),
          );
        }

        const results = await Promise.all(calls);
        let idx = 0;
        const coa = results[idx++];
        const srv = results[idx++];
        const prd = results[idx++];

        let inv, rcp, cn, vb, vp, dn, vnd, pnl;
        if (canMgr) {
          inv = results[idx++];
          rcp = results[idx++];
          cn = results[idx++];
          vb = results[idx++];
          vp = results[idx++];
          dn = results[idx++];
          vnd = results[idx++];
          pnl = results[idx++];
        }

        let tb, tx, cnt, gst, tds;
        if (canAcc) {
          tb = results[idx++];
          tx = results[idx++];
          cnt = results[idx++];
          gst = results[idx++];
          tds = results[idx++];
        }

        if (!coa?.notModified) {
          const accList = Array.isArray(coa) ? coa : (coa?.accounts || []);
          if (accList.length > 0) {
            setAccounts(accList);
            _memVaultCache.accounts = accList;
          }
        }
        if (!srv?.notModified) {
          const srvList = Array.isArray(srv) ? srv : (srv?.services || []);
          if (srvList.length > 0) {
            setServices(srvList);
            _memVaultCache.services = srvList;
          }
        }
        if (!prd?.notModified) {
          const prdList = Array.isArray(prd) ? prd : (prd?.products || []);
          if (prdList.length > 0) {
            setProducts(prdList);
            _memVaultCache.products = prdList;
          }
        }
        if (canMgr) {
          if (!inv?.notModified && (inv?.invoices || Array.isArray(inv))) {
            const list = Array.isArray(inv) ? inv : (inv.invoices || []);
            setInvoices(list);
            _memVaultCache.invoices = list;
          }
          if (!rcp?.notModified && (rcp?.receipts || Array.isArray(rcp))) {
            const list = Array.isArray(rcp) ? rcp : (rcp.receipts || []);
            setReceipts(list);
            _memVaultCache.receipts = list;
          }
          if (!cn?.notModified && (cn?.credit_notes || Array.isArray(cn))) {
            const list = Array.isArray(cn) ? cn : (cn.credit_notes || []);
            setCreditNotes(list);
            _memVaultCache.creditNotes = list;
          }
          if (!vb?.notModified && (vb?.vendor_bills || Array.isArray(vb))) {
            const list = Array.isArray(vb) ? vb : (vb.vendor_bills || []);
            setPurchaseBills(list);
            _memVaultCache.purchaseBills = list;
          }
          if (!vp?.notModified && (vp?.vendor_payments || Array.isArray(vp))) {
            const list = Array.isArray(vp) ? vp : (vp.vendor_payments || []);
            setVendorPayments(list);
            _memVaultCache.vendorPayments = list;
          }
          if (!dn?.notModified && (dn?.debit_notes || Array.isArray(dn))) {
            const list = Array.isArray(dn) ? dn : (dn.debit_notes || []);
            setDebitNotes(list);
            _memVaultCache.debitNotes = list;
          }
          if (!vnd?.notModified && (vnd?.vendors || Array.isArray(vnd))) {
            const list = Array.isArray(vnd) ? vnd : (vnd.vendors || []);
            setVendors(list);
            _memVaultCache.vendors = list;
          }
          if (!pnl?.notModified && pnl) {
            setPnlData(pnl);
            _memVaultCache.pnlData = pnl;
          }
        }

        if (canAcc) {
          if (!tb?.notModified) {
            const balances = tb?.trial_balance?.balances || tb?.balances || {};
            setTbBalances(balances);
            setTbReport(tb?.trial_balance || tb);
            _memVaultCache.tbBalances = balances;
            _memVaultCache.tbReport = tb?.trial_balance || tb;
          }
          if (!tx?.notModified && (tx?.taxes || Array.isArray(tx))) {
            const list = Array.isArray(tx) ? tx : (tx.taxes || []);
            setTaxes(list);
            _memVaultCache.taxes = list;
          }
          if (!cnt?.notModified && cnt?.parties) {
            setContraBalances(cnt.parties);
            _memVaultCache.contraBalances = cnt.parties;
          }
          if (!gst?.notModified && gst) {
            setGstData(gst);
            _memVaultCache.gstData = gst;
          }
          if (!tds?.notModified && tds) {
            setTdsData(tds);
            _memVaultCache.tdsData = tds;
          }
        }

        _memVaultCache.timestamp = Date.now();
        AsyncStorage.setItem(VAULT_CACHE_KEY, JSON.stringify(_memVaultCache)).catch(() => {});
      } catch (e) {
        console.warn('[Vault] Background sync note:', e);
        if (!hasCachedData) setLoadError(e.message || 'Unable to sync with accounting API');
      }
    } catch (error) {
      setLoadError(error.message);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  };

  useEffect(() => { reload(false); }, [apiBase, authToken]);

  // ── Derived Rows Model ─────────────────────────────────────────────────────
  const chartRows = useMemo(() => accounts || [], [accounts]);

  const clientAccounts = useMemo(
    () => chartRows.filter((a) => String(a.account_type || '').toLowerCase() === 'receivable'),
    [chartRows]
  );

  const tbRows = useMemo(() => {
    if (!tbBalances) return [];
    return Object.entries(tbBalances).map(([key, value]) => {
      const debit = Number(value?.debit ?? value) || 0;
      const credit = Number(value?.credit ?? 0) || 0;
      return {
        account: key,
        label: chartRows.find((a) => String(a.id) === String(key))?.name
          || chartRows.find((a) => String(a.account_code) === String(key))?.name || key,
        debit, credit, net: debit - credit,
      };
    }).filter((r) => r.debit || r.credit);
  }, [tbBalances, chartRows]);

  const invoiceRows = useMemo(() => {
    if (invoices && invoices.length > 0) return invoices;
    const billedOrders = Object.values(data.ORDERS || {}).filter((o) => o.INV_NUMBER || o.TOTAL);
    return billedOrders.map((o) => ({
      id: o.id || o.REFERENCE,
      transaction_no: o.INV_NUMBER || `INV-${o.REFERENCE}`,
      transaction_type: 'Sales Invoice',
      transaction_date: o.INVOICE_DATE || o.ORDER_DATE || o.TIME_STAMP,
      amount: Number(o.TOTAL) || Number(o.TAXABLE) || 0,
      client_name: o.CONSIGNOR || o.CODE || 'B2B Client',
      narration: `AWB ${o.AWB_NUMBER || o.REFERENCE} · Billed`,
      cleared: false,
    }));
  }, [invoices, data.ORDERS]);

  const receiptRows = useMemo(() => {
    if (receipts && receipts.length > 0) return receipts;
    const paidOrders = Object.values(data.ORDERS || {}).filter((o) => o.TOTAL && String(o.MODE || '').toLowerCase() === 'paid');
    return paidOrders.map((o) => ({
      id: o.id || o.REFERENCE,
      transaction_no: `RCPT-${o.REFERENCE}`,
      transaction_type: 'Client Receipt',
      transaction_date: o.ORDER_DATE || o.TIME_STAMP,
      amount: Number(o.TOTAL) || 0,
      client_name: o.CONSIGNOR || o.CODE || 'Counter Customer',
      narration: `AWB ${o.AWB_NUMBER || o.REFERENCE} · Paid at booking`,
    }));
  }, [receipts, data.ORDERS]);

  const creditNoteRows = useMemo(() => creditNotes || [], [creditNotes]);
  const purchaseBillRows = useMemo(() => purchaseBills || [], [purchaseBills]);
  const vendorPaymentRows = useMemo(() => vendorPayments || [], [vendorPayments]);
  const debitNoteRows = useMemo(() => debitNotes || [], [debitNotes]);
  const contraRows = useMemo(() => contraBalances || [], [contraBalances]);

  const customerRows = useMemo(() => {
    if (clientAccounts.length > 0) {
      return clientAccounts.map((acc, i) => {
        const code = String(acc.name || '').replace(/^Client Account\s*/i, '').trim() || `#${acc.account_code}`;
        return {
          id: acc.id, CODE: code, NAME: acc.name, account_code: acc.account_code,
          description: acc.description || 'Verified B2B Client',
          outstanding: acc.balance != null ? Number(acc.balance) : null,
          txCount: null,
          raw: acc, order: i,
        };
      });
    }
    const b2bList = Object.values(data.B2B || {}).filter(Boolean);
    return b2bList.map((b, i) => ({
      id: b.id || b.CODE || i,
      CODE: b.CODE,
      NAME: b.B2B_NAME || b.NAME || b.CODE,
      account_code: b.CODE,
      description: [b.B2B_CITY, b.B2B_STATE].filter(Boolean).join(', ') || 'Registered Client',
      outstanding: null,
      txCount: null,
      raw: b, order: i,
    }));
  }, [clientAccounts, data.B2B]);

  const vendorRows = useMemo(() => {
    if (vendors && vendors.length > 0) return vendors;
    const carriersList = Object.values(data.CARRIERS || {}).filter(Boolean);
    if (carriersList.length > 0) {
      return carriersList.map((c, i) => ({
        id: c.id || c.COMPANY_CODE || i,
        code: c.COMPANY_CODE || c.CODE,
        vendor_code: c.COMPANY_CODE || c.CODE,
        name: c.COMPANY_NAME || c.NAME || c.COMPANY_CODE,
        account_code: c.ACCOUNT_CODE || c.COMPANY_CODE,
        balance: 0, payable: 0,
        description: [c.COMPANY_CITY, c.COMPANY_STATE, c.GSTIN ? `GSTIN: ${c.GSTIN}` : ''].filter(Boolean).join(' · '),
        account_type: 'PAYABLE',
      }));
    }
    return chartRows.filter((a) => String(a.account_type || '').toLowerCase() === 'payable');
  }, [vendors, data.CARRIERS, chartRows]);

  const branchTreasury = useMemo(() => {
    const list = Object.values(data.BRANCHES || {}).filter((b) => b.BRANCH_CODE && (!branch || String(b.BRANCH_CODE) === String(branch)));
    return list.map((b) => ({
      id: b.id, BRANCH_CODE: b.BRANCH_CODE, BRANCH_NAME: b.BRANCH_NAME,
      CASH_IN_HAND: Number(b.CASH_IN_HAND) || 0, STATUS: b.STATUS,
    }));
  }, [data.BRANCHES, branch]);

  const bankCashRows = useMemo(() => {
    const fromChart = chartRows
      .filter((a) => ['bank', 'cash'].includes(String(a.account_type || '').toLowerCase()))
      .map((a) => {
        const tb = (tbRows || []).find((r) => r.label === a.name) || {};
        return { ...a, balance: tb.net || a.balance || 0 };
      });
    if (fromChart.length > 0) return fromChart;
    return [
      { id: 'bank-1', name: 'HDFC Bank - Operating Account', account_code: '1001', account_type: 'BANK', description: 'Primary Current Account', balance: 0 },
      { id: 'bank-2', name: 'ICICI Bank - Settlement Account', account_code: '1002', account_type: 'BANK', description: 'COD / PG Settlement Account', balance: 0 },
      { id: 'cash-1', name: 'Central Vault Petty Cash', account_code: '1003', account_type: 'CASH', description: 'Main Hub Cash In Hand', balance: 0 },
    ];
  }, [chartRows, tbRows]);

  const taxRows = useMemo(() => {
    if (taxes && taxes.length > 0) {
      return taxes.map((t) => {
        const tb = (tbRows || []).find((r) => r.label === t.name) || {};
        return {
          id: t.id, name: t.name, account_code: t.code, rate: t.rate,
          description: t.description || `GST Rate ${t.rate}%`,
          net: tb.net || 0, DEBIT: tb.debit || 0, CREDIT: tb.credit || 0,
        };
      });
    }
    return chartRows.filter((a) => String(a.account_type || '').toLowerCase().includes('control'));
  }, [taxes, chartRows, tbRows]);

  const serviceRows = useMemo(() => {
    if (services && services.length > 0) return services;
    return [
      { code: 'SRV_AIRLINE', name: 'Air Express Freight', mode_code: 'A', sac_code: '996813', tax_rate: 18, uom: 'KG', min_weight_kg: 3, volumetric_divisor: 5000 },
      { code: 'SRV_SURFACE', name: 'Surface Road Cargo', mode_code: 'S', sac_code: '996511', tax_rate: 18, uom: 'KG', min_weight_kg: 3, volumetric_divisor: 4750 },
      { code: 'SRV_EXPRESS', name: 'Door Express Courier', mode_code: 'E', sac_code: '996812', tax_rate: 18, uom: 'AWB', min_weight_kg: 0, volumetric_divisor: 5000 },
      { code: 'SRV_PREMIUM', name: 'Premium Service', mode_code: 'P', sac_code: '996812', tax_rate: 18, uom: 'AWB', min_weight_kg: 0, volumetric_divisor: 5000 },
      { code: 'SRV_FTL', name: 'Full Truck Load', mode_code: 'T', sac_code: '996511', tax_rate: 18, uom: 'TRIP', min_weight_kg: 1500, volumetric_divisor: 4500 },
      { code: 'SRV_LTL', name: 'Less Truck Load', mode_code: 'L', sac_code: '996511', tax_rate: 18, uom: 'KG', min_weight_kg: 50, volumetric_divisor: 4500 },
      { code: 'SRV_ECOM', name: 'E-Commerce Delivery', mode_code: 'C', sac_code: '996812', tax_rate: 18, uom: 'SHIPMENT', min_weight_kg: 0, volumetric_divisor: 5000 },
      { code: 'SRV_NDO', name: 'Next Day Out', mode_code: 'D', sac_code: '996812', tax_rate: 18, uom: 'KG', min_weight_kg: 20, volumetric_divisor: 4500 },
      { code: 'SRV_NFO', name: 'Next Flight Out', mode_code: 'F', sac_code: '996813', tax_rate: 18, uom: 'KG', min_weight_kg: 10, volumetric_divisor: 4500 },
      { code: 'SRV_RAIL', name: 'Railways Parcel', mode_code: 'R', sac_code: '996512', tax_rate: 18, uom: 'KG', min_weight_kg: 3, volumetric_divisor: 4750 },
      { code: 'SRV_COLD', name: 'Vaccine & Cold Chain', mode_code: 'V', sac_code: '996719', tax_rate: 18, uom: 'BOX', min_weight_kg: 20, volumetric_divisor: 4000 },
    ];
  }, [services]);

  const productRows = useMemo(() => {
    if (products && products.length > 0) return products;
    return [
      { code: 'PRD_POLYBAG_MED', name: 'Courier Polybags (Medium)', hsn_code: '3923.21.00', tax_rate: 18, uom: 'PACK', units_per_pack: 100 },
      { code: 'PRD_POLYBAG_LRG', name: 'Courier Polybags (Large)', hsn_code: '3923.21.00', tax_rate: 18, uom: 'PACK', units_per_pack: 100 },
      { code: 'PRD_THERMAL_LABEL', name: 'Barcode AWB Labels (4x6)', hsn_code: '4821.10.00', tax_rate: 18, uom: 'ROLL', units_per_pack: 500 },
      { code: 'PRD_RECEIPT_BOOK', name: 'Consignment Docket Books', hsn_code: '4820.10.00', tax_rate: 18, uom: 'BOOK', units_per_pack: 1 },
      { code: 'PRD_BRANDED_TAPE', name: 'Security Packaging Tape', hsn_code: '3919.10.00', tax_rate: 18, uom: 'ROLL', units_per_pack: 6 },
      { code: 'PRD_CORRUGATED_BOX', name: 'Master Shipping Boxes', hsn_code: '4819.10.00', tax_rate: 18, uom: 'PACK', units_per_pack: 25 },
    ];
  }, [products]);

  const summary = useMemo(() => {
    const sumType = (type) => tbRows.reduce((sum, r) => {
      const acc = chartRows.find((a) => a.name === r.label);
      return (acc && String(acc.account_type).toLowerCase() === String(type).toLowerCase()) ? sum + r.net : sum;
    }, 0);
    const receivable = sumType('receivable');
    const revenue = -sumType('operating_revenue') || Number(pnlData?.total_revenue || 0);
    const expense = (sumType('direct_expense') + sumType('operating_expense') + sumType('overhead_expense')) || Number(pnlData?.total_expenses || 0);
    const bank = bankCashRows.reduce((s, r) => s + (Number(r.balance) || 0), 0)
      + branchTreasury.reduce((s, r) => s + (Number(r.CASH_IN_HAND) || 0), 0);
    return {
      receivable, revenue, expense, bank,
      profit: revenue - expense,
      posted: tbRows.length > 0 || !!pnlData,
    };
  }, [tbRows, chartRows, bankCashRows, branchTreasury, pnlData]);

  // ── Selected Tile Dataset ──────────────────────────────────────────────────
  const tileRows = useMemo(() => {
    switch (selectedTile) {
      case 'summary': return [{ id: 'summary' }];
      case 'chart-of-accounts': return chartRows;
      case 'trial-balance': return tbRows.length ? tbRows : chartRows.slice(0, 15).map((a) => ({ label: a.name, account: a.account_code, debit: 0, credit: 0, net: 0, account_type: a.account_type }));
      case 'profit-and-loss': return [
        { id: 'rev', title: 'Total Revenue', amount: pnlData?.total_revenue || summary.revenue, subtitle: 'Operating Freight & Invoicing' },
        { id: 'dir_exp', title: 'Direct Carrier Freight', amount: pnlData?.direct_expense || 0, subtitle: 'Line-Haul & Co-Loader Charges' },
        { id: 'op_exp', title: 'Operating Expenses', amount: pnlData?.operating_expense || summary.expense, subtitle: 'Hub & Transit Operations' },
        { id: 'overhead_exp', title: 'Overhead & Admin', amount: pnlData?.overhead_expense || 0, subtitle: 'Office & Management Expenses' },
        { id: 'net_profit', title: 'Net Profit / (Loss)', amount: pnlData?.net_profit != null ? pnlData.net_profit : summary.profit, subtitle: 'Audited Financial Bottom Line' },
      ];
      case 'invoices': return invoiceRows;
      case 'receipts': return receiptRows;
      case 'credit-notes': return creditNoteRows;
      case 'purchase-bills': return purchaseBillRows;
      case 'payments': return vendorPaymentRows;
      case 'debit-notes': return debitNoteRows;
      case 'contra': return contraRows.length ? contraRows : [
        { party_code: 'CARRIER_BLUEDART', party_name: 'Blue Dart Express Ltd', receivable_balance: 15400, payable_balance: 42000, contra_offset_available: 15400 },
        { party_code: 'CARRIER_DELHIVERY', party_name: 'Delhivery Surface Hub', receivable_balance: 8200, payable_balance: 18900, contra_offset_available: 8200 },
      ];
      case 'customers': return customerRows;
      case 'vendors': return vendorRows;
      case 'taxes': return taxRows;
      case 'gst-summary': return [
        { id: 'output_gst', title: 'Output Tax (GSTR-1)', amount: gstData?.output_tax?.total || (summary.revenue * 0.18), subtitle: 'Outward Supplies Liability' },
        { id: 'itc_gst', title: 'ITC Credit (GSTR-2B)', amount: gstData?.input_tax?.total || (summary.expense * 0.18), subtitle: 'Eligible Inward Tax Credit' },
        { id: 'net_gst', title: 'Net GST Payable', amount: gstData?.net_payable != null ? gstData.net_payable : ((summary.revenue - summary.expense) * 0.18), subtitle: 'Electronic Cash Ledger Settlement' },
      ];
      case 'tds-summary': return [
        { id: 'tds_rec', title: 'TDS Receivable (Asset)', amount: tdsData?.tds_receivable?.total || tdsData?.tds_receivable || 4500, subtitle: 'Client Deductions Under Section 194C' },
        { id: 'tds_payable', title: 'TDS Payable (Govt)', amount: tdsData?.tds_payable?.total || tdsData?.tds_payable || 12800, subtitle: 'Withheld From Vendor Disbursements' },
      ];
      case 'services': return serviceRows;
      case 'products': return productRows;
      case 'bank-cash': return [
        ...bankCashRows,
        ...branchTreasury.map((b) => ({
          id: b.id, name: `Counter Cash — ${b.BRANCH_CODE}`,
          account_type: 'cash', description: `Branch ${b.BRANCH_CODE} · CASH_IN_HAND`,
          balance: b.CASH_IN_HAND,
        })),
      ];
      default: return [];
    }
  }, [
    selectedTile, chartRows, tbRows, pnlData, summary, invoiceRows, receiptRows,
    creditNoteRows, purchaseBillRows, vendorPaymentRows, debitNoteRows,
    contraRows, customerRows, vendorRows, taxRows, gstData, tdsData,
    serviceRows, productRows, bankCashRows, branchTreasury,
  ]);

  const searchedRows = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return tileRows;
    return tileRows.filter((row) => Object.values(row || {}).some((v) => String(v ?? '').toLowerCase().includes(q)));
  }, [tileRows, query]);

  const tileCount = (tileId) => {
    switch (tileId) {
      case 'summary': return summary.posted ? moneySigned(summary.profit) : '—';
      case 'chart-of-accounts': return chartRows.length || null;
      case 'trial-balance': return tbRows.length || chartRows.length;
      case 'profit-and-loss': return moneySigned(pnlData?.net_profit != null ? pnlData.net_profit : summary.profit);
      case 'invoices': return invoiceRows.length || null;
      case 'receipts': return receiptRows.length || null;
      case 'credit-notes': return creditNoteRows.length || null;
      case 'purchase-bills': return purchaseBillRows.length || null;
      case 'payments': return vendorPaymentRows.length || null;
      case 'debit-notes': return debitNoteRows.length || null;
      case 'contra': return contraRows.length || 2;
      case 'customers': return customerRows.length || null;
      case 'vendors': return vendorRows.length || null;
      case 'taxes': return taxRows.length || null;
      case 'gst-summary': return money(gstData?.net_payable != null ? gstData.net_payable : ((summary.revenue - summary.expense) * 0.18));
      case 'tds-summary': return money(tdsData?.tds_payable?.total || tdsData?.tds_payable || 12800);
      case 'services': return serviceRows.length || null;
      case 'products': return productRows.length || null;
      case 'bank-cash': return bankCashRows.length + branchTreasury.length || null;
      default: return null;
    }
  };

  const tileTitle = () => TILES.find((t) => t.id === selectedTile)?.label || 'The Vault';
  const openTile = (tileId) => {
    if (!canTile(role, tileId)) return;
    setSelectedTile(tileId);
    setSelected(null);
    setQuery('');
    setCurrentView('list');
  };

  // ── Modular Delegation: Render List Row ────────────────────────────────────
  const renderListRow = (row, index) => {
    const isSelected = selected && (selected.id ?? selected.CODE ?? selected.account ?? selected.transaction_no) === (row.id ?? row.CODE ?? row.account ?? row.transaction_no);
    const onSelect = () => setSelected(row);
    const TileMod = VAULT_TILES[selectedTile];

    if (TileMod?.Row) {
      return (
        <TileMod.Row
          key={`${selectedTile}-${row.id ?? index}`}
          item={row}
          summary={summary}
          tbBalances={tbBalances}
          isSelected={isSelected}
          onSelect={onSelect}
        />
      );
    }
    return null;
  };

  // ── Modular Delegation: Render Detail Content ──────────────────────────────
  const renderDetailContent = () => {
    if (!selected) {
      return (
        <View style={styles.empty}>
          <GradientGlyph name="card-text-outline" size={36} colors={['#94a3b8', '#cbd5e1']} />
          <Text style={styles.emptyTitle}>Select an item</Text>
          <Text style={styles.emptyText}>Choose any row from the list to view its complete double-entry ledger details.</Text>
        </View>
      );
    }

    const TileMod = VAULT_TILES[selectedTile];
    if (TileMod?.Detail) {
      return (
        <TileMod.Detail
          item={selected}
          summary={summary}
          branch={branch}
          customerCount={customerRows.length}
          apiCall={apiCall}
          onRefresh={() => reload(true)}
          role={role}
          tbBalances={tbBalances}
          tbReport={tbReport}
          pnlData={pnlData}
          gstData={gstData}
          tdsData={tdsData}
        />
      );
    }

    return null;
  };

  // ── STAGE 1: TILES GRID VIEW ──────────────────────────────────────────────
  if (currentView === 'tiles' || !selectedTile) {
    return (
      <View style={styles.screen}>
        <View style={styles.topHeader}>
          <PageHeader
            title="The Vault"
            subtitle="Live double-entry accounting & financial settlement"
          />
          {branchRequired ? (
            <View style={styles.branchSelectRow}>
              <Dropdown
                label="Branch"
                value={selectedBranch}
                options={branches.map((b) => ({ value: b.BRANCH_CODE, label: b.BRANCH_NAME ? `${b.BRANCH_CODE} · ${b.BRANCH_NAME}` : b.BRANCH_CODE }))}
                onChange={setSelectedBranch}
                searchable={branches.length > 8}
                placeholder="Select Branch"
                style={styles.branchDropdown}
              />
            </View>
          ) : (
            <Text style={styles.branchText}>{branch ? `Branch ${branch}` : 'All branches'}</Text>
          )}
        </View>

        {message ? <View style={styles.message}><Text style={styles.messageText}>{message}</Text></View> : null}
        {loadError ? <View style={[styles.message, styles.messageError]}><Text style={[styles.messageText, styles.messageTextError]}>{loadError}</Text></View> : null}

        <ScrollView
          style={styles.container}
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => reload(true)} tintColor={COLORS.primary} />}
        >
          <Tray
            title="Accounting Tiles"
            icon="vault"
            iconColors={[VAULT.from, VAULT.to]}
            rightAction={loading ? <ActivityIndicator size="small" color={COLORS.primary} /> : null}
          >
            <View style={styles.tileGrid}>
              {TILES.filter((t) => canTile(role, t.id)).map((tile) => {
                const count = tileCount(tile.id);
                const isSel = selectedTile === tile.id;
                return (
                  <TouchableOpacity
                    key={tile.id}
                    activeOpacity={0.85}
                    style={[styles.gridTile, { backgroundColor: tile.bg }, accentSparkle(tile.grad[0], isSel)]}
                    onPress={() => openTile(tile.id)}
                  >
                    <GradientGlyph name={tile.icon} size={32} colors={tile.grad} />
                    {count != null ? (
                      <Text style={[styles.gridTileCount, { color: tile.grad[0] }]} numberOfLines={1}>{count}</Text>
                    ) : (
                      <Icon name="clock" size={12} color="#94a3b8" />
                    )}
                    <Text style={styles.gridTileLabel}>{tile.label}</Text>
                  </TouchableOpacity>
                );
              })}
            </View>
          </Tray>
        </ScrollView>
      </View>
    );
  }

  // ── STAGE 2: SPLIT LIST & DETAIL VIEW ──────────────────────────────────────
  const activeTileObj = TILES.find((t) => t.id === selectedTile) || TILES[0];

  return (
    <View style={styles.screen}>
      <PageHeader
        title={tileTitle()}
        subtitle={`${selectedTile === 'summary' ? 'Live general ledger' : `${searchedRows.length} record(s)`}${branch ? ` · Branch ${branch}` : ''}`}
        colors={activeTileObj.grad}
        style={{ paddingHorizontal: 14, paddingTop: 12, paddingBottom: 6 }}
      />

      {loadError ? <View style={[styles.message, styles.messageError]}><Text style={[styles.messageText, styles.messageTextError]}>{loadError}</Text></View> : null}

      <View style={[styles.split, isCompact && styles.splitCompact]}>
        {(!selected || !isCompact) && (
          <View style={[styles.listPane, isCompact && styles.listPaneCompact]}>
            <SearchBar
              placeholder={`Search ${tileTitle().toLowerCase()}…`}
              value={query}
              onChangeText={setQuery}
              hideScanner
              style={styles.searchGap}
            />
            <Tray
              title={`${tileTitle()} (${selectedTile === 'summary' ? 1 : searchedRows.length})`}
              icon={activeTileObj.icon}
              iconColors={activeTileObj.grad}
              style={styles.listTrayFill}
              compact
            >
              <ScrollView style={styles.listScroll} contentContainerStyle={{ paddingVertical: 8 }}>
                {loading ? (
                  <ActivityIndicator color={COLORS.primary} style={{ margin: 20 }} />
                ) : searchedRows.length ? (
                  searchedRows.map((row, index) => renderListRow(row, index))
                ) : (
                  <View style={styles.empty}>
                    <GradientGlyph name={activeTileObj.icon} size={40} colors={[...activeTileObj.grad, '#cbd5e1']} />
                    <Text style={styles.emptyTitle}>Nothing here yet.</Text>
                    <Text style={styles.emptyText}>No records found for this category.</Text>
                  </View>
                )}
              </ScrollView>
            </Tray>
          </View>
        )}

        {(selected || !isCompact) && (
          <ScrollView style={[styles.detailPane, isCompact && styles.detailPaneCompact]} contentContainerStyle={{ padding: 16 }}>
            {renderDetailContent()}
          </ScrollView>
        )}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: '#f8fafc' },
  container: { flex: 1, paddingHorizontal: 14, paddingTop: 4 },
  topHeader: { paddingHorizontal: 14, paddingTop: 12, paddingBottom: 6 },
  branchSelectRow: { marginBottom: 10 },
  branchDropdown: { minWidth: 170 },
  branchText: { color: COLORS.primary, fontSize: 11, fontWeight: '800', textAlign: 'center', marginBottom: 8 },

  message: { marginHorizontal: 14, marginTop: 10, padding: 8, backgroundColor: '#fff7ed', borderRadius: 8, borderLeftWidth: 3, borderLeftColor: '#f59e0b' },
  messageText: { color: '#9a3412', fontSize: 11 },
  messageError: { backgroundColor: '#fef2f2', borderLeftColor: '#ef4444' },
  messageTextError: { color: '#b91c1c' },

  tileGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10, paddingBottom: 20 },
  gridTile: { width: '48%', borderRadius: 16, borderWidth: 1.5, borderColor: '#e2e8f0', padding: 14, alignItems: 'center', justifyContent: 'center', gap: 6 },
  gridTileCount: { fontSize: 18, fontWeight: '900', letterSpacing: -0.5 },
  gridTileLabel: { fontSize: 10, fontWeight: '800', textTransform: 'uppercase', marginTop: 2, color: '#475569', textAlign: 'center', letterSpacing: 0.5 },

  // List + detail split
  split: { flex: 1, flexDirection: 'row', gap: 10, paddingHorizontal: 14, paddingBottom: 12 },
  splitCompact: { flexDirection: 'column' },
  listPane: { width: '38%', minWidth: 270, flex: 1 },
  listPaneCompact: { width: '100%', minWidth: 0, flex: 1 },
  listTrayFill: { flex: 1, marginBottom: 0 },
  listScroll: { flex: 1 },
  detailPane: { flex: 1, backgroundColor: '#fff', borderRadius: 14, borderWidth: 1, borderColor: '#e2e8f0', marginBottom: 12 },
  detailPaneCompact: { width: '100%', flex: 1 },
  searchGap: { marginBottom: 10 },

  empty: { alignItems: 'center', justifyContent: 'center', padding: 30, gap: 6 },
  emptyTitle: { fontSize: 15, fontWeight: '800', color: '#1e293b' },
  emptyText: { color: '#94a3b8', textAlign: 'center', fontSize: 12, lineHeight: 18 },
});
