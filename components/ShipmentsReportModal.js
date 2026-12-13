// components/ShipmentsReportModal.js — Tile-specific shipment reports.
// Web parity for GENIE_WEB jawaS/shipments-reports.js:
//   tile → period + branch/client/carrier + tile scope → summary + rows,
//   export as PDF / Excel / CSV / JSON, print, and send the report by
//   WhatsApp / Email (backend /api/shipments/report/export|send).

import React, { useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator, Modal, Platform, ScrollView, Share, StyleSheet,
  Text, TextInput, TouchableOpacity, View,
} from 'react-native';
import * as Print from 'expo-print';
import { File as FSFile, Paths } from 'expo-file-system';
import * as Sharing from 'expo-sharing';
import Dropdown from './Dropdown';
import Button from './Button';
import GradientText from './GradientText';
import { GradientGlyph } from './icons';
import { useToast } from './Toast';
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

function buildCsv(rows, b2b2cMap) {
  const header = ['AWB', 'Reference', 'Client', 'Consignor', 'Consignee', 'Order Date', 'Status', 'Weight', 'Value', 'COD', 'ToPay', 'Carrier', 'Branch'];
  const esc = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`;
  const lines = rows.map((o) => [
    o.AWB_NUMBER, o.REFERENCE, o.CODE,
    b2b2cMap[o.CONSIGNOR]?.NAME || o.CONSIGNOR,
    b2b2cMap[o.CONSIGNEE]?.NAME || o.CONSIGNEE,
    fmtDate(o.ORDER_DATE, 'date'), o.__state || '',
    o.WEIGHT, o.VALUE, o.COD, o.TOPAY, o.CARRIER, o.BRANCH,
  ].map(esc).join(','));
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
}) {
  const [tile, setTile] = useState(initialTile);
  const [period, setPeriod] = useState('30d');
  const [start, setStart] = useState('');
  const [end, setEnd] = useState('');
  const [branch, setBranch] = useState('');
  const [client, setClient] = useState('');
  const [carrier, setCarrier] = useState('');
  const [scope, setScope] = useState('');
  const [generated, setGenerated] = useState(false);
  const [sendWa, setSendWa] = useState(false);
  const [sendEmail, setSendEmail] = useState(false);
  const [sendFormats, setSendFormats] = useState(['pdf']);
  const [sendMobile, setSendMobile] = useState('');
  const [sendEmailAddr, setSendEmailAddr] = useState('');
  const [busy, setBusy] = useState('');
  const showToast = useToast();

  const scopeOptions = SCOPES[tile] || null;

  useEffect(() => {
    if (!visible) return;
    setTile(initialTile || 'all');
    setGenerated(false);
    setScope('');
    setSendWa(false);
    setSendEmail(false);
    setSendFormats(['pdf']);
    setSendMobile('');
    setSendEmailAddr('');
  }, [visible, initialTile]);

  useEffect(() => {
    setScope(SCOPES[tile]?.[0]?.value || '');
  }, [tile]);

  const stateOf = (o) => normalizeState(shipmentsMap[o?.REFERENCE]?.state || shipmentsMap[o?.REFERENCE]?.STATE || o?.STATE || o?.state || 'pending');
  const hasPod = (ref) => (uploadsMap[ref] || []).some(u => String(u.UPLOAD_TYPE || '').toUpperCase() === 'POD');

  const branchOptions = useMemo(() => [{ value: '', label: 'All branches' }, ...[...new Set(orders.map(o => o.BRANCH).filter(Boolean))].sort().map(v => ({ value: v, label: branchesMap[v]?.BRANCH_NAME || branchesMap[v]?.NAME || v }))], [orders, branchesMap]);
  const clientOptions = useMemo(() => [{ value: '', label: 'All clients' }, ...[...new Set(orders.map(o => o.CODE).filter(Boolean))].sort().map(v => ({ value: v, label: v }))], [orders]);
  const carrierOptions = useMemo(() => [{ value: '', label: 'All carriers' }, ...[...new Set(orders.map(o => o.CARRIER).filter(Boolean))].sort().map(v => ({ value: v, label: carriersMap[v]?.COMPANY_NAME || carriersMap[v] || v }))], [orders, carriersMap]);

  const report = useMemo(() => {
    if (!generated) return null;
    const { startMs, endMs } = periodRange(period, start, end);
    const rows = [];

    for (const o of orders) {
      const ms = orderMs(o);
      if ((startMs && ms < startMs) || (endMs && ms > endMs)) continue;
      if (branch && String(o.BRANCH ?? '') !== branch) continue;
      if (client && String(o.CODE ?? '') !== client) continue;
      if (carrier && String(o.CARRIER ?? '') !== carrier) continue;

      const state = stateOf(o);
      const del = isDelivered(state);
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
      return acc;
    }, { total: 0, delivered: 0, value: 0, cod: 0 });

    return { rows, summary };
  }, [generated, orders, tile, period, start, end, branch, client, carrier, scope, shipmentsMap, uploadsMap]);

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
    ].filter(Boolean).join(' · ') || 'All Filters';
    const title = `${tileLabel} Report`;
    return {
      title,
      period_text: periodLabel,
      filter_summary: filterSummary,
      filename_base: safeFilename(`${title}_${periodLabel}`),
      is_tat_report: tile === 'overduetat',
      amount_mode: 'total',
      detail_groups: tile === 'overduetat' ? ['tat'] : [],
      kpis: [
        { label: 'Shipments', value: String(report.summary.total) },
        { label: 'Delivered', value: String(report.summary.delivered) },
        { label: 'Value', value: money(report.summary.value) },
        { label: 'COD', value: money(report.summary.cod) },
      ],
      rows: report.rows.map((o) => ({ ...o, _REPORT_STATUS: String(o.__state || '').toUpperCase() })),
      meta: { report: title, period: periodLabel, filters: filterSummary },
    };
  }, [report, period, scope, scopeOptions, branch, client, carrier, tileLabel, money]);

  const sendHeaders = () => {
    const token = reportToken();
    return { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) };
  };

  const saveNativeFile = async (buffer, filename, mime) => {
    const dest = new FSFile(Paths.cache, filename);
    if (dest.exists) dest.delete();
    dest.writeBytes(new Uint8Array(buffer));
    if (await Sharing.isAvailableAsync()) {
      await Sharing.shareAsync(dest.uri, { mimeType: mime, dialogTitle: filename });
    } else {
      showToast({ title: 'Saved', msg: dest.uri, tone: 'success' });
    }
  };

  const exportReport = async (format) => {
    if (!reportMeta || busy) return;
    const fmt = EXPORT_FORMATS.find(f => f.value === format) || EXPORT_FORMATS[0];
    setBusy(fmt.value);
    try {
      const res = await fetch(`${API_BASE}/api/shipments/report/export`, {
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
      showToast({ title: `${fmt.label} exported`, msg: filename, tone: 'success' });
    } catch (err) {
      if (fmt.value === 'csv') {
        await downloadCsv();
        showToast({ title: 'CSV exported', msg: 'Local fallback file', tone: 'warning' });
      } else {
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
      const res = await fetch(`${API_BASE}/api/shipments/report/send`, {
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
    const csv = buildCsv(report.rows, b2b2cMap);
    const name = `${tileLabel.replace(/[^\w]+/g, '-')}-report.csv`;
    if (Platform.OS === 'web' && typeof document !== 'undefined') {
      const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url; a.download = name; a.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    } else {
      await Share.share({ message: csv, title: name });
    }
  };

  const printReport = async () => {
    if (!report) return;
    const rowsHtml = report.rows.slice(0, 500).map(o => `
      <tr>
        <td>${o.AWB_NUMBER || '—'}</td>
        <td>${o.REFERENCE || '—'}</td>
        <td>${o.CODE || '—'}</td>
        <td>${fmtDate(o.ORDER_DATE, 'date')}</td>
        <td>${(o.__state || '').toUpperCase()}</td>
        <td style="text-align:right">${parseFloat(o.VALUE || 0).toFixed(2)}</td>
      </tr>`).join('');
    const html = `<!DOCTYPE html><html><head><meta charset="utf-8"><title>${tileLabel} report</title>
      <style>body{font-family:Inter,Arial,sans-serif;padding:18px;color:#0f172a}h1{font-size:18px;margin:0 0 2px}
      p.meta{font-size:11px;color:#64748b;margin:0 0 12px}table{border-collapse:collapse;width:100%;font-size:11px}
      th{background:#f1f5f9;text-align:left;padding:6px;border:1px solid #e2e8f0}
      td{padding:5px 6px;border:1px solid #e2e8f0}</style></head><body>
      <h1>${tileLabel} — Shipments Report</h1>
      <p class="meta">${report.summary.total} shipments · Delivered ${report.summary.delivered} · Value ${money(report.summary.value)} · COD ${money(report.summary.cod)}</p>
      <table><thead><tr><th>AWB</th><th>Reference</th><th>Client</th><th>Date</th><th>Status</th><th>Value</th></tr></thead>
      <tbody>${rowsHtml}</tbody></table></body></html>`;
    try {
      if (Platform.OS === 'web') docgen.openDocInNewTab(`${tileLabel} Report`, html);
      else await Print.printAsync({ html });
    } catch (_) { /* user cancelled */ }
  };

  if (!visible) return null;

  return (
    <Modal visible animationType="slide" transparent onRequestClose={onClose}>
      <View style={styles.overlay}>
        <TouchableOpacity style={styles.backdrop} activeOpacity={1} onPress={onClose} />
        <View style={styles.sheet}>
          <View style={styles.header}>
            <GradientGlyph name="chart-bar" size={22} colors={BRAND} />
            <View style={{ flex: 1, minWidth: 0 }}>
              <GradientText colors={BRAND} style={styles.title} numberOfLines={1}>Shipments Reports</GradientText>
              <Text style={styles.subtitle} numberOfLines={1}>Report scope: {tileLabel}</Text>
            </View>
            <Button variant="tint" size="sm" iconOnly icon="close" onPress={onClose} accessibilityLabel="Close reports" />
          </View>

          <ScrollView style={styles.body} contentContainerStyle={styles.bodyContent} keyboardShouldPersistTaps="handled">
            <Text style={styles.fieldLabel}>REPORT TILE</Text>
            <View style={styles.tileWrap}>
              {REPORT_TILES.map(t => (
                <TouchableOpacity
                  key={t.id}
                  style={[styles.tileChip, tile === t.id && styles.tileChipActive]}
                  onPress={() => setTile(t.id)}
                >
                  <Text style={[styles.tileChipText, tile === t.id && styles.tileChipTextActive]}>{t.label}</Text>
                </TouchableOpacity>
              ))}
            </View>

            <Dropdown label="PERIOD" value={period} options={PERIODS} onChange={setPeriod} />
            {period === 'custom' ? (
              <View style={styles.customRow}>
                <View style={{ flex: 1 }}>
                  <Text style={styles.fieldLabel}>START DATE</Text>
                  <TextInput style={styles.input} value={start} onChangeText={setStart} placeholder="YYYY-MM-DD" placeholderTextColor="#94a3b8" />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={styles.fieldLabel}>END DATE</Text>
                  <TextInput style={styles.input} value={end} onChangeText={setEnd} placeholder="YYYY-MM-DD" placeholderTextColor="#94a3b8" />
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
            <Dropdown label="CARRIER" value={carrier} options={carrierOptions} onChange={setCarrier} searchable />

            <Button variant="primary" size="md" icon="chart-bar" label="Generate Report" onPress={() => setGenerated(true)} style={{ marginTop: 14 }} />

            {report ? (
              <View style={styles.resultWrap}>
                <View style={styles.kpiRow}>
                  <View style={styles.kpi}><Text style={styles.kpiLabel}>ROWS</Text><Text style={styles.kpiValue}>{report.summary.total}</Text></View>
                  <View style={styles.kpi}><Text style={styles.kpiLabel}>DELIVERED</Text><Text style={styles.kpiValue}>{report.summary.delivered}</Text></View>
                  <View style={styles.kpi}><Text style={styles.kpiLabel}>VALUE</Text><Text style={styles.kpiValue} numberOfLines={1}>{money(report.summary.value)}</Text></View>
                  <View style={styles.kpi}><Text style={styles.kpiLabel}>COD</Text><Text style={styles.kpiValue} numberOfLines={1}>{money(report.summary.cod)}</Text></View>
                </View>

                <View style={styles.tableHead}>
                  <Text style={[styles.th, { flex: 1.4 }]}>AWB</Text>
                  <Text style={[styles.th, { flex: 1.2 }]}>REF</Text>
                  <Text style={[styles.th, { flex: 0.8 }]}>DATE</Text>
                  <Text style={[styles.th, { flex: 1, textAlign: 'right' }]}>VALUE</Text>
                </View>
                {report.rows.length ? report.rows.slice(0, 300).map((o, i) => (
                  <View key={o.REFERENCE || i} style={[styles.tr, i % 2 === 1 && styles.trAlt]}>
                    <Text style={[styles.td, { flex: 1.4 }]} numberOfLines={1}>{o.AWB_NUMBER || '—'}</Text>
                    <Text style={[styles.td, { flex: 1.2 }]} numberOfLines={1}>{o.REFERENCE || '—'}</Text>
                    <Text style={[styles.td, { flex: 0.8 }]} numberOfLines={1}>{fmtDate(o.ORDER_DATE, 'date')}</Text>
                    <Text style={[styles.td, { flex: 1, textAlign: 'right' }]} numberOfLines={1}>{money(o.VALUE)}</Text>
                  </View>
                )) : <Text style={styles.empty}>No shipments match this report.</Text>}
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
        </View>
      </View>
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
});
