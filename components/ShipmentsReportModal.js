// components/ShipmentsReportModal.js — Tile-specific shipment reports.
// Web parity for GENIE_WEB jawaS/shipments-reports.js:
//   tile → period + branch/client/carrier + tile scope → summary + rows,
//   export as PDF / Excel / CSV / JSON, print, and send the report by
//   WhatsApp / Email (backend /api/shipments/report/export|send).

import React, { useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator, KeyboardAvoidingView, Modal, Platform, ScrollView, Share, StyleSheet,
  Text, TextInput, TouchableOpacity, View,
} from 'react-native';
import * as Print from 'expo-print';
import { File as FSFile, Paths } from 'expo-file-system';
import * as Sharing from 'expo-sharing';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import DatePickerModal from './DatePickerModal';
import Dropdown from './Dropdown';
import Button from './Button';
import GradientText from './GradientText';
import Icon, { GradientGlyph } from './icons';
import { useToast } from './Toast';
import LoadingOverlay from './LoadingOverlay';
import { API_BASE } from '../core/config';
import { fmtDate, parseDate } from '../utils/formatIST';
import * as docgen from '../utils/docgen.js';

const BRAND = ['#6366f1', '#8b5cf6'];

const REPORT_TILES = [
  { id: 'all',           label: 'Total Shipments' },
  { id: 'assign-carrier',label: 'Assign Carrier' },
  { id: 'overduetat',    label: 'Overdue TAT' },
  { id: 'exceptions',    label: 'Exceptions' },
  { id: 'pending-pod',   label: 'Pending PODs' },
  { id: 'ofd',           label: 'Out for Delivery' },
  { id: 'delivered',     label: 'Delivered' },
  { id: 'tat',           label: 'TAT Due' },
  { id: 'topay',         label: 'To Pay' },
  { id: 'cod',           label: 'COD' },
  { id: 'heavy',         label: 'Heavy (>25 kg)' },
  { id: 'highvalue',     label: 'High Value (>1L)' },
  { id: 'new-bookings',  label: 'New Bookings' },
  { id: 'fov',           label: 'FOV' },
];

const PERIODS = [
  { value: '30d', label: 'Last 30 days (default)' },
  { value: '7d', label: 'Last 7 days' },
  { value: 'thisMonth', label: 'This month' },
  { value: 'lastMonth', label: 'Last month' },
  { value: 'all', label: 'All time' },
  { value: 'custom', label: 'Custom range' },
];

const SCOPES = {
  'assign-carrier': [
    { value: 'unassigned', label: 'Unassigned (no AWB / carrier)' },
    { value: 'assigned', label: 'Assigned' },
    { value: 'all', label: 'All' },
  ],
  'pending-pod': [
    { value: 'pending_pod', label: 'Delivered — pending POD' },
    { value: 'uploaded_pod', label: 'Delivered — POD uploaded' },
  ],
  overduetat: [
    { value: 'both_breached', label: 'Overdue pending + late delivered' },
    { value: 'overdue_pending', label: 'Overdue pending only' },
    { value: 'late_delivered', label: 'Late delivered only' },
  ],
  delivered: [
    { value: 'all', label: 'All delivered' },
    { value: 'pending_pod', label: 'Delivered — pending POD' },
    { value: 'pod_uploaded', label: 'Delivered — POD uploaded' },
  ],
  topay: [
    { value: 'undelivered', label: 'Undelivered only (active)' },
    { value: 'delivered', label: 'Delivered only' },
    { value: 'all', label: 'All' },
  ],
  cod: [
    { value: 'undelivered', label: 'Undelivered only (active)' },
    { value: 'delivered', label: 'Delivered only' },
    { value: 'all', label: 'All' },
  ],
  heavy: [
    { value: 'undelivered', label: 'Undelivered only (active)' },
    { value: 'delivered', label: 'Delivered only' },
    { value: 'all', label: 'All' },
  ],
  highvalue: [
    { value: 'undelivered', label: 'Undelivered only (active)' },
    { value: 'delivered', label: 'Delivered only' },
    { value: 'all', label: 'All' },
  ],
  fov: [
    { value: 'undelivered', label: 'Undelivered only (active)' },
    { value: 'delivered', label: 'Delivered only' },
    { value: 'all', label: 'All' },
  ],
  'new-bookings': [
    { value: '24h', label: 'Last 24 hours' },
    { value: '48h', label: 'Last 48 hours' },
    { value: '7d', label: 'Last 7 days' },
  ],
  tat: [
    { value: '3d', label: 'Next 3 days' },
    { value: 'today', label: 'Due today only' },
    { value: 'tomorrow', label: 'Due tomorrow only' },
  ],
};

const normalizeState = (value) => String(value ?? '').trim().toLowerCase().replace(/[\s_-]+/g, '');
const isDelivered = (state) => state === 'delivered' || state === 'likelydelivered';
const orderMs = (o) => {
  const t = parseFloat(o?.ORDER_DATE);
  if (!t) return 0;
  return t > 1e10 ? t : t * 1000;
};
const dayStart = (d) => { const x = new Date(d); x.setHours(0, 0, 0, 0); return x; };

function periodRange(period, start, end) {
  const today = new Date();
  if (period === 'all') return { startMs: 0, endMs: 0 };
  if (period === 'custom') {
    return {
      startMs: start ? new Date(`${start}T00:00:00`).getTime() : 0,
      endMs: end ? new Date(`${end}T23:59:59.999`).getTime() : 0,
    };
  }
  if (period === '7d') return { startMs: Date.now() - 7 * 86400000, endMs: 0 };
  if (period === '30d') return { startMs: Date.now() - 30 * 86400000, endMs: 0 };
  if (period === 'thisMonth') {
    return { startMs: new Date(today.getFullYear(), today.getMonth(), 1).getTime(), endMs: 0 };
  }
  // lastMonth
  return {
    startMs: new Date(today.getFullYear(), today.getMonth() - 1, 1).getTime(),
    endMs: new Date(today.getFullYear(), today.getMonth(), 0, 23, 59, 59, 999).getTime(),
  };
}

function tatMetrics(o, state) {
  const tat = parseInt(o?.TAT, 10);
  if (!tat || !o?.ORDER_DATE) return { dueMs: 0, delayDays: 0, lateDelivered: false };
  const dueMs = orderMs(o) + tat * 86400000;
  const endMs = isDelivered(state) ? (parseDate(o?.DELIVERY_DATE || o?.TRANSIT_DATE || o?.ORDER_DATE)?.getTime() || Date.now()) : Date.now();
  const delayDays = Math.max(0, Math.floor((endMs - dueMs) / 86400000));
  return { dueMs, delayDays, lateDelivered: isDelivered(state) && delayDays > 0 };
}

const EXPORT_FORMATS = [
  { value: 'pdf', label: 'PDF', mime: 'application/pdf' },
  { value: 'xls', label: 'Excel', mime: 'application/vnd.ms-excel' },
  { value: 'csv', label: 'CSV', mime: 'text/csv' },
  { value: 'json', label: 'JSON', mime: 'application/json' },
];

const reportToken = () => {
  try {
    return (typeof getSessionId === 'function' && getSessionId()) || '';
  } catch (_) {
    return '';
  }
};

const safeFilename = (name) => String(name || 'Shipments_Report').replace(/[^a-zA-Z0-9._-]+/g, '_');

