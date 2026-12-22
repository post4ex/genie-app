// components/ShipmentsAnalyticsModal.js — Interactive Shipments & Orders
// Analytics pullup modal. Computes all KPIs, lifecycle funnel, TAT/SLA compliance,
// carrier & mode performance, billing/POD/COD risk mix, daily booking vs delivery
// trend, top clients, and top destinations locally from synced orders + shipments.

import React, { useEffect, useMemo, useState } from 'react';
import {
  Modal,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Dropdown from './Dropdown';
import Button from './Button';
import GradientText from './GradientText';
import { GradientGlyph } from './icons';
import LoadingOverlay from './LoadingOverlay';
import { fmtDate, parseDate } from '../utils/formatIST';

const ANALYTICS_GRAD = ['#0ea5e9', '#6366f1'];

const PERIOD_OPTIONS = [
  { value: '7d', label: 'Last 7 Days' },
  { value: '30d', label: 'Last 30 Days' },
  { value: '90d', label: 'Last 90 Days' },
  { value: 'fy', label: 'This FY' },
  { value: 'today', label: 'Today' },
  { value: 'all', label: 'All Time' },
];

const normalizeState = (v) => String(v || '').trim().toLowerCase().replace(/[\s_-]+/g, '');
const isDeliveredState = (st) => st === 'delivered' || st === 'likelydelivered';
const money = (n) => `₹${Math.round(Number(n || 0)).toLocaleString('en-IN')}`;
const pct = (part, total) => (total > 0 ? Math.round((part / total) * 100) : 0);

function periodStartMs(period) {
  const now = new Date();
  if (period === 'today') {
    const d = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    return d.getTime();
  }
  if (period === '7d') return Date.now() - 7 * 86_400_000;
  if (period === '30d') return Date.now() - 30 * 86_400_000;
  if (period === '90d') return Date.now() - 90 * 86_400_000;
  if (period === 'fy') {
    const fyYear = now.getMonth() >= 3 ? now.getFullYear() : now.getFullYear() - 1;
    return new Date(fyYear, 3, 1).getTime();
  }
  return 0;
}

export default function ShipmentsAnalyticsModal({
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
  isStaffPlus = false,
  onOpenTile = null,
  onOpenReport = null,
}) {
  const insets = useSafeAreaInsets();
  const [period, setPeriod] = useState('30d');
  const [branch, setBranch] = useState('ALL');
  const [client, setClient] = useState('ALL');
  const [carrier, setCarrier] = useState('ALL');
  const [mode, setMode] = useState('ALL');
  const [scopeTile, setScopeTile] = useState(initialTile || 'all');
  const [computing, setComputing] = useState(false);

  useEffect(() => {
    if (visible) {
      setScopeTile(initialTile && initialTile !== 'reports' && initialTile !== 'analytics' ? initialTile : 'all');
    }
  }, [visible, initialTile]);

  useEffect(() => {
    if (!visible) return undefined;
    setComputing(true);
    const t = setTimeout(() => setComputing(false), 120);
    return () => clearTimeout(t);
  }, [visible, period, branch, client, carrier, mode, scopeTile]);

  const branchOptions = useMemo(() => {
    const set = new Set();
    orders.forEach((o) => { if (o?.BRANCH) set.add(String(o.BRANCH).trim()); });
    return [{ value: 'ALL', label: 'All Branches' }, ...Array.from(set).sort().map((b) => ({
      value: b,
      label: branchesMap?.[b]?.BRANCH_NAME ? `${b} — ${branchesMap[b].BRANCH_NAME}` : b,
    }))];
  }, [orders, branchesMap]);

  const clientOptions = useMemo(() => {
    const set = new Set();
    orders.forEach((o) => { if (o?.CODE) set.add(String(o.CODE).trim()); });
    return [{ value: 'ALL', label: 'All Clients' }, ...Array.from(set).sort().map((c) => ({ value: c, label: c }))];
  }, [orders]);

  const carrierOptions = useMemo(() => {
    const set = new Set();
    orders.forEach((o) => { if (o?.CARRIER) set.add(String(o.CARRIER).trim()); });
    return [{ value: 'ALL', label: 'All Carriers' }, ...Array.from(set).sort().map((c) => ({
      value: c,
      label: carriersMap?.[c]?.COMPANY_NAME || carriersMap?.[c]?.NAME || c,
    }))];
  }, [orders, carriersMap]);

  const modeOptions = useMemo(() => {
    const set = new Set();
    orders.forEach((o) => { if (o?.MODE) set.add(String(o.MODE).trim()); });
    return [{ value: 'ALL', label: 'All Modes' }, ...Array.from(set).sort().map((m) => ({
      value: m,
      label: modesMap?.[m]?.MODE_NAME || modesMap?.[m]?.NAME || m,
    }))];
  }, [orders, modesMap]);

  const analytics = useMemo(() => {
    const minMs = periodStartMs(period);
    const nowMs = Date.now();
    const oneMonthAgoMs = nowMs - 30 * 86_400_000;

    const getOrderState = (o) => {
      const sh = shipmentsMap?.[o?.REFERENCE];
      if (sh?.state) return normalizeState(sh.state);
      if (sh?.STATE) return normalizeState(sh.STATE);
      if (o?.DELIVERY_DATE) return 'delivered';
      if (o?.AWB_NUMBER && o?.CARRIER) return 'intransit';
      return 'booked';
    };

    const hasPod = (o) => {
      const ups = uploadsMap?.[o?.REFERENCE] || uploadsMap?.[o?.AWB_NUMBER] || [];
      return ups.some((u) => String(u?.UPLOAD_TYPE || '').toUpperCase() === 'POD');
    };

    const rows = [];
    for (const o of orders) {
      if (!o) continue;
      const ordMs = parseDate(o.ORDER_DATE)?.getTime() || Number(o.TIME_STAMP || 0) || 0;
      if (minMs > 0 && ordMs < minMs) continue;
      if (branch !== 'ALL' && String(o.BRANCH || '').trim() !== branch) continue;
      if (client !== 'ALL' && String(o.CODE || '').trim() !== client) continue;
      if (carrier !== 'ALL' && String(o.CARRIER || '').trim() !== carrier) continue;
      if (mode !== 'ALL' && String(o.MODE || '').trim() !== mode) continue;

      const st = getOrderState(o);
      const del = isDeliveredState(st);
      const tat = parseInt(o.TAT, 10) || 0;
      const dueMs = tat > 0 && ordMs > 0 ? ordMs + tat * 86_400_000 : 0;
      const isOverdueActive = !del && dueMs > 0 && dueMs < nowMs && dueMs >= oneMonthAgoMs;
      const podOk = hasPod(o);
      const val = parseFloat(o.VALUE || 0) || 0;
      const wt = parseFloat(o.WEIGHT || 0) || 0;
      const chgWt = parseFloat(o.CHG_WT || o.WEIGHT || 0) || 0;
      const totalAmt = parseFloat(o.TOTAL || o.FRIGHT || 0) || 0;
      const codAmt = parseFloat(o.COD || 0) || 0;
      const isTopay = String(o.TOPAY || '').trim().toLowerCase() === 'yes';

      if (scopeTile === 'delivered' && !del) continue;
      if (scopeTile === 'ofd' && st !== 'outfordelivery') continue;
      if (scopeTile === 'intransit' && st !== 'intransit') continue;
      if (scopeTile === 'exceptions' && st !== 'exception') continue;
      if (scopeTile === 'overduetat' && !isOverdueActive) continue;
      if (scopeTile === 'pending-pod' && (!del || podOk)) continue;
      if (scopeTile === 'cod' && (codAmt <= 0 || del)) continue;
      if (scopeTile === 'topay' && (!isTopay || del)) continue;
      if (scopeTile === 'highvalue' && (val <= 100000 || del)) continue;
      if (scopeTile === 'heavy' && (wt <= 25 || del)) continue;

      const delMs = del ? (parseDate(o.DELIVERY_DATE || shDate(shipmentsMap?.[o.REFERENCE]) || '')?.getTime() || 0) : 0;
      const deliveryDays = del && ordMs > 0 && delMs >= ordMs ? (delMs - ordMs) / 86_400_000 : null;
      const onTime = del && dueMs > 0 && delMs > 0 ? delMs <= dueMs : null;
      const delayDays = dueMs > 0 && (del ? delMs : nowMs) > dueMs
        ? ((del ? delMs : nowMs) - dueMs) / 86_400_000
        : 0;

      rows.push({
        o,
        ordMs,
        delMs,
        st,
        del,
        isOverdueActive,
        podOk,
        val,
        wt,
        chgWt,
        totalAmt,
        codAmt,
        isTopay,
        deliveryDays,
        onTime,
        delayDays,
        isUnassigned: (!String(o.AWB_NUMBER || '').trim() || !String(o.CARRIER || '').trim()) && !del,
      });
    }

    const total = rows.length;
    let delivered = 0;
    let ofd = 0;
    let intransit = 0;
    let exception = 0;
    let rto = 0;
    let booked = 0;
    let overdueActive = 0;
    let onTimeCount = 0;
    let lateDelCount = 0;
    let slaEvaluated = 0;
    let sumDelDays = 0;
    let countDelDays = 0;
    let sumDelayDays = 0;
    let countDelay = 0;
    let sumTotalAmt = 0;
    let sumChgWt = 0;
    let billedCount = 0;
    let billedAmt = 0;
    let unbilledCount = 0;
    let unbilledAmt = 0;
    let podUploaded = 0;
    let podPending = 0;
    let codActiveCount = 0;
    let codActiveAmt = 0;
    let topayActiveCount = 0;
    let topayActiveAmt = 0;
    let highValueCount = 0;
    let heavyCount = 0;

    const carrierStats = new Map();
    const modeStats = new Map();
    const clientStats = new Map();
    const destStats = new Map();

    // Daily trend for last 14 days
    const dayBuckets = new Map();
    for (let i = 13; i >= 0; i--) {
      const d = new Date(nowMs - i * 86_400_000);
      const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
      dayBuckets.set(key, {
        key,
        label: `${String(d.getDate()).padStart(2, '0')}/${String(d.getMonth() + 1).padStart(2, '0')}`,
        booked: 0,
        delivered: 0,
      });
    }

    for (const r of rows) {
      const { o, st, del } = r;
      if (del) {
        delivered++;
        if (r.podOk) podUploaded++;
        else podPending++;
      } else if (st === 'outfordelivery') ofd++;
      else if (st === 'exception') exception++;
      else if (st === 'rto') rto++;
      else if (st === 'intransit') intransit++;
      else booked++;

      if (r.isOverdueActive) overdueActive++;
      if (r.onTime !== null) {
        slaEvaluated++;
        if (r.onTime) onTimeCount++;
        else lateDelCount++;
      }
      if (r.deliveryDays !== null) {
        sumDelDays += r.deliveryDays;
        countDelDays++;
      }
      if (r.delayDays > 0) {
        sumDelayDays += r.delayDays;
        countDelay++;
      }

      sumTotalAmt += r.totalAmt;
      sumChgWt += r.chgWt;

      if (String(o.INV_NUMBER || '').trim()) {
        billedCount++;
        billedAmt += r.totalAmt;
      } else {
        unbilledCount++;
        unbilledAmt += r.totalAmt;
      }

      if (!del && r.codAmt > 0) {
        codActiveCount++;
        codActiveAmt += r.codAmt;
      }
      if (!del && r.isTopay) {
        topayActiveCount++;
        topayActiveAmt += r.totalAmt;
      }
      if (!del && r.val > 100000) highValueCount++;
      if (!del && r.wt > 25) heavyCount++;

      // Carrier breakdown
      const carKey = String(o.CARRIER || 'Unassigned').trim() || 'Unassigned';
      const carRec = carrierStats.get(carKey) || {
        key: carKey,
        name: carriersMap?.[carKey]?.COMPANY_NAME || carriersMap?.[carKey]?.NAME || carKey,
        total: 0,
        delivered: 0,
        issues: 0,
        onTime: 0,
        slaTotal: 0,
        wt: 0,
      };
      carRec.total++;
      if (del) carRec.delivered++;
      if (st === 'exception' || st === 'rto') carRec.issues++;
      if (r.onTime !== null) {
        carRec.slaTotal++;
        if (r.onTime) carRec.onTime++;
      }
      carRec.wt += r.chgWt;
      carrierStats.set(carKey, carRec);

      // Mode breakdown
      const modeKey = String(o.MODE || 'Other').trim() || 'Other';
      const modeRec = modeStats.get(modeKey) || {
        key: modeKey,
        name: modesMap?.[modeKey]?.MODE_NAME || modesMap?.[modeKey]?.NAME || modeKey,
        total: 0,
        wt: 0,
      };
      modeRec.total++;
      modeRec.wt += r.chgWt;
      modeStats.set(modeKey, modeRec);

      // Client breakdown
      const cliKey = String(o.CODE || 'UNKNOWN').trim() || 'UNKNOWN';
      const cliRec = clientStats.get(cliKey) || { key: cliKey, total: 0, delivered: 0, amt: 0, wt: 0 };
      cliRec.total++;
      if (del) cliRec.delivered++;
      cliRec.amt += r.totalAmt;
      cliRec.wt += r.chgWt;
      clientStats.set(cliKey, cliRec);

      // Destination breakdown
      const cnee = b2b2cMap?.[o.CONSIGNEE] || {};
      const destKey = String(o.DEST_CITY || cnee.CITY || o.DEST_PINCODE || 'Unknown').trim().toUpperCase();
      const destRec = destStats.get(destKey) || { key: destKey, total: 0, issues: 0, overdue: 0 };
      destRec.total++;
      if (st === 'exception' || st === 'rto') destRec.issues++;
      if (r.isOverdueActive) destRec.overdue++;
      destStats.set(destKey, destRec);

      // Daily trend
      if (r.ordMs > 0) {
        const d = new Date(r.ordMs);
        const k = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
        const bucket = dayBuckets.get(k);
        if (bucket) bucket.booked++;
      }
      if (r.delMs > 0) {
        const d = new Date(r.delMs);
        const k = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
        const bucket = dayBuckets.get(k);
        if (bucket) bucket.delivered++;
      }
    }

    const topCarriers = Array.from(carrierStats.values()).sort((a, b) => b.total - a.total).slice(0, 6);
    const topModes = Array.from(modeStats.values()).sort((a, b) => b.total - a.total);
    const topClients = Array.from(clientStats.values()).sort((a, b) => b.total - a.total).slice(0, 5);
    const topDestinations = Array.from(destStats.values()).sort((a, b) => b.total - a.total).slice(0, 5);
    const trend = Array.from(dayBuckets.values());
    const trendMax = Math.max(1, ...trend.map((d) => Math.max(d.booked, d.delivered)));

    return {
      total,
      delivered,
      active: total - delivered,
      ofd,
      intransit,
      booked,
      exception,
      rto,
      overdueActive,
      slaPct: slaEvaluated > 0 ? Math.round((onTimeCount / slaEvaluated) * 100) : null,
      onTimeCount,
      lateDelCount,
      avgDelDays: countDelDays > 0 ? (sumDelDays / countDelDays).toFixed(1) : '—',
      avgDelayDays: countDelay > 0 ? (sumDelayDays / countDelay).toFixed(1) : '0.0',
      sumTotalAmt,
      sumChgWt,
      billedCount,
      billedAmt,
      unbilledCount,
      unbilledAmt,
      podUploaded,
      podPending,
      codActiveCount,
      codActiveAmt,
      topayActiveCount,
      topayActiveAmt,
      highValueCount,
      heavyCount,
      topCarriers,
      topModes,
      topClients,
      topDestinations,
      trend,
      trendMax,
    };
  }, [orders, shipmentsMap, uploadsMap, b2b2cMap, carriersMap, modesMap, period, branch, client, carrier, mode, scopeTile]);

  const lifecycleBars = [
    { key: 'delivered', label: 'Delivered', count: analytics.delivered, color: '#16a34a', tile: 'delivered' },
    { key: 'ofd', label: 'Out for Delivery', count: analytics.ofd, color: '#2563eb', tile: 'ofd' },
    { key: 'intransit', label: 'In Transit', count: analytics.intransit, color: '#f59e0b', tile: 'intransit' },
    { key: 'booked', label: 'Booked / Unassigned', count: analytics.booked, color: '#64748b', tile: 'all' },
    { key: 'exception', label: 'Exception', count: analytics.exception, color: '#dc2626', tile: 'exceptions' },
    { key: 'rto', label: 'RTO', count: analytics.rto, color: '#be123c', tile: 'exceptions' },
  ];

  return (
    <Modal visible={visible} animationType="slide" transparent statusBarTranslucent onRequestClose={onClose}>
      <View style={styles.overlay}>
        <TouchableOpacity style={styles.backdrop} activeOpacity={1} onPress={onClose} />
        <View style={[styles.sheet, { paddingBottom: Math.max(insets.bottom, 12) }]}>
          {/* Header */}
          <View style={styles.header}>
            <View style={styles.headerLeft}>
              <GradientGlyph name="chart-line" size={22} colors={ANALYTICS_GRAD} />
              <View style={{ flex: 1 }}>
                <GradientText colors={ANALYTICS_GRAD} style={styles.title} numberOfLines={1}>
                  Shipments Analytics
                </GradientText>
                <Text style={styles.subtitle} numberOfLines={1}>
                  {analytics.total} shipments · {scopeTile === 'all' ? 'All Categories' : `Tile: ${scopeTile}`}
                </Text>
              </View>
            </View>
            <View style={styles.headerActions}>
              {onOpenReport ? (
                <Button
                  variant="secondary"
                  size="sm"
                  icon="chart-bar"
                  label="Report"
                  onPress={() => onOpenReport(scopeTile)}
                />
              ) : null}
              <Button variant="tint" size="sm" iconOnly icon="close" onPress={onClose} accessibilityLabel="Close analytics" />
            </View>
          </View>

          {/* Body (strictly between Header and Footer) */}
          <View style={{ flex: 1, position: 'relative' }}>
            <ScrollView style={styles.body} contentContainerStyle={styles.bodyContent} showsVerticalScrollIndicator={false}>
              {/* Filter Bar */}
              <View style={styles.filterCard}>
                <View style={styles.filterRow}>
                  <View style={{ flex: 1 }}>
                    <Dropdown label="Period" value={period} options={PERIOD_OPTIONS} onChange={setPeriod} />
                  </View>
                  <View style={{ flex: 1 }}>
                    <Dropdown label="Branch" value={branch} options={branchOptions} onChange={setBranch} />
                  </View>
                </View>
                <View style={styles.filterRow}>
                  {isStaffPlus ? (
                    <View style={{ flex: 1 }}>
                      <Dropdown label="Client" value={client} options={clientOptions} onChange={setClient} />
                    </View>
                  ) : null}
                  <View style={{ flex: 1 }}>
                    <Dropdown label="Carrier" value={carrier} options={carrierOptions} onChange={setCarrier} />
                  </View>
                  <View style={{ flex: 1 }}>
                    <Dropdown label="Mode" value={mode} options={modeOptions} onChange={setMode} />
                  </View>
                </View>
              </View>

              {/* Section 1: Executive KPI Strip */}
              <View style={styles.kpiGrid}>
                <View style={[styles.kpiCard, { borderColor: '#bae6fd', backgroundColor: '#f0f9ff' }]}>
                  <Text style={styles.kpiLabel}>TOTAL</Text>
                  <Text style={[styles.kpiValue, { color: '#0369a1' }]}>{analytics.total}</Text>
                  <Text style={styles.kpiSub}>{analytics.active} active</Text>
                </View>
                <View style={[styles.kpiCard, { borderColor: '#bbf7d0', backgroundColor: '#f0fdf4' }]}>
                  <Text style={styles.kpiLabel}>DELIVERED</Text>
                  <Text style={[styles.kpiValue, { color: '#15803d' }]}>{pct(analytics.delivered, analytics.total)}%</Text>
                  <Text style={styles.kpiSub}>{analytics.delivered} orders</Text>
                </View>
                <View style={[styles.kpiCard, { borderColor: '#ddd6fe', backgroundColor: '#f5f3ff' }]}>
                  <Text style={styles.kpiLabel}>ON-TIME SLA</Text>
                  <Text style={[styles.kpiValue, { color: '#6d28d9' }]}>
                    {analytics.slaPct !== null ? `${analytics.slaPct}%` : '—'}
                  </Text>
                  <Text style={styles.kpiSub}>Avg {analytics.avgDelDays}d</Text>
                </View>
                <View style={[styles.kpiCard, { borderColor: '#fecaca', backgroundColor: '#fef2f2' }]}>
                  <Text style={styles.kpiLabel}>OVERDUE TAT</Text>
                  <Text style={[styles.kpiValue, { color: '#b91c1c' }]}>{analytics.overdueActive}</Text>
                  <Text style={styles.kpiSub}>Avg +{analytics.avgDelayDays}d</Text>
                </View>
                <View style={[styles.kpiCard, { borderColor: '#fde68a', backgroundColor: '#fffbeb' }]}>
                  <Text style={styles.kpiLabel}>CHG WEIGHT</Text>
                  <Text style={[styles.kpiValue, { color: '#b45309' }]}>{Math.round(analytics.sumChgWt)} kg</Text>
                  <Text style={styles.kpiSub}>Total load</Text>
                </View>
                {isStaffPlus ? (
                  <View style={[styles.kpiCard, { borderColor: '#c7d2fe', backgroundColor: '#eef2ff' }]}>
                    <Text style={styles.kpiLabel}>REVENUE</Text>
                    <Text style={[styles.kpiValue, { color: '#3730a3' }]} numberOfLines={1}>
                      {money(analytics.sumTotalAmt)}
                    </Text>
                    <Text style={styles.kpiSub}>{analytics.unbilledCount} unbilled</Text>
                  </View>
                ) : null}
              </View>

              {/* Section 2: Lifecycle Funnel */}
              <View style={styles.sectionCard}>
                <Text style={styles.sectionTitle}>LIFECYCLE FUNNEL (TAP TO OPEN)</Text>
                {lifecycleBars.map((b) => {
                  const share = pct(b.count, analytics.total);
                  return (
                    <TouchableOpacity
                      key={b.key}
                      activeOpacity={0.75}
                      style={styles.barRow}
                      onPress={() => onOpenTile?.(b.tile)}
                    >
                      <View style={styles.barTop}>
                        <Text style={styles.barLabel}>{b.label}</Text>
                        <Text style={styles.barVal}>{b.count} ({share}%)</Text>
                      </View>
                      <View style={styles.barTrack}>
                        <View style={[styles.barFill, { width: `${Math.max(share, b.count > 0 ? 3 : 0)}%`, backgroundColor: b.color }]} />
                      </View>
                    </TouchableOpacity>
                  );
                })}
              </View>

              {/* Section 3: Daily Booking vs Delivery Trend (14D) */}
              <View style={styles.sectionCard}>
                <View style={styles.sectionHeadRow}>
                  <Text style={styles.sectionTitle}>14-DAY TREND (BOOKED VS DELIVERED)</Text>
                  <View style={styles.legendRow}>
                    <View style={[styles.legendDot, { backgroundColor: '#0ea5e9' }]} />
                    <Text style={styles.legendText}>Booked</Text>
                    <View style={[styles.legendDot, { backgroundColor: '#16a34a', marginLeft: 8 }]} />
                    <Text style={styles.legendText}>Delivered</Text>
                  </View>
                </View>
                <View style={styles.trendChart}>
                  {analytics.trend.map((d) => {
                    const bH = Math.round((d.booked / analytics.trendMax) * 58);
                    const dH = Math.round((d.delivered / analytics.trendMax) * 58);
                    return (
                      <View key={d.key} style={styles.trendCol}>
                        <View style={styles.trendBars}>
                          <View style={[styles.trendBar, { height: Math.max(2, bH), backgroundColor: '#0ea5e9' }]} />
                          <View style={[styles.trendBar, { height: Math.max(2, dH), backgroundColor: '#16a34a' }]} />
                        </View>
                        <Text style={styles.trendLbl}>{d.label.slice(0, 2)}</Text>
                      </View>
                    );
                  })}
                </View>
              </View>

              {/* Section 4: TAT, Billing, POD & Risk Mix */}
              <View style={styles.sectionCard}>
                <Text style={styles.sectionTitle}>SLA, BILLING &amp; RISK COMPLIANCE</Text>
                <View style={styles.riskGrid}>
                  <TouchableOpacity style={styles.riskChip} onPress={() => onOpenTile?.('pending-pod')}>
                    <Text style={styles.riskLabel}>Pending POD</Text>
                    <Text style={[styles.riskVal, { color: '#7c3aed' }]}>{analytics.podPending}</Text>
                    <Text style={styles.riskSub}>{pct(analytics.podUploaded, analytics.delivered)}% POD done</Text>
                  </TouchableOpacity>
                  <TouchableOpacity style={styles.riskChip} onPress={() => onOpenTile?.('overduetat')}>
                    <Text style={styles.riskLabel}>TAT Overdue</Text>
                    <Text style={[styles.riskVal, { color: '#dc2626' }]}>{analytics.overdueActive}</Text>
                    <Text style={styles.riskSub}>{analytics.lateDelCount} late del</Text>
                  </TouchableOpacity>
                  <TouchableOpacity style={styles.riskChip} onPress={() => onOpenTile?.('cod')}>
                    <Text style={styles.riskLabel}>Active COD</Text>
                    <Text style={[styles.riskVal, { color: '#6d28d9' }]}>{analytics.codActiveCount}</Text>
                    <Text style={styles.riskSub}>{money(analytics.codActiveAmt)}</Text>
                  </TouchableOpacity>
                  <TouchableOpacity style={styles.riskChip} onPress={() => onOpenTile?.('topay')}>
                    <Text style={styles.riskLabel}>Active ToPay</Text>
                    <Text style={[styles.riskVal, { color: '#d97706' }]}>{analytics.topayActiveCount}</Text>
                    <Text style={styles.riskSub}>{money(analytics.topayActiveAmt)}</Text>
                  </TouchableOpacity>
                  <TouchableOpacity style={styles.riskChip} onPress={() => onOpenTile?.('highvalue')}>
                    <Text style={styles.riskLabel}>High Value (&gt;1L)</Text>
                    <Text style={[styles.riskVal, { color: '#1d4ed8' }]}>{analytics.highValueCount}</Text>
                    <Text style={styles.riskSub}>Heavy: {analytics.heavyCount}</Text>
                  </TouchableOpacity>
                  {isStaffPlus ? (
                    <View style={styles.riskChip}>
                      <Text style={styles.riskLabel}>Unbilled Orders</Text>
                      <Text style={[styles.riskVal, { color: '#0f172a' }]}>{analytics.unbilledCount}</Text>
                      <Text style={styles.riskSub}>{money(analytics.unbilledAmt)}</Text>
                    </View>
                  ) : null}
                </View>
              </View>

              {/* Section 5: Carrier Performance */}
              <View style={styles.sectionCard}>
                <Text style={styles.sectionTitle}>CARRIER PERFORMANCE</Text>
                {analytics.topCarriers.length ? analytics.topCarriers.map((c) => {
                  const delPct = pct(c.delivered, c.total);
                  const slaPctCar = c.slaTotal > 0 ? pct(c.onTime, c.slaTotal) : null;
                  return (
                    <View key={c.key} style={styles.tableRow}>
                      <View style={{ flex: 1 }}>
                        <Text style={styles.rowTitle} numberOfLines={1}>{c.name}</Text>
                        <Text style={styles.rowSub}>
                          {c.total} orders · {Math.round(c.wt)} kg · {c.issues} issues
                        </Text>
                      </View>
                      <View style={styles.rowMetrics}>
                        <Text style={[styles.metricBadge, { color: '#15803d', backgroundColor: '#dcfce7' }]}>
                          Del {delPct}%
                        </Text>
                        {slaPctCar !== null ? (
                          <Text style={[styles.metricBadge, { color: '#4338ca', backgroundColor: '#e0e7ff' }]}>
                            SLA {slaPctCar}%
                          </Text>
                        ) : null}
                      </View>
                    </View>
                  );
                }) : <Text style={styles.emptyText}>No carrier data in selected period.</Text>}
              </View>

              {/* Section 6: Modes, Top Clients & Top Destinations */}
              <View style={styles.sectionCard}>
                <Text style={styles.sectionTitle}>MODE MIX</Text>
                <View style={styles.pillWrap}>
                  {analytics.topModes.map((m) => (
                    <View key={m.key} style={styles.modePill}>
                      <Text style={styles.modePillTitle}>{m.name}</Text>
                      <Text style={styles.modePillSub}>{m.total} ({pct(m.total, analytics.total)}%) · {Math.round(m.wt)}kg</Text>
                    </View>
                  ))}
                </View>
              </View>

              {isStaffPlus && analytics.topClients.length ? (
                <View style={styles.sectionCard}>
                  <Text style={styles.sectionTitle}>TOP CLIENTS</Text>
                  {analytics.topClients.map((c) => (
                    <View key={c.key} style={styles.tableRow}>
                      <View style={{ flex: 1 }}>
                        <Text style={styles.rowTitle}>{c.key}</Text>
                        <Text style={styles.rowSub}>{c.total} orders · {Math.round(c.wt)} kg</Text>
                      </View>
                      <Text style={styles.rowAmount}>{money(c.amt)}</Text>
                    </View>
                  ))}
                </View>
              ) : null}

              <View style={styles.sectionCard}>
                <Text style={styles.sectionTitle}>TOP DESTINATIONS</Text>
                {analytics.topDestinations.length ? analytics.topDestinations.map((d) => (
                  <View key={d.key} style={styles.tableRow}>
                    <View style={{ flex: 1 }}>
                      <Text style={styles.rowTitle} numberOfLines={1}>{d.key}</Text>
                      <Text style={styles.rowSub}>{d.issues} exceptions/RTO · {d.overdue} overdue</Text>
                    </View>
                    <Text style={styles.rowAmount}>{d.total}</Text>
                  </View>
                )) : <Text style={styles.emptyText}>No destination data.</Text>}
              </View>
            </ScrollView>
            <LoadingOverlay visible={computing} text="Computing analytics..." />
          </View>
        </View>
      </View>
    </Modal>
  );
}

function shDate(sh) {
  if (!sh) return '';
  return sh.delivery_date || sh.DELIVERY_DATE || '';
}

const styles = StyleSheet.create({
  overlay: { flex: 1, backgroundColor: 'rgba(15, 23, 42, 0.55)', justifyContent: 'flex-end' },
  backdrop: { flex: 1 },
  sheet: {
    height: '92%',
    backgroundColor: '#f8fafc',
    borderTopLeftRadius: 22,
    borderTopRightRadius: 22,
    overflow: 'hidden',
    ...(Platform.OS === 'web'
      ? { maxWidth: 820, alignSelf: 'center', width: '100%' }
      : {}),
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingVertical: 12,
    backgroundColor: '#ffffff',
    borderBottomWidth: 1,
    borderBottomColor: '#e2e8f0',
    gap: 8,
  },
  headerLeft: { flexDirection: 'row', alignItems: 'center', gap: 10, flex: 1 },
  title: { fontSize: 16, fontWeight: '900' },
  subtitle: { fontSize: 11, color: '#64748b', fontWeight: '600', marginTop: 1 },
  headerActions: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  body: { flex: 1 },
  bodyContent: { padding: 14, paddingBottom: 28, gap: 12 },
  filterCard: {
    backgroundColor: '#ffffff',
    borderRadius: 14,
    padding: 10,
    borderWidth: 1,
    borderColor: '#e2e8f0',
    gap: 8,
  },
  filterRow: { flexDirection: 'row', gap: 8 },
  kpiGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  kpiCard: {
    width: '31.5%',
    flexGrow: 1,
    minWidth: 98,
    borderRadius: 12,
    borderWidth: 1,
    padding: 10,
  },
  kpiLabel: { fontSize: 9, fontWeight: '800', color: '#64748b', letterSpacing: 0.6 },
  kpiValue: { fontSize: 17, fontWeight: '900', marginTop: 2 },
  kpiSub: { fontSize: 10, fontWeight: '600', color: '#64748b', marginTop: 2 },
  sectionCard: {
    backgroundColor: '#ffffff',
    borderRadius: 14,
    padding: 12,
    borderWidth: 1,
    borderColor: '#e2e8f0',
  },
  sectionHeadRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 8 },
  sectionTitle: { fontSize: 10, fontWeight: '800', color: '#475569', letterSpacing: 0.8, marginBottom: 8 },
  barRow: { marginBottom: 9 },
  barTop: { flexDirection: 'row', justifyContent: 'space-between', marginBottom: 4 },
  barLabel: { fontSize: 12, fontWeight: '700', color: '#1e293b' },
  barVal: { fontSize: 11.5, fontWeight: '800', color: '#475569' },
  barTrack: { height: 7, borderRadius: 4, backgroundColor: '#f1f5f9', overflow: 'hidden' },
  barFill: { height: 7, borderRadius: 4 },
  legendRow: { flexDirection: 'row', alignItems: 'center', marginBottom: 8 },
  legendDot: { width: 8, height: 8, borderRadius: 4, marginRight: 4 },
  legendText: { fontSize: 10, fontWeight: '700', color: '#64748b' },
  trendChart: { flexDirection: 'row', alignItems: 'flex-end', justifyContent: 'space-between', height: 78, paddingTop: 6 },
  trendCol: { flex: 1, alignItems: 'center', gap: 4 },
  trendBars: { flexDirection: 'row', alignItems: 'flex-end', gap: 2, height: 60 },
  trendBar: { width: 5, borderRadius: 2 },
  trendLbl: { fontSize: 8.5, fontWeight: '700', color: '#94a3b8' },
  riskGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  riskChip: {
    width: '48%',
    flexGrow: 1,
    backgroundColor: '#f8fafc',
    borderRadius: 10,
    borderWidth: 1,
    borderColor: '#e2e8f0',
    padding: 10,
  },
  riskLabel: { fontSize: 10, fontWeight: '700', color: '#64748b' },
  riskVal: { fontSize: 16, fontWeight: '900', marginTop: 2 },
  riskSub: { fontSize: 10, fontWeight: '600', color: '#64748b', marginTop: 1 },
  tableRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 8,
    borderBottomWidth: 1,
    borderBottomColor: '#f1f5f9',
    gap: 8,
  },
  rowTitle: { fontSize: 12.5, fontWeight: '800', color: '#0f172a' },
  rowSub: { fontSize: 10.5, fontWeight: '600', color: '#64748b', marginTop: 1 },
  rowMetrics: { flexDirection: 'row', gap: 5 },
  metricBadge: { fontSize: 10, fontWeight: '800', paddingHorizontal: 7, paddingVertical: 3, borderRadius: 6, overflow: 'hidden' },
  rowAmount: { fontSize: 12.5, fontWeight: '900', color: '#0f172a' },
  pillWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  modePill: {
    backgroundColor: '#f8fafc',
    borderWidth: 1,
    borderColor: '#e2e8f0',
    borderRadius: 10,
    paddingHorizontal: 10,
    paddingVertical: 7,
  },
  modePillTitle: { fontSize: 11.5, fontWeight: '800', color: '#0f172a' },
  modePillSub: { fontSize: 10, fontWeight: '600', color: '#64748b', marginTop: 1 },
  emptyText: { fontSize: 11.5, color: '#94a3b8', fontWeight: '600', paddingVertical: 6 },
});
