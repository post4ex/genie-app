import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator, Alert, BackHandler, FlatList, Modal, Platform, RefreshControl, ScrollView, StyleSheet,
  Text, TextInput, TouchableOpacity, View, useWindowDimensions,
} from 'react-native';
import { COLORS } from '../styles/theme';
import { ROLE_LEVELS } from '../core/config';
import { getAppData } from '../core/storage';
import Tray from '../components/Tray';
import SearchBar from '../components/SearchBar';
import SegmentedToggle from '../components/SegmentedToggle';
import GradientText from '../components/GradientText';
import PageHeader from '../components/PageHeader';
import { accentSparkle } from '../components/Tile';
import Icon, { GradientGlyph } from '../components/icons';
import { useToast } from '../components/Toast';
import { useLoadingOverlay } from '../components/LoadingOverlay';

// ── Ledger modules (one JS component per web tile) ──────────────────────────
import VAULT_TILES from './vault';
import { CoaAccountModal } from './vault/VaultCoaTile';
import { BillingConsoleTopBar } from './vault/VaultBillingConsoleTile';
import { NewSalesInvoiceModal } from './vault/VaultInvoicesTile';
import { NewCreditNoteModal } from './vault/VaultCreditNotesTile';
import { PurchaseBillCreateModal } from './vault/VaultPurchaseBillsTile';
import { DebitNoteCreateModal } from './vault/VaultDebitNotesTile';
import { ReceiptCreateModal } from './vault/VaultReceiptsTile';
import { PaymentCreateModal } from './vault/VaultPaymentsTile';
import { ChequeCreateModal } from './vault/VaultChequesTile';
import { BankAccountModal, BankContraModal } from './vault/VaultBankCashTile';
import { ExpenseClaimCreateModal } from './vault/VaultExpensesTile';
import { JournalCreateModal } from './vault/VaultJournalTile';
import { placeholderEmptyText } from './vault/VaultLedgerTiles';
import Button from '../components/Button';
import DatePickerModal from '../components/DatePickerModal';
import { money, moneySigned } from './vault/vaultShared';
import { SECTIONS, ALL_TILES, TILE_BY_ID, TILE_MIN_ROLE } from './vault/ledgerTiles';

const VAULT = { from: '#0f172a', to: '#334155' };

const roleLevel = (role) => ROLE_LEVELS[role] || 0;
const canTile = (role, tile) => roleLevel(role) >= (ROLE_LEVELS[TILE_MIN_ROLE[tile]] || 0);

// ── Normalisers: API rows → the shapes the tile modules already read ────────
const clientNameOf = (t) => t?.metadata?.client_name || t?.client?.name || t?.metadata?.client_code || t?.client_code || '';
const vendorNameOf = (t) => t?.metadata?.supplier_name || t?.supplier_name || t?.vendor?.name || t?.supplier?.name || t?.metadata?.vendor_name || t?.supplier_code || '';

const asDoc = (t, extra = {}) => {
  const meta = t.metadata || {};
  return {
    id: t.doc_no || t.id,
    row_id: t.id,
    doc_no: t.doc_no,
    transaction_no: t.doc_no,
    transaction_type: t.doc_type,
    transaction_date: t.doc_date || t.date,
    date: t.doc_date || t.date,
    amount: Number(t.total_amount ?? t.amount ?? 0),
    narration: t.narration,
    status: t.status,
    reference: t.ref_no,
    branch: t.branch_code,
    branch_name: t.branch?.name || '',
    branch_obj: t.branch || null,
    client: t.client || null,
    vendor: t.vendor || null,
    created_by: t.created_by || '',
    metadata: meta,
    taxable_amount: Number(meta.taxable_amount || 0),
    cgst: Number(meta.cgst || 0),
    sgst: Number(meta.sgst || 0),
    igst: Number(meta.igst || 0),
    total_tax: Number(meta.total_tax || (Number(meta.cgst || 0) + Number(meta.sgst || 0) + Number(meta.igst || 0))),
    batch_id: meta.batch_id || '',
    orders_count: Number(meta.orders_count || 0),
    original_invoice_no: meta.invoice_doc_no || meta.original_invoice_no || '',
    original_bill_no: meta.bill_doc_no || meta.original_bill_no || '',
    ...extra,
  };
};

const listOf = (res, ...keys) => {
  if (Array.isArray(res)) return res;
  for (const key of keys) if (Array.isArray(res?.[key])) return res[key];
  return [];
};

function currentFyCode() {
  const now = new Date();
  const y = now.getFullYear();
  const start = now.getMonth() + 1 >= 4 ? y : y - 1;
  return `${String(start).slice(2)}-${String(start + 1).slice(2)}`;
}