function buildCsv(rows, columns) {
  const esc = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`;
  const header = columns.map(c => c.label);
  const lines = rows.map((o) => columns.map(c => c.val(o)).map(esc).join(','));
  return [header.map(esc).join(','), ...lines].join('\n');
}

export default function ShipmentsReportModal({
  visible,
  onClose,
  initialTile = 'all',
  orders = [],
  b2b2cMap = {},
  uploadsMap = {},
  shipmentsMap = {},
  branchesMap = {},
  carriersMap = {},
  modesMap = {},
  canSeeCost = false,
  token = '',
  apiBase = '',
}) {
  const insets = useSafeAreaInsets();
  const [tile, setTile] = useState(initialTile);
  const [period, setPeriod] = useState('30d');
  const [start, setStart] = useState('');
  const [calTarget, setCalTarget] = useState(null);
  const [end, setEnd] = useState('');
  const [branch, setBranch] = useState('');
  const [client, setClient] = useState('');
  const [carrier, setCarrier] = useState('');
  const [mode, setMode] = useState('');
  const [destQuery, setDestQuery] = useState('');
  const [destFocused, setDestFocused] = useState(false);
  const [minWeight, setMinWeight] = useState('');
  const [maxWeight, setMaxWeight] = useState('');
  const [statusFilters, setStatusFilters] = useState([]);
  const [amountMode, setAmountMode] = useState('total'); // 'total' | 'detailed' | 'hide'
  const [detailGroups, setDetailGroups] = useState([]);
  const [scope, setScope] = useState('');
  const [generated, setGenerated] = useState(false);
  const [sendWa, setSendWa] = useState(false);
  const [sendEmail, setSendEmail] = useState(false);
  const [sendFormats, setSendFormats] = useState(['pdf']);
  const [sendMobile, setSendMobile] = useState('');
  const [sendEmailAddr, setSendEmailAddr] = useState('');
  const [busy, setBusy] = useState('');
  const [reportNotice, setReportNotice] = useState(null);
  const showToast = useToast();

  const scopeOptions = SCOPES[tile] || null;

  useEffect(() => {
    if (!visible) return;
    const t = initialTile || 'all';
    setTile(t);
    setGenerated(false);
    setScope('');
    setMode('');
    setDestQuery('');
    setDestFocused(false);
    setMinWeight('');
    setMaxWeight('');
    setStatusFilters([]);
    setAmountMode('total');
    setDetailGroups(t === 'overduetat' ? ['tat'] : []);
    setSendWa(false);
    setSendEmail(false);
    setSendFormats(['pdf']);
    setSendMobile('');
    setSendEmailAddr('');
    setReportNotice(null);
  }, [visible, initialTile]);

  useEffect(() => {
    setScope(SCOPES[tile]?.[0]?.value || '');
    if (tile === 'overduetat') {
      setDetailGroups(prev => (prev.includes('tat') ? prev : [...prev, 'tat']));
    }
  }, [tile]);

  const stateOf = (o) => normalizeState(shipmentsMap[o?.REFERENCE]?.state || shipmentsMap[o?.REFERENCE]?.STATE || o?.STATE || o?.state || 'pending');
  const hasPod = (ref) => (uploadsMap[ref] || []).some(u => String(u.UPLOAD_TYPE || '').toUpperCase() === 'POD');

  const tileOptions = useMemo(() => REPORT_TILES.map(t => ({ value: t.id, label: t.label })), []);
  const branchOptions = useMemo(() => [{ value: '', label: 'All branches' }, ...[...new Set(orders.map(o => o.BRANCH).filter(Boolean))].sort().map(v => ({ value: v, label: branchesMap[v]?.BRANCH_NAME || branchesMap[v]?.NAME || v }))], [orders, branchesMap]);
  const clientOptions = useMemo(() => [{ value: '', label: 'All clients' }, ...[...new Set(orders.map(o => o.CODE).filter(Boolean))].sort().map(v => ({ value: v, label: v }))], [orders]);
  const carrierOptions = useMemo(() => [{ value: '', label: 'All carriers' }, ...[...new Set(orders.map(o => o.CARRIER).filter(Boolean))].sort().map(v => ({ value: v, label: carriersMap[v]?.COMPANY_NAME || carriersMap[v] || v }))], [orders, carriersMap]);
  const modeOptions = useMemo(() => {
    const vals = [...new Set(orders.map(o => o.MODE).filter(Boolean))].sort();
    return [{ value: '', label: 'All modes' }, ...vals.map(v => {
      const m = modesMap?.[v];
      const lbl = (typeof m === 'string' ? m : (m?.MODE || m?.NAME)) || v;
      return { value: v, label: lbl };
    })];
  }, [orders, modesMap]);

  const destOptions = useMemo(() => {
    const seen = new Set();
    const opts = [];
    const addOpt = (val, badge, display, extraSearch = '') => {
      const v = String(val || '').trim();
      if (!v) return;
      const k = `${badge}:${v.toUpperCase()}`;
      if (seen.has(k)) return;
      seen.add(k);
      opts.push({
        value: v,
        badge,
        display: display || v,
        search: `${v} ${display || ''} ${extraSearch}`.toLowerCase(),
      });
    };
    for (const o of orders) {
      const cnee = b2b2cMap[o?.CONSIGNEE] || {};
      const city = String(o?.DEST_CITY || cnee.CITY || '').trim();
      const pin = String(o?.DEST_PINCODE || cnee.PINCODE || '').trim();
      const st = String(cnee.STATE || '').trim();
      const zone = String(o?.ZONE || cnee.ZONE || '').trim().toUpperCase();
      if (city) addOpt(city, 'CITY', [city, st, zone].filter(Boolean).join(' · '), pin);
      if (pin && pin !== '0000') addOpt(pin, 'PIN', [pin, city, st, zone].filter(Boolean).join(' · '));
      if (st) addOpt(st, 'STATE', st, `${city} ${zone}`);
      if (zone) addOpt(zone, 'ZONE', `Zone ${zone}`, `${city} ${st}`);
    }
    const rank = { ZONE: 0, STATE: 1, CITY: 2, PIN: 3 };
    opts.sort((a, b) => (rank[a.badge] - rank[b.badge]) || a.value.localeCompare(b.value));
    return opts;
  }, [orders, b2b2cMap]);

  const destSuggestions = useMemo(() => {
    if (!destFocused) return [];
    const q = destQuery.trim().toLowerCase();
    return (q ? destOptions.filter(o => o.search.includes(q)) : destOptions).slice(0, 12);
  }, [destFocused, destQuery, destOptions]);

  const toggleStatusFilter = (key) => {
    setStatusFilters(prev => (prev.includes(key) ? prev.filter(x => x !== key) : [...prev, key]));
  };
  const toggleDetailGroup = (key) => {
    setDetailGroups(prev => (prev.includes(key) ? prev.filter(x => x !== key) : [...prev, key]));
  };

  const report = useMemo(() => {
    if (!generated) return null;
    const { startMs, endMs } = periodRange(period, start, end);
    const rows = [];

    const fDest = destQuery.trim().toLowerCase();
    const wMin = minWeight.trim() !== '' ? parseFloat(minWeight) : null;
    const wMax = maxWeight.trim() !== '' ? parseFloat(maxWeight) : null;

    for (const o of orders) {
      const ms = orderMs(o);
      if ((startMs && ms < startMs) || (endMs && ms > endMs)) continue;
      if (branch && String(o.BRANCH ?? '') !== branch) continue;
      if (client && String(o.CODE ?? '') !== client) continue;
      if (carrier && String(o.CARRIER ?? '') !== carrier) continue;
      if (mode && String(o.MODE ?? '') !== mode) continue;
      if (fDest) {
        const cneeObj = b2b2cMap[o.CONSIGNEE] || {};
        const destHay = [
          o.DEST_CITY, o.DEST_PINCODE, o.DEST_COUNTRY, o.ZONE,
          cneeObj.CITY, cneeObj.STATE, cneeObj.COUNTRY, cneeObj.PINCODE,
        ].filter(Boolean).join(' ').toLowerCase();
        if (!destHay.includes(fDest)) continue;
      }
      const billWt = parseFloat(o.CHG_WT || o.WEIGHT || 0);
      if (wMin !== null && !isNaN(wMin) && billWt < wMin) continue;
      if (wMax !== null && !isNaN(wMax) && billWt > wMax) continue;

      const state = stateOf(o);
      const del = isDelivered(state);
      if (statusFilters.length) {
        const isUnassigned = (!String(o.AWB_NUMBER || '').trim() || !String(o.CARRIER || '').trim()) && !del;
        const bucket = isUnassigned ? 'unassigned'
          : del ? 'delivered'
          : (state === 'booked' || state === 'outfordelivery' || state === 'exception') ? state
          : 'intransit';
        const matchesUndelivered = statusFilters.includes('undelivered') && !del;
        if (!matchesUndelivered && !statusFilters.includes(bucket)) continue;
      }
      const weight = parseFloat(o.WEIGHT || 0);
      const value = parseFloat(o.VALUE || 0);
      const cod = parseFloat(o.COD || 0);
      let match = true;

      switch (tile) {
        case 'all': break;
        case 'delivered':
          match = del;
          if (match && scope === 'pending_pod') match = !hasPod(o.REFERENCE);
          if (match && scope === 'pod_uploaded') match = hasPod(o.REFERENCE);
          break;
        case 'pending-pod':
          match = del && (scope === 'uploaded_pod' ? hasPod(o.REFERENCE) : !hasPod(o.REFERENCE));
          break;
        case 'ofd': match = state === 'outfordelivery'; break;
        case 'exceptions': match = state === 'exception'; break;
        case 'intransit': match = state === 'intransit'; break;
        case 'topay': match = o.TOPAY === 'Yes'; break;
        case 'cod': match = cod > 0; break;
        case 'heavy': match = weight > 25; break;
        case 'highvalue': match = value > 100000; break;
        case 'fov': match = o.FOV === 'Yes'; break;
        case 'new-bookings': {
          const windowMs = scope === '7d' ? 7 * 86400000 : scope === '48h' ? 2 * 86400000 : 86400000;
          match = !(o.CARRIER && o.AWB_NUMBER) && ms > 0 && Date.now() - ms >= 0 && Date.now() - ms <= windowMs;
          break;
        }
        case 'assign-carrier': {
          const unassigned = (!String(o.AWB_NUMBER || '').trim() || !String(o.CARRIER || '').trim()) && !del;
          match = scope === 'assigned' ? !unassigned : scope === 'all' ? true : unassigned;
          break;
        }
        case 'tat': {
          if (!o.TAT || !o.ORDER_DATE) { match = false; break; }
          const { dueMs } = tatMetrics(o, state);
          const today = dayStart(new Date());
          const limit = new Date(today); limit.setDate(today.getDate() + 3); limit.setHours(23, 59, 59, 999);
          if (scope === 'today') {
            const endToday = new Date(today); endToday.setHours(23, 59, 59, 999);
            match = dueMs >= today.getTime() && dueMs <= endToday.getTime();
          } else if (scope === 'tomorrow') {
            const startTomorrow = new Date(today); startTomorrow.setDate(today.getDate() + 1);
            const endTomorrow = new Date(today); endTomorrow.setDate(today.getDate() + 2); endTomorrow.setHours(0, 0, 0, 0);
            match = dueMs >= startTomorrow.getTime() && dueMs < endTomorrow.getTime();
          } else {
            match = dueMs >= today.getTime() && dueMs <= limit.getTime();
          }
          break;
        }
        case 'overduetat': {
          if (!o.TAT || !o.ORDER_DATE) { match = false; break; }
          const { dueMs, lateDelivered } = tatMetrics(o, state);
          const today = dayStart(new Date());
          const monthAgo = new Date(today); monthAgo.setDate(today.getDate() - 30);
          const overduePending = dueMs < today.getTime() && dueMs >= monthAgo.getTime() && !del;
          match = scope === 'overdue_pending' ? overduePending
            : scope === 'late_delivered' ? lateDelivered
            : scope === 'ontime_delivered' ? (del && !lateDelivered)
            : (overduePending || lateDelivered);
          break;
        }
        default: match = true;
      }

      // Category scope for the money/undelivered tiles (web f1 default).
      if (match && ['topay', 'cod', 'heavy', 'highvalue', 'fov'].includes(tile)) {
        if (scope === 'undelivered') match = !del;
        if (scope === 'delivered') match = del;
      }

      if (match) rows.push({ ...o, __state: state });
    }

    rows.sort((a, b) => orderMs(b) - orderMs(a));

    const summary = rows.reduce((acc, o) => {
      acc.total++;
      if (isDelivered(o.__state)) acc.delivered++;
      acc.value += parseFloat(o.VALUE || 0);
      acc.cod += parseFloat(o.COD || 0);
      acc.totalAmt += parseFloat(o.TOTAL || 0);
      acc.totalWt += parseFloat(o.CHG_WT || o.WEIGHT || 0);
      return acc;
    }, { total: 0, delivered: 0, value: 0, cod: 0, totalAmt: 0, totalWt: 0 });

    return { rows, summary };
  }, [generated, orders, tile, period, start, end, branch, client, carrier, mode, destQuery, minWeight, maxWeight, statusFilters, scope, shipmentsMap, uploadsMap, b2b2cMap]);

  const reportColumns = useMemo(() => {
    const num = (v) => (Number(v) || 0).toFixed(2);
    const showTatCols = tile === 'overduetat' || detailGroups.includes('tat');
    const hasRoute = detailGroups.includes('route');
    const hasCargo = detailGroups.includes('cargo');
    const hasInvoice = detailGroups.includes('invoice');
    const hasCost = detailGroups.includes('cost') && canSeeCost;
    const cols = [
      { key: 'awb', label: 'AWB', width: 112, val: (o) => o.AWB_NUMBER || '—' },
      { key: 'ref', label: 'REF', width: 108, val: (o) => o.REFERENCE || '—' },
      { key: 'date', label: 'DATE', width: 82, val: (o) => fmtDate(o.ORDER_DATE, 'date') || '—' },
      { key: 'client', label: 'CLIENT', width: 90, val: (o) => o.CODE || '—' },
      {
        key: 'carrier',
        label: 'CARRIER / MODE',
        width: 120,
        val: (o) => {
          const c = carriersMap[o.CARRIER]?.COMPANY_NAME || carriersMap[o.CARRIER] || o.CARRIER || '—';
          const m = modesMap?.[o.MODE]?.MODE || modesMap?.[o.MODE]?.NAME || (typeof modesMap?.[o.MODE] === 'string' ? modesMap[o.MODE] : o.MODE) || '';
          return m ? `${c} · ${m}` : c;
        },
      },
    ];
    if (hasRoute) {
      cols.push(
        { key: 'branch', label: 'BRANCH', width: 88, val: (o) => branchesMap[o.BRANCH]?.BRANCH_NAME || branchesMap[o.BRANCH]?.NAME || o.BRANCH || '—' },
        { key: 'origin', label: 'ORIGIN', width: 96, val: (o) => b2b2cMap[o.CONSIGNOR]?.CITY || '—' },
        { key: 'consignor', label: 'CONSIGNOR', width: 130, val: (o) => b2b2cMap[o.CONSIGNOR]?.NAME || o.CONSIGNOR || '—' },
        { key: 'pinzone', label: 'PIN / ZONE', width: 98, val: (o) => [o.DEST_PINCODE || b2b2cMap[o.CONSIGNEE]?.PINCODE, o.ZONE || b2b2cMap[o.CONSIGNEE]?.ZONE].filter(Boolean).join(' · ') || '—' },
      );
    }
    if (hasCargo) {
      cols.push(
        { key: 'actwt', label: 'ACT WT', width: 70, right: true, val: (o) => num(o.WEIGHT) },
        { key: 'declval', label: 'DECL VAL', width: 84, right: true, val: (o) => num(o.VALUE) },
        { key: 'cod', label: 'COD', width: 76, right: true, val: (o) => num(o.COD) },
        { key: 'tpfov', label: 'TP / FOV', width: 76, val: (o) => [o.TOPAY === 'Yes' ? 'TP' : '', o.FOV === 'Yes' ? 'FOV' : ''].filter(Boolean).join('/') || '—' },
      );
    }
    if (showTatCols) {
      cols.push(
        { key: 'tatdue', label: 'TAT / DUE', width: 96, val: (o) => { const tm = tatMetrics(o, o.__state); return o.TAT ? `${o.TAT}d${tm.dueMs ? ` · ${fmtDate(tm.dueMs, 'date')}` : ''}` : '—'; } },
        { key: 'delay', label: 'DELAY', width: 64, right: true, val: (o) => { const tm = tatMetrics(o, o.__state); return tm.delayDays > 0 ? `${tm.delayDays}d` : '0d'; } },
        { key: 'transitdt', label: 'TRANSIT DT', width: 86, val: (o) => (o.TRANSIT_DATE ? fmtDate(o.TRANSIT_DATE, 'date') : '—') },
      );
    }
    cols.push({ key: 'chgwt', label: 'CHG WT', width: 72, right: true, val: (o) => num(o.CHG_WT || o.WEIGHT) });
    if (amountMode === 'detailed') {
      cols.push(
        { key: 'fright', label: 'FREIGHT', width: 78, right: true, val: (o) => num(o.FRIGHT) },
        { key: 'fuel', label: 'FUEL', width: 70, right: true, val: (o) => num(o.FUEL_CHG) },
        { key: 'vas', label: 'VAS/OTH', width: 76, right: true, val: (o) => num((parseFloat(o.ODA_CHG || 0) + parseFloat(o.HANDLING_CHG || 0) + parseFloat(o.DOCKET_CHG || 0) + parseFloat(o.OTHER_CHG || 0))) },
        { key: 'risk', label: 'RISK/COD', width: 78, right: true, val: (o) => num((parseFloat(o.FOV_CHG || 0) + parseFloat(o.COD_CHG || 0) + parseFloat(o.TOPAY_CHG || 0))) },
        { key: 'taxable', label: 'TAXABLE', width: 82, right: true, val: (o) => num(o.TAXABLE) },
        { key: 'gst', label: 'GST', width: 72, right: true, val: (o) => num(o.GST) },
        { key: 'total', label: 'TOTAL', width: 84, right: true, val: (o) => num(o.TOTAL) },
      );
    } else if (amountMode !== 'hide') {
      cols.push({ key: 'amount', label: 'AMOUNT', width: 86, right: true, val: (o) => num(o.TOTAL || o.VALUE) });
    }
    if (hasCost) {
      cols.push(
        { key: 'bfrt', label: 'BUY FRT', width: 78, right: true, val: (o) => num(o.BUY_FRIGHT) },
        { key: 'both', label: 'BUY OTH', width: 78, right: true, val: (o) => num(o.BUY_OTHER) },
        { key: 'bgst', label: 'BUY GST', width: 76, right: true, val: (o) => num(o.BUY_GST) },
        { key: 'btot', label: 'TOT BUY', width: 82, right: true, val: (o) => num(o.BUY_TOTAL) },
      );
    }
    cols.push({ key: 'status', label: 'STATUS', width: 92, val: (o) => String(o.__state || 'PENDING').toUpperCase() });
    if (hasInvoice) {
      cols.push(
        { key: 'inv', label: 'INVOICE / BATCH', width: 118, val: (o) => [o.INVOICE_NO, o.BATCH_ID].filter(Boolean).join(' · ') || '—' },
        { key: 'invdt', label: 'INV DT', width: 82, val: (o) => (o.INVOICE_DATE ? fmtDate(o.INVOICE_DATE, 'date') : '—') },
        { key: 'user', label: 'BOOKED BY', width: 96, val: (o) => o.USER || '—' },
      );
    }
    return cols;
  }, [tile, amountMode, detailGroups, canSeeCost, branchesMap, carriersMap, modesMap, b2b2cMap]);

  const money = (v) => `₹${(Number(v) || 0).toLocaleString('en-IN', { maximumFractionDigits: 2 })}`;
  const tileLabel = (REPORT_TILES.find(t => t.id === tile) || {}).label || 'Report';

  // Payload shape the backend exporter/sender expects (web shipment-printer.js).
  const reportMeta = useMemo(() => {
    if (!report) return null;
    const periodLabel = (PERIODS.find(p => p.value === period) || {}).label || period;
    const scopeLabel = scopeOptions ? (scopeOptions.find(s => s.value === scope) || {}).label : '';
    const filterSummary = [
      scopeLabel,
      branch ? `Branch: ${branch}` : null,
      client ? `Client: ${client}` : null,
      carrier ? `Carrier: ${carrier}` : null,
      mode ? `Mode: ${mode}` : null,
      destQuery.trim() ? `Dest: ${destQuery.trim()}` : null,
      minWeight.trim() ? `Min Wt: ${minWeight.trim()}kg` : null,
      maxWeight.trim() ? `Max Wt: ${maxWeight.trim()}kg` : null,
      statusFilters.length ? `Status: ${statusFilters.join(', ')}` : null,
    ].filter(Boolean).join(' · ') || 'All Filters';
    const title = `${tileLabel} Report`;
    return {
      title,
      period_text: periodLabel,
      filter_summary: filterSummary,
      filename_base: safeFilename(`${title}_${periodLabel}`),
      is_tat_report: tile === 'overduetat',
      amount_mode: amountMode,
      detail_groups: detailGroups,
      kpis: [
        { label: 'Shipments', value: String(report.summary.total) },
        { label: 'Delivered', value: String(report.summary.delivered) },
        ...(amountMode !== 'hide' ? [
          { label: 'Value', value: money(report.summary.value) },
          { label: 'COD', value: money(report.summary.cod) },
        ] : []),
      ],
      rows: report.rows.map((o) => ({ ...o, _REPORT_STATUS: String(o.__state || '').toUpperCase() })),
      meta: { report: title, period: periodLabel, filters: filterSummary },
    };
  }, [report, period, scope, scopeOptions, branch, client, carrier, mode, destQuery, minWeight, maxWeight, statusFilters, amountMode, detailGroups, tileLabel, money]);

  const sendHeaders = () => {
    const authToken = token || reportToken();
    return { 'Content-Type': 'application/json', ...(authToken ? { Authorization: `Bearer ${authToken}` } : {}) };
  };
  const resolvedApiBase = apiBase || API_BASE;

  const saveNativeFile = async (buffer, filename, mime) => {
    const dest = new FSFile(Paths.cache, filename);
    if (dest.exists) dest.delete();
    await dest.write(new Uint8Array(buffer));
    if (await Sharing.isAvailableAsync()) {
      await Sharing.shareAsync(dest.uri, { mimeType: mime, dialogTitle: filename });
    } else {
      setReportNotice({ tone: 'success', text: `Saved: ${dest.uri}` });
      showToast({ title: 'Saved', msg: dest.uri, tone: 'success' });
    }
  };

  const exportReport = async (format) => {
    if (!reportMeta || busy) return;
    const fmt = EXPORT_FORMATS.find(f => f.value === format) || EXPORT_FORMATS[0];
    setBusy(fmt.value);
    setReportNotice(null);
    try {
      const res = await fetch(`${resolvedApiBase}/api/shipments/report/export`, {
        method: 'POST',
        headers: sendHeaders(),
        body: JSON.stringify({ ...reportMeta, format: fmt.value, inline: false }),
      });
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error(err.detail || `Export failed (${res.status})`);
      }
      const disposition = res.headers.get('Content-Disposition') || '';
      const match = disposition.match(/filename="?([^";]+)"?/i);
      const filename = match ? match[1] : `${reportMeta.filename_base}.${fmt.value}`;
      if (Platform.OS === 'web' && typeof document !== 'undefined') {
        const blob = await res.blob();
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = filename;
        document.body.appendChild(a);
        a.click();
        a.remove();
        setTimeout(() => URL.revokeObjectURL(url), 10000);
      } else {
        await saveNativeFile(await res.arrayBuffer(), filename, fmt.mime);
      }
      setReportNotice({ tone: 'success', text: `${fmt.label} exported: ${filename}` });
      showToast({ title: `${fmt.label} exported`, msg: filename, tone: 'success' });
    } catch (err) {
      if (fmt.value === 'csv') {
        await downloadCsv();
        setReportNotice({ tone: 'warn', text: 'CSV exported (local fallback).' });
        showToast({ title: 'CSV exported', msg: 'Local fallback file', tone: 'warning' });
      } else if (fmt.value === 'json') {
        const jsonText = JSON.stringify({ meta: reportMeta.meta, kpis: reportMeta.kpis, rows: reportMeta.rows }, null, 2);
        const name = `${reportMeta.filename_base}.json`;
        if (Platform.OS === 'web' && typeof document !== 'undefined') {
          const blob = new Blob([jsonText], { type: 'application/json' });
          const url = URL.createObjectURL(blob);
          const a = document.createElement('a');
          a.href = url; a.download = name; a.click();
          setTimeout(() => URL.revokeObjectURL(url), 1000);
        } else {
          await saveNativeFile(new TextEncoder().encode(jsonText), name, 'application/json');
        }
        setReportNotice({ tone: 'warn', text: 'JSON exported (local fallback).' });
      } else {
        setReportNotice({ tone: 'error', text: `${fmt.label} export failed: ${err.message || 'Server error'}` });
        showToast({ title: `${fmt.label} export failed`, msg: err.message || 'Server error', tone: 'error' });
      }
    } finally {
      setBusy('');
    }
  };

  const toggleSendFormat = (value) => {
    setSendFormats(prev => (prev.includes(value) ? prev.filter(f => f !== value) : [...prev, value]));
  };

  const sendReport = async () => {
    if (!reportMeta || busy) return;
    if (!sendWa && !sendEmail) return;
    const formats = sendFormats.length ? sendFormats : ['pdf'];
    if (!client && !(sendWa && sendMobile.trim()) && !(sendEmail && sendEmailAddr.trim())) {
      showToast({ title: 'Send skipped', msg: 'All clients selected — enter a mobile or email.', tone: 'warning' });
      return;
    }
    setBusy('send');
    try {
      const res = await fetch(`${resolvedApiBase}/api/shipments/report/send`, {
        method: 'POST',
        headers: sendHeaders(),
        body: JSON.stringify({
          ...reportMeta,
          formats,
          send_wa: sendWa,
          send_email: sendEmail,
          client_code: client || null,
          mobile: sendMobile.trim() || null,
          email: sendEmailAddr.trim() || null,
        }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok || json.status !== 'success') {
        throw new Error(json.detail || `Send failed (${res.status})`);
      }
      const via = [json.wa_sent ? 'WhatsApp' : null, json.email_sent ? 'Email' : null].filter(Boolean).join(' & ');
      if (via) {
        showToast({ title: `Report sent via ${via}`, msg: formats.map(f => f.toUpperCase()).join(', '), tone: 'success' });
      } else {
        showToast({ title: 'No target found', msg: 'No valid WhatsApp / Email target found.', tone: 'warning' });
      }
    } catch (err) {
      showToast({ title: 'Send failed', msg: err.message || 'Server error', tone: 'error' });
    } finally {
      setBusy('');
    }
  };

  const downloadCsv = async () => {
    if (!report) return;
    const csv = buildCsv(report.rows, reportColumns);
    const name = `${tileLabel.replace(/[^\w]+/g, '-')}-report.csv`;
    if (Platform.OS === 'web' && typeof document !== 'undefined') {
      const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url; a.download = name; a.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    } else {
      const dest = new FSFile(Paths.cache, name);
      if (dest.exists) dest.delete();
      await dest.write(csv);
      if (await Sharing.isAvailableAsync()) {
        await Sharing.shareAsync(dest.uri, { mimeType: 'text/csv', dialogTitle: name });
      } else {
        await Share.share({ message: csv, title: name });
      }
    }
  };

  const printReport = async () => {
    if (!report) return;
    const escHtml = (v) => String(v ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
    const headHtml = reportColumns.map(c => `<th${c.right ? ' style="text-align:right"' : ''}>${escHtml(c.label)}</th>`).join('');
    const rowsHtml = report.rows.slice(0, 500).map(o => `<tr>${reportColumns.map(c => `<td${c.right ? ' style="text-align:right"' : ''}>${escHtml(c.val(o))}</td>`).join('')}</tr>`).join('');
    const html = `<!DOCTYPE html><html><head><meta charset="utf-8"><title>${escHtml(tileLabel)} report</title>
      <style>body{font-family:Inter,Arial,sans-serif;padding:18px;color:#0f172a}h1{font-size:18px;margin:0 0 2px}
      p.meta{font-size:11px;color:#64748b;margin:0 0 12px}table{border-collapse:collapse;width:100%;font-size:11px}
      th{background:#f1f5f9;text-align:left;padding:6px;border:1px solid #e2e8f0}
      td{padding:5px 6px;border:1px solid #e2e8f0}</style></head><body>
      <h1>${escHtml(tileLabel)} — Shipments Report</h1>
      <p class="meta">${report.summary.total} shipments · Delivered ${report.summary.delivered}${amountMode !== 'hide' ? ` · Total ${money(report.summary.totalAmt || report.summary.value)} · COD ${money(report.summary.cod)}` : ''}</p>
      <table><thead><tr>${headHtml}</tr></thead>
      <tbody>${rowsHtml}</tbody></table></body></html>`;
    try {
      if (Platform.OS === 'web') docgen.openDocInNewTab(`${tileLabel} Report`, html);
      else await Print.printAsync({ html });
    } catch (_) { /* user cancelled */ }
  };

  if (!visible) return null;

  return (
    <Modal visible animationType="slide" transparent statusBarTranslucent onRequestClose={onClose}>
      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : 'height'} style={styles.overlay}>
        <TouchableOpacity style={styles.backdrop} activeOpacity={1} onPress={onClose} />
        <View style={[styles.sheet, { paddingBottom: Math.max(insets.bottom, 12) }]}>
          <View style={styles.header}>
            <GradientGlyph name="chart-bar" size={22} colors={BRAND} />
            <View style={{ flex: 1, minWidth: 0 }}>
              <GradientText colors={BRAND} style={styles.title} numberOfLines={1}>Shipments Reports</GradientText>
              <Text style={styles.subtitle} numberOfLines={1}>Report scope: {tileLabel}</Text>
            </View>
            <Button variant="tint" size="sm" iconOnly icon="close" onPress={onClose} accessibilityLabel="Close reports" />
          </View>

          <View style={{ flex: 1, position: 'relative' }}>
          <ScrollView style={styles.body} contentContainerStyle={styles.bodyContent} keyboardShouldPersistTaps="handled">
            <Dropdown label="REPORT TYPE" value={tile} options={tileOptions} onChange={setTile} searchable />

            <Dropdown label="PERIOD" value={period} options={PERIODS} onChange={setPeriod} />
            {period === 'custom' ? (
              <View style={styles.customRow}>
                <View style={{ flex: 1 }}>
                  <Text style={styles.fieldLabel}>START DATE</Text>
                  <TouchableOpacity
                    style={[styles.input, { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }]}
                    onPress={() => setCalTarget('start')}
                    activeOpacity={0.75}
                  >
                    <Text style={{ fontSize: 13, fontWeight: '700', color: start ? '#0f172a' : '#94a3b8' }}>
                      {start || 'YYYY-MM-DD'}
                    </Text>
                    <Icon name="calendar" size={14} color={BRAND[0]} />
                  </TouchableOpacity>
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={styles.fieldLabel}>END DATE</Text>
                  <TouchableOpacity
                    style={[styles.input, { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }]}
                    onPress={() => setCalTarget('end')}
                    activeOpacity={0.75}
                  >
                    <Text style={{ fontSize: 13, fontWeight: '700', color: end ? '#0f172a' : '#94a3b8' }}>
                      {end || 'YYYY-MM-DD'}
                    </Text>
                    <Icon name="calendar" size={14} color={BRAND[0]} />
                  </TouchableOpacity>
                </View>
              </View>
            ) : null}

            {scopeOptions ? (
              <View style={{ marginTop: 12 }}>
                <Dropdown label="REPORT FILTER" value={scope} options={scopeOptions} onChange={setScope} />
              </View>
            ) : null}

            <View style={styles.filterGrid}>
              <View style={styles.filterCell}><Dropdown label="BRANCH" value={branch} options={branchOptions} onChange={setBranch} searchable /></View>
              <View style={styles.filterCell}><Dropdown label="CLIENT" value={client} options={clientOptions} onChange={setClient} searchable /></View>
            </View>
            <View style={styles.filterGrid}>
              <View style={styles.filterCell}><Dropdown label="CARRIER" value={carrier} options={carrierOptions} onChange={setCarrier} searchable /></View>
              <View style={styles.filterCell}><Dropdown label="MODE" value={mode} options={modeOptions} onChange={setMode} /></View>
            </View>

            <View style={[styles.filterGrid, { marginTop: 8 }]}>
              <View style={{ flex: 1.4 }}>
                <Text style={styles.fieldLabel}>DESTINATION</Text>
                <TextInput
                  style={styles.input}
                  value={destQuery}
                  onChangeText={setDestQuery}
                  onFocus={() => setDestFocused(true)}
                  onBlur={() => setTimeout(() => setDestFocused(false), 150)}
                  placeholder="City / Pin / State / Zone"
                  placeholderTextColor="#94a3b8"
                />
              </View>
              <View style={{ flex: 0.8 }}>
                <Text style={styles.fieldLabel}>MIN WT (KG)</Text>
                <TextInput
                  style={styles.input}
                  value={minWeight}
                  onChangeText={setMinWeight}
                  keyboardType="decimal-pad"
                  placeholder="0"
                  placeholderTextColor="#94a3b8"
                />
              </View>
              <View style={{ flex: 0.8 }}>
                <Text style={styles.fieldLabel}>MAX WT (KG)</Text>
                <TextInput
                  style={styles.input}
                  value={maxWeight}
                  onChangeText={setMaxWeight}
                  keyboardType="decimal-pad"
                  placeholder="Any"
                  placeholderTextColor="#94a3b8"
                />
              </View>
            </View>
            {destFocused && destSuggestions.length > 0 ? (
              <View style={styles.destSuggestBox}>
                {destSuggestions.map((item) => (
                  <TouchableOpacity
                    key={`${item.badge}:${item.value}`}
                    style={styles.destSuggestRow}
                    onPress={() => {
                      setDestQuery(item.value);
                      setDestFocused(false);
                    }}
                  >
                    <Text style={styles.destSuggestText} numberOfLines={1}>{item.display}</Text>
                    <View style={styles.destSuggestBadge}>
                      <Text style={styles.destSuggestBadgeText}>{item.badge}</Text>
                    </View>
                  </TouchableOpacity>
                ))}
              </View>
            ) : null}

            {/* Status Filter Checkboxes */}
            <View style={styles.checkSectionBlue}>
              <Text style={[styles.checkSectionTitle, { color: '#1e3a8a' }]}>STATUS FILTER (LEAVE UNCHECKED FOR ALL)</Text>
              <View style={styles.checkGrid}>
                {[
                  { key: 'unassigned', label: 'Unassigned' },
                  { key: 'booked', label: 'Booked' },
                  { key: 'intransit', label: 'In Transit' },
                  { key: 'outfordelivery', label: 'OFD' },
                  { key: 'exception', label: 'Exception' },
                  { key: 'delivered', label: 'Delivered' },
                  { key: 'undelivered', label: 'Undelivered' },
                ].map((st) => {
                  const checked = statusFilters.includes(st.key);
                  return (
                    <TouchableOpacity
                      key={st.key}
                      style={[styles.checkPill, checked && styles.checkPillBlue]}
                      onPress={() => toggleStatusFilter(st.key)}
                      accessibilityRole="checkbox"
                      accessibilityState={{ checked }}
                    >
                      <View style={[styles.checkBox, checked && styles.checkBoxBlue]}>
                        {checked ? <Text style={styles.checkMark}>✓</Text> : null}
                      </View>
                      <Text style={[styles.checkLabel, checked && { color: '#1e3a8a', fontWeight: '800' }]}>{st.label}</Text>
                    </TouchableOpacity>
                  );
                })}
              </View>
            </View>

            {/* Amount Display Checkboxes */}
            <View style={styles.checkSectionNeutral}>
              <Text style={[styles.checkSectionTitle, { color: '#334155' }]}>AMOUNT DISPLAY</Text>
              <View style={styles.checkGrid}>
                <TouchableOpacity
                  style={[styles.checkPill, amountMode === 'detailed' && styles.checkPillIndigo]}
                  onPress={() => setAmountMode(prev => (prev === 'detailed' ? 'total' : 'detailed'))}
                  accessibilityRole="checkbox"
                  accessibilityState={{ checked: amountMode === 'detailed' }}
                >
                  <View style={[styles.checkBox, amountMode === 'detailed' && styles.checkBoxIndigo]}>
                    {amountMode === 'detailed' ? <Text style={styles.checkMark}>✓</Text> : null}
                  </View>
                  <Text style={[styles.checkLabel, amountMode === 'detailed' && { color: '#3730a3', fontWeight: '800' }]}>Detailed Charges &amp; GST</Text>
                </TouchableOpacity>
                <TouchableOpacity
                  style={[styles.checkPill, amountMode === 'hide' && styles.checkPillRose]}
                  onPress={() => setAmountMode(prev => (prev === 'hide' ? 'total' : 'hide'))}
                  accessibilityRole="checkbox"
                  accessibilityState={{ checked: amountMode === 'hide' }}
                >
                  <View style={[styles.checkBox, amountMode === 'hide' && styles.checkBoxRose]}>
                    {amountMode === 'hide' ? <Text style={styles.checkMark}>✓</Text> : null}
                  </View>
                  <Text style={[styles.checkLabel, amountMode === 'hide' && { color: '#9f1239', fontWeight: '800' }]}>Hide Amount</Text>
                </TouchableOpacity>
              </View>
            </View>

            {/* Include Detail Groups Checkboxes */}
            <View style={styles.checkSectionAmber}>
              <Text style={[styles.checkSectionTitle, { color: '#78350f' }]}>INCLUDE DETAIL GROUPS (OPTIONAL)</Text>
              <View style={styles.checkGrid}>
                {[
                  { key: 'route', label: 'Route & Consignor' },
                  { key: 'cargo', label: 'Weight, Value & COD/FOV' },
                  { key: 'tat', label: 'TAT, Due & Transit' },
                  { key: 'invoice', label: 'Invoice, Batch & User' },
                  ...(canSeeCost ? [{ key: 'cost', label: 'Buy Cost & GST' }] : []),
                ].map((grp) => {
                  const checked = detailGroups.includes(grp.key);
                  return (
                    <TouchableOpacity
                      key={grp.key}
                      style={[styles.checkPill, checked && styles.checkPillAmber]}
                      onPress={() => toggleDetailGroup(grp.key)}
                      accessibilityRole="checkbox"
                      accessibilityState={{ checked }}
                    >
                      <View style={[styles.checkBox, checked && styles.checkBoxAmber]}>
                        {checked ? <Text style={styles.checkMark}>✓</Text> : null}
                      </View>
                      <Text style={[styles.checkLabel, checked && { color: '#78350f', fontWeight: '800' }]}>{grp.label}</Text>
                    </TouchableOpacity>
                  );
                })}
              </View>
            </View>

            <Button variant="primary" size="md" icon="chart-bar" label="Generate Report" onPress={() => { setReportNotice(null); setGenerated(true); }} style={{ marginTop: 14 }} />

            {reportNotice ? (
              <View style={[styles.noticeBanner, reportNotice.tone === 'error' ? styles.noticeError : reportNotice.tone === 'warn' ? styles.noticeWarn : styles.noticeOk]}>
                <Text style={[styles.noticeText, reportNotice.tone === 'error' && { color: '#991b1b' }]}>{reportNotice.text}</Text>
              </View>
            ) : null}

            {report ? (
              <View style={styles.resultWrap}>
                <View style={styles.kpiRow}>
                  <View style={styles.kpi}><Text style={styles.kpiLabel}>ROWS</Text><Text style={styles.kpiValue}>{report.summary.total}</Text></View>
                  <View style={styles.kpi}><Text style={styles.kpiLabel}>DELIVERED</Text><Text style={styles.kpiValue}>{report.summary.delivered}</Text></View>
                  <View style={styles.kpi}><Text style={styles.kpiLabel}>CHG WT</Text><Text style={styles.kpiValue} numberOfLines={1}>{report.summary.totalWt.toFixed(1)} kg</Text></View>
                  {amountMode !== 'hide' ? (
                    <View style={styles.kpi}><Text style={styles.kpiLabel}>TOTAL</Text><Text style={styles.kpiValue} numberOfLines={1}>{money(report.summary.totalAmt || report.summary.value)}</Text></View>
                  ) : null}
                </View>

                <ScrollView horizontal showsHorizontalScrollIndicator style={{ marginTop: 10 }}>
                  <View>
                    <View style={styles.tableHead}>
                      {reportColumns.map((col) => (
                        <Text key={col.key} style={[styles.th, { width: col.width }, col.right && { textAlign: 'right' }]} numberOfLines={1}>{col.label}</Text>
                      ))}
                    </View>
                    {report.rows.length ? report.rows.slice(0, 300).map((o, i) => (
                      <View key={o.REFERENCE || i} style={[styles.tr, i % 2 === 1 && styles.trAlt]}>
                        {reportColumns.map((col) => (
                          <Text key={col.key} style={[styles.td, { width: col.width }, col.right && { textAlign: 'right' }]} numberOfLines={1}>{col.val(o)}</Text>
                        ))}
                      </View>
                    )) : <Text style={styles.empty}>No shipments match this report.</Text>}
                  </View>
                </ScrollView>
                {report.rows.length > 300 ? (
                  <Text style={styles.note}>Showing the first 300 rows. CSV export contains all {report.summary.total} rows.</Text>
                ) : null}

                <Text style={styles.sectionLabel}>EXPORT</Text>
                <View style={styles.actionRow}>
                  {EXPORT_FORMATS.map(f => (
                    <Button
                      key={f.value}
                      variant="secondary"
                      size="md"
                      icon="download"
                      label={busy === f.value ? '...' : f.label}
                      onPress={() => exportReport(f.value)}
                      disabled={!!busy}
                      style={{ flex: 1 }}
                    />
                  ))}
                </View>
                <View style={[styles.actionRow, { marginTop: 8 }]}>
                  <Button variant="secondary" size="md" icon="print" label="Print" onPress={printReport} style={{ flex: 1 }} />
                </View>

                <Text style={styles.sectionLabel}>SEND REPORT</Text>
                <View style={styles.chipRow}>
                  <TouchableOpacity
                    style={[styles.chip, sendWa && styles.chipWa]}
                    onPress={() => setSendWa(v => !v)}
                    accessibilityRole="checkbox"
                    accessibilityState={{ checked: sendWa }}
                  >
                    <Text style={[styles.chipText, sendWa && styles.chipTextOn]}>WhatsApp</Text>
                  </TouchableOpacity>
                  <TouchableOpacity
                    style={[styles.chip, sendEmail && styles.chipEmail]}
                    onPress={() => setSendEmail(v => !v)}
                    accessibilityRole="checkbox"
                    accessibilityState={{ checked: sendEmail }}
                  >
                    <Text style={[styles.chipText, sendEmail && styles.chipTextOn]}>Email</Text>
                  </TouchableOpacity>
                </View>

                {sendWa || sendEmail ? (
                  <View style={styles.sendBox}>
                    <Text style={styles.fieldLabel}>SEND FORMAT(S)</Text>
                    <View style={styles.chipRow}>
                      {EXPORT_FORMATS.map(f => {
                        const on = sendFormats.includes(f.value);
                        return (
                          <TouchableOpacity
                            key={f.value}
                            style={[styles.chip, on && styles.chipOn]}
                            onPress={() => toggleSendFormat(f.value)}
                            accessibilityRole="checkbox"
                            accessibilityState={{ checked: on }}
                          >
                            <Text style={[styles.chipText, on && styles.chipTextOn]}>{f.label}</Text>
                          </TouchableOpacity>
                        );
                      })}
                    </View>
                    {sendWa ? (
                      <>
                        <Text style={styles.fieldLabel}>WHATSAPP MOBILE{client ? ' (OPTIONAL)' : ''}</Text>
                        <TextInput
                          style={styles.input}
                          value={sendMobile}
                          onChangeText={setSendMobile}
                          placeholder={client ? 'Auto from client record' : 'Enter mobile for all clients'}
                          placeholderTextColor="#94a3b8"
                          keyboardType="phone-pad"
                        />
                      </>
                    ) : null}
                    {sendEmail ? (
                      <>
                        <Text style={styles.fieldLabel}>EMAIL ADDRESS{client ? ' (OPTIONAL)' : ''}</Text>
                        <TextInput
                          style={styles.input}
                          value={sendEmailAddr}
                          onChangeText={setSendEmailAddr}
                          placeholder={client ? 'Auto from client record' : 'Enter email for all clients'}
                          placeholderTextColor="#94a3b8"
                          keyboardType="email-address"
                          autoCapitalize="none"
                        />
                      </>
                    ) : null}
                    <Button
                      variant="primary"
                      size="md"
                      icon="send"
                      label={busy === 'send' ? 'Sending...' : 'Send Report'}
                      onPress={sendReport}
                      disabled={!!busy || (!sendWa && !sendEmail)}
                      style={{ marginTop: 12 }}
                    />
                  </View>
                ) : null}
              </View>
            ) : (
              <View style={styles.placeholder}>
                <ActivityIndicator color={BRAND[0]} />
                <Text style={styles.placeholderText}>Set the filters, then tap Generate Report.</Text>
              </View>
            )}
          </ScrollView>
          <LoadingOverlay visible={!!busy} text={busy === 'send' ? 'Sending report...' : 'Exporting report...'} />
          </View>
        </View>
      </KeyboardAvoidingView>
      <DatePickerModal
        visible={!!calTarget}
        value={calTarget === 'start' ? start : end}
        onChange={(ymd) => {
          if (calTarget === 'start') setStart(ymd);
          else if (calTarget === 'end') setEnd(ymd);
          setCalTarget(null);
        }}
        onClose={() => setCalTarget(null)}
        colors={BRAND}
      />
    </Modal>
  );
}

const styles = StyleSheet.create({
  overlay: { flex: 1, backgroundColor: 'rgba(15,23,42,0.55)', justifyContent: 'flex-end', alignItems: 'center' },
  backdrop: { ...StyleSheet.absoluteFillObject },
  sheet: {
    width: '100%', maxWidth: 720, height: '92%', backgroundColor: '#ffffff',
    borderTopLeftRadius: 22, borderTopRightRadius: 22, overflow: 'hidden',
  },
  header: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 16, paddingVertical: 14, borderBottomWidth: 1, borderBottomColor: '#f1f5f9', backgroundColor: '#f8fafc' },
  title: { fontSize: 16, fontWeight: '900' },
  subtitle: { fontSize: 11, color: '#64748b', fontWeight: '700', marginTop: 2 },
  body: { flex: 1 },
  bodyContent: { padding: 16, paddingBottom: 40 },
  fieldLabel: { fontSize: 10, fontWeight: '900', color: '#64748b', letterSpacing: 0.8, marginBottom: 6, marginTop: 12 },
  tileWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  tileChip: { paddingHorizontal: 10, paddingVertical: 6, borderRadius: 999, borderWidth: 1, borderColor: '#cbd5e1', backgroundColor: '#f8fafc' },
  tileChipActive: { backgroundColor: BRAND[0], borderColor: BRAND[0] },
  tileChipText: { fontSize: 11, fontWeight: '700', color: '#475569' },
  tileChipTextActive: { color: '#ffffff' },
  customRow: { flexDirection: 'row', gap: 10, marginTop: 8 },
  input: { borderWidth: 1, borderColor: '#cbd5e1', borderRadius: 10, paddingHorizontal: 10, paddingVertical: 9, fontSize: 12, color: '#0f172a', backgroundColor: '#ffffff' },
  filterGrid: { flexDirection: 'row', gap: 10 },
  filterCell: { flex: 1, minWidth: 0 },
  destSuggestBox: { marginTop: 4, borderRadius: 10, borderWidth: 1, borderColor: '#cbd5e1', backgroundColor: '#ffffff', overflow: 'hidden' },
  destSuggestRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8, paddingHorizontal: 10, paddingVertical: 8, borderBottomWidth: 1, borderBottomColor: '#f1f5f9' },
  destSuggestText: { flex: 1, fontSize: 12, fontWeight: '600', color: '#0f172a' },
  destSuggestBadge: { backgroundColor: '#e2e8f0', borderRadius: 5, paddingHorizontal: 6, paddingVertical: 2 },
  destSuggestBadgeText: { fontSize: 9.5, fontWeight: '800', color: '#475569' },
  checkSectionBlue: { marginTop: 12, padding: 10, borderRadius: 12, backgroundColor: '#eff6ff', borderWidth: 1, borderColor: '#bfdbfe' },
  checkSectionNeutral: { marginTop: 10, padding: 10, borderRadius: 12, backgroundColor: '#f8fafc', borderWidth: 1, borderColor: '#e2e8f0' },
  checkSectionAmber: { marginTop: 10, padding: 10, borderRadius: 12, backgroundColor: '#fffbeb', borderWidth: 1, borderColor: '#fde68a' },
  checkSectionTitle: { fontSize: 10, fontWeight: '900', letterSpacing: 0.7, marginBottom: 8 },
  checkGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  checkPill: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 9, paddingVertical: 6, borderRadius: 8, borderWidth: 1, borderColor: '#cbd5e1', backgroundColor: '#ffffff' },
  checkPillBlue: { borderColor: '#3b82f6', backgroundColor: '#dbeafe' },
  checkPillIndigo: { borderColor: '#6366f1', backgroundColor: '#e0e7ff' },
  checkPillRose: { borderColor: '#f43f5e', backgroundColor: '#ffe4e6' },
  checkPillAmber: { borderColor: '#f59e0b', backgroundColor: '#fef3c7' },
  checkBox: { width: 15, height: 15, borderRadius: 4, borderWidth: 1.5, borderColor: '#94a3b8', alignItems: 'center', justifyContent: 'center', backgroundColor: '#ffffff' },
  checkBoxBlue: { borderColor: '#2563eb', backgroundColor: '#2563eb' },
  checkBoxIndigo: { borderColor: '#4f46e5', backgroundColor: '#4f46e5' },
  checkBoxRose: { borderColor: '#e11d48', backgroundColor: '#e11d48' },
  checkBoxAmber: { borderColor: '#d97706', backgroundColor: '#d97706' },
  checkMark: { color: '#ffffff', fontSize: 10, fontWeight: '900', lineHeight: 12 },
  checkLabel: { fontSize: 11, fontWeight: '700', color: '#334155' },
  resultWrap: { marginTop: 16 },
  kpiRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 12 },
  kpi: { flexGrow: 1, minWidth: '22%', backgroundColor: '#f8fafc', borderWidth: 1, borderColor: '#e2e8f0', borderRadius: 10, paddingVertical: 8, paddingHorizontal: 10 },
  kpiLabel: { fontSize: 8.5, fontWeight: '900', color: '#94a3b8', letterSpacing: 0.7 },
  kpiValue: { fontSize: 14, fontWeight: '900', color: '#1e293b', marginTop: 2 },
  tableHead: { flexDirection: 'row', backgroundColor: '#f1f5f9', borderRadius: 8, paddingVertical: 7, paddingHorizontal: 8, marginTop: 4 },
  th: { fontSize: 9, fontWeight: '900', color: '#64748b', letterSpacing: 0.6 },
  tr: { flexDirection: 'row', paddingVertical: 7, paddingHorizontal: 8, borderBottomWidth: 1, borderBottomColor: '#f1f5f9' },
  trAlt: { backgroundColor: '#f8fafc' },
  td: { fontSize: 11, color: '#0f172a', fontWeight: '600' },
  empty: { fontSize: 12, color: '#94a3b8', fontStyle: 'italic', paddingVertical: 16, textAlign: 'center' },
  note: { fontSize: 10, color: '#94a3b8', fontStyle: 'italic', marginTop: 8 },
  actionRow: { flexDirection: 'row', gap: 10, marginTop: 14, flexWrap: 'wrap' },
  sectionLabel: { fontSize: 10, fontWeight: '900', color: '#64748b', letterSpacing: 0.8, marginTop: 18, marginBottom: 2 },
  chipRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: 4 },
  chip: { paddingHorizontal: 10, paddingVertical: 6, borderRadius: 999, borderWidth: 1, borderColor: '#cbd5e1', backgroundColor: '#f8fafc' },
  chipOn: { backgroundColor: BRAND[0], borderColor: BRAND[0] },
  chipWa: { backgroundColor: '#16a34a', borderColor: '#16a34a' },
  chipEmail: { backgroundColor: '#2563eb', borderColor: '#2563eb' },
  chipText: { fontSize: 11, fontWeight: '700', color: '#475569' },
  chipTextOn: { color: '#ffffff' },
  sendBox: { marginTop: 8, padding: 12, borderRadius: 12, borderWidth: 1, borderColor: '#e2e8f0', backgroundColor: '#f8fafc' },
  placeholder: { alignItems: 'center', paddingVertical: 22, gap: 8 },
  placeholderText: { fontSize: 11.5, color: '#94a3b8', fontWeight: '600' },
  noticeBanner: { marginTop: 10, paddingHorizontal: 12, paddingVertical: 8, borderRadius: 10, borderWidth: 1 },
  noticeOk: { backgroundColor: '#ecfdf5', borderColor: '#a7f3d0' },
  noticeWarn: { backgroundColor: '#fffbeb', borderColor: '#fde68a' },
  noticeError: { backgroundColor: '#fef2f2', borderColor: '#fecaca' },
  noticeText: { fontSize: 11.5, fontWeight: '700', color: '#065f46' },
});