function VaultScreen({ token = '', apiBase = '', user = {}, onEditOrder = null, onBackHome = null, isActive = true }) {
  const role = user?.ROLE || 'CLIENT';
  const { width: screenWidth } = useWindowDimensions();
  const isCompact = screenWidth < 780;

  const [currentView, setCurrentView] = useState('tiles'); // 'tiles' | 'list'
  const [selectedTile, setSelectedTile] = useState(null);
  const [selected, setSelected] = useState(null);
  const tilesScrollRef = useRef(null);
  const tilesScrollOffsetRef = useRef(0);
  const listScrollRef = useRef(null);
  const listScrollOffsetRef = useRef(0);

  useEffect(() => {
    listScrollOffsetRef.current = 0;
  }, [selectedTile]);

  useEffect(() => {
    if ((currentView === 'tiles' || !selectedTile) && tilesScrollOffsetRef.current > 0) {
      const timer = setTimeout(() => {
        tilesScrollRef.current?.scrollTo({ y: tilesScrollOffsetRef.current, animated: false });
      }, 30);
      return () => clearTimeout(timer);
    }
    if (selectedTile && (!selected || !isCompact) && listScrollOffsetRef.current > 0) {
      const timer = setTimeout(() => {
        listScrollRef.current?.scrollToOffset({ offset: listScrollOffsetRef.current, animated: false });
      }, 30);
      return () => clearTimeout(timer);
    }
  }, [currentView, selectedTile, selected, isCompact]);

  const [appData, setAppData] = useState({});
  const [datasets, setDatasets] = useState({});
  const [tileCounts, setTileCounts] = useState({ counts: {}, summary: null });
  const [loading, setLoading] = useState(false);
  const { showOverlay, hideOverlay } = useLoadingOverlay();

  useEffect(() => {
    if (loading) {
      showOverlay(`Loading ${TILE_BY_ID[selectedTile]?.label || 'Ledger'}...`, 15000);
    } else {
      const raf = requestAnimationFrame(() => hideOverlay());
      return () => cancelAnimationFrame(raf);
    }
    return undefined;
  }, [loading, selectedTile, showOverlay, hideOverlay]);

  useEffect(() => {
    if (loading) return undefined;
    const raf = requestAnimationFrame(() => hideOverlay());
    return () => cancelAnimationFrame(raf);
  }, [currentView, selectedTile, selected, loading, hideOverlay]);
  const [loadError, setLoadError] = useState('');
  const [refreshing, setRefreshing] = useState(false);
  const [query, setQuery] = useState('');
  const [branch, setBranch] = useState('');
  const [message, setMessage] = useState('');
  const showToast = useToast();
  useEffect(() => {
    if (!message) return;
    const isErr = /fail|error|invalid|denied|required|unable|rejected/i.test(message);
    showToast({ title: isErr ? 'Ledger Error' : 'Ledger', msg: message, tone: isErr ? 'error' : 'success' });
  }, [message]);
  useEffect(() => {
    if (!loadError) return;
    showToast({ title: 'Ledger Error', msg: loadError, tone: 'error' });
  }, [loadError]);
  const [coaCategory, setCoaCategory] = useState('ALL');
  const [coaAddOpen, setCoaAddOpen] = useState(false);
  const [tbExcludeZero, setTbExcludeZero] = useState(true);
  const [tbCategory, setTbCategory] = useState('ALL');
  const [tbFilterOpen, setTbFilterOpen] = useState(false);
  const [tbStartDate, setTbStartDate] = useState('');
  const [tbEndDate, setTbEndDate] = useState('');
  const [billingFilter, setBillingFilter] = useState('UNBILLED');
  const [billingFilterOpen, setBillingFilterOpen] = useState(false);
  const [billingStartDate, setBillingStartDate] = useState('');
  const [billingEndDate, setBillingEndDate] = useState('');
  const [billingBranchFilter, setBillingBranchFilter] = useState('');
  const [billingCodeFilter, setBillingCodeFilter] = useState('');
  const [billingCarrierFilter, setBillingCarrierFilter] = useState('');
  const [draftBillingStart, setDraftBillingStart] = useState('');
  const [draftBillingEnd, setDraftBillingEnd] = useState('');
  const [draftBillingBranch, setDraftBillingBranch] = useState('');
  const [draftBillingCode, setDraftBillingCode] = useState('');
  const [draftBillingCarrier, setDraftBillingCarrier] = useState('');
  const [selectedConsoleKeys, setSelectedConsoleKeys] = useState([]);
  const [siAddOpen, setSiAddOpen] = useState(false);
  const [siFilterOpen, setSiFilterOpen] = useState(false);
  const [siStartDate, setSiStartDate] = useState('');
  const [siEndDate, setSiEndDate] = useState('');
  const [siStatusFilter, setSiStatusFilter] = useState('');
  const [draftSiStart, setDraftSiStart] = useState('');
  const [draftSiEnd, setDraftSiEnd] = useState('');
  const [draftSiStatus, setDraftSiStatus] = useState('');
  const [filterDateTarget, setFilterDateTarget] = useState(null); // 'tbStart' | 'tbEnd' | 'billingStart' | 'billingEnd' | 'siStart' | 'siEnd' | 'cnStart' | 'cnEnd' | null
  const [cnAddOpen, setCnAddOpen] = useState(false);
  const [cnPrefill, setCnPrefill] = useState(null);
  const [cnReturnAfter, setCnReturnAfter] = useState(null);
  const [cnFilterOpen, setCnFilterOpen] = useState(false);
  const [cnStartDate, setCnStartDate] = useState('');
  const [cnEndDate, setCnEndDate] = useState('');
  const [cnStatusFilter, setCnStatusFilter] = useState('');
  const [draftCnStart, setDraftCnStart] = useState('');
  const [draftCnEnd, setDraftCnEnd] = useState('');
  const [draftCnStatus, setDraftCnStatus] = useState('');
  const [siPrefillClient, setSiPrefillClient] = useState('');
  const [custFilterOpen, setCustFilterOpen] = useState(false);
  const [custStartDate, setCustStartDate] = useState('');
  const [custEndDate, setCustEndDate] = useState('');
  const [custBranchFilter, setCustBranchFilter] = useState('');
  const [custStatusFilter, setCustStatusFilter] = useState('ALL');
  const [draftCustStart, setDraftCustStart] = useState('');
  const [draftCustEnd, setDraftCustEnd] = useState('');
  const [draftCustBranch, setDraftCustBranch] = useState('');
  const [pbAddOpen, setPbAddOpen] = useState(false);
  const [pbPrefillSupplier, setPbPrefillSupplier] = useState('');
  const [pbReturnAfter, setPbReturnAfter] = useState(null);
  const [pbFilterOpen, setPbFilterOpen] = useState(false);
  const [pbStartDate, setPbStartDate] = useState('');
  const [pbEndDate, setPbEndDate] = useState('');
  const [pbStatusFilter, setPbStatusFilter] = useState('');
  const [draftPbStart, setDraftPbStart] = useState('');
  const [draftPbEnd, setDraftPbEnd] = useState('');
  const [draftPbStatus, setDraftPbStatus] = useState('');
  const [dnAddOpen, setDnAddOpen] = useState(false);
  const [dnPrefill, setDnPrefill] = useState(null);
  const [dnReturnAfter, setDnReturnAfter] = useState(null);
  const [dnFilterOpen, setDnFilterOpen] = useState(false);
  const [dnStartDate, setDnStartDate] = useState('');
  const [dnEndDate, setDnEndDate] = useState('');
  const [dnStatusFilter, setDnStatusFilter] = useState('');
  const [draftDnStart, setDraftDnStart] = useState('');
  const [draftDnEnd, setDraftDnEnd] = useState('');
  const [draftDnStatus, setDraftDnStatus] = useState('');
  const [suppFilterOpen, setSuppFilterOpen] = useState(false);
  const [suppStartDate, setSuppStartDate] = useState('');
  const [suppEndDate, setSuppEndDate] = useState('');
  const [draftSuppStart, setDraftSuppStart] = useState('');
  const [draftSuppEnd, setDraftSuppEnd] = useState('');
  const [draftSuppSendWa, setDraftSuppSendWa] = useState(false);
  const [draftSuppSendEmail, setDraftSuppSendEmail] = useState(false);
  const [recAddOpen, setRecAddOpen] = useState(false);
  const [recPrefillClient, setRecPrefillClient] = useState('');
  const [recFilterOpen, setRecFilterOpen] = useState(false);
  const [recStartDate, setRecStartDate] = useState('');
  const [recEndDate, setRecEndDate] = useState('');
  const [recStatusFilter, setRecStatusFilter] = useState('');
  const [draftRecStart, setDraftRecStart] = useState('');
  const [draftRecEnd, setDraftRecEnd] = useState('');
  const [draftRecStatus, setDraftRecStatus] = useState('');
  const [payAddOpen, setPayAddOpen] = useState(false);
  const [payPrefillSupplier, setPayPrefillSupplier] = useState('');
  const [payReturnAfter, setPayReturnAfter] = useState(null);
  const [payFilterOpen, setPayFilterOpen] = useState(false);
  const [payStartDate, setPayStartDate] = useState('');
  const [payEndDate, setPayEndDate] = useState('');
  const [payStatusFilter, setPayStatusFilter] = useState('');
  const [draftPayStart, setDraftPayStart] = useState('');
  const [draftPayEnd, setDraftPayEnd] = useState('');
  const [draftPayStatus, setDraftPayStatus] = useState('');
  const [chqAddOpen, setChqAddOpen] = useState(false);
  const [chqDirFilter, setChqDirFilter] = useState('ALL');
  const [chqFilterOpen, setChqFilterOpen] = useState(false);
  const [chqStartDate, setChqStartDate] = useState('');
  const [chqEndDate, setChqEndDate] = useState('');
  const [chqStatusFilter, setChqStatusFilter] = useState('');
  const [draftChqStart, setDraftChqStart] = useState('');
  const [draftChqEnd, setDraftChqEnd] = useState('');
  const [draftChqStatus, setDraftChqStatus] = useState('');
  const [bankTab, setBankTab] = useState('ALL');
  const [bankModalState, setBankModalState] = useState({ open: false, mode: 'add', initial: null });
  const [contraModalState, setContraModalState] = useState({ open: false, initialAccount: null });
  const [expModalState, setExpModalState] = useState({ open: false, mode: 'expense', prefillStaff: '' });
  const [jrnModalState, setJrnModalState] = useState({ open: false, mode: 'journal' });
  const [draftCustStatus, setDraftCustStatus] = useState('ALL');
  const [draftCustSendWa, setDraftCustSendWa] = useState(false);
  const [draftCustSendEmail, setDraftCustSendEmail] = useState(false);
  const [custSending, setCustSending] = useState(false);

  const branchRequired = roleLevel(role) > ROLE_LEVELS.MANAGER;

  const authToken = useMemo(() => {
    if (typeof token === 'object' && token !== null) {
      return token.token || token.jwt || token.access_token || '';
    }
    return String(token || '');
  }, [token]);

  const apiCall = async (path, method = 'GET', body, timeoutMs = 30000) => {
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const res = await fetch(`${apiBase}${path}`, {
        method,
        headers: {
          'Content-Type': 'application/json',
          ...(authToken ? { Authorization: `Bearer ${authToken}` } : {}),
        },
        body: method === 'GET' ? undefined : JSON.stringify(body || {}),
        signal: controller.signal,
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok || json.status === 'error') {
        throw new Error(json.message || json.detail || `Request failed (${res.status})`);
      }
      return json;
    } finally {
      clearTimeout(timeoutId);
    }
  };

  const apiCallFallback = async (paths) => {
    let lastErr = null;
    for (const p of paths) {
      try {
        return await apiCall(p);
      } catch (err) {
        lastErr = err;
      }
    }
    throw lastErr || new Error('Request failed');
  };

  // ── Branch handling (web ledger: select branch before opening a tile) ─────
  const branches = useMemo(() => {
    const list = Object.values(appData.BRANCHES || {})
      .filter((b) => b && b.BRANCH_CODE && (!b.STATUS || String(b.STATUS).toLowerCase() === 'active'));
    list.sort((a, b) => String(a.BRANCH_CODE).localeCompare(String(b.BRANCH_CODE)));
    return list;
  }, [appData.BRANCHES]);

  useEffect(() => {
    if (!branchRequired) {
      // Client / staff / manager are locked to their own branch, like web.
      setBranch(user?.BRANCH || '');
      return;
    }
    if (branch) return;
    if (branches.length === 1) setBranch(branches[0].BRANCH_CODE);
  }, [branchRequired, branches.length, user?.BRANCH, branch]);

  const activeBranch = branchRequired ? branch : (user?.BRANCH || '');

  const buildFeedMap = () => {
    const q = activeBranch ? `?branch=${encodeURIComponent(activeBranch)}` : '';
    const qCode = activeBranch ? `?branch_code=${encodeURIComponent(activeBranch)}` : '';
    const qTrialParts = ['include_zero=true'];
    if (activeBranch) qTrialParts.push(`branch_code=${encodeURIComponent(activeBranch)}`);
    if (tbStartDate.trim()) qTrialParts.push(`start_date=${encodeURIComponent(tbStartDate.trim())}`);
    if (tbEndDate.trim()) qTrialParts.push(`end_date=${encodeURIComponent(tbEndDate.trim())}`);
    const qTrial = `?${qTrialParts.join('&')}`;
    const qInv = qCode ? `${qCode}&limit=100` : '?limit=100';

    return {
      accounts: () => apiCallFallback(['/api/ledger/accounts', '/api/accounting/accounts']),
      invoices: () => apiCallFallback([`/api/ledger/invoices${qInv}`, `/api/accounting/invoices${qInv}`]),
      receipts: () => apiCall(`/api/accounting/receipts${q}`),
      creditNotes: () => apiCallFallback([`/api/ledger/credit-notes${qInv}`, `/api/accounting/credit-notes${qInv}`]),
      bills: () => apiCall(`/api/accounting/vendor-bills${q}`),
      payments: () => apiCall(`/api/accounting/vendor-payments${q}`),
      debitNotes: () => apiCall(`/api/accounting/debit-notes${q}`),
      customers: () => apiCall('/api/accounting/clients'),
      vendors: () => apiCall('/api/accounting/vendors'),
      taxes: () => apiCall('/api/accounting/taxes'),
      services: () => apiCall('/api/accounting/catalog/services'),
      products: () => apiCall('/api/accounting/catalog/products'),
      bankAccounts: () => apiCall(`/api/accounting/bank-accounts${qCode}`),
      cheques: () => apiCall(`/api/accounting/cheques${q}`),
      summary: () => apiCall('/api/accounting/summary'),
      trial: () => apiCallFallback([`/api/ledger/reports/trial-balance${qTrial}`, `/api/accounting/reports/trial-balance${qTrial}`]),
      fyLocks: () => apiCall('/api/ledger/fy/locks'),
      statuses: () => apiCall('/api/ledger/billing/invoice-statuses'),
      billingConsole: () => apiCall('/api/billing-console/unbilled'),
      staffBalances: () => apiCall(`/api/ledger/balances/current?category=staff&include_zero=true${activeBranch ? `&branch=${encodeURIComponent(activeBranch)}` : ''}`),
      branchBalances: () => apiCall('/api/ledger/balances/current?category=branches&include_zero=true'),
      journal: () => apiCall(`/api/ledger/transactions?doc_type=JRN&limit=200${activeBranch ? `&branch_code=${encodeURIComponent(activeBranch)}` : ''}`),
    };
  };

  const TILE_FEED_KEYS = {
    summary: ['summary'],
    'chart-of-accounts': ['accounts', 'trial'],
    'trial-balance': ['trial', 'accounts'],
    billing: ['statuses'],
    'billing-console': ['billingConsole'],
    'sales-invoices': ['invoices', 'customers'],
    'credit-notes': ['creditNotes', 'customers'],
    customers: ['customers'],
    'purchase-bills': ['bills', 'vendors', 'accounts', 'taxes'],
    'debit-notes': ['debitNotes', 'vendors', 'taxes'],
    suppliers: ['vendors'],
    receipts: ['receipts', 'customers', 'bankAccounts', 'invoices'],
    payments: ['payments', 'vendors', 'bankAccounts', 'bills'],
    cheques: ['cheques', 'customers', 'vendors', 'bankAccounts'],
    'bank-accounts': ['bankAccounts'],
    wallet: ['bankAccounts'],
    employees: ['staffBalances'],
    'petty-cash': ['bankAccounts'],
    'staff-advances': ['staffBalances'],
    'branch-advances': ['branchBalances'],
    'expense-claims': ['journal', 'accounts'],
    'journal-entries': ['journal', 'accounts'],
    'opening-balances': ['journal', 'accounts'],
    taxes: ['taxes'],
    'service-items': ['services'],
    'product-items': ['products'],
    'close-fy': ['fyLocks'],
  };

  const loadTileData = async (tileId, force = false) => {
    if (!tileId || (branchRequired && !activeBranch)) return;
    const keys = TILE_FEED_KEYS[tileId] || [];
    if (!keys.length) return;
    const missing = force ? keys : keys.filter((k) => datasets[k] === undefined);
    if (!missing.length) return;
    const feedMap = buildFeedMap();
    setLoading(true);
    setMessage('');
    try {
      const settled = await Promise.allSettled(missing.map((k) => (feedMap[k] ? feedMap[k]() : Promise.resolve(null))));
      const patch = {};
      const errors = [];
      settled.forEach((result, idx) => {
        const key = missing[idx];
        if (result.status === 'fulfilled') patch[key] = result.value;
        else errors.push({ key, msg: result.reason?.message || 'failed' });
      });
      if (Object.keys(patch).length) setDatasets((prev) => ({ ...prev, ...patch }));
      if (errors.length) {
        setMessage(`${errors.length} feed(s) did not load (${errors.map((e) => e.key).join(', ')}).`);
      }
    } finally {
      setLoading(false);
    }
  };

  // ── Data load: single SQLite tile-counts endpoint for instant grid load ───
  const loadLedger = async (isRefresh = false) => {
    if (isRefresh) setRefreshing(true);
    setLoadError('');
    setMessage('');
    try {
      const local = await getAppData().catch(() => ({}));
      setAppData(local || {});

      if (branchRequired && !activeBranch) {
        setLoading(false);
        setRefreshing(false);
        return;
      }

      setLoading(true);
      if (isRefresh) setDatasets({});
      const qCode = activeBranch ? `?branch_code=${encodeURIComponent(activeBranch)}` : '';
      const countsRes = await apiCall(`/api/ledger/tile-counts${qCode}`);
      setTileCounts({
        counts: countsRes?.counts || {},
        summary: countsRes?.summary || null,
      });

      if (selectedTile) {
        await loadTileData(selectedTile, true);
      }
    } catch (error) {
      setLoadError(error.message || 'Unable to load the ledger.');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  };

  useEffect(() => {
    setDatasets({});
    loadLedger(false);
  }, [apiBase, authToken, activeBranch]);

  // ── Local SQLite Master Lookup Maps (appData.B2B / BRANCHES / CARRIERS) ──
  const { b2bMap, branchMap, carrierMap } = useMemo(() => {
    const b2bM = new Map();
    Object.values(appData.B2B || {}).forEach((c) => {
      if (c && c.CODE) b2bM.set(String(c.CODE).trim().toUpperCase(), c);
    });
    const brM = new Map();
    Object.values(appData.BRANCHES || {}).forEach((b) => {
      const k = b?.BRANCH_CODE || b?.CODE;
      if (k) brM.set(String(k).trim().toUpperCase(), b);
    });
    const carM = new Map();
    Object.values(appData.CARRIERS || {}).forEach((cr) => {
      if (!cr) return;
      const k = cr.COMPANY_CODE || cr.CODE || cr.CARRIER_CODE || cr.NAME;
      if (k) carM.set(String(k).trim().toUpperCase(), cr);
      if (cr.COMPANY_NAME) carM.set(String(cr.COMPANY_NAME).trim().toUpperCase(), cr);
    });
    return { b2bMap: b2bM, branchMap: brM, carrierMap: carM };
  }, [appData.B2B, appData.BRANCHES, appData.CARRIERS]);

  const enrichBranch = (t, fallbackCode = '') => {
    const code = String(t?.branch?.code || t?.branch_code || t?.branch || fallbackCode || '').trim();
    const br = code ? branchMap.get(code.toUpperCase()) : null;
    const rawBr = (typeof t?.branch === 'object' && t.branch) ? t.branch : {};
    return {
      code: rawBr.code || code || br?.BRANCH_CODE || '',
      name: rawBr.name || br?.BRANCH_NAME || code || '',
      address: rawBr.address || br?.BRANCH_ADDRESS || '',
      city: rawBr.city || br?.BRANCH_CITY || '',
      state: rawBr.state || br?.BRANCH_STATE || '',
      pincode: rawBr.pincode || br?.BRANCH_PINCODE || '',
      gstin: rawBr.gstin || br?.BRANCH_GSTIN || '',
      mobile: rawBr.mobile || br?.BRANCH_MOBILE || '',
      email: rawBr.email || br?.BRANCH_EMAIL || '',
      bank_name: rawBr.bank_name || br?.BRANCH_BANK || br?.BANK_NAME || '',
      bank_account: rawBr.bank_account || br?.BRANCH_ACCOUNT_NO || br?.ACCOUNT_NO || '',
      bank_ifsc: rawBr.bank_ifsc || br?.BRANCH_IFSC || br?.IFSC_CODE || '',
      upi: rawBr.upi || br?.BRANCH_UPI || '',
      upi_name: rawBr.upi_name || br?.BRANCH_UPI_NAME || '',
    };
  };

  const enrichClientDoc = (t) => {
    const meta = t.metadata || {};
    const code = String(meta.client_code || t.client?.code || t.client_code || t.ref_no || '').trim();
    const b2b = code ? b2bMap.get(code.toUpperCase()) : null;
    const br = enrichBranch(t, b2b?.BRANCH || '');
    const rawCl = t.client || {};
    const clName = (rawCl.name && String(rawCl.name).trim().toUpperCase() !== code.toUpperCase()) ? rawCl.name : '';
    const metaName = (meta.client_name && String(meta.client_name).trim().toUpperCase() !== code.toUpperCase()) ? meta.client_name : '';
    const clientObj = {
      code: rawCl.code || code,
      name: b2b?.B2B_NAME || b2b?.NAME || clName || metaName || rawCl.name || meta.client_name || code,
      address: rawCl.address || meta.client_address || b2b?.B2B_ADDRESS || '',
      city: rawCl.city || meta.client_city || b2b?.B2B_CITY || '',
      state: rawCl.state || meta.client_state || b2b?.B2B_STATE || '',
      pincode: rawCl.pincode || meta.client_pincode || b2b?.B2B_PINCODE || '',
      gstin: rawCl.gstin || meta.client_gstin || b2b?.GSTIN || b2b?.ID_GST_PAN_ADHAR || '',
      mobile: rawCl.mobile || meta.client_mobile || b2b?.MOBILE_NUMBER || '',
      email: rawCl.email || meta.client_email || b2b?.EMAIL || '',
    };
    return asDoc(t, {
      client: clientObj,
      client_code: clientObj.code,
      client_name: clientObj.name,
      client_gstin: clientObj.gstin,
      branch: br.code || t.branch_code,
      branch_name: br.name,
      branch_obj: br,
    });
  };

  const enrichVendorDoc = (t) => {
    const meta = t.metadata || {};
    const code = String(meta.supplier_code || t.supplier?.code || t.vendor?.code || t.supplier_code || t.ref_no || '').trim();
    const car = code ? carrierMap.get(code.toUpperCase()) : null;
    const br = enrichBranch(t);
    const name = vendorNameOf(t) || car?.COMPANY_NAME || car?.NAME || code;
    return asDoc(t, {
      vendor_code: code,
      vendor_name: name,
      vendor_gstin: t.vendor?.gstin || meta.supplier_gstin || car?.GSTIN || '',
      branch: br.code || t.branch_code,
      branch_name: br.name,
      branch_obj: br,
    });
  };

  // ── Derived datasets ─────────────────────────────────────────────────────
  const accounts = useMemo(() => listOf(datasets.accounts, 'accounts').map((a) => ({
    id: a.code || a.account_code,
    name: a.name,
    account_code: a.code || a.account_code,
    account_type: a.account_type,
    description: a.description,
    balance: Number(a.balance ?? (Number(a.debit || 0) - Number(a.credit || 0))),
  })), [datasets.accounts]);

  const invoiceRows = useMemo(() => listOf(datasets.invoices, 'transactions', 'invoices', 'data')
    .map(enrichClientDoc), [datasets.invoices, b2bMap, branchMap]);

  const receiptRows = useMemo(() => listOf(datasets.receipts, 'receipts', 'data')
    .map(enrichClientDoc), [datasets.receipts, b2bMap, branchMap]);

  const creditNoteRows = useMemo(() => listOf(datasets.creditNotes, 'credit_notes', 'transactions', 'data')
    .map(enrichClientDoc), [datasets.creditNotes, b2bMap, branchMap]);

  const purchaseBillRows = useMemo(() => listOf(datasets.bills, 'bills', 'vendor_bills', 'data')
    .map(enrichVendorDoc), [datasets.bills, carrierMap, branchMap]);

  const vendorPaymentRows = useMemo(() => listOf(datasets.payments, 'payments', 'vendor_payments', 'data')
    .map(enrichVendorDoc), [datasets.payments, carrierMap, branchMap]);

  const debitNoteRows = useMemo(() => listOf(datasets.debitNotes, 'debit_notes', 'data')
    .map(enrichVendorDoc), [datasets.debitNotes, carrierMap, branchMap]);

  const customerRows = useMemo(() => {
    const apiList = listOf(datasets.customers, 'clients', 'data');
    const seen = new Set();
    const out = apiList.map((c) => {
      const code = String(c.client_code || c.code || c.id || '').trim();
      const upper = code.toUpperCase();
      if (upper) seen.add(upper);
      const b2b = upper ? b2bMap.get(upper) : null;
      const apiName = (c.name && String(c.name).trim().toUpperCase() !== upper) ? c.name : (c.full_name && String(c.full_name).trim().toUpperCase() !== upper ? c.full_name : '');
      const resolvedName = b2b?.B2B_NAME || b2b?.NAME || apiName || c.name || code;
      return {
        id: code,
        CODE: code,
        NAME: resolvedName,
        GSTIN: c.gstin || c.GSTIN || b2b?.GSTIN || b2b?.ID_GST_PAN_ADHAR || '',
        branch: c.branch || b2b?.BRANCH || '',
        address: c.address || b2b?.B2B_ADDRESS || '',
        city: c.city || b2b?.B2B_CITY || '',
        state: c.state || b2b?.B2B_STATE || '',
        pincode: c.pincode || b2b?.B2B_PINCODE || '',
        gst_code: c.gst_code || b2b?.GST_CODE || '',
        phone: c.phone || c.mobile || b2b?.MOBILE_NUMBER || '',
        email: c.email || b2b?.EMAIL || '',
        bill_cycle: b2b?.BILL_CYCLE || 'M',
        credit_limit: b2b?.CREDIT_LIMIT ?? 0,
        status: b2b?.STATUS || 'ACTIVE',
        account_code: c.account_code || '1010',
        description: c.description || [b2b?.B2B_CITY, b2b?.B2B_STATE, b2b?.GSTIN ? `GSTIN: ${b2b.GSTIN}` : ''].filter(Boolean).join(' · '),
        outstanding: c.outstanding != null ? Number(c.outstanding) : Number(c.balance || 0),
        txCount: null,
        raw: { ...(b2b || {}), ...c },
      };
    });
    b2bMap.forEach((b2b, upper) => {
      if (seen.has(upper)) return;
      out.push({
        id: b2b.CODE,
        CODE: b2b.CODE,
        NAME: b2b.B2B_NAME || b2b.NAME || b2b.CODE,
        GSTIN: b2b.GSTIN || b2b.ID_GST_PAN_ADHAR || '',
        branch: b2b.BRANCH || '',
        address: b2b.B2B_ADDRESS || '',
        city: b2b.B2B_CITY || '',
        state: b2b.B2B_STATE || '',
        pincode: b2b.B2B_PINCODE || '',
        gst_code: b2b.GST_CODE || '',
        phone: b2b.MOBILE_NUMBER || '',
        email: b2b.EMAIL || '',
        bill_cycle: b2b.BILL_CYCLE || 'M',
        credit_limit: b2b.CREDIT_LIMIT ?? 0,
        status: b2b.STATUS || 'ACTIVE',
        account_code: '1010',
        description: [b2b.B2B_CITY, b2b.B2B_STATE, b2b.GSTIN ? `GSTIN: ${b2b.GSTIN}` : ''].filter(Boolean).join(' · '),
        outstanding: null,
        txCount: null,
        raw: b2b,
      });
    });
    return out;
  }, [datasets.customers, b2bMap]);

  const vendorRows = useMemo(() => {
    const apiList = listOf(datasets.vendors, 'vendors', 'suppliers', 'data');
    const seen = new Set();
    const seenCars = new Set();
    const out = apiList.map((v) => {
      const code = String(v.vendor_code || v.code || v.id || '').trim();
      const upper = code.toUpperCase();
      if (upper) seen.add(upper);
      const car = upper ? carrierMap.get(upper) : null;
      if (car) {
        seenCars.add(car);
        [car.COMPANY_CODE, car.CODE, car.CARRIER_CODE, car.COMPANY_NAME, car.NAME].forEach((k) => {
          if (k) seen.add(String(k).trim().toUpperCase());
        });
      }
      const gstin = v.gstin || car?.GSTIN || '';
      const city = v.city || car?.CITY || '';
      const state = v.state || car?.STATE || '';
      return {
        id: code,
        code,
        vendor_code: code,
        name: v.name || v.full_name || car?.COMPANY_NAME || car?.NAME || code,
        account_code: v.account_code || '2000',
        balance: Number(v.outstanding_payable ?? v.balance ?? v.payable ?? 0),
        payable: Number(v.outstanding_payable ?? v.payable ?? v.balance ?? 0),
        gstin,
        pan: v.pan || car?.PAN || '',
        address: v.address || car?.ADDRESS || '',
        city,
        state,
        pincode: v.pincode || car?.PINCODE || '',
        phone: v.phone || car?.PHONE || car?.MOBILE || '',
        email: v.email || car?.EMAIL || '',
        status: v.status || car?.STATUS || 'ACTIVE',
        mode: v.mode || car?.MODE || '',
        description: v.description || [city, state, gstin ? `GSTIN: ${gstin}` : ''].filter(Boolean).join(' · '),
        account_type: 'PAYABLE',
        raw: { ...(car || {}), ...v },
      };
    });
    carrierMap.forEach((car, upper) => {
      if (seen.has(upper) || seenCars.has(car)) return;
      const code = String(car.COMPANY_CODE || car.CODE || car.CARRIER_CODE || upper).trim();
      const codeUpper = code.toUpperCase();
      if (seen.has(codeUpper)) return;
      seenCars.add(car);
      seen.add(codeUpper);
      [car.COMPANY_NAME, car.NAME].forEach((k) => {
        if (k) seen.add(String(k).trim().toUpperCase());
      });
      const gstin = car.GSTIN || '';
      const city = car.CITY || '';
      const state = car.STATE || '';
      out.push({
        id: code,
        code,
        vendor_code: code,
        name: car.COMPANY_NAME || car.NAME || code,
        account_code: '2000',
        balance: 0,
        payable: 0,
        gstin,
        pan: car.PAN || '',
        address: car.ADDRESS || '',
        city,
        state,
        pincode: car.PINCODE || '',
        phone: car.PHONE || car.MOBILE || '',
        email: car.EMAIL || '',
        status: car.STATUS || 'ACTIVE',
        mode: car.MODE || '',
        description: [city, state, gstin ? `GSTIN: ${gstin}` : ''].filter(Boolean).join(' · '),
        account_type: 'PAYABLE',
        raw: car,
      });
    });
    return out;
  }, [datasets.vendors, carrierMap]);

  const taxRows = useMemo(() => {
    const raw = datasets.taxes?.taxes ?? datasets.taxes?.gst_rates ?? datasets.taxes?.data ?? [];
    const list = Array.isArray(raw) ? raw : Object.values(raw || {});
    return list.map((t, i) => ({
      id: t.code || t.id || `tax-${i}`,
      name: t.name || t.label || `${t.rate ?? ''}% GST`,
      code: t.code || t.account_code,
      rate: t.rate ?? t.gst_rate ?? t.percent,
      description: t.description,
      DEBIT: Number(t.debit || 0),
      CREDIT: Number(t.credit || 0),
      net: Number(t.net || t.balance || 0),
    }));
  }, [datasets.taxes]);

  const serviceRows = useMemo(() => listOf(datasets.services, 'services', 'data'), [datasets.services]);
  const productRows = useMemo(() => listOf(datasets.products, 'products', 'data'), [datasets.products]);

  const bankAccountRows = useMemo(() => {
    const all = listOf(datasets.bankAccounts, 'all_accounts', 'accounts', 'bank_accounts', 'data');
    return all.map((b) => {
      const code = String(b.bank_code || b.code || b.account_code || b.gl_account_code || b.id || '').trim();
      const t = String(b.account_type || 'BANK').toUpperCase();
      const isCash = !!b.is_cash || t.includes('CASH') || code === '3002' || code === '3003';
      return {
        ...b,
        id: b.id ?? code,
        code,
        bank_code: b.bank_code || code,
        name: b.bank_name || b.name || b.account_name || code,
        bank_name: b.bank_name || b.name || b.account_name || code,
        account_code: b.gl_account_code || b.account_code || code,
        account_type: t,
        is_cash: isCash,
        description: [b.account_name, b.account_no || b.account, b.ifsc].filter(Boolean).join(' · '),
        balance: Number(b.current_balance ?? b.balance ?? 0),
        raw: b,
      };
    });
  }, [datasets.bankAccounts]);

  const chequeRows = useMemo(() => listOf(datasets.cheques, 'cheques', 'data'), [datasets.cheques]);

  const trialRows = useMemo(() => listOf(datasets.trial, 'accounts').map((a) => ({
    account: a.account_code,
    label: a.account_name,
    debit: Number(a.total_debit || 0),
    credit: Number(a.total_credit || 0),
    net: Number(a.net_balance || 0),
    account_type: a.account_type,
  })), [datasets.trial]);

  const fyLocks = useMemo(() => {
    const locks = listOf(datasets.fyLocks, 'locks');
    if (locks.length) return locks;
    const fy = currentFyCode();
    return [{
      fy,
      status: 'OPEN',
      start_date: `20${fy.split('-')[0]}-04-01`,
      end_date: `20${fy.split('-')[1]}-03-31`,
    }];
  }, [datasets.fyLocks]);

  const employees = useMemo(() => {
    const balList = listOf(datasets.staffBalances, 'staff', 'balances', 'data');
    const balMap = new Map();
    balList.forEach((b) => {
      const k = String(b.staff_code || b.entity_code || '').trim().toUpperCase();
      if (k) balMap.set(k, b);
    });
    const list = Object.values(appData.STAFF || {}).filter(Boolean);
    const scoped = activeBranch
      ? list.filter((s) => !s.BRANCH || String(s.BRANCH).toUpperCase() === 'ALL' || String(s.BRANCH).toUpperCase() === String(activeBranch).toUpperCase())
      : list;
    return scoped
      .map((s) => {
        const k = String(s.STAFF_CODE || '').trim().toUpperCase();
        const bal = k ? balMap.get(k) : null;
        return {
          ...s,
          closing_balance: Number(bal?.closing_balance ?? 0),
          advances_given: Number(bal?.advances_given ?? 0),
          settled_or_recovered: Number(bal?.settled_or_recovered ?? 0),
        };
      })
      .sort((a, b) => String(a.STAFF_NAME || '').localeCompare(String(b.STAFF_NAME || '')));
  }, [appData.STAFF, activeBranch, datasets.staffBalances]);

  const payrollItem = useMemo(() => {
    const active = employees.filter((s) => String(s.STATUS || '').toLowerCase() === 'active');
    return {
      id: 'payroll-dashboard',
      totalStaff: employees.length,
      active: active.length,
      withSalary: 0,
      totalPayroll: 0,
      payslips: 0,
      staff: employees,
    };
  }, [employees]);

  const pettyCashRows = useMemo(() => {
    const cashOnly = bankAccountRows.filter((a) => a.is_cash);
    if (cashOnly.length > 0) return cashOnly;
    return [
      { id: '3002', code: '3002', gl_account_code: '3002', name: 'Petty Cash', account_name: 'Petty Cash', account_type: 'PETTY_CASH', is_cash: true, balance: 0, branch_code: activeBranch || 'MAIN' },
      { id: '3003', code: '3003', gl_account_code: '3003', name: 'Cash In Hand', account_name: 'Cash In Hand', account_type: 'CASH', is_cash: true, balance: 0, branch_code: activeBranch || 'MAIN' },
    ];
  }, [bankAccountRows, activeBranch]);

  const staffAdvanceRows = useMemo(() => {
    const apiList = listOf(datasets.staffBalances, 'staff', 'balances', 'data');
    if (apiList.length > 0) return apiList;
    return employees.map((s) => ({
      staff_code: s.STAFF_CODE,
      staff_name: s.STAFF_NAME,
      branch: s.BRANCH,
      role: s.ROLE,
      department: s.DEPARTMENT,
      mobile: s.MOBILE,
      advances_given: 0,
      settled_or_recovered: 0,
      closing_balance: 0,
    }));
  }, [datasets.staffBalances, employees]);

  const branchAdvanceRows = useMemo(
    () => listOf(datasets.branchBalances, 'branches', 'balances', 'data'),
    [datasets.branchBalances]
  );

  const expenseClaimRows = useMemo(() => {
    const txns = listOf(datasets.journal, 'transactions', 'data');
    return txns.filter((t) => {
      const src = String(t?.metadata?.source || '').toLowerCase();
      const ref = String(t?.ref_no || '').toUpperCase();
      return src === 'expense_claim' || ref.startsWith('EXP-');
    });
  }, [datasets.journal]);

  const journalRows = useMemo(
    () => listOf(datasets.journal, 'transactions', 'data'),
    [datasets.journal]
  );

  const openingBalanceRows = useMemo(
    () => journalRows.filter((t) => {
      const src = String(t?.metadata?.source || '').toLowerCase();
      const ref = String(t?.ref_no || '').toUpperCase();
      return src === 'opening_balance' || ref.startsWith('OB-');
    }),
    [journalRows]
  );

  // Web billing consolidates shipments into batches by INV_NUMBER / INVOICE_ID / MONTH-CODE-YYYYMM.
  const billingGroups = useMemo(() => {
    const orders = Object.values(appData.ORDERS || {}).filter((o) => o && (o.TOTAL || o.INV_NUMBER || o.INVOICE_ID));
    const b2bMap = new Map();
    Object.values(appData.B2B || {}).forEach((c) => {
      if (c && c.CODE) b2bMap.set(String(c.CODE).trim().toUpperCase(), c);
    });
    const branchMap = new Map();
    Object.values(appData.BRANCHES || {}).forEach((b) => {
      if (b && b.BRANCH_CODE) branchMap.set(String(b.BRANCH_CODE).trim().toUpperCase(), b);
    });
    const statusMap = datasets.statuses?.statuses || {};
    const groups = new Map();
    orders.forEach((o) => {
      const code = String(o.CODE || o.CLIENT_CODE || 'UNKNOWN').trim();
      const codeKey = code.toUpperCase();
      const invNumber = String(o.INV_NUMBER || '').trim();
      const invoiceId = String(o.INVOICE_ID || o.INVOICE_NO || '').trim();
      const ts = Number(o.INVOICE_DATE || o.ORDER_DATE || o.TIME_STAMP || 0);
      let key;
      if (invNumber) {
        key = `INV-${invNumber}`;
      } else if (invoiceId) {
        key = `ID-${invoiceId}`;
      } else {
        const d = ts > 0 ? new Date(ts) : null;
        const ym = d && !Number.isNaN(d.getTime())
          ? `${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, '0')}`
          : 'UNKNOWN';
        key = `MONTH-${code}-${ym}`;
      }
      if (!groups.has(key)) {
        const b2bRec = b2bMap.get(codeKey) || null;
        const brKey = String(b2bRec?.BRANCH || o.BRANCH || o.BRANCH_CODE || '').trim();
        const brRec = brKey ? (branchMap.get(brKey.toUpperCase()) || null) : null;
        groups.set(key, {
          id: key,
          key,
          invoice_id: invoiceId || null,
          inv_number: invNumber || null,
          code,
          client_name: b2bRec?.B2B_NAME || b2bRec?.NAME || code,
          clientInfo: b2bRec,
          branch: o.BRANCH || o.BRANCH_CODE || brKey || '',
          branchInfo: brRec,
          carrier: o.CARRIER || '',
          date: ts,
          startDate: ts,
          endDate: ts,
          total: 0,
          orders: 0,
          billed: !!invNumber,
          payment_status: '',
          topayCount: 0,
          topayAmount: 0,
          codCount: 0,
          codAmount: 0,
          shipments: [],
        });
      }
      const g = groups.get(key);
      const total = Number(o.TOTAL || o.GRAND_TOTAL || 0);
      g.total += total;
      g.orders += 1;
      g.shipments.push(o);
      const mode = String(o.PAYMENT_MODE || o.MODE || '').toUpperCase();
      if (mode === 'TOPAY' || mode === 'TO PAY') {
        g.topayCount += 1;
        g.topayAmount += total;
      }
      if (mode === 'COD') {
        g.codCount += 1;
        g.codAmount += Number(o.COD_AMOUNT || o.COD || total);
      }
      if (ts > 0) {
        if (!g.startDate || ts < g.startDate) g.startDate = ts;
        if (!g.endDate || ts > g.endDate) g.endDate = ts;
        if (!g.date || ts > g.date) g.date = ts;
      }
      if (!g.branch && (o.BRANCH || o.BRANCH_CODE)) {
        g.branch = o.BRANCH || o.BRANCH_CODE;
      }
      if (!g.branchInfo && g.branch) {
        g.branchInfo = branchMap.get(String(g.branch).trim().toUpperCase()) || null;
      }
      if (!g.carrier && o.CARRIER) g.carrier = o.CARRIER;
      if (invoiceId && !g.invoice_id) g.invoice_id = invoiceId;
      if (invNumber) { g.billed = true; g.inv_number = invNumber; }
    });
    const list = Array.from(groups.values());
    list.forEach((g) => {
      g.shipments.sort((a, b) => (Number(a.ORDER_DATE || a.TIME_STAMP || 0) - Number(b.ORDER_DATE || b.TIME_STAMP || 0)));
      if (g.inv_number && statusMap[g.inv_number]?.status) {
        g.payment_status = statusMap[g.inv_number].status;
      }
    });
    return list.sort((a, b) => (Number(b.date) || 0) - (Number(a.date) || 0));
  }, [appData.ORDERS, appData.B2B, appData.BRANCHES, datasets.statuses]);

  const billingFilterOptions = useMemo(() => {
    const branchSet = new Set();
    const codeSet = new Set();
    const carrierSet = new Set();
    billingGroups.forEach((g) => {
      if (g.branch) branchSet.add(String(g.branch));
      if (g.code) codeSet.add(String(g.code));
      if (g.carrier) carrierSet.add(String(g.carrier));
    });
    return {
      branches: Array.from(branchSet).sort(),
      codes: Array.from(codeSet).sort(),
      carriers: Array.from(carrierSet).sort(),
    };
  }, [billingGroups]);

  const siActiveFilterCount = [siStartDate, siEndDate, siStatusFilter].filter(Boolean).length;
  const cnActiveFilterCount = [cnStartDate, cnEndDate, cnStatusFilter].filter(Boolean).length;
  const custActiveFilterCount = [
    custStartDate,
    custEndDate,
    custStatusFilter !== 'ALL' ? custStatusFilter : '',
  ].filter(Boolean).length;
  const pbActiveFilterCount = [pbStartDate, pbEndDate, pbStatusFilter].filter(Boolean).length;
  const dnActiveFilterCount = [dnStartDate, dnEndDate, dnStatusFilter].filter(Boolean).length;
  const suppActiveFilterCount = [suppStartDate, suppEndDate].filter(Boolean).length;
  const recActiveFilterCount = [recStartDate, recEndDate, recStatusFilter].filter(Boolean).length;
  const payActiveFilterCount = [payStartDate, payEndDate, payStatusFilter].filter(Boolean).length;
  const chqActiveFilterCount = [chqStartDate, chqEndDate, chqStatusFilter].filter(Boolean).length;

  const billingCounts = useMemo(() => {
    let unbilled = 0;
    let billed = 0;
    billingGroups.forEach((g) => {
      if (g.billed) billed += 1;
      else unbilled += 1;
    });
    return { unbilled, billed };
  }, [billingGroups]);

  const billingActiveFilterCount = [
    billingStartDate,
    billingEndDate,
    billingBranchFilter,
    billingCodeFilter,
    billingCarrierFilter,
  ].filter(Boolean).length;

  const billingStatusRows = useMemo(() => {
    const raw = Array.isArray(datasets.billingConsole?.batches) ? datasets.billingConsole.batches : [];
    const list = (branchRequired && activeBranch)
      ? raw.filter((b) => !b.branch_code || String(b.branch_code).toUpperCase() === String(activeBranch).toUpperCase())
      : raw;
    return list.map((b) => ({ ...b, id: b.batch_key }));
  }, [datasets.billingConsole, branchRequired, activeBranch]);

  const summary = useMemo(() => {
    const s = datasets.summary || {};
    const revenue = Number(s.total_revenue || 0);
    const expense = Number(s.total_expenses || 0);
    return {
      receivable: Number(s.total_receivables || 0),
      payable: Number(s.total_payables || 0),
      bank: Number(s.cash_and_bank_balance || 0),
      revenue,
      expense,
      profit: Number(s.net_profit != null ? s.net_profit : revenue - expense),
      posted: !!datasets.summary || trialRows.length > 0,
    };
  }, [datasets.summary, trialRows.length]);

  // ── Tile dataset ─────────────────────────────────────────────────────────
  const tileRows = useMemo(() => {
    switch (selectedTile) {
      case 'summary': return [{ id: 'summary' }];
      case 'chart-of-accounts': return accounts;
      case 'trial-balance': return trialRows;
      case 'billing': return billingGroups;
      case 'billing-console': return billingStatusRows;
      case 'sales-invoices': return invoiceRows;
      case 'credit-notes': return creditNoteRows;
      case 'customers': return customerRows;
      case 'purchase-bills': return purchaseBillRows;
      case 'debit-notes': return debitNoteRows;
      case 'suppliers': return vendorRows;
      case 'receipts': return receiptRows;
      case 'payments': return vendorPaymentRows;
      case 'cheques': return chequeRows;
      case 'bank-accounts': return bankAccountRows;
      case 'employees': return employees;
      case 'payroll': return [payrollItem];
      case 'taxes': return taxRows;
      case 'service-items': return serviceRows;
      case 'product-items': return productRows;
      case 'close-fy': return fyLocks;
      case 'bank-recon': return [{ id: 'bank-recon' }];
      case 'wallet':
      case 'petty-cash': return pettyCashRows;
      case 'staff-advances': return staffAdvanceRows;
      case 'branch-advances': return branchAdvanceRows;
      case 'expense-claims': return expenseClaimRows;
      case 'journal-entries': return journalRows;
      case 'opening-balances': return openingBalanceRows;
      case 'recurring':
      case 'pending-approvals':
      case 'bulk-import':
        return [];
      default: return [];
    }
  }, [
    selectedTile, accounts, trialRows, billingGroups, billingStatusRows, invoiceRows, creditNoteRows,
    customerRows, purchaseBillRows, debitNoteRows, vendorRows, receiptRows, vendorPaymentRows,
    chequeRows, bankAccountRows, employees, payrollItem, pettyCashRows, staffAdvanceRows,
    branchAdvanceRows, expenseClaimRows, journalRows, openingBalanceRows, taxRows, serviceRows, productRows, fyLocks,
  ]);

  const matchesCoaCategory = (row, catFilter) => {
    if (!catFilter || catFilter === 'ALL') return true;
    const cat = String(row?.category || row?.account_type || '').toUpperCase();
    if (catFilter === 'ASSET') return cat.includes('ASSET') || cat === 'BANK' || cat === 'RECEIVABLE';
    if (catFilter === 'LIABILITY') return cat.includes('LIAB') || cat === 'PAYABLE';
    if (catFilter === 'EQUITY') return cat.includes('EQUITY');
    if (catFilter === 'REVENUE') return cat.includes('REV') || cat.includes('INCOME');
    if (catFilter === 'EXPENSE') return cat.includes('EXP');
    return true;
  };

  const searchedRows = useMemo(() => {
    let base = tileRows;
    if (selectedTile === 'chart-of-accounts') {
      base = base.filter((row) => matchesCoaCategory(row, coaCategory));
    } else if (selectedTile === 'trial-balance') {
      if (tbExcludeZero) {
        base = base.filter((row) => Math.abs(Number(row?.debit) || 0) >= 0.01 || Math.abs(Number(row?.credit) || 0) >= 0.01 || Math.abs(Number(row?.net) || 0) >= 0.01);
      }
      if (tbCategory !== 'ALL') {
        base = base.filter((row) => matchesCoaCategory(row, tbCategory));
      }
    } else if (selectedTile === 'billing') {
      if (billingFilter === 'UNBILLED') base = base.filter((row) => !row.billed);
      else if (billingFilter === 'BILLED') base = base.filter((row) => !!row.billed);
      if (billingStartDate) {
        const sMs = new Date(`${billingStartDate}T00:00:00Z`).getTime();
        if (!Number.isNaN(sMs)) base = base.filter((row) => !row.date || Number(row.date) >= sMs);
      }
      if (billingEndDate) {
        const eMs = new Date(`${billingEndDate}T23:59:59Z`).getTime();
        if (!Number.isNaN(eMs)) base = base.filter((row) => !row.date || Number(row.date) <= eMs);
      }
      if (billingBranchFilter) base = base.filter((row) => String(row.branch || '') === billingBranchFilter);
      if (billingCodeFilter) base = base.filter((row) => String(row.code || '') === billingCodeFilter);
      if (billingCarrierFilter) base = base.filter((row) => String(row.carrier || '') === billingCarrierFilter);
    } else if (selectedTile === 'sales-invoices') {
      if (siStatusFilter) {
        base = base.filter((row) => String(row.status || 'POSTED').toUpperCase() === siStatusFilter);
      }
      if (siStartDate) {
        base = base.filter((row) => {
          const dStr = String(row.transaction_date || row.date || '').slice(0, 10);
          return !dStr || dStr >= siStartDate;
        });
      }
      if (siEndDate) {
        base = base.filter((row) => {
          const dStr = String(row.transaction_date || row.date || '').slice(0, 10);
          return !dStr || dStr <= siEndDate;
        });
      }
    } else if (selectedTile === 'credit-notes') {
      if (cnStatusFilter) {
        base = base.filter((row) => String(row.status || 'POSTED').toUpperCase() === cnStatusFilter);
      }
      if (cnStartDate) {
        base = base.filter((row) => {
          const dStr = String(row.transaction_date || row.date || '').slice(0, 10);
          return !dStr || dStr >= cnStartDate;
        });
      }
      if (cnEndDate) {
        base = base.filter((row) => {
          const dStr = String(row.transaction_date || row.date || '').slice(0, 10);
          return !dStr || dStr <= cnEndDate;
        });
      }
    } else if (selectedTile === 'customers') {
      if (custStatusFilter === 'ACTIVE') base = base.filter((row) => String(row.status || 'ACTIVE').toUpperCase() === 'ACTIVE');
      else if (custStatusFilter === 'INACTIVE') base = base.filter((row) => String(row.status || '').toUpperCase() !== 'ACTIVE');
    } else if (selectedTile === 'purchase-bills') {
      if (pbStatusFilter === 'VOID') base = base.filter((row) => String(row.status || '').toUpperCase() === 'VOID');
      else if (pbStatusFilter !== 'ALL') base = base.filter((row) => String(row.status || '').toUpperCase() !== 'VOID');
      if (pbStartDate) {
        base = base.filter((row) => {
          const dStr = String(row.transaction_date || row.doc_date || row.date || '').slice(0, 10);
          return !dStr || dStr >= pbStartDate;
        });
      }
      if (pbEndDate) {
        base = base.filter((row) => {
          const dStr = String(row.transaction_date || row.doc_date || row.date || '').slice(0, 10);
          return !dStr || dStr <= pbEndDate;
        });
      }
    } else if (selectedTile === 'debit-notes') {
      if (dnStatusFilter === 'VOID') base = base.filter((row) => String(row.status || '').toUpperCase() === 'VOID');
      else if (dnStatusFilter !== 'ALL') base = base.filter((row) => String(row.status || '').toUpperCase() !== 'VOID');
      if (dnStartDate) {
        base = base.filter((row) => {
          const dStr = String(row.transaction_date || row.doc_date || row.date || '').slice(0, 10);
          return !dStr || dStr >= dnStartDate;
        });
      }
      if (dnEndDate) {
        base = base.filter((row) => {
          const dStr = String(row.transaction_date || row.doc_date || row.date || '').slice(0, 10);
          return !dStr || dStr <= dnEndDate;
        });
      }
    } else if (selectedTile === 'receipts') {
      if (recStatusFilter) {
        base = base.filter((row) => String(row.status || 'POSTED').toUpperCase() === recStatusFilter);
      }
      if (recStartDate) {
        base = base.filter((row) => {
          const dStr = String(row.transaction_date || row.doc_date || row.date || '').slice(0, 10);
          return !dStr || dStr >= recStartDate;
        });
      }
      if (recEndDate) {
        base = base.filter((row) => {
          const dStr = String(row.transaction_date || row.doc_date || row.date || '').slice(0, 10);
          return !dStr || dStr <= recEndDate;
        });
      }
    } else if (selectedTile === 'payments') {
      if (payStatusFilter) {
        base = base.filter((row) => String(row.status || 'POSTED').toUpperCase() === payStatusFilter);
      }
      if (payStartDate) {
        base = base.filter((row) => {
          const dStr = String(row.transaction_date || row.doc_date || row.date || '').slice(0, 10);
          return !dStr || dStr >= payStartDate;
        });
      }
      if (payEndDate) {
        base = base.filter((row) => {
          const dStr = String(row.transaction_date || row.doc_date || row.date || '').slice(0, 10);
          return !dStr || dStr <= payEndDate;
        });
      }
    } else if (selectedTile === 'cheques') {
      if (chqDirFilter === 'INWARD') base = base.filter((row) => String(row.cheque_type || '').toUpperCase() === 'INWARD');
      else if (chqDirFilter === 'OUTWARD') base = base.filter((row) => String(row.cheque_type || '').toUpperCase() === 'OUTWARD');
      else if (chqDirFilter === 'PDC') base = base.filter((row) => !!row.is_pdc);
      if (chqStatusFilter) base = base.filter((row) => String(row.status || '').toUpperCase() === chqStatusFilter);
      if (chqStartDate) {
        base = base.filter((row) => {
          const dStr = String(row.cheque_date || '').slice(0, 10);
          return !dStr || dStr >= chqStartDate;
        });
      }
      if (chqEndDate) {
        base = base.filter((row) => {
          const dStr = String(row.cheque_date || '').slice(0, 10);
          return !dStr || dStr <= chqEndDate;
        });
      }
    } else if (selectedTile === 'bank-accounts') {
      if (bankTab === 'BANKS') base = base.filter((row) => !row.is_cash);
      else if (bankTab === 'CASH') base = base.filter((row) => !!row.is_cash);
    }
    const q = query.trim().toLowerCase();
    if (!q) return base;
    return base.filter((row) => Object.values(row || {}).some((v) => String(v ?? '').toLowerCase().includes(q)));
  }, [
    tileRows, query, selectedTile, coaCategory, tbExcludeZero, tbCategory,
    billingFilter, billingStartDate, billingEndDate, billingBranchFilter, billingCodeFilter, billingCarrierFilter,
    siStartDate, siEndDate, siStatusFilter,
    cnStartDate, cnEndDate, cnStatusFilter,
    custBranchFilter, custStatusFilter,
    pbStartDate, pbEndDate, pbStatusFilter,
    dnStartDate, dnEndDate, dnStatusFilter,
    recStartDate, recEndDate, recStatusFilter,
    payStartDate, payEndDate, payStatusFilter,
    chqDirFilter, chqStartDate, chqEndDate, chqStatusFilter,
    bankTab,
  ]);

  const tileCount = (tileId) => {
    const c = tileCounts?.counts || {};
    const fast = c[tileId];
    switch (tileId) {
      case 'summary':
        if (summary.posted) return moneySigned(summary.profit);
        if (tileCounts?.summary?.posted) return moneySigned(tileCounts.summary.profit);
        return '—';
      case 'chart-of-accounts': return accounts.length || fast || null;
      case 'trial-balance': return trialRows.length || fast || null;
      case 'billing': return billingGroups.filter((g) => !g.billed).length || fast || null;
      case 'billing-console': return billingStatusRows.length || fast || null;
      case 'sales-invoices': return invoiceRows.length || fast || null;
      case 'credit-notes': return creditNoteRows.length || fast || null;
      case 'customers': return customerRows.length || fast || null;
      case 'purchase-bills': return purchaseBillRows.length || fast || null;
      case 'debit-notes': return debitNoteRows.length || fast || null;
      case 'suppliers': return vendorRows.length || fast || null;
      case 'receipts': return receiptRows.length || fast || null;
      case 'payments': return vendorPaymentRows.length || fast || null;
      case 'cheques': return chequeRows.length || fast || null;
      case 'bank-accounts': return bankAccountRows.length || fast || null;
      case 'employees': return employees.length || fast || null;
      case 'payroll': return payrollItem.active || null;
      case 'taxes': return taxRows.length || fast || null;
      case 'service-items': return serviceRows.length || fast || null;
      case 'product-items': return productRows.length || fast || null;
      case 'close-fy': return fyLocks.length || fast || null;
      default: return fast ?? null;
    }
  };

  const visibleSections = useMemo(
    () => SECTIONS.map((section) => ({ ...section, tiles: section.tiles.filter((t) => canTile(role, t.id)) }))
      .filter((section) => section.tiles.length > 0),
    [role]
  );

  const activeTileObj = TILE_BY_ID[selectedTile] || ALL_TILES[0];
  const tileTitle = () => TILE_BY_ID[selectedTile]?.label || 'Ledger';

  const openTile = (tileId) => {
    if (!canTile(role, tileId)) return;
    const label = TILE_BY_ID[tileId]?.label || 'Ledger';
    showOverlay(`Loading ${label}...`, 15000);
    requestAnimationFrame(() => {
      setSelectedTile(tileId);
      setSelected(tileId === 'summary' ? { id: 'summary' } : null);
      setQuery('');
      setCurrentView('list');
      loadTileData(tileId);
    });
  };

  const backToTiles = () => {
    showOverlay('Loading Ledger tiles...', 1500);
    requestAnimationFrame(() => {
      setSelectedTile(null);
      setSelected(null);
      setQuery('');
      setCurrentView('tiles');
    });
  };

  useEffect(() => {
    if (!isActive) return undefined;
    const handleBack = () => {
      if (selected && selectedTile !== 'summary') { setSelected(null); return true; }
      if (selectedTile) { backToTiles(); return true; }
      if (query) { setQuery(''); return true; }
      if (onBackHome) { onBackHome(); return true; }
      return false;
    };
    const sub = BackHandler.addEventListener('hardwareBackPress', handleBack);
    return () => sub.remove();
  }, [isActive, selected, selectedTile, query, onBackHome]);

  const renderListRow = (row, index) => {
    const isSelected = selected
      && (selected.id ?? selected.CODE ?? selected.key) === (row.id ?? row.CODE ?? row.key);
    const TileMod = VAULT_TILES[selectedTile];
    if (!TileMod?.Row) return null;
    return (
      <TileMod.Row
        key={`${selectedTile}-${row?.id ?? row?.CODE ?? row?.key ?? row?.financial_year ?? index}`}
        item={row}
        tileId={selectedTile}
        summary={summary}
        isSelected={isSelected}
        onSelect={() => setSelected(row)}
        checked={selectedTile === 'billing-console' ? selectedConsoleKeys.includes(row.batch_key) : false}
        onToggleCheck={selectedTile === 'billing-console' ? () => {
          setSelectedConsoleKeys((prev) => (
            prev.includes(row.batch_key) ? prev.filter((k) => k !== row.batch_key) : [...prev, row.batch_key]
          ));
        } : undefined}
      />
    );
  };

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
    if (!TileMod?.Detail) return null;
    return (
      <TileMod.Detail
        item={selected}
        tileId={selectedTile}
        summary={summary}
        branch={activeBranch}
        customerCount={customerRows.length}
        apiCall={apiCall}
        onRefresh={() => loadLedger(true)}
        onEditOrder={onEditOrder}
        onOpenCreditNote={(prefill) => {
          setCnReturnAfter({ tile: selectedTile, item: selected });
          setCnPrefill(prefill);
          setSelectedTile('credit-notes');
          setSelected(null);
          setCurrentView('list');
          loadTileData('credit-notes');
          setCnAddOpen(true);
        }}
        allBatches={billingStatusRows}
        startDate={
          selectedTile === 'customers' ? custStartDate
            : selectedTile === 'suppliers' ? suppStartDate
            : ''
        }
        endDate={
          selectedTile === 'customers' ? custEndDate
            : selectedTile === 'suppliers' ? suppEndDate
            : ''
        }
        onNewInvoice={roleLevel(role) >= ROLE_LEVELS.ACCOUNTANT ? (code) => {
          setSiPrefillClient(code || '');
          setSiAddOpen(true);
        } : null}
        onNewBill={roleLevel(role) >= ROLE_LEVELS.ACCOUNTANT ? (code) => {
          setPbPrefillSupplier(code || '');
          setPbReturnAfter(selectedTile === 'suppliers' ? { tile: 'suppliers', item: selected } : null);
          setPbAddOpen(true);
        } : null}
        onNewDebitNote={roleLevel(role) >= ROLE_LEVELS.ACCOUNTANT ? (code) => {
          setDnPrefill(code ? { supplier_code: code } : null);
          setDnReturnAfter(selectedTile === 'suppliers' ? { tile: 'suppliers', item: selected } : null);
          setDnAddOpen(true);
        } : null}
        onIssueDebitNote={roleLevel(role) >= ROLE_LEVELS.ACCOUNTANT ? (bill) => {
          const amt = Number(bill?.amount || bill?.total_amount || 0);
          const cleared = Number(bill?.cleared_amount || 0);
          const rem = Math.max(0, amt - cleared) || amt;
          setDnReturnAfter({ tile: 'purchase-bills', item: bill });
          setDnPrefill({
            supplier_code: bill?.vendor_code || bill?.ref_no || '',
            original_bill_no: bill?.doc_no || bill?.transaction_no || '',
            taxable_amount: Number((rem / 1.18).toFixed(2)),
            doc_date: String(bill?.transaction_date || bill?.doc_date || bill?.date || '').slice(0, 10) || undefined,
            branch_code: bill?.branch || activeBranch || 'MAIN',
            reason: `Debit adjustment on supplier bill ${bill?.doc_no || bill?.transaction_no || ''}`,
          });
          setSelectedTile('debit-notes');
          setSelected(null);
          setCurrentView('list');
          loadTileData('debit-notes');
          setDnAddOpen(true);
        } : null}
        onRecordPayout={roleLevel(role) >= ROLE_LEVELS.ACCOUNTANT ? (code) => {
          setPayPrefillSupplier(code || '');
          setPayReturnAfter({ tile: 'suppliers', item: selected });
          setPayAddOpen(true);
        } : null}
        onNewReceipt={roleLevel(role) >= ROLE_LEVELS.ACCOUNTANT ? (code) => {
          setRecPrefillClient(code || '');
          setRecAddOpen(true);
        } : null}
        onNewPayment={roleLevel(role) >= ROLE_LEVELS.ACCOUNTANT ? (code) => {
          setPayPrefillSupplier(code || '');
          setPayReturnAfter(null);
          setPayAddOpen(true);
        } : null}
        onNewCheque={roleLevel(role) >= ROLE_LEVELS.ACCOUNTANT ? () => setChqAddOpen(true) : null}
        onOpenContra={roleLevel(role) >= ROLE_LEVELS.ACCOUNTANT ? (acct) => setContraModalState({ open: true, initialAccount: acct || null }) : null}
        onEditBank={roleLevel(role) >= ROLE_LEVELS.ACCOUNTANT ? (acct) => setBankModalState({ open: true, mode: 'edit', initial: acct || null }) : null}
        onNewClaim={roleLevel(role) >= ROLE_LEVELS.STAFF ? () => setExpModalState({ open: true, mode: 'expense', prefillStaff: '' }) : null}
        onNewAdvance={roleLevel(role) >= ROLE_LEVELS.ACCOUNTANT ? (code) => setExpModalState({ open: true, mode: 'staff-advance', prefillStaff: code || '' }) : null}
        onNewJournal={roleLevel(role) >= ROLE_LEVELS.ACCOUNTANT ? () => setJrnModalState({ open: true, mode: selectedTile === 'opening-balances' ? 'opening' : 'journal' }) : null}
        onOpenFilter={() => {
          if (selectedTile === 'suppliers') {
            setDraftSuppStart(suppStartDate);
            setDraftSuppEnd(suppEndDate);
            setDraftSuppSendWa(false);
            setDraftSuppSendEmail(false);
            setSuppFilterOpen(true);
            return;
          }
          setDraftCustStart(custStartDate);
          setDraftCustEnd(custEndDate);
          setDraftCustBranch(custBranchFilter);
          setDraftCustStatus(custStatusFilter);
          setDraftCustSendWa(false);
          setDraftCustSendEmail(false);
          setCustFilterOpen(true);
        }}
        onClearFilter={() => {
          if (selectedTile === 'suppliers') {
            setSuppStartDate('');
            setSuppEndDate('');
            return;
          }
          setCustStartDate('');
          setCustEndDate('');
        }}
        role={role}
        tbBalances={datasets.trial?.balances || {}}
        tbReport={datasets.trial || {}}
        onNavigateTile={(tileId) => openTile(tileId)}
        onViewInCoa={(code) => {
          setSelectedTile('chart-of-accounts');
          setCurrentView('list');
          setCoaCategory('ALL');
          setQuery(String(code || ''));
          setSelected(null);
        }}
        pnlData={null}
        gstData={null}
        tdsData={null}
      />
    );
  };

  // ── STAGE 1: TILES (web ledger.html sections) ────────────────────────────
  if (currentView === 'tiles' || !selectedTile) {
    return (
      <ScrollView
        ref={tilesScrollRef}
        style={[styles.screen, styles.container]}
        onScroll={(e) => { tilesScrollOffsetRef.current = e.nativeEvent.contentOffset.y; }}
        scrollEventThrottle={16}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => loadLedger(true)} tintColor={COLORS.primary} />}
      >
        <PageHeader title="Ledger" subtitle="Accounting & Finance" />

        {message ? <View style={styles.message}><Text style={styles.messageText}>{message}</Text></View> : null}
        {loadError ? <View style={[styles.message, styles.messageError]}><Text style={[styles.messageText, styles.messageTextError]}>{loadError}</Text></View> : null}
          {branchRequired && !activeBranch ? (
            <Tray title="Select Branch" icon="office-building-outline" iconColors={['#059669', '#10b981']}>
              <Text style={styles.branchHint}>Choose a branch to load its ledger.</Text>
              <View style={styles.tileGrid}>
                {branches.map((b) => (
                  <TouchableOpacity
                    key={b.BRANCH_CODE}
                    activeOpacity={0.85}
                    style={[styles.gridTile, { backgroundColor: '#ecfdf5', borderColor: '#a7f3d0' }, accentSparkle('#059669', false)]}
                    onPress={() => setBranch(b.BRANCH_CODE)}
                  >
                    <GradientGlyph name="office-building-outline" size={32} colors={['#059669', '#10b981']} />
                    <Text style={[styles.gridTileCount, { color: '#059669', fontSize: 15 }]} numberOfLines={1}>{b.BRANCH_CODE}</Text>
                    <Text style={styles.gridTileLabel} numberOfLines={1}>{b.BRANCH_NAME || b.BRANCH_CODE}</Text>
                  </TouchableOpacity>
                ))}
              </View>
            </Tray>
          ) : null}

          {visibleSections.map((section) => (
            <Tray key={section.id} title={section.label} icon={section.icon} iconColors={section.colors}>
              <View style={styles.tileGrid}>
                {section.id === 'overview' && branchRequired ? (
                  <TouchableOpacity
                    activeOpacity={0.85}
                    style={[
                      styles.gridTile,
                      {
                        backgroundColor: activeBranch ? '#ecfdf5' : '#fffbeb',
                        borderColor: activeBranch ? '#a7f3d0' : '#fde68a',
                      },
                      accentSparkle(activeBranch ? '#059669' : '#f59e0b', false),
                    ]}
                    onPress={() => setBranch('')}
                  >
                    <GradientGlyph
                      name="office-building-outline"
                      size={32}
                      colors={activeBranch ? ['#059669', '#10b981'] : ['#f59e0b', '#d97706']}
                    />
                    <Text
                      style={[styles.gridTileCount, { color: activeBranch ? '#059669' : '#b45309', fontSize: 15 }]}
                      numberOfLines={1}
                    >
                      {activeBranch || 'Select'}
                    </Text>
                    <Text style={styles.gridTileLabel} numberOfLines={2}>
                      {activeBranch ? 'Change Branch' : 'Select Branch'}
                    </Text>
                  </TouchableOpacity>
                ) : null}
                {section.tiles.map((tile) => {
                  const count = tileCount(tile.id);
                  return (
                    <TouchableOpacity
                      key={tile.id}
                      activeOpacity={0.85}
                      style={[styles.gridTile, { backgroundColor: tile.bg, borderColor: tile.border }, accentSparkle(tile.grad[0], selectedTile === tile.id)]}
                      onPress={() => openTile(tile.id)}
                    >
                      <GradientGlyph name={tile.icon} size={32} colors={tile.grad} />
                      {count != null ? (
                        <Text style={[styles.gridTileCount, { color: tile.accent }]} numberOfLines={1}>{count}</Text>
                      ) : (
                        <Icon name="clock" size={12} color="#94a3b8" />
                      )}
                      <Text style={styles.gridTileLabel} numberOfLines={2}>{tile.label}</Text>
                    </TouchableOpacity>
                  );
                })}
              </View>
            </Tray>
          ))}

          {loading ? <ActivityIndicator color={COLORS.primary} style={{ marginBottom: 20 }} /> : null}
        </ScrollView>
    );
  }

  // ── STAGE 2: SPLIT LIST + DETAIL ─────────────────────────────────────────
  const noBranch = branchRequired && !activeBranch;

  const stage2Header = (
    <PageHeader
      title={tileTitle()}
      subtitle={`${noBranch ? 'Select a branch' : `${searchedRows.length} record(s)`}${activeBranch ? ` · Branch ${activeBranch}` : ''}`}
      colors={activeTileObj.grad}
      rightAction={selectedTile === 'trial-balance' ? (
        <TouchableOpacity
          accessibilityRole="button"
          accessibilityLabel="Filter trial balance period"
          onPress={() => setTbFilterOpen(true)}
          activeOpacity={0.7}
          style={styles.headerActionBtn}
        >
          <Icon name="calendar" size={16} color={activeTileObj.grad[0] || COLORS.primary} />
        </TouchableOpacity>
      ) : null}
      style={{ paddingHorizontal: isCompact ? 0 : 14, paddingTop: isCompact ? 4 : 12, paddingBottom: 6 }}
    />
  );

  const stage2SearchAndFilters = (
    <>
      <SearchBar
        placeholder={`Search ${tileTitle().toLowerCase()}…`}
        value={query}
        onChangeText={setQuery}
        hideScanner
        onActionPress={
          selectedTile === 'chart-of-accounts' && roleLevel(role) >= ROLE_LEVELS.ACCOUNTANT
            ? () => setCoaAddOpen(true)
            : selectedTile === 'sales-invoices' && roleLevel(role) >= ROLE_LEVELS.ACCOUNTANT
              ? () => { setSiPrefillClient(''); setSiAddOpen(true); }
              : selectedTile === 'credit-notes' && roleLevel(role) >= ROLE_LEVELS.ACCOUNTANT
                ? () => { setCnPrefill(null); setCnReturnAfter(null); setCnAddOpen(true); }
                : selectedTile === 'purchase-bills' && roleLevel(role) >= ROLE_LEVELS.ACCOUNTANT
                  ? () => { setPbPrefillSupplier(''); setPbReturnAfter(null); setPbAddOpen(true); }
                    : selectedTile === 'debit-notes' && roleLevel(role) >= ROLE_LEVELS.ACCOUNTANT
                    ? () => { setDnPrefill(null); setDnReturnAfter(null); setDnAddOpen(true); }
                    : selectedTile === 'receipts' && roleLevel(role) >= ROLE_LEVELS.ACCOUNTANT
                      ? () => { setRecPrefillClient(''); setRecAddOpen(true); }
                      : selectedTile === 'payments' && roleLevel(role) >= ROLE_LEVELS.ACCOUNTANT
                        ? () => { setPayPrefillSupplier(''); setPayReturnAfter(null); setPayAddOpen(true); }
                        : selectedTile === 'cheques' && roleLevel(role) >= ROLE_LEVELS.ACCOUNTANT
                          ? () => setChqAddOpen(true)
                          : selectedTile === 'bank-accounts' && roleLevel(role) >= ROLE_LEVELS.ACCOUNTANT
                            ? () => setBankModalState({ open: true, mode: 'add', initial: null })
                            : selectedTile === 'expense-claims' && roleLevel(role) >= ROLE_LEVELS.STAFF
                              ? () => setExpModalState({ open: true, mode: 'expense', prefillStaff: '' })
                              : selectedTile === 'staff-advances' && roleLevel(role) >= ROLE_LEVELS.ACCOUNTANT
                                ? () => setExpModalState({ open: true, mode: 'staff-advance', prefillStaff: '' })
                                : (selectedTile === 'journal-entries' || selectedTile === 'opening-balances') && roleLevel(role) >= ROLE_LEVELS.ACCOUNTANT
                                  ? () => setJrnModalState({ open: true, mode: selectedTile === 'opening-balances' ? 'opening' : 'journal' })
                                  : undefined
        }
        actionIcon="plus"
        actionLabel={
          selectedTile === 'chart-of-accounts' ? 'Add account'
            : selectedTile === 'credit-notes' ? 'New credit note'
            : selectedTile === 'purchase-bills' ? 'New purchase bill'
            : selectedTile === 'debit-notes' ? 'New debit note'
            : selectedTile === 'receipts' ? 'Record receipt'
            : selectedTile === 'payments' ? 'Record payment'
            : selectedTile === 'cheques' ? 'Record cheque'
            : selectedTile === 'bank-accounts' ? 'New bank account'
            : selectedTile === 'expense-claims' ? 'New expense claim'
            : selectedTile === 'staff-advances' ? 'Record staff advance'
            : selectedTile === 'journal-entries' ? 'New journal entry'
            : selectedTile === 'opening-balances' ? 'Post opening balance'
            : 'New sales invoice'
        }
        actionColors={activeTileObj.grad}
        onFilterPress={selectedTile === 'billing' ? () => {
          setDraftBillingStart(billingStartDate);
          setDraftBillingEnd(billingEndDate);
          setDraftBillingBranch(billingBranchFilter);
          setDraftBillingCode(billingCodeFilter);
          setDraftBillingCarrier(billingCarrierFilter);
          setBillingFilterOpen(true);
        } : selectedTile === 'sales-invoices' ? () => {
          setDraftSiStart(siStartDate);
          setDraftSiEnd(siEndDate);
          setDraftSiStatus(siStatusFilter);
          setSiFilterOpen(true);
        } : selectedTile === 'credit-notes' ? () => {
          setDraftCnStart(cnStartDate);
          setDraftCnEnd(cnEndDate);
          setDraftCnStatus(cnStatusFilter);
          setCnFilterOpen(true);
        } : selectedTile === 'customers' ? () => {
          setDraftCustStart(custStartDate);
          setDraftCustEnd(custEndDate);
          setDraftCustBranch(custBranchFilter);
          setDraftCustStatus(custStatusFilter);
          setDraftCustSendWa(false);
          setDraftCustSendEmail(false);
          setCustFilterOpen(true);
        } : selectedTile === 'purchase-bills' ? () => {
          setDraftPbStart(pbStartDate);
          setDraftPbEnd(pbEndDate);
          setDraftPbStatus(pbStatusFilter);
          setPbFilterOpen(true);
        } : selectedTile === 'debit-notes' ? () => {
          setDraftDnStart(dnStartDate);
          setDraftDnEnd(dnEndDate);
          setDraftDnStatus(dnStatusFilter);
          setDnFilterOpen(true);
        } : selectedTile === 'suppliers' ? () => {
          setDraftSuppStart(suppStartDate);
          setDraftSuppEnd(suppEndDate);
          setDraftSuppSendWa(false);
          setDraftSuppSendEmail(false);
          setSuppFilterOpen(true);
        } : selectedTile === 'receipts' ? () => {
          setDraftRecStart(recStartDate);
          setDraftRecEnd(recEndDate);
          setDraftRecStatus(recStatusFilter);
          setRecFilterOpen(true);
        } : selectedTile === 'payments' ? () => {
          setDraftPayStart(payStartDate);
          setDraftPayEnd(payEndDate);
          setDraftPayStatus(payStatusFilter);
          setPayFilterOpen(true);
        } : selectedTile === 'cheques' ? () => {
          setDraftChqStart(chqStartDate);
          setDraftChqEnd(chqEndDate);
          setDraftChqStatus(chqStatusFilter);
          setChqFilterOpen(true);
        } : undefined}
        filterActive={
          (selectedTile === 'billing' && billingActiveFilterCount > 0)
          || (selectedTile === 'sales-invoices' && siActiveFilterCount > 0)
          || (selectedTile === 'credit-notes' && cnActiveFilterCount > 0)
          || (selectedTile === 'customers' && custActiveFilterCount > 0)
          || (selectedTile === 'purchase-bills' && pbActiveFilterCount > 0)
          || (selectedTile === 'debit-notes' && dnActiveFilterCount > 0)
          || (selectedTile === 'suppliers' && suppActiveFilterCount > 0)
          || (selectedTile === 'receipts' && recActiveFilterCount > 0)
          || (selectedTile === 'payments' && payActiveFilterCount > 0)
          || (selectedTile === 'cheques' && chqActiveFilterCount > 0)
        }
        filterCount={
          selectedTile === 'billing' ? billingActiveFilterCount
            : selectedTile === 'sales-invoices' ? siActiveFilterCount
            : selectedTile === 'credit-notes' ? cnActiveFilterCount
            : selectedTile === 'customers' ? custActiveFilterCount
            : selectedTile === 'purchase-bills' ? pbActiveFilterCount
            : selectedTile === 'debit-notes' ? dnActiveFilterCount
            : selectedTile === 'suppliers' ? suppActiveFilterCount
            : selectedTile === 'receipts' ? recActiveFilterCount
            : selectedTile === 'payments' ? payActiveFilterCount
            : selectedTile === 'cheques' ? chqActiveFilterCount
            : 0
        }
        style={styles.searchGap}
      />
      {selectedTile === 'chart-of-accounts' ? (
        <View style={styles.overviewFilterBar}>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6, alignItems: 'center' }}>
            {['ALL', 'ASSET', 'LIABILITY', 'EQUITY', 'REVENUE', 'EXPENSE'].map((cat) => {
              const active = coaCategory === cat;
              return (
                <TouchableOpacity key={cat} style={[styles.filterChip, active && styles.filterChipActive]} onPress={() => setCoaCategory(cat)}>
                  <Text style={[styles.filterChipText, active && styles.filterChipTextActive]}>{cat}</Text>
                </TouchableOpacity>
              );
            })}
          </ScrollView>
        </View>
      ) : null}
      {selectedTile === 'trial-balance' ? (
        <View style={styles.overviewFilterBar}>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6, alignItems: 'center' }}>
            <TouchableOpacity
              style={[styles.filterChip, tbExcludeZero && styles.filterChipActive]}
              onPress={() => setTbExcludeZero((v) => !v)}
            >
              <Text style={[styles.filterChipText, tbExcludeZero && styles.filterChipTextActive]}>
                {tbExcludeZero ? '✓ Exclude Zero' : 'Include Zero'}
              </Text>
            </TouchableOpacity>
            {['ALL', 'ASSET', 'LIABILITY', 'EQUITY', 'REVENUE', 'EXPENSE'].map((cat) => {
              const active = tbCategory === cat;
              return (
                <TouchableOpacity key={cat} style={[styles.filterChip, active && styles.filterChipActive]} onPress={() => setTbCategory(cat)}>
                  <Text style={[styles.filterChipText, active && styles.filterChipTextActive]}>{cat}</Text>
                </TouchableOpacity>
              );
            })}
          </ScrollView>
        </View>
      ) : null}
      {selectedTile === 'cheques' ? (
        <View style={styles.overviewFilterBar}>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6, alignItems: 'center' }}>
            {[['ALL', 'All'], ['INWARD', 'Inward'], ['OUTWARD', 'Outward'], ['PDC', 'PDC']].map(([val, lbl]) => {
              const active = chqDirFilter === val;
              return (
                <TouchableOpacity key={val} style={[styles.filterChip, active && styles.filterChipActive]} onPress={() => setChqDirFilter(val)}>
                  <Text style={[styles.filterChipText, active && styles.filterChipTextActive]}>{lbl}</Text>
                </TouchableOpacity>
              );
            })}
          </ScrollView>
        </View>
      ) : null}
      {selectedTile === 'bank-accounts' ? (
        <View style={styles.overviewFilterBar}>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6, alignItems: 'center' }}>
            {[['ALL', 'All'], ['BANKS', 'Banks'], ['CASH', 'Cash']].map(([val, lbl]) => {
              const active = bankTab === val;
              return (
                <TouchableOpacity key={val} style={[styles.filterChip, active && styles.filterChipActive]} onPress={() => setBankTab(val)}>
                  <Text style={[styles.filterChipText, active && styles.filterChipTextActive]}>{lbl}</Text>
                </TouchableOpacity>
              );
            })}
          </ScrollView>
        </View>
      ) : null}
      {selectedTile === 'billing' ? (
        <View style={styles.overviewFilterBar}>
          <SegmentedToggle
            options={[
              { key: 'UNBILLED', label: `Unbilled (${billingCounts.unbilled})`, icon: 'file-clock-outline' },
              { key: 'BILLED', label: `Billed (${billingCounts.billed})`, icon: 'file-check-outline' },
            ]}
            value={billingFilter}
            onChange={setBillingFilter}
            colors={activeTileObj.grad}
            size="sm"
            flex
          />
        </View>
      ) : null}
      {selectedTile === 'billing-console' && !noBranch ? (
        <BillingConsoleTopBar
          batches={billingStatusRows}
          selectedKeys={selectedConsoleKeys}
          apiCall={apiCall}
          onRefresh={() => loadLedger(true)}
          onClearSelection={() => setSelectedConsoleKeys([])}
        />
      ) : null}
    </>
  );

  return (
    <View style={styles.screen}>
      {!isCompact ? stage2Header : null}

      {loadError ? <View style={[styles.message, styles.messageError]}><Text style={[styles.messageText, styles.messageTextError]}>{loadError}</Text></View> : null}

      <View style={[styles.split, isCompact && styles.splitCompact]}>
        {(!selected || !isCompact) && (
          <View style={[styles.listPane, isCompact && styles.listPaneCompact]}>
            {!isCompact ? stage2SearchAndFilters : null}
            {isCompact ? (
              <FlatList
                ref={listScrollRef}
                data={noBranch || loading ? [] : searchedRows}
                keyExtractor={(row, index) => String(row?.id ?? row?.CODE ?? row?.key ?? row?.doc_no ?? index)}
                style={styles.listScroll}
                contentContainerStyle={{ paddingBottom: 16 }}
                onScroll={(e) => { listScrollOffsetRef.current = e.nativeEvent.contentOffset.y; }}
                scrollEventThrottle={16}
                keyboardShouldPersistTaps="handled"
                keyboardDismissMode="on-drag"
                initialNumToRender={12}
                maxToRenderPerBatch={10}
                windowSize={5}
                removeClippedSubviews={Platform.OS === 'android'}
                ListHeaderComponent={(
                  <View style={{ paddingBottom: 6 }}>
                    {stage2Header}
                    {stage2SearchAndFilters}
                    {noBranch ? <Text style={styles.noBranchText}>Please select a branch to view data.</Text> : null}
                    {!noBranch && loading ? <ActivityIndicator color={COLORS.primary} style={{ margin: 20 }} /> : null}
                  </View>
                )}
                renderItem={({ item, index }) => renderListRow(item, index)}
                ListEmptyComponent={!noBranch && !loading ? (
                  <View style={styles.empty}>
                    <GradientGlyph name={activeTileObj.icon} size={40} colors={[...activeTileObj.grad, '#cbd5e1']} />
                    <Text style={styles.emptyTitle}>{placeholderEmptyText(selectedTile) || 'Nothing here yet.'}</Text>
                    <Text style={styles.emptyText}>
                      {placeholderEmptyText(selectedTile)
                        ? 'This register is not wired to the accounting engine yet, same as the web ledger.'
                        : 'No records found for this category.'}
                    </Text>
                  </View>
                ) : null}
              />
            ) : (
              <Tray
                title={`${tileTitle()} (${noBranch ? 0 : searchedRows.length})`}
                icon={activeTileObj.icon}
                iconColors={activeTileObj.grad}
                style={styles.listTrayFill}
                compact
              >
                {noBranch ? (
                  <Text style={styles.noBranchText}>Please select a branch to view data.</Text>
                ) : loading ? (
                  <ActivityIndicator color={COLORS.primary} style={{ margin: 20 }} />
                ) : (
                  <FlatList
                    data={searchedRows}
                    keyExtractor={(row, index) => String(row?.id ?? row?.CODE ?? row?.key ?? row?.doc_no ?? index)}
                    style={styles.listScroll}
                    contentContainerStyle={{ paddingVertical: 8 }}
                    initialNumToRender={12}
                    maxToRenderPerBatch={10}
                    windowSize={5}
                    removeClippedSubviews={Platform.OS === 'android'}
                    renderItem={({ item, index }) => renderListRow(item, index)}
                    ListEmptyComponent={(
                      <View style={styles.empty}>
                        <GradientGlyph name={activeTileObj.icon} size={40} colors={[...activeTileObj.grad, '#cbd5e1']} />
                        <Text style={styles.emptyTitle}>{placeholderEmptyText(selectedTile) || 'Nothing here yet.'}</Text>
                        <Text style={styles.emptyText}>
                          {placeholderEmptyText(selectedTile)
                            ? 'This register is not wired to the accounting engine yet, same as the web ledger.'
                            : 'No records found for this category.'}
                        </Text>
                      </View>
                    )}
                  />
                )}
              </Tray>
            )}
          </View>
        )}

        {(selected || !isCompact) && (
          <ScrollView style={[styles.detailPane, isCompact && styles.detailPaneCompact]} contentContainerStyle={{ padding: 16 }} keyboardShouldPersistTaps="handled" automaticallyAdjustKeyboardInsets>
            {isCompact ? stage2Header : null}
            {noBranch ? (
              <View style={styles.empty}>
                <GradientGlyph name="office-building-outline" size={36} colors={['#94a3b8', '#cbd5e1']} />
                <Text style={styles.emptyTitle}>Select a branch</Text>
                <Text style={styles.emptyText}>Please select a branch to view data.</Text>
              </View>
            ) : renderDetailContent()}
          </ScrollView>
        )}
      </View>
      <CoaAccountModal visible={coaAddOpen} mode="add" apiCall={apiCall} onClose={() => setCoaAddOpen(false)} onSaved={() => loadLedger(true)} />
      {tbFilterOpen ? (
        <Modal visible animationType="none" transparent statusBarTranslucent hardwareAccelerated onRequestClose={() => setTbFilterOpen(false)}>
          <View style={styles.tbModalOverlay}>
            <View style={styles.tbModalCard}>
              <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10 }}>
                <Text style={{ fontSize: 15, fontWeight: '900', color: '#0f172a' }}>Trial Balance Period</Text>
                <Button variant="tint" size="sm" iconOnly icon="close" onPress={() => setTbFilterOpen(false)} accessibilityLabel="Close" />
              </View>
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginBottom: 10 }}>
                {[
                  ['This Month', () => { const d = new Date(); const s = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-01`; const e = d.toISOString().slice(0, 10); setTbStartDate(s); setTbEndDate(e); }],
                  ['Last Month', () => { const d = new Date(); const lm = new Date(d.getFullYear(), d.getMonth() - 1, 1); const lme = new Date(d.getFullYear(), d.getMonth(), 0); setTbStartDate(lm.toISOString().slice(0, 10)); setTbEndDate(lme.toISOString().slice(0, 10)); }],
                  ['Current FY', () => { const d = new Date(); const y = d.getMonth() >= 3 ? d.getFullYear() : d.getFullYear() - 1; setTbStartDate(`${y}-04-01`); setTbEndDate(`${y + 1}-03-31`); }],
                  ['All Time', () => { setTbStartDate(''); setTbEndDate(''); }],
                ].map(([lbl, fn]) => (
                  <TouchableOpacity key={lbl} style={styles.filterChip} onPress={fn}>
                    <Text style={styles.filterChipText}>{lbl}</Text>
                  </TouchableOpacity>
                ))}
              </View>
              <View style={{ flexDirection: 'row', gap: 8, marginBottom: 12 }}>
                <TouchableOpacity style={[styles.tbDateInput, { justifyContent: 'space-between', flexDirection: 'row', alignItems: 'center' }]} onPress={() => setFilterDateTarget('tbStart')} activeOpacity={0.75}>
                  <Text style={{ fontSize: 12, color: tbStartDate ? '#0f172a' : '#94a3b8', fontWeight: '700' }}>{tbStartDate || 'From YYYY-MM-DD'}</Text>
                  <Icon name="calendar" size={13} color="#4f46e5" />
                </TouchableOpacity>
                <TouchableOpacity style={[styles.tbDateInput, { justifyContent: 'space-between', flexDirection: 'row', alignItems: 'center' }]} onPress={() => setFilterDateTarget('tbEnd')} activeOpacity={0.75}>
                  <Text style={{ fontSize: 12, color: tbEndDate ? '#0f172a' : '#94a3b8', fontWeight: '700' }}>{tbEndDate || 'To YYYY-MM-DD'}</Text>
                  <Icon name="calendar" size={13} color="#4f46e5" />
                </TouchableOpacity>
              </View>
              <View style={{ flexDirection: 'row', gap: 8 }}>
                <Button variant="secondary" size="sm" label="Reset" onPress={() => { setTbStartDate(''); setTbEndDate(''); setTbFilterOpen(false); setTimeout(() => loadLedger(true), 20); }} style={{ flex: 1 }} />
                <Button variant="primary" size="sm" icon="check" label="Apply" onPress={() => { setTbFilterOpen(false); setTimeout(() => loadLedger(true), 20); }} style={{ flex: 1 }} />
              </View>
            </View>
          </View>
        </Modal>
      ) : null}
      {billingFilterOpen ? (
        <Modal visible animationType="none" transparent statusBarTranslucent hardwareAccelerated onRequestClose={() => setBillingFilterOpen(false)}>
          <View style={styles.tbModalOverlay}>
            <View style={[styles.tbModalCard, { maxHeight: '86%' }]}>
              <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
                <View>
                  <Text style={{ fontSize: 15, fontWeight: '900', color: '#0f172a' }}>Filter Billing Desk</Text>
                  <Text style={{ fontSize: 11, color: '#64748b' }}>Filter invoices by period, branch, client & carrier</Text>
                </View>
                <Button variant="tint" size="sm" iconOnly icon="close" onPress={() => setBillingFilterOpen(false)} accessibilityLabel="Close" />
              </View>
              <ScrollView showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled">
                <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginBottom: 10 }}>
                  {[
                    ['All', () => { setDraftBillingStart(''); setDraftBillingEnd(''); }],
                    ['Today', () => { const t = new Date().toISOString().slice(0, 10); setDraftBillingStart(t); setDraftBillingEnd(t); }],
                    ['This Month', () => { const d = new Date(); setDraftBillingStart(`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-01`); setDraftBillingEnd(d.toISOString().slice(0, 10)); }],
                    ['Last Month', () => { const d = new Date(); const lm = new Date(d.getFullYear(), d.getMonth() - 1, 1); const lme = new Date(d.getFullYear(), d.getMonth(), 0); setDraftBillingStart(lm.toISOString().slice(0, 10)); setDraftBillingEnd(lme.toISOString().slice(0, 10)); }],
                    ['Current FY', () => { const d = new Date(); const y = d.getMonth() >= 3 ? d.getFullYear() : d.getFullYear() - 1; setDraftBillingStart(`${y}-04-01`); setDraftBillingEnd(`${y + 1}-03-31`); }],
                  ].map(([lbl, fn]) => (
                    <TouchableOpacity key={lbl} style={styles.filterChip} onPress={fn}>
                      <Text style={styles.filterChipText}>{lbl}</Text>
                    </TouchableOpacity>
                  ))}
                </View>
                <View style={{ flexDirection: 'row', gap: 8, marginBottom: 10 }}>
                  <TouchableOpacity style={[styles.tbDateInput, { justifyContent: 'space-between', flexDirection: 'row', alignItems: 'center' }]} onPress={() => setFilterDateTarget('billingStart')} activeOpacity={0.75}>
                    <Text style={{ fontSize: 12, color: draftBillingStart ? '#0f172a' : '#94a3b8', fontWeight: '700' }}>{draftBillingStart || 'Start YYYY-MM-DD'}</Text>
                    <Icon name="calendar" size={13} color="#4f46e5" />
                  </TouchableOpacity>
                  <TouchableOpacity style={[styles.tbDateInput, { justifyContent: 'space-between', flexDirection: 'row', alignItems: 'center' }]} onPress={() => setFilterDateTarget('billingEnd')} activeOpacity={0.75}>
                    <Text style={{ fontSize: 12, color: draftBillingEnd ? '#0f172a' : '#94a3b8', fontWeight: '700' }}>{draftBillingEnd || 'End YYYY-MM-DD'}</Text>
                    <Icon name="calendar" size={13} color="#4f46e5" />
                  </TouchableOpacity>
                </View>
                {billingFilterOptions.branches.length > 0 ? (
                  <View style={{ marginBottom: 10 }}>
                    <Text style={{ fontSize: 11, fontWeight: '700', color: '#475569', marginBottom: 4 }}>Branch Scope</Text>
                    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6 }}>
                      <TouchableOpacity style={[styles.filterChip, !draftBillingBranch && styles.filterChipActive]} onPress={() => setDraftBillingBranch('')}>
                        <Text style={[styles.filterChipText, !draftBillingBranch && styles.filterChipTextActive]}>All</Text>
                      </TouchableOpacity>
                      {billingFilterOptions.branches.map((b) => {
                        const active = draftBillingBranch === b;
                        return (
                          <TouchableOpacity key={b} style={[styles.filterChip, active && styles.filterChipActive]} onPress={() => setDraftBillingBranch(active ? '' : b)}>
                            <Text style={[styles.filterChipText, active && styles.filterChipTextActive]}>{b}</Text>
                          </TouchableOpacity>
                        );
                      })}
                    </ScrollView>
                  </View>
                ) : null}
                {billingFilterOptions.codes.length > 0 ? (
                  <View style={{ marginBottom: 10 }}>
                    <Text style={{ fontSize: 11, fontWeight: '700', color: '#475569', marginBottom: 4 }}>Client Code</Text>
                    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6 }}>
                      <TouchableOpacity style={[styles.filterChip, !draftBillingCode && styles.filterChipActive]} onPress={() => setDraftBillingCode('')}>
                        <Text style={[styles.filterChipText, !draftBillingCode && styles.filterChipTextActive]}>All</Text>
                      </TouchableOpacity>
                      {billingFilterOptions.codes.map((c) => {
                        const active = draftBillingCode === c;
                        return (
                          <TouchableOpacity key={c} style={[styles.filterChip, active && styles.filterChipActive]} onPress={() => setDraftBillingCode(active ? '' : c)}>
                            <Text style={[styles.filterChipText, active && styles.filterChipTextActive]}>{c}</Text>
                          </TouchableOpacity>
                        );
                      })}
                    </ScrollView>
                  </View>
                ) : null}
                {billingFilterOptions.carriers.length > 0 ? (
                  <View style={{ marginBottom: 12 }}>
                    <Text style={{ fontSize: 11, fontWeight: '700', color: '#475569', marginBottom: 4 }}>Carrier</Text>
                    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6 }}>
                      <TouchableOpacity style={[styles.filterChip, !draftBillingCarrier && styles.filterChipActive]} onPress={() => setDraftBillingCarrier('')}>
                        <Text style={[styles.filterChipText, !draftBillingCarrier && styles.filterChipTextActive]}>All</Text>
                      </TouchableOpacity>
                      {billingFilterOptions.carriers.map((cr) => {
                        const active = draftBillingCarrier === cr;
                        return (
                          <TouchableOpacity key={cr} style={[styles.filterChip, active && styles.filterChipActive]} onPress={() => setDraftBillingCarrier(active ? '' : cr)}>
                            <Text style={[styles.filterChipText, active && styles.filterChipTextActive]}>{cr}</Text>
                          </TouchableOpacity>
                        );
                      })}
                    </ScrollView>
                  </View>
                ) : null}
              </ScrollView>
              <View style={{ flexDirection: 'row', gap: 8, marginTop: 6 }}>
                <Button
                  variant="secondary"
                  size="sm"
                  label="Reset"
                  onPress={() => {
                    setDraftBillingStart('');
                    setDraftBillingEnd('');
                    setDraftBillingBranch('');
                    setDraftBillingCode('');
                    setDraftBillingCarrier('');
                    setBillingStartDate('');
                    setBillingEndDate('');
                    setBillingBranchFilter('');
                    setBillingCodeFilter('');
                    setBillingCarrierFilter('');
                    setBillingFilterOpen(false);
                  }}
                  style={{ flex: 1 }}
                />
                <Button
                  variant="primary"
                  size="sm"
                  icon="check"
                  label="Apply Filters"
                  onPress={() => {
                    setBillingStartDate(draftBillingStart.trim());
                    setBillingEndDate(draftBillingEnd.trim());
                    setBillingBranchFilter(draftBillingBranch);
                    setBillingCodeFilter(draftBillingCode);
                    setBillingCarrierFilter(draftBillingCarrier);
                    setBillingFilterOpen(false);
                  }}
                  style={{ flex: 1 }}
                />
              </View>
            </View>
          </View>
        </Modal>
      ) : null}
      <NewSalesInvoiceModal
        visible={siAddOpen}
        initialClientCode={siPrefillClient}
        customers={customerRows}
        activeBranch={activeBranch || 'MAIN'}
        apiCall={apiCall}
        onClose={() => { setSiAddOpen(false); setSiPrefillClient(''); }}
        onSaved={() => { setSiPrefillClient(''); loadLedger(true); }}
      />
      {custFilterOpen ? (
        <Modal visible animationType="none" transparent statusBarTranslucent hardwareAccelerated onRequestClose={() => setCustFilterOpen(false)}>
          <View style={styles.tbModalOverlay}>
            <View style={styles.tbModalCard}>
              <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10 }}>
                <Text style={{ fontSize: 15, fontWeight: '900', color: '#0f172a' }}>Filter Customers</Text>
                <Button variant="tint" size="sm" iconOnly icon="close" onPress={() => setCustFilterOpen(false)} accessibilityLabel="Close" />
              </View>
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginBottom: 10 }}>
                {[
                  ['All Time', () => { setDraftCustStart(''); setDraftCustEnd(''); }],
                  ['This Month', () => { const d = new Date(); setDraftCustStart(`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-01`); setDraftCustEnd(d.toISOString().slice(0, 10)); }],
                  ['Last Month', () => { const d = new Date(); const lm = new Date(d.getFullYear(), d.getMonth() - 1, 1); const lme = new Date(d.getFullYear(), d.getMonth(), 0); setDraftCustStart(lm.toISOString().slice(0, 10)); setDraftCustEnd(lme.toISOString().slice(0, 10)); }],
                  ['Current FY', () => { const n = new Date(); const sy = n.getMonth() < 3 ? n.getFullYear() - 1 : n.getFullYear(); setDraftCustStart(`${sy}-04-01`); setDraftCustEnd(`${sy + 1}-03-31`); }],
                  ['Previous FY', () => { const n = new Date(); const sy = n.getMonth() < 3 ? n.getFullYear() - 1 : n.getFullYear(); setDraftCustStart(`${sy - 1}-04-01`); setDraftCustEnd(`${sy}-03-31`); }],
                ].map(([lbl, fn]) => (
                  <TouchableOpacity key={lbl} style={styles.filterChip} onPress={fn}>
                    <Text style={styles.filterChipText}>{lbl}</Text>
                  </TouchableOpacity>
                ))}
              </View>
              <View style={{ flexDirection: 'row', gap: 8, marginBottom: 10 }}>
                <TouchableOpacity style={[styles.tbDateInput, { justifyContent: 'space-between', flexDirection: 'row', alignItems: 'center' }]} onPress={() => setFilterDateTarget('custStart')} activeOpacity={0.75}>
                  <Text style={{ fontSize: 12, color: draftCustStart ? '#0f172a' : '#94a3b8', fontWeight: '700' }}>{draftCustStart || 'Start YYYY-MM-DD'}</Text>
                  <Icon name="calendar" size={13} color="#10b981" />
                </TouchableOpacity>
                <TouchableOpacity style={[styles.tbDateInput, { justifyContent: 'space-between', flexDirection: 'row', alignItems: 'center' }]} onPress={() => setFilterDateTarget('custEnd')} activeOpacity={0.75}>
                  <Text style={{ fontSize: 12, color: draftCustEnd ? '#0f172a' : '#94a3b8', fontWeight: '700' }}>{draftCustEnd || 'End YYYY-MM-DD'}</Text>
                  <Icon name="calendar" size={13} color="#10b981" />
                </TouchableOpacity>
              </View>
              <Text style={{ fontSize: 11, fontWeight: '700', color: '#475569', marginBottom: 4 }}>Customer Status</Text>
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginBottom: 10 }}>
                {[['ALL', 'All Statuses'], ['ACTIVE', 'Active'], ['INACTIVE', 'Inactive']].map(([val, lbl]) => {
                  const active = draftCustStatus === val;
                  return (
                    <TouchableOpacity key={val} style={[styles.filterChip, active && styles.filterChipActive]} onPress={() => setDraftCustStatus(val)}>
                      <Text style={[styles.filterChipText, active && styles.filterChipTextActive]}>{lbl}</Text>
                    </TouchableOpacity>
                  );
                })}
              </View>
              <View style={{ backgroundColor: '#f8fafc', borderRadius: 10, borderWidth: 1, borderColor: '#e2e8f0', padding: 10, marginBottom: 12, gap: 6 }}>
                <Text style={{ fontSize: 11, fontWeight: '800', color: '#334155' }}>Send Filtered Statement PDF (on Apply):</Text>
                <View style={{ flexDirection: 'row', gap: 8 }}>
                  <TouchableOpacity
                    style={[styles.filterChip, { flex: 1, alignItems: 'center' }, draftCustSendWa && { borderColor: '#16a34a', backgroundColor: '#f0fdf4' }]}
                    onPress={() => setDraftCustSendWa((v) => !v)}
                    disabled={!selected?.CODE}
                  >
                    <Text style={[styles.filterChipText, draftCustSendWa && { color: '#15803d', fontWeight: '800' }]}>
                      {draftCustSendWa ? '✓ ' : ''}WhatsApp
                    </Text>
                  </TouchableOpacity>
                  <TouchableOpacity
                    style={[styles.filterChip, { flex: 1, alignItems: 'center' }, draftCustSendEmail && { borderColor: '#2563eb', backgroundColor: '#eff6ff' }]}
                    onPress={() => setDraftCustSendEmail((v) => !v)}
                    disabled={!selected?.CODE}
                  >
                    <Text style={[styles.filterChipText, draftCustSendEmail && { color: '#1d4ed8', fontWeight: '800' }]}>
                      {draftCustSendEmail ? '✓ ' : ''}Email
                    </Text>
                  </TouchableOpacity>
                </View>
                <Text style={{ fontSize: 10.5, color: '#64748b' }}>
                  {selected?.CODE
                    ? `Will send ${selected.CODE} statement PDF for selected period.`
                    : 'Select a customer first to send statement PDF.'}
                </Text>
              </View>
              <View style={{ flexDirection: 'row', gap: 8 }}>
                <Button
                  variant="secondary"
                  size="sm"
                  label="Reset"
                  onPress={() => {
                    setDraftCustStart(''); setDraftCustEnd(''); setDraftCustBranch(''); setDraftCustStatus('ALL');
                    setDraftCustSendWa(false); setDraftCustSendEmail(false);
                    setCustStartDate(''); setCustEndDate(''); setCustBranchFilter(''); setCustStatusFilter('ALL');
                    setCustFilterOpen(false);
                  }}
                  style={{ flex: 1 }}
                />
                <Button
                  variant="primary"
                  size="sm"
                  icon="check"
                  label={custSending ? 'Applying...' : 'Apply Filter'}
                  loading={custSending}
                  disabled={custSending}
                  onPress={async () => {
                    const s = draftCustStart.trim();
                    const e = draftCustEnd.trim();
                    setCustStartDate(s);
                    setCustEndDate(e);
                    setCustStatusFilter(draftCustStatus);
                    if (selected?.CODE && (draftCustSendWa || draftCustSendEmail)) {
                      setCustSending(true);
                      try {
                        const res = await apiCall(`/api/ledger/clients/${encodeURIComponent(selected.CODE)}/statement/send`, 'POST', {
                          start_date: s || null,
                          end_date: e || null,
                          branch_code: activeBranch || null,
                          send_wa: draftCustSendWa,
                          send_email: draftCustSendEmail,
                        });
                        const via = [res?.wa_sent ? 'WhatsApp' : null, res?.email_sent ? 'Email' : null].filter(Boolean).join(' & ');
                        Alert.alert(via ? 'Statement Sent' : 'No Target', via ? `Statement PDF sent to ${selected.CODE} via ${via}.` : `No valid WhatsApp/Email found on ${selected.CODE}.`);
                      } catch (err) {
                        Alert.alert('Send Failed', err?.message || 'Failed to send statement PDF.');
                      } finally {
                        setCustSending(false);
                      }
                    }
                    setCustFilterOpen(false);
                  }}
                  style={{ flex: 1 }}
                />
              </View>
            </View>
          </View>
        </Modal>
      ) : null}
      <NewCreditNoteModal
        visible={cnAddOpen}
        initial={cnPrefill}
        customers={customerRows}
        activeBranch={activeBranch || 'MAIN'}
        apiCall={apiCall}
        onClose={() => {
          const ret = cnReturnAfter;
          setCnAddOpen(false);
          setCnPrefill(null);
          setCnReturnAfter(null);
          if (ret?.tile) {
            setSelectedTile(ret.tile);
            setSelected(ret.item || null);
            setCurrentView('list');
          }
        }}
        onSaved={() => {
          const ret = cnReturnAfter;
          setCnAddOpen(false);
          setCnPrefill(null);
          setCnReturnAfter(null);
          if (ret?.tile) {
            setSelectedTile(ret.tile);
            setSelected(ret.item || null);
            setCurrentView('list');
            loadTileData(ret.tile, true);
          }
          loadLedger(true);
        }}
      />
      {cnFilterOpen ? (
        <Modal visible animationType="none" transparent statusBarTranslucent hardwareAccelerated onRequestClose={() => setCnFilterOpen(false)}>
          <View style={styles.tbModalOverlay}>
            <View style={styles.tbModalCard}>
              <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10 }}>
                <Text style={{ fontSize: 15, fontWeight: '900', color: '#0f172a' }}>Filter Credit Notes</Text>
                <Button variant="tint" size="sm" iconOnly icon="close" onPress={() => setCnFilterOpen(false)} accessibilityLabel="Close" />
              </View>
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginBottom: 10 }}>
                {[
                  ['Current FY', () => {
                    const n = new Date();
                    const sy = n.getMonth() < 3 ? n.getFullYear() - 1 : n.getFullYear();
                    setDraftCnStart(`${sy}-04-01`);
                    setDraftCnEnd(`${sy + 1}-03-31`);
                  }],
                  ['Previous FY', () => {
                    const n = new Date();
                    const sy = n.getMonth() < 3 ? n.getFullYear() - 1 : n.getFullYear();
                    setDraftCnStart(`${sy - 1}-04-01`);
                    setDraftCnEnd(`${sy}-03-31`);
                  }],
                  ['All Records', () => { setDraftCnStart(''); setDraftCnEnd(''); }],
                ].map(([lbl, fn]) => (
                  <TouchableOpacity key={lbl} style={styles.filterChip} onPress={fn}>
                    <Text style={styles.filterChipText}>{lbl}</Text>
                  </TouchableOpacity>
                ))}
              </View>
              <View style={{ flexDirection: 'row', gap: 8, marginBottom: 10 }}>
                <TouchableOpacity style={[styles.tbDateInput, { justifyContent: 'space-between', flexDirection: 'row', alignItems: 'center' }]} onPress={() => setFilterDateTarget('cnStart')} activeOpacity={0.75}>
                  <Text style={{ fontSize: 12, color: draftCnStart ? '#0f172a' : '#94a3b8', fontWeight: '700' }}>{draftCnStart || 'Start YYYY-MM-DD'}</Text>
                  <Icon name="calendar" size={13} color="#ea580c" />
                </TouchableOpacity>
                <TouchableOpacity style={[styles.tbDateInput, { justifyContent: 'space-between', flexDirection: 'row', alignItems: 'center' }]} onPress={() => setFilterDateTarget('cnEnd')} activeOpacity={0.75}>
                  <Text style={{ fontSize: 12, color: draftCnEnd ? '#0f172a' : '#94a3b8', fontWeight: '700' }}>{draftCnEnd || 'End YYYY-MM-DD'}</Text>
                  <Icon name="calendar" size={13} color="#ea580c" />
                </TouchableOpacity>
              </View>
              <Text style={{ fontSize: 11, fontWeight: '700', color: '#475569', marginBottom: 4 }}>Voucher Status</Text>
              <View style={{ flexDirection: 'row', gap: 6, marginBottom: 12 }}>
                {[['', 'All'], ['POSTED', 'Posted'], ['VOID', 'Void']].map(([val, lbl]) => {
                  const active = draftCnStatus === val;
                  return (
                    <TouchableOpacity key={lbl} style={[styles.filterChip, active && styles.filterChipActive]} onPress={() => setDraftCnStatus(val)}>
                      <Text style={[styles.filterChipText, active && styles.filterChipTextActive]}>{lbl}</Text>
                    </TouchableOpacity>
                  );
                })}
              </View>
              <View style={{ flexDirection: 'row', gap: 8 }}>
                <Button
                  variant="secondary"
                  size="sm"
                  label="Reset"
                  onPress={() => {
                    setDraftCnStart(''); setDraftCnEnd(''); setDraftCnStatus('');
                    setCnStartDate(''); setCnEndDate(''); setCnStatusFilter('');
                    setCnFilterOpen(false);
                  }}
                  style={{ flex: 1 }}
                />
                <Button
                  variant="primary"
                  size="sm"
                  icon="check"
                  label="Apply Filter"
                  onPress={() => {
                    setCnStartDate(draftCnStart.trim());
                    setCnEndDate(draftCnEnd.trim());
                    setCnStatusFilter(draftCnStatus);
                    setCnFilterOpen(false);
                  }}
                  style={{ flex: 1 }}
                />
              </View>
            </View>
          </View>
        </Modal>
      ) : null}
      {siFilterOpen ? (
        <Modal visible animationType="none" transparent statusBarTranslucent hardwareAccelerated onRequestClose={() => setSiFilterOpen(false)}>
          <View style={styles.tbModalOverlay}>
            <View style={styles.tbModalCard}>
              <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10 }}>
                <Text style={{ fontSize: 15, fontWeight: '900', color: '#0f172a' }}>Filter Sales Invoices</Text>
                <Button variant="tint" size="sm" iconOnly icon="close" onPress={() => setSiFilterOpen(false)} accessibilityLabel="Close" />
              </View>
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginBottom: 10 }}>
                {[
                  ['Current FY', () => {
                    const n = new Date();
                    const sy = n.getMonth() < 3 ? n.getFullYear() - 1 : n.getFullYear();
                    setDraftSiStart(`${sy}-04-01`);
                    setDraftSiEnd(`${sy + 1}-03-31`);
                  }],
                  ['Previous FY', () => {
                    const n = new Date();
                    const sy = n.getMonth() < 3 ? n.getFullYear() - 1 : n.getFullYear();
                    setDraftSiStart(`${sy - 1}-04-01`);
                    setDraftSiEnd(`${sy}-03-31`);
                  }],
                  ['All Records', () => { setDraftSiStart(''); setDraftSiEnd(''); }],
                ].map(([lbl, fn]) => (
                  <TouchableOpacity key={lbl} style={styles.filterChip} onPress={fn}>
                    <Text style={styles.filterChipText}>{lbl}</Text>
                  </TouchableOpacity>
                ))}
              </View>
              <View style={{ flexDirection: 'row', gap: 8, marginBottom: 10 }}>
                <TouchableOpacity style={[styles.tbDateInput, { justifyContent: 'space-between', flexDirection: 'row', alignItems: 'center' }]} onPress={() => setFilterDateTarget('siStart')} activeOpacity={0.75}>
                  <Text style={{ fontSize: 12, color: draftSiStart ? '#0f172a' : '#94a3b8', fontWeight: '700' }}>{draftSiStart || 'Start YYYY-MM-DD'}</Text>
                  <Icon name="calendar" size={13} color="#0ea5e9" />
                </TouchableOpacity>
                <TouchableOpacity style={[styles.tbDateInput, { justifyContent: 'space-between', flexDirection: 'row', alignItems: 'center' }]} onPress={() => setFilterDateTarget('siEnd')} activeOpacity={0.75}>
                  <Text style={{ fontSize: 12, color: draftSiEnd ? '#0f172a' : '#94a3b8', fontWeight: '700' }}>{draftSiEnd || 'End YYYY-MM-DD'}</Text>
                  <Icon name="calendar" size={13} color="#0ea5e9" />
                </TouchableOpacity>
              </View>
              <Text style={{ fontSize: 11, fontWeight: '700', color: '#475569', marginBottom: 4 }}>Voucher Status</Text>
              <View style={{ flexDirection: 'row', gap: 6, marginBottom: 12 }}>
                {[['', 'All'], ['POSTED', 'Posted'], ['VOID', 'Void']].map(([val, lbl]) => {
                  const active = draftSiStatus === val;
                  return (
                    <TouchableOpacity key={lbl} style={[styles.filterChip, active && styles.filterChipActive]} onPress={() => setDraftSiStatus(val)}>
                      <Text style={[styles.filterChipText, active && styles.filterChipTextActive]}>{lbl}</Text>
                    </TouchableOpacity>
                  );
                })}
              </View>
              <View style={{ flexDirection: 'row', gap: 8 }}>
                <Button
                  variant="secondary"
                  size="sm"
                  label="Reset"
                  onPress={() => {
                    setDraftSiStart(''); setDraftSiEnd(''); setDraftSiStatus('');
                    setSiStartDate(''); setSiEndDate(''); setSiStatusFilter('');
                    setSiFilterOpen(false);
                  }}
                  style={{ flex: 1 }}
                />
                <Button
                  variant="primary"
                  size="sm"
                  icon="check"
                  label="Apply Filter"
                  onPress={() => {
                    setSiStartDate(draftSiStart.trim());
                    setSiEndDate(draftSiEnd.trim());
                    setSiStatusFilter(draftSiStatus);
                    setSiFilterOpen(false);
                  }}
                  style={{ flex: 1 }}
                />
              </View>
            </View>
          </View>
        </Modal>
      ) : null}
      <PurchaseBillCreateModal
        visible={pbAddOpen}
        onClose={() => {
          setPbAddOpen(false);
          setPbPrefillSupplier('');
          setPbReturnAfter(null);
        }}
        apiCall={apiCall}
        vendors={vendorRows}
        coaRows={accounts}
        taxes={taxRows}
        activeBranch={activeBranch || 'MAIN'}
        prefillSupplier={pbPrefillSupplier}
        onCreated={() => {
          loadLedger(true);
          if (pbReturnAfter?.tile) {
            setSelectedTile(pbReturnAfter.tile);
            setSelected(pbReturnAfter.item || null);
            setCurrentView(pbReturnAfter.item ? 'detail' : 'list');
          }
          setPbReturnAfter(null);
        }}
      />
      <DebitNoteCreateModal
        visible={dnAddOpen}
        onClose={() => {
          setDnAddOpen(false);
          setDnPrefill(null);
          if (dnReturnAfter?.tile) {
            setSelectedTile(dnReturnAfter.tile);
            setSelected(dnReturnAfter.item || null);
            setCurrentView(dnReturnAfter.item ? 'detail' : 'list');
            setDnReturnAfter(null);
          }
        }}
        apiCall={apiCall}
        vendors={vendorRows}
        taxes={taxRows}
        activeBranch={activeBranch || 'MAIN'}
        prefill={dnPrefill}
        onCreated={() => {
          loadLedger(true);
          if (dnReturnAfter?.tile) {
            setSelectedTile(dnReturnAfter.tile);
            setSelected(dnReturnAfter.item || null);
            setCurrentView(dnReturnAfter.item ? 'detail' : 'list');
          }
          setDnReturnAfter(null);
        }}
      />
      {pbFilterOpen ? (
        <Modal visible animationType="none" transparent statusBarTranslucent hardwareAccelerated onRequestClose={() => setPbFilterOpen(false)}>
          <View style={styles.tbModalOverlay}>
            <View style={styles.tbModalCard}>
              <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10 }}>
                <Text style={{ fontSize: 15, fontWeight: '900', color: '#0f172a' }}>Filter Purchase Bills</Text>
                <Button variant="tint" size="sm" iconOnly icon="close" onPress={() => setPbFilterOpen(false)} accessibilityLabel="Close" />
              </View>
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginBottom: 10 }}>
                {[
                  ['All Time', () => { setDraftPbStart(''); setDraftPbEnd(''); }],
                  ['This Month', () => { const d = new Date(); setDraftPbStart(`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-01`); setDraftPbEnd(d.toISOString().slice(0, 10)); }],
                  ['Current FY', () => { const n = new Date(); const sy = n.getMonth() < 3 ? n.getFullYear() - 1 : n.getFullYear(); setDraftPbStart(`${sy}-04-01`); setDraftPbEnd(`${sy + 1}-03-31`); }],
                  ['Previous FY', () => { const n = new Date(); const sy = n.getMonth() < 3 ? n.getFullYear() - 1 : n.getFullYear(); setDraftPbStart(`${sy - 1}-04-01`); setDraftPbEnd(`${sy}-03-31`); }],
                ].map(([lbl, fn]) => (
                  <TouchableOpacity key={lbl} style={styles.filterChip} onPress={fn}>
                    <Text style={styles.filterChipText}>{lbl}</Text>
                  </TouchableOpacity>
                ))}
              </View>
              <View style={{ flexDirection: 'row', gap: 8, marginBottom: 10 }}>
                <TouchableOpacity style={[styles.tbDateInput, { justifyContent: 'space-between', flexDirection: 'row', alignItems: 'center' }]} onPress={() => setFilterDateTarget('pbStart')} activeOpacity={0.75}>
                  <Text style={{ fontSize: 12, color: draftPbStart ? '#0f172a' : '#94a3b8', fontWeight: '700' }}>{draftPbStart || 'Start YYYY-MM-DD'}</Text>
                  <Icon name="calendar" size={13} color="#ea580c" />
                </TouchableOpacity>
                <TouchableOpacity style={[styles.tbDateInput, { justifyContent: 'space-between', flexDirection: 'row', alignItems: 'center' }]} onPress={() => setFilterDateTarget('pbEnd')} activeOpacity={0.75}>
                  <Text style={{ fontSize: 12, color: draftPbEnd ? '#0f172a' : '#94a3b8', fontWeight: '700' }}>{draftPbEnd || 'End YYYY-MM-DD'}</Text>
                  <Icon name="calendar" size={13} color="#ea580c" />
                </TouchableOpacity>
              </View>
              <Text style={{ fontSize: 11, fontWeight: '700', color: '#475569', marginBottom: 4 }}>Bill Status</Text>
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginBottom: 12 }}>
                {[['', 'Active (Excl. Void)'], ['ALL', 'All Bills'], ['VOID', 'Voided Only']].map(([val, lbl]) => {
                  const active = draftPbStatus === val;
                  return (
                    <TouchableOpacity key={lbl} style={[styles.filterChip, active && styles.filterChipActive]} onPress={() => setDraftPbStatus(val)}>
                      <Text style={[styles.filterChipText, active && styles.filterChipTextActive]}>{lbl}</Text>
                    </TouchableOpacity>
                  );
                })}
              </View>
              <View style={{ flexDirection: 'row', gap: 8 }}>
                <Button
                  variant="secondary"
                  size="sm"
                  label="Reset"
                  onPress={() => {
                    setDraftPbStart(''); setDraftPbEnd(''); setDraftPbStatus('');
                    setPbStartDate(''); setPbEndDate(''); setPbStatusFilter('');
                    setPbFilterOpen(false);
                  }}
                  style={{ flex: 1 }}
                />
                <Button
                  variant="primary"
                  size="sm"
                  icon="check"
                  label="Apply"
                  onPress={() => {
                    setPbStartDate(draftPbStart);
                    setPbEndDate(draftPbEnd);
                    setPbStatusFilter(draftPbStatus);
                    setPbFilterOpen(false);
                  }}
                  style={{ flex: 1 }}
                />
              </View>
            </View>
          </View>
        </Modal>
      ) : null}
      {dnFilterOpen ? (
        <Modal visible animationType="none" transparent statusBarTranslucent hardwareAccelerated onRequestClose={() => setDnFilterOpen(false)}>
          <View style={styles.tbModalOverlay}>
            <View style={styles.tbModalCard}>
              <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10 }}>
                <Text style={{ fontSize: 15, fontWeight: '900', color: '#0f172a' }}>Filter Debit Notes</Text>
                <Button variant="tint" size="sm" iconOnly icon="close" onPress={() => setDnFilterOpen(false)} accessibilityLabel="Close" />
              </View>
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginBottom: 10 }}>
                {[
                  ['All Time', () => { setDraftDnStart(''); setDraftDnEnd(''); }],
                  ['This Month', () => { const d = new Date(); setDraftDnStart(`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-01`); setDraftDnEnd(d.toISOString().slice(0, 10)); }],
                  ['Current FY', () => { const n = new Date(); const sy = n.getMonth() < 3 ? n.getFullYear() - 1 : n.getFullYear(); setDraftDnStart(`${sy}-04-01`); setDraftDnEnd(`${sy + 1}-03-31`); }],
                  ['Previous FY', () => { const n = new Date(); const sy = n.getMonth() < 3 ? n.getFullYear() - 1 : n.getFullYear(); setDraftDnStart(`${sy - 1}-04-01`); setDraftDnEnd(`${sy}-03-31`); }],
                ].map(([lbl, fn]) => (
                  <TouchableOpacity key={lbl} style={styles.filterChip} onPress={fn}>
                    <Text style={styles.filterChipText}>{lbl}</Text>
                  </TouchableOpacity>
                ))}
              </View>
              <View style={{ flexDirection: 'row', gap: 8, marginBottom: 10 }}>
                <TouchableOpacity style={[styles.tbDateInput, { justifyContent: 'space-between', flexDirection: 'row', alignItems: 'center' }]} onPress={() => setFilterDateTarget('dnStart')} activeOpacity={0.75}>
                  <Text style={{ fontSize: 12, color: draftDnStart ? '#0f172a' : '#94a3b8', fontWeight: '700' }}>{draftDnStart || 'Start YYYY-MM-DD'}</Text>
                  <Icon name="calendar" size={13} color="#dc2626" />
                </TouchableOpacity>
                <TouchableOpacity style={[styles.tbDateInput, { justifyContent: 'space-between', flexDirection: 'row', alignItems: 'center' }]} onPress={() => setFilterDateTarget('dnEnd')} activeOpacity={0.75}>
                  <Text style={{ fontSize: 12, color: draftDnEnd ? '#0f172a' : '#94a3b8', fontWeight: '700' }}>{draftDnEnd || 'End YYYY-MM-DD'}</Text>
                  <Icon name="calendar" size={13} color="#dc2626" />
                </TouchableOpacity>
              </View>
              <Text style={{ fontSize: 11, fontWeight: '700', color: '#475569', marginBottom: 4 }}>Note Status</Text>
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginBottom: 12 }}>
                {[['', 'Active (Excl. Void)'], ['ALL', 'All Notes'], ['VOID', 'Voided Only']].map(([val, lbl]) => {
                  const active = draftDnStatus === val;
                  return (
                    <TouchableOpacity key={lbl} style={[styles.filterChip, active && styles.filterChipActive]} onPress={() => setDraftDnStatus(val)}>
                      <Text style={[styles.filterChipText, active && styles.filterChipTextActive]}>{lbl}</Text>
                    </TouchableOpacity>
                  );
                })}
              </View>
              <View style={{ flexDirection: 'row', gap: 8 }}>
                <Button
                  variant="secondary"
                  size="sm"
                  label="Reset"
                  onPress={() => {
                    setDraftDnStart(''); setDraftDnEnd(''); setDraftDnStatus('');
                    setDnStartDate(''); setDnEndDate(''); setDnStatusFilter('');
                    setDnFilterOpen(false);
                  }}
                  style={{ flex: 1 }}
                />
                <Button
                  variant="primary"
                  size="sm"
                  icon="check"
                  label="Apply"
                  onPress={() => {
                    setDnStartDate(draftDnStart);
                    setDnEndDate(draftDnEnd);
                    setDnStatusFilter(draftDnStatus);
                    setDnFilterOpen(false);
                  }}
                  style={{ flex: 1 }}
                />
              </View>
            </View>
          </View>
        </Modal>
      ) : null}
      {suppFilterOpen ? (
        <Modal visible animationType="none" transparent statusBarTranslucent hardwareAccelerated onRequestClose={() => setSuppFilterOpen(false)}>
          <View style={styles.tbModalOverlay}>
            <View style={styles.tbModalCard}>
              <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10 }}>
                <Text style={{ fontSize: 15, fontWeight: '900', color: '#0f172a' }}>Filter Supplier Statement</Text>
                <Button variant="tint" size="sm" iconOnly icon="close" onPress={() => setSuppFilterOpen(false)} accessibilityLabel="Close" />
              </View>
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginBottom: 10 }}>
                {[
                  ['All Time', () => { setDraftSuppStart(''); setDraftSuppEnd(''); }],
                  ['This Month', () => { const d = new Date(); setDraftSuppStart(`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-01`); setDraftSuppEnd(d.toISOString().slice(0, 10)); }],
                  ['Current FY', () => { const n = new Date(); const sy = n.getMonth() < 3 ? n.getFullYear() - 1 : n.getFullYear(); setDraftSuppStart(`${sy}-04-01`); setDraftSuppEnd(`${sy + 1}-03-31`); }],
                  ['Previous FY', () => { const n = new Date(); const sy = n.getMonth() < 3 ? n.getFullYear() - 1 : n.getFullYear(); setDraftSuppStart(`${sy - 1}-04-01`); setDraftSuppEnd(`${sy}-03-31`); }],
                ].map(([lbl, fn]) => (
                  <TouchableOpacity key={lbl} style={styles.filterChip} onPress={fn}>
                    <Text style={styles.filterChipText}>{lbl}</Text>
                  </TouchableOpacity>
                ))}
              </View>
              <View style={{ flexDirection: 'row', gap: 8, marginBottom: 10 }}>
                <TouchableOpacity style={[styles.tbDateInput, { justifyContent: 'space-between', flexDirection: 'row', alignItems: 'center' }]} onPress={() => setFilterDateTarget('suppStart')} activeOpacity={0.75}>
                  <Text style={{ fontSize: 12, color: draftSuppStart ? '#0f172a' : '#94a3b8', fontWeight: '700' }}>{draftSuppStart || 'Start YYYY-MM-DD'}</Text>
                  <Icon name="calendar" size={13} color="#ea580c" />
                </TouchableOpacity>
                <TouchableOpacity style={[styles.tbDateInput, { justifyContent: 'space-between', flexDirection: 'row', alignItems: 'center' }]} onPress={() => setFilterDateTarget('suppEnd')} activeOpacity={0.75}>
                  <Text style={{ fontSize: 12, color: draftSuppEnd ? '#0f172a' : '#94a3b8', fontWeight: '700' }}>{draftSuppEnd || 'End YYYY-MM-DD'}</Text>
                  <Icon name="calendar" size={13} color="#ea580c" />
                </TouchableOpacity>
              </View>
              <View style={{ backgroundColor: '#f8fafc', borderRadius: 10, borderWidth: 1, borderColor: '#e2e8f0', padding: 10, marginBottom: 12, gap: 6 }}>
                <Text style={{ fontSize: 11, fontWeight: '800', color: '#334155' }}>Send Filtered Statement PDF (on Apply):</Text>
                <View style={{ flexDirection: 'row', gap: 8 }}>
                  <TouchableOpacity
                    style={[styles.filterChip, { flex: 1, alignItems: 'center' }, draftSuppSendWa && { borderColor: '#16a34a', backgroundColor: '#f0fdf4' }]}
                    onPress={() => setDraftSuppSendWa((v) => !v)}
                    disabled={!(selected?.code || selected?.vendor_code)}
                  >
                    <Text style={[styles.filterChipText, draftSuppSendWa && { color: '#15803d', fontWeight: '800' }]}>
                      {draftSuppSendWa ? '✓ ' : ''}WhatsApp
                    </Text>
                  </TouchableOpacity>
                  <TouchableOpacity
                    style={[styles.filterChip, { flex: 1, alignItems: 'center' }, draftSuppSendEmail && { borderColor: '#2563eb', backgroundColor: '#eff6ff' }]}
                    onPress={() => setDraftSuppSendEmail((v) => !v)}
                    disabled={!(selected?.code || selected?.vendor_code)}
                  >
                    <Text style={[styles.filterChipText, draftSuppSendEmail && { color: '#1d4ed8', fontWeight: '800' }]}>
                      {draftSuppSendEmail ? '✓ ' : ''}Email
                    </Text>
                  </TouchableOpacity>
                </View>
                <Text style={{ fontSize: 10.5, color: '#64748b' }}>
                  {(selected?.code || selected?.vendor_code)
                    ? `Will send ${selected.code || selected.vendor_code} statement PDF for selected period.`
                    : 'Select a supplier first to send statement PDF.'}
                </Text>
              </View>
              <View style={{ flexDirection: 'row', gap: 8 }}>
                <Button
                  variant="secondary"
                  size="sm"
                  label="Reset"
                  onPress={() => {
                    setDraftSuppStart(''); setDraftSuppEnd('');
                    setDraftSuppSendWa(false); setDraftSuppSendEmail(false);
                    setSuppStartDate(''); setSuppEndDate('');
                    setSuppFilterOpen(false);
                  }}
                  style={{ flex: 1 }}
                />
                <Button
                  variant="primary"
                  size="sm"
                  icon="check"
                  label="Apply"
                  onPress={async () => {
                    setSuppStartDate(draftSuppStart);
                    setSuppEndDate(draftSuppEnd);
                    setSuppFilterOpen(false);
                    const sCode = selected?.code || selected?.vendor_code;
                    if ((draftSuppSendWa || draftSuppSendEmail) && sCode) {
                      try {
                        await apiCall(`/api/ledger/suppliers/${encodeURIComponent(sCode)}/statement/send`, 'POST', {
                          start_date: draftSuppStart || null,
                          end_date: draftSuppEnd || null,
                          branch_code: activeBranch || null,
                          send_wa: !!draftSuppSendWa,
                          send_email: !!draftSuppSendEmail,
                        });
                        Alert.alert('Sent', `Supplier statement dispatched for ${sCode}.`);
                      } catch (err) {
                        Alert.alert('Error', err?.message || 'Failed to send supplier statement');
                      }
                    }
                  }}
                  style={{ flex: 1 }}
                />
              </View>
            </View>
          </View>
        </Modal>
      ) : null}
      <ReceiptCreateModal
        visible={recAddOpen}
        onClose={() => { setRecAddOpen(false); setRecPrefillClient(''); }}
        apiCall={apiCall}
        customers={customerRows}
        bankAccounts={bankAccountRows}
        invoices={invoiceRows}
        activeBranch={activeBranch || 'MAIN'}
        prefillClient={recPrefillClient}
        onCreated={() => loadLedger(true)}
      />
      <PaymentCreateModal
        visible={payAddOpen}
        onClose={() => {
          setPayAddOpen(false);
          setPayPrefillSupplier('');
          setPayReturnAfter(null);
        }}
        apiCall={apiCall}
        vendors={vendorRows}
        bankAccounts={bankAccountRows}
        bills={purchaseBillRows}
        activeBranch={activeBranch || 'MAIN'}
        prefillSupplier={payPrefillSupplier}
        onCreated={() => {
          loadLedger(true);
          if (payReturnAfter?.tile) {
            setSelectedTile(payReturnAfter.tile);
            setSelected(payReturnAfter.item || null);
            setCurrentView(payReturnAfter.item ? 'detail' : 'list');
          }
          setPayReturnAfter(null);
        }}
      />
      <ChequeCreateModal
        visible={chqAddOpen}
        onClose={() => setChqAddOpen(false)}
        apiCall={apiCall}
        customers={customerRows}
        vendors={vendorRows}
        bankAccounts={bankAccountRows}
        activeBranch={activeBranch || 'MAIN'}
        onCreated={() => loadLedger(true)}
      />
      <BankAccountModal
        visible={bankModalState.open}
        mode={bankModalState.mode}
        initial={bankModalState.initial}
        onClose={() => setBankModalState({ open: false, mode: 'add', initial: null })}
        apiCall={apiCall}
        activeBranch={activeBranch || 'ALL'}
        onSaved={() => loadLedger(true)}
      />
      <BankContraModal
        visible={contraModalState.open}
        initialAccount={contraModalState.initialAccount}
        bankAccounts={bankAccountRows}
        onClose={() => setContraModalState({ open: false, initialAccount: null })}
        apiCall={apiCall}
        activeBranch={activeBranch || 'MAIN'}
        onSaved={() => loadLedger(true)}
      />
      <ExpenseClaimCreateModal
        visible={expModalState.open}
        mode={expModalState.mode}
        prefillStaff={expModalState.prefillStaff}
        onClose={() => setExpModalState({ open: false, mode: 'expense', prefillStaff: '' })}
        apiCall={apiCall}
        staffList={employees}
        coaRows={accounts}
        activeBranch={activeBranch || 'MAIN'}
        onCreated={() => loadLedger(true)}
      />
      <JournalCreateModal
        visible={jrnModalState.open}
        mode={jrnModalState.mode}
        onClose={() => setJrnModalState({ open: false, mode: 'journal' })}
        apiCall={apiCall}
        coaRows={accounts}
        activeBranch={activeBranch || 'MAIN'}
        onCreated={() => loadLedger(true)}
      />
      {recFilterOpen ? (
        <Modal visible animationType="none" transparent statusBarTranslucent hardwareAccelerated onRequestClose={() => setRecFilterOpen(false)}>
          <View style={styles.tbModalOverlay}>
            <View style={styles.tbModalCard}>
              <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10 }}>
                <Text style={{ fontSize: 15, fontWeight: '900', color: '#0f172a' }}>Filter Receipts</Text>
                <Button variant="tint" size="sm" iconOnly icon="close" onPress={() => setRecFilterOpen(false)} accessibilityLabel="Close" />
              </View>
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginBottom: 10 }}>
                {[
                  ['All Records', () => { setDraftRecStart(''); setDraftRecEnd(''); }],
                  ['This Month', () => { const d = new Date(); setDraftRecStart(`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-01`); setDraftRecEnd(d.toISOString().slice(0, 10)); }],
                  ['Current FY', () => { const n = new Date(); const sy = n.getMonth() < 3 ? n.getFullYear() - 1 : n.getFullYear(); setDraftRecStart(`${sy}-04-01`); setDraftRecEnd(`${sy + 1}-03-31`); }],
                  ['Previous FY', () => { const n = new Date(); const sy = n.getMonth() < 3 ? n.getFullYear() - 1 : n.getFullYear(); setDraftRecStart(`${sy - 1}-04-01`); setDraftRecEnd(`${sy}-03-31`); }],
                ].map(([lbl, fn]) => (
                  <TouchableOpacity key={lbl} style={styles.filterChip} onPress={fn}>
                    <Text style={styles.filterChipText}>{lbl}</Text>
                  </TouchableOpacity>
                ))}
              </View>
              <View style={{ flexDirection: 'row', gap: 8, marginBottom: 10 }}>
                <TouchableOpacity style={[styles.tbDateInput, { justifyContent: 'space-between', flexDirection: 'row', alignItems: 'center' }]} onPress={() => setFilterDateTarget('recStart')} activeOpacity={0.75}>
                  <Text style={{ fontSize: 12, color: draftRecStart ? '#0f172a' : '#94a3b8', fontWeight: '700' }}>{draftRecStart || 'Start YYYY-MM-DD'}</Text>
                  <Icon name="calendar" size={13} color="#059669" />
                </TouchableOpacity>
                <TouchableOpacity style={[styles.tbDateInput, { justifyContent: 'space-between', flexDirection: 'row', alignItems: 'center' }]} onPress={() => setFilterDateTarget('recEnd')} activeOpacity={0.75}>
                  <Text style={{ fontSize: 12, color: draftRecEnd ? '#0f172a' : '#94a3b8', fontWeight: '700' }}>{draftRecEnd || 'End YYYY-MM-DD'}</Text>
                  <Icon name="calendar" size={13} color="#059669" />
                </TouchableOpacity>
              </View>
              <Text style={{ fontSize: 11, fontWeight: '700', color: '#475569', marginBottom: 4 }}>Status</Text>
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginBottom: 12 }}>
                {[['', 'All'], ['POSTED', 'Posted'], ['VOID', 'Voided']].map(([val, lbl]) => {
                  const active = draftRecStatus === val;
                  return (
                    <TouchableOpacity key={lbl} style={[styles.filterChip, active && styles.filterChipActive]} onPress={() => setDraftRecStatus(val)}>
                      <Text style={[styles.filterChipText, active && styles.filterChipTextActive]}>{lbl}</Text>
                    </TouchableOpacity>
                  );
                })}
              </View>
              <View style={{ flexDirection: 'row', gap: 8 }}>
                <Button variant="secondary" size="sm" label="Reset" onPress={() => { setDraftRecStart(''); setDraftRecEnd(''); setDraftRecStatus(''); setRecStartDate(''); setRecEndDate(''); setRecStatusFilter(''); setRecFilterOpen(false); }} style={{ flex: 1 }} />
                <Button variant="primary" size="sm" icon="check" label="Apply" onPress={() => { setRecStartDate(draftRecStart); setRecEndDate(draftRecEnd); setRecStatusFilter(draftRecStatus); setRecFilterOpen(false); }} style={{ flex: 1 }} />
              </View>
            </View>
          </View>
        </Modal>
      ) : null}
      {payFilterOpen ? (
        <Modal visible animationType="none" transparent statusBarTranslucent hardwareAccelerated onRequestClose={() => setPayFilterOpen(false)}>
          <View style={styles.tbModalOverlay}>
            <View style={styles.tbModalCard}>
              <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10 }}>
                <Text style={{ fontSize: 15, fontWeight: '900', color: '#0f172a' }}>Filter Payments</Text>
                <Button variant="tint" size="sm" iconOnly icon="close" onPress={() => setPayFilterOpen(false)} accessibilityLabel="Close" />
              </View>
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginBottom: 10 }}>
                {[
                  ['All Records', () => { setDraftPayStart(''); setDraftPayEnd(''); }],
                  ['This Month', () => { const d = new Date(); setDraftPayStart(`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-01`); setDraftPayEnd(d.toISOString().slice(0, 10)); }],
                  ['Current FY', () => { const n = new Date(); const sy = n.getMonth() < 3 ? n.getFullYear() - 1 : n.getFullYear(); setDraftPayStart(`${sy}-04-01`); setDraftPayEnd(`${sy + 1}-03-31`); }],
                  ['Previous FY', () => { const n = new Date(); const sy = n.getMonth() < 3 ? n.getFullYear() - 1 : n.getFullYear(); setDraftPayStart(`${sy - 1}-04-01`); setDraftPayEnd(`${sy}-03-31`); }],
                ].map(([lbl, fn]) => (
                  <TouchableOpacity key={lbl} style={styles.filterChip} onPress={fn}>
                    <Text style={styles.filterChipText}>{lbl}</Text>
                  </TouchableOpacity>
                ))}
              </View>
              <View style={{ flexDirection: 'row', gap: 8, marginBottom: 10 }}>
                <TouchableOpacity style={[styles.tbDateInput, { justifyContent: 'space-between', flexDirection: 'row', alignItems: 'center' }]} onPress={() => setFilterDateTarget('payStart')} activeOpacity={0.75}>
                  <Text style={{ fontSize: 12, color: draftPayStart ? '#0f172a' : '#94a3b8', fontWeight: '700' }}>{draftPayStart || 'Start YYYY-MM-DD'}</Text>
                  <Icon name="calendar" size={13} color="#d97706" />
                </TouchableOpacity>
                <TouchableOpacity style={[styles.tbDateInput, { justifyContent: 'space-between', flexDirection: 'row', alignItems: 'center' }]} onPress={() => setFilterDateTarget('payEnd')} activeOpacity={0.75}>
                  <Text style={{ fontSize: 12, color: draftPayEnd ? '#0f172a' : '#94a3b8', fontWeight: '700' }}>{draftPayEnd || 'End YYYY-MM-DD'}</Text>
                  <Icon name="calendar" size={13} color="#d97706" />
                </TouchableOpacity>
              </View>
              <Text style={{ fontSize: 11, fontWeight: '700', color: '#475569', marginBottom: 4 }}>Status</Text>
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginBottom: 12 }}>
                {[['', 'All'], ['POSTED', 'Disbursed'], ['VOID', 'Voided']].map(([val, lbl]) => {
                  const active = draftPayStatus === val;
                  return (
                    <TouchableOpacity key={lbl} style={[styles.filterChip, active && styles.filterChipActive]} onPress={() => setDraftPayStatus(val)}>
                      <Text style={[styles.filterChipText, active && styles.filterChipTextActive]}>{lbl}</Text>
                    </TouchableOpacity>
                  );
                })}
              </View>
              <View style={{ flexDirection: 'row', gap: 8 }}>
                <Button variant="secondary" size="sm" label="Reset" onPress={() => { setDraftPayStart(''); setDraftPayEnd(''); setDraftPayStatus(''); setPayStartDate(''); setPayEndDate(''); setPayStatusFilter(''); setPayFilterOpen(false); }} style={{ flex: 1 }} />
                <Button variant="primary" size="sm" icon="check" label="Apply" onPress={() => { setPayStartDate(draftPayStart); setPayEndDate(draftPayEnd); setPayStatusFilter(draftPayStatus); setPayFilterOpen(false); }} style={{ flex: 1 }} />
              </View>
            </View>
          </View>
        </Modal>
      ) : null}
      {chqFilterOpen ? (
        <Modal visible animationType="none" transparent statusBarTranslucent hardwareAccelerated onRequestClose={() => setChqFilterOpen(false)}>
          <View style={styles.tbModalOverlay}>
            <View style={styles.tbModalCard}>
              <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10 }}>
                <Text style={{ fontSize: 15, fontWeight: '900', color: '#0f172a' }}>Filter Cheques & PDC</Text>
                <Button variant="tint" size="sm" iconOnly icon="close" onPress={() => setChqFilterOpen(false)} accessibilityLabel="Close" />
              </View>
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginBottom: 10 }}>
                {[
                  ['All Records', () => { setDraftChqStart(''); setDraftChqEnd(''); }],
                  ['This Month', () => { const d = new Date(); setDraftChqStart(`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-01`); setDraftChqEnd(d.toISOString().slice(0, 10)); }],
                  ['Current FY', () => { const n = new Date(); const sy = n.getMonth() < 3 ? n.getFullYear() - 1 : n.getFullYear(); setDraftChqStart(`${sy}-04-01`); setDraftChqEnd(`${sy + 1}-03-31`); }],
                  ['Previous FY', () => { const n = new Date(); const sy = n.getMonth() < 3 ? n.getFullYear() - 1 : n.getFullYear(); setDraftChqStart(`${sy - 1}-04-01`); setDraftChqEnd(`${sy}-03-31`); }],
                ].map(([lbl, fn]) => (
                  <TouchableOpacity key={lbl} style={styles.filterChip} onPress={fn}>
                    <Text style={styles.filterChipText}>{lbl}</Text>
                  </TouchableOpacity>
                ))}
              </View>
              <View style={{ flexDirection: 'row', gap: 8, marginBottom: 10 }}>
                <TouchableOpacity style={[styles.tbDateInput, { justifyContent: 'space-between', flexDirection: 'row', alignItems: 'center' }]} onPress={() => setFilterDateTarget('chqStart')} activeOpacity={0.75}>
                  <Text style={{ fontSize: 12, color: draftChqStart ? '#0f172a' : '#94a3b8', fontWeight: '700' }}>{draftChqStart || 'Start YYYY-MM-DD'}</Text>
                  <Icon name="calendar" size={13} color="#4f46e5" />
                </TouchableOpacity>
                <TouchableOpacity style={[styles.tbDateInput, { justifyContent: 'space-between', flexDirection: 'row', alignItems: 'center' }]} onPress={() => setFilterDateTarget('chqEnd')} activeOpacity={0.75}>
                  <Text style={{ fontSize: 12, color: draftChqEnd ? '#0f172a' : '#94a3b8', fontWeight: '700' }}>{draftChqEnd || 'End YYYY-MM-DD'}</Text>
                  <Icon name="calendar" size={13} color="#4f46e5" />
                </TouchableOpacity>
              </View>
              <Text style={{ fontSize: 11, fontWeight: '700', color: '#475569', marginBottom: 4 }}>Cheque Status</Text>
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginBottom: 12 }}>
                {[['', 'All'], ['RECEIVED', 'Received'], ['ISSUED', 'Issued'], ['DEPOSITED', 'Deposited'], ['CLEARED', 'Cleared'], ['BOUNCED', 'Bounced'], ['CANCELLED', 'Cancelled']].map(([val, lbl]) => {
                  const active = draftChqStatus === val;
                  return (
                    <TouchableOpacity key={lbl} style={[styles.filterChip, active && styles.filterChipActive]} onPress={() => setDraftChqStatus(val)}>
                      <Text style={[styles.filterChipText, active && styles.filterChipTextActive]}>{lbl}</Text>
                    </TouchableOpacity>
                  );
                })}
              </View>
              <View style={{ flexDirection: 'row', gap: 8 }}>
                <Button variant="secondary" size="sm" label="Reset" onPress={() => { setDraftChqStart(''); setDraftChqEnd(''); setDraftChqStatus(''); setChqStartDate(''); setChqEndDate(''); setChqStatusFilter(''); setChqFilterOpen(false); }} style={{ flex: 1 }} />
                <Button variant="primary" size="sm" icon="check" label="Apply" onPress={() => { setChqStartDate(draftChqStart); setChqEndDate(draftChqEnd); setChqStatusFilter(draftChqStatus); setChqFilterOpen(false); }} style={{ flex: 1 }} />
              </View>
            </View>
          </View>
        </Modal>
      ) : null}
      <DatePickerModal
        visible={!!filterDateTarget}
        value={
          filterDateTarget === 'tbStart' ? tbStartDate
            : filterDateTarget === 'tbEnd' ? tbEndDate
            : filterDateTarget === 'billingStart' ? draftBillingStart
            : filterDateTarget === 'billingEnd' ? draftBillingEnd
            : filterDateTarget === 'siStart' ? draftSiStart
            : filterDateTarget === 'siEnd' ? draftSiEnd
            : filterDateTarget === 'cnStart' ? draftCnStart
            : filterDateTarget === 'cnEnd' ? draftCnEnd
            : filterDateTarget === 'custStart' ? draftCustStart
            : filterDateTarget === 'custEnd' ? draftCustEnd
            : filterDateTarget === 'pbStart' ? draftPbStart
            : filterDateTarget === 'pbEnd' ? draftPbEnd
            : filterDateTarget === 'dnStart' ? draftDnStart
            : filterDateTarget === 'dnEnd' ? draftDnEnd
            : filterDateTarget === 'suppStart' ? draftSuppStart
            : filterDateTarget === 'suppEnd' ? draftSuppEnd
            : filterDateTarget === 'recStart' ? draftRecStart
            : filterDateTarget === 'recEnd' ? draftRecEnd
            : filterDateTarget === 'payStart' ? draftPayStart
            : filterDateTarget === 'payEnd' ? draftPayEnd
            : filterDateTarget === 'chqStart' ? draftChqStart
            : draftChqEnd
        }
        onChange={(ymd) => {
          if (filterDateTarget === 'tbStart') setTbStartDate(ymd);
          else if (filterDateTarget === 'tbEnd') setTbEndDate(ymd);
          else if (filterDateTarget === 'billingStart') setDraftBillingStart(ymd);
          else if (filterDateTarget === 'billingEnd') setDraftBillingEnd(ymd);
          else if (filterDateTarget === 'siStart') setDraftSiStart(ymd);
          else if (filterDateTarget === 'siEnd') setDraftSiEnd(ymd);
          else if (filterDateTarget === 'cnStart') setDraftCnStart(ymd);
          else if (filterDateTarget === 'cnEnd') setDraftCnEnd(ymd);
          else if (filterDateTarget === 'custStart') setDraftCustStart(ymd);
          else if (filterDateTarget === 'custEnd') setDraftCustEnd(ymd);
          else if (filterDateTarget === 'pbStart') setDraftPbStart(ymd);
          else if (filterDateTarget === 'pbEnd') setDraftPbEnd(ymd);
          else if (filterDateTarget === 'dnStart') setDraftDnStart(ymd);
          else if (filterDateTarget === 'dnEnd') setDraftDnEnd(ymd);
          else if (filterDateTarget === 'suppStart') setDraftSuppStart(ymd);
          else if (filterDateTarget === 'suppEnd') setDraftSuppEnd(ymd);
          else if (filterDateTarget === 'recStart') setDraftRecStart(ymd);
          else if (filterDateTarget === 'recEnd') setDraftRecEnd(ymd);
          else if (filterDateTarget === 'payStart') setDraftPayStart(ymd);
          else if (filterDateTarget === 'payEnd') setDraftPayEnd(ymd);
          else if (filterDateTarget === 'chqStart') setDraftChqStart(ymd);
          else if (filterDateTarget === 'chqEnd') setDraftChqEnd(ymd);
          setFilterDateTarget(null);
        }}
        onClose={() => setFilterDateTarget(null)}
        colors={activeTileObj.grad}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: '#f8fafc' },
  container: { flex: 1, paddingHorizontal: 14, paddingTop: 4 },

  branchRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, paddingHorizontal: 14, marginBottom: 8 },
  branchPill: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 12, paddingVertical: 5, borderRadius: 999, borderWidth: 1 },
  branchDot: { width: 6, height: 6, borderRadius: 3 },
  branchPillText: { fontSize: 11, fontWeight: '800' },
  changeBtn: { paddingHorizontal: 10, paddingVertical: 5, borderRadius: 8, backgroundColor: '#fff', borderWidth: 1, borderColor: '#e2e8f0' },
  changeBtnText: { fontSize: 11, fontWeight: '800', color: '#4f46e5' },
  branchHint: { color: '#64748b', fontSize: 11, marginBottom: 10 },

  message: { marginHorizontal: 14, marginBottom: 8, padding: 8, backgroundColor: '#fff7ed', borderRadius: 8, borderLeftWidth: 3, borderLeftColor: '#f59e0b' },
  messageText: { color: '#9a3412', fontSize: 11 },
  messageError: { backgroundColor: '#fef2f2', borderLeftColor: '#ef4444' },
  messageTextError: { color: '#b91c1c' },

  tileGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10, paddingBottom: 4 },
  gridTile: { width: '48%', borderRadius: 16, borderWidth: 1.5, borderColor: '#e2e8f0', padding: 14, alignItems: 'center', justifyContent: 'center', gap: 6 },
  gridTileCount: { fontSize: 18, fontWeight: '900', letterSpacing: -0.5 },
  gridTileLabel: { fontSize: 10, fontWeight: '800', textTransform: 'uppercase', marginTop: 2, color: '#475569', textAlign: 'center', letterSpacing: 0.5 },

  split: { flex: 1, flexDirection: 'row', gap: 10, paddingHorizontal: 14, paddingBottom: 12 },
  splitCompact: { flexDirection: 'column' },
  listPane: { width: '38%', minWidth: 270, flex: 1 },
  listPaneCompact: { width: '100%', minWidth: 0, flex: 1 },
  listTrayFill: { flex: 1, marginBottom: 0 },
  listScroll: { flex: 1 },
  detailPane: { flex: 1, backgroundColor: '#fff', borderRadius: 14, borderWidth: 1, borderColor: '#e2e8f0', marginBottom: 12 },
  detailPaneCompact: { width: '100%', flex: 1 },
  searchGap: { marginBottom: 10 },
  noBranchText: { color: '#64748b', fontSize: 12, textAlign: 'center', paddingVertical: 24 },

  empty: { alignItems: 'center', justifyContent: 'center', padding: 30, gap: 6 },
  emptyTitle: { fontSize: 15, fontWeight: '800', color: '#1e293b' },
  emptyText: { color: '#94a3b8', textAlign: 'center', fontSize: 12, lineHeight: 18 },
  overviewFilterBar: { flexDirection: 'row', alignItems: 'center', marginBottom: 8 },
  filterChip: { paddingHorizontal: 10, paddingVertical: 5, borderRadius: 999, backgroundColor: '#f1f5f9', borderWidth: 1, borderColor: '#cbd5e1' },
  filterChipActive: { backgroundColor: '#4f46e5', borderColor: '#4f46e5' },
  filterChipText: { fontSize: 10, fontWeight: '800', color: '#475569' },
  filterChipTextActive: { color: '#ffffff' },
  headerActionBtn: {
    width: 38,
    height: 38,
    borderRadius: 12,
    backgroundColor: '#fff',
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: '#e2e8f0',
    shadowColor: '#0f172a',
    shadowOpacity: 0.04,
    shadowRadius: 4,
    shadowOffset: { width: 0, height: 1 },
    elevation: 1,
  },
  tbModalOverlay: { flex: 1, backgroundColor: 'rgba(15,23,42,0.5)', justifyContent: 'center', padding: 18 },
  tbModalCard: { backgroundColor: '#fff', borderRadius: 16, padding: 16 },
  tbDateInput: { flex: 1, height: 38, borderWidth: 1, borderColor: '#cbd5e1', borderRadius: 10, paddingHorizontal: 10, fontSize: 12, backgroundColor: '#f8fafc', color: '#0f172a' },
});

export default React.memo(VaultScreen);
