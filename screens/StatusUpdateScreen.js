// screens/StatusUpdateScreen.js — "Update Shipment Status" picker.
// Docket / Runsheet / Manifest mode toggle (Runsheet & Manifest are
// placeholders until the modules land) above the Orders-parity search:
// SearchBar (scan + filter buttons)
// → FilterBar pills → Tray-wrapped FlatList of ListItem rows (consignee
// title, AWB/meta/route subtitles, floating gradient state chip).
// Scan (or exact AWB/REF match) opens the UpdateStatusModal instantly.
// Flow stays: find → pick → UpdateStatusModal (shared with Orders detail).
// Fully static list — no Animated.

import React, { useMemo, useRef, useState, useEffect, useCallback } from 'react';
import {
  FlatList, Platform, RefreshControl, ScrollView, StyleSheet, Text, View, TouchableOpacity, BackHandler,
} from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { COLORS } from '../styles/theme';
import GradientText from '../components/GradientText';
import PageHeader from '../components/PageHeader';
import SearchBar from '../components/SearchBar';
import FilterBar from '../components/FilterBar';
import FilterModal from '../components/FilterModal';
import ListItem from '../components/ListItem';
import SegmentedToggle from '../components/SegmentedToggle';
import Tray from '../components/Tray';
import { GradientGlyph, GradientIcon } from '../components/icons';
import { useToast } from '../components/Toast';
import { useLoadingOverlay } from '../components/LoadingOverlay';
import UpdateStatusModal from '../components/UpdateStatusModal';
import AssignCarrierModal from '../components/AssignCarrierModal';
import AssignGlobalModal from '../components/AssignGlobalModal';
import { fmtDate } from '../utils/formatIST';
import { isGlobalShipmentOrder } from '../utils/intl-order';
import { ROLE_LEVELS } from '../core/config';

// Brand page accent (modal BRAND parity) + success green for the recent tray.
const PAGE_GRAD = ['#9C2007', '#f59e0b'];
const SUCCESS_GRAD = ['#16a34a', '#84cc16'];

// ── Web parity: state → label map + normalization (OrdersScreen 1-to-1) ──────
const STATE_CONFIG = {
  delivered:       { label: 'Delivered' },
  rto:             { label: 'RTO' },
  outfordelivery:  { label: 'Out for Delivery' },
  exception:       { label: 'Exception' },
  offload:         { label: 'OffLoad' },
  intransit:       { label: 'In Transit' },
  pending:         { label: 'Pending' },
  booked:          { label: 'Booked' },
  pickup:          { label: 'Pickup' },
  outforpickup:    { label: 'Out for Pickup' },
  notrace:         { label: 'No Trace' },
  deleted:         { label: 'Deleted' },
};

// Shipment state values arrive with spaces/hyphens/underscores; the web
// compares canonical values like `outfordelivery`, so normalize the same way.
const normalizeShipmentState = (value) => String(value ?? '')
  .trim()
  .toLowerCase()
  .replace(/[\s_-]+/g, '');

// Order state — SHIPMENTS sheet first, then the order record (web parity).
const getOrderState = (o, shipmentsMap) => {
  const s = shipmentsMap[o?.REFERENCE];
  return normalizeShipmentState(s?.state || s?.STATE || o?.STATE || o?.state || o?.STATUS || o?.status || 'pending');
};

// Filter dropdown options (same lists as Orders + full lifecycle states).
const STATUS_OPTIONS = [
  { value: 'ALL', label: 'All Statuses' },
  { value: 'notdelivered', label: 'Not Delivered' },
  { value: 'pending', label: 'Pending' },
  { value: 'booked', label: 'Booked' },
  { value: 'pickup', label: 'Pickup' },
  { value: 'outforpickup', label: 'Out for Pickup' },
  { value: 'intransit', label: 'In Transit' },
  { value: 'offload', label: 'OffLoad' },
  { value: 'outfordelivery', label: 'Out for Delivery' },
  { value: 'exception', label: 'Exception' },
  { value: 'delivered', label: 'Delivered' },
  { value: 'rto', label: 'RTO' },
  { value: 'notrace', label: 'No Trace' },
];
const DOCKET_QUICK_FILTERS = [
  { value: 'ALL', label: 'All' },
  { value: 'notdelivered', label: 'Not Delivered' },
  { value: 'pending', label: 'Pending' },
  { value: 'intransit', label: 'In Transit' },
  { value: 'offload', label: 'OffLoad' },
  { value: 'outfordelivery', label: 'OFD' },
  { value: 'exception', label: 'Exception' },
  { value: 'delivered', label: 'Delivered' },
  { value: 'rto', label: 'RTO' },
  { value: 'notrace', label: 'No Trace' },
];
const ASSIGN_QUICK_FILTERS = [
  { value: 'all', label: 'All' },
  { value: 'incomplete', label: 'Incomplete' },
  { value: 'completed', label: 'Completed' },
];
const PAY_OPTIONS = [
  { value: 'ALL', label: 'All Payment Modes' },
  { value: 'TOPAY', label: 'To Pay' },
  { value: 'COD', label: 'Cash on Delivery' },
  { value: 'PREPAID', label: 'Prepaid' },
];
const optionLabel = (options, v) => (options.find(o => o.value === v) || {}).label || v;

// ── Assign / Docket / Runsheet / Manifest mode switch ──
const VIEW_MODES = [
  { key: 'assign', label: 'Assign', icon: 'truck-check' },
  { key: 'docket', label: 'Docket', icon: 'package-variant-closed' },
  { key: 'runsheet', label: 'Runsheet', icon: 'truck-fast' },
  { key: 'manifest', label: 'Manifest', icon: 'file-document-multiple' },
];

// Scope switch inside Assign mode — domestic (Assign Carrier) vs international
// (Assign Global) legs. Web has one tile each; here they share the Assign tab.
const ASSIGN_SCOPES = [
  { key: 'domestic', label: 'Domestic', icon: 'truck-check' },
  { key: 'global', label: 'Global', icon: 'earth' },
];

function timeAgo(ts) {
  const s = Math.max(1, Math.floor((Date.now() - ts) / 1000));
  if (s < 60) return 'just now';
  const m = Math.floor(s / 60);
  if (m < 60) return `${m}m ago`;
  const h = Math.floor(m / 60);
  if (h < 24) return `${h}h ago`;
  return `${Math.floor(h / 24)}d ago`;
}

const parseOrderDateMs = (val) => {
  if (!val) return 0;
  const num = Number(val);
  if (!isNaN(num)) return num > 1e10 ? num : num * 1000;
  const d = new Date(val);
  return isNaN(d.getTime()) ? 0 : d.getTime();
};

const getLastUpdatedMs = (o, shipmentsMap = {}) => {
  const s = shipmentsMap[o?.REFERENCE] || {};
  return (
    parseOrderDateMs(s?.LAST_UPDATED) ||
    parseOrderDateMs(s?.TIME_STAMP) ||
    parseOrderDateMs(o?.LAST_UPDATED) ||
    parseOrderDateMs(o?.TIME_STAMP) ||
    parseOrderDateMs(o?.ORDER_DATE) ||
    parseOrderDateMs(o?.time) ||
    0
  );
};

const getAwbNumber = (o, shipmentsMap = {}) => {
  const s = shipmentsMap[o?.REFERENCE] || {};
  return String(o?.AWB_NUMBER || o?.awb_number || o?.AWB || s?.AWB_NUMBER || s?.awb_number || s?.awb || s?.AWB || '').trim();
};

const getCarrier = (o, shipmentsMap = {}) => {
  const s = shipmentsMap[o?.REFERENCE] || {};
  return String(o?.CARRIER || o?.carrier || s?.CARRIER || s?.carrier || '').trim();
};

const checkIsNoAwb = (o, shipmentsMap = {}) => {
  const awb = getAwbNumber(o, shipmentsMap);
  return !awb || ['', '0', 'na', 'n/a', 'null', 'undefined', 'pending', 'no awb', 'no_awb', 'none', '—'].includes(awb.toLowerCase());
};

// ── Assign Carrier list row — web `#ac-list li` parity ──────────────────────
// AWB is the title (or "No AWB"), then consignor → consignee, then
// "Ref: REF | date" and the carrier. Rows missing carrier/AWB (and not yet
// delivered) get the amber incomplete highlight.
const AssignRow = React.memo(function AssignRow({ order, b2b2cMap, shipmentsMap, onSelect }) {
  const handlePress = useCallback(() => onSelect?.(order), [onSelect, order]);
  const awb = getAwbNumber(order, shipmentsMap);
  const carrier = getCarrier(order, shipmentsMap);
  const consignor = b2b2cMap[order?.CONSIGNOR]?.NAME || order?.CONSIGNOR || 'Unknown';
  const consignee = b2b2cMap[order?.CONSIGNEE]?.NAME || order?.CONSIGNEE || 'Unknown';
  const state = getOrderState(order, shipmentsMap);
  const delivered = state === 'delivered' || state === 'likelydelivered';
  const incomplete = (!carrier || !awb) && !delivered;

  return (
    <View style={incomplete ? styles.assignRowIncomplete : null}>
      <ListItem
        title={awb || 'No AWB'}
        subtitle={[
          `${consignor} → ${consignee}`,
          `Ref: ${order?.REFERENCE || '—'} | ${order?.ORDER_DATE ? fmtDate(order.ORDER_DATE) : '—'}`,
          carrier || 'No Carrier',
        ]}
        onPress={handlePress}
      />
    </View>
  );
});

// ── Assign Global list row — web `ag-list li` parity ────────────────────────
// INTL_AWB drives completion (the domestic AWB is only the nearby-airport
// leg), amber highlight while the intl leg is unbooked.
const AssignGlobalRow = React.memo(function AssignGlobalRow({ order, b2b2cMap, onSelect }) {
  const handlePress = useCallback(() => onSelect?.(order), [onSelect, order]);
  const cneeObj = b2b2cMap[order?.CONSIGNEE] || {};
  const consignor = b2b2cMap[order?.CONSIGNOR]?.NAME || order?.CONSIGNOR || 'Unknown';
  const consignee = cneeObj.NAME || order?.CONSIGNEE || 'Unknown';
  const intlAwb = String(order?.INTL_AWB || '').trim();
  const incomplete = !intlAwb;
  const legLine = (order?.INTL_CARRIER || order?.AWB_NUMBER)
    ? `Domestic: ${order?.CARRIER || '-'} / ${order?.AWB_NUMBER || '-'}${order?.INTL_CARRIER ? ` · Intl: ${order.INTL_CARRIER}` : ''}`
    : '';

  return (
    <View style={incomplete ? styles.assignRowIncomplete : null}>
      <ListItem
        title={`${intlAwb || 'Pending'} - ${order?.CODE || ''}`}
        subtitle={[
          legLine,
          `${consignor} → ${consignee} - ${cneeObj?.COUNTRY || order?.DEST_CITY || order?.ZONE || ''}`,
          `Ref: ${order?.REFERENCE || '—'} | ${order?.ORDER_DATE ? fmtDate(order.ORDER_DATE) : '—'}`,
          `${(parseFloat(order?.CHG_WT || order?.WEIGHT || 0) || 0).toFixed(2)} kg`,
        ].filter(Boolean)}
        onPress={handlePress}
      />
    </View>
  );
});

// ── List row — identical to the Orders page (WebShipmentListItem) ────────────
const StatusRow = React.memo(function StatusRow({ order, b2b2cMap, modesMap, shipmentsMap, isAssignMode, onSelect }) {
  const handlePress = useCallback(() => onSelect?.(order), [onSelect, order]);
  const isNoAwb = checkIsNoAwb(order, shipmentsMap);
  const stateRaw = getOrderState(order, shipmentsMap);
  const stateCfg = STATE_CONFIG[stateRaw] || STATE_CONFIG.pending;
  const consignee = b2b2cMap[order?.CONSIGNEE]?.NAME || order?.CONSIGNEE || 'Unknown';
  const modeRec = modesMap[order?.MODE];
  const modeName = (typeof modeRec === 'string' ? modeRec : (modeRec?.MODE || modeRec?.NAME)) || order?.MODE || '';
  const hasCod = order?.COD && parseFloat(order.COD) > 0;
  const awbDisplay = getAwbNumber(order, shipmentsMap);
  const carrierDisplay = getCarrier(order, shipmentsMap);

  const meta = [
    order?.CODE || '',
    order?.WEIGHT ? `${order.WEIGHT}kg` : '',
    order?.PIECS ? `${order.PIECS} pcs` : '',
    modeName,
    order?.TOPAY === 'Yes' ? 'ToPay' : '',
    hasCod ? `COD ₹${order.COD}` : '',
  ].filter(Boolean).join(' | ');

  return (
    <View style={isAssignMode && isNoAwb ? { backgroundColor: '#fff7ed', borderRadius: 12, marginBottom: 8, borderWidth: 1, borderColor: '#fde68a' } : null}>
      <ListItem
        title={consignee}
        subtitle={[
          `AWB: ${awbDisplay || 'No AWB'} | Carrier: ${carrierDisplay || 'No Carrier'} | Ref: ${order?.REFERENCE || '—'}`,
          meta,
          `📍 ${order?.ORIGIN_CITY || 'DDN'} → 🏁 ${order?.DEST_CITY || 'DEST'}`,
        ]}
        status={isAssignMode && isNoAwb ? 'UNASSIGNED' : stateCfg.label}
        onPress={handlePress}
      />
    </View>
  );
});

const StatusUpdateScreen = React.memo(function StatusUpdateScreen({
  orders = [], token = '', apiBase = '', user = null, role = 'STAFF', onRefresh,
  b2b2cMap = {}, carriersMap = {}, modesMap = {}, shipmentsMap = {},
  productsMap = {}, multiboxMap = {},
  onBackHome = null, isActive = true,
}) {
  const [viewMode, setViewMode] = useState('assign'); // 'assign' | 'docket' | 'runsheet' | 'manifest'
  const modeCfg = VIEW_MODES.find((m) => m.key === viewMode) || VIEW_MODES[0];
  const [assignScope, setAssignScope] = useState('domestic'); // 'domestic' | 'global'
  const isGlobalScope = viewMode === 'assign' && assignScope === 'global';
  const [query, setQuery] = useState('');
  const [target, setTarget] = useState(null); // order selected for status update
  const [assignTarget, setAssignTarget] = useState(null); // order selected for carrier & AWB assignment
  const [globalTarget, setGlobalTarget] = useState(null); // order selected for intl leg assignment
  const [recent, setRecent] = useState([]);
  const [refreshing, setRefreshing] = useState(false);
  const showToast = useToast();
  const { showOverlay, hideOverlay } = useLoadingOverlay();

  const handleViewModeChange = useCallback((nextMode) => {
    if (nextMode === viewMode) return;
    const cfg = VIEW_MODES.find((m) => m.key === nextMode);
    showOverlay(`Loading ${cfg?.label || 'view'}...`, 1200);
    requestAnimationFrame(() => setViewMode(nextMode));
  }, [viewMode, showOverlay]);

  const handleAssignScopeChange = useCallback((nextScope) => {
    if (nextScope === assignScope) return;
    showOverlay(nextScope === 'global' ? 'Loading Global shipments...' : 'Loading Domestic shipments...', 1200);
    requestAnimationFrame(() => setAssignScope(nextScope));
  }, [assignScope, showOverlay]);

  useEffect(() => {
    const raf = requestAnimationFrame(() => hideOverlay());
    return () => cancelAnimationFrame(raf);
  }, [viewMode, assignScope, hideOverlay]);

  // Advanced filters (Status + Payment Mode — Not Delivered selected by default).
  const [filterModalVisible, setFilterModalVisible] = useState(false);
  const [filterStatus, setFilterStatus] = useState('notdelivered');
  const [filterPayMode, setFilterPayMode] = useState('ALL');
  const [assignQuickFilter, setAssignQuickFilter] = useState('incomplete'); // 'all' | 'incomplete' | 'completed'

  useEffect(() => {
    if (!isActive) return undefined;
    const handleBack = () => {
      if (globalTarget) {
        setGlobalTarget(null);
        return true;
      }
      if (assignTarget) {
        setAssignTarget(null);
        return true;
      }
      if (target) {
        setTarget(null);
        return true;
      }
      if (filterModalVisible) {
        setFilterModalVisible(false);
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
  }, [isActive, globalTarget, assignTarget, target, filterModalVisible, onBackHome]);

  // Set when the modal was opened by an exact AWB/REF match (scan/typed) so we
  // can clear the search box on close instead of leaving a single-row filter.
  const autoOpenedRef = useRef(false);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    const list = orders.filter((o) => {
      const state = getOrderState(o, shipmentsMap);
      if (filterStatus === 'notdelivered') {
        if (state === 'delivered' || state === 'likelydelivered') return false;
      } else if (filterStatus !== 'ALL' && state !== filterStatus) {
        return false;
      }
      if (filterPayMode === 'TOPAY' && o.TOPAY !== 'Yes') return false;
      if (filterPayMode === 'COD' && (!o.COD || parseFloat(o.COD) <= 0)) return false;
      if (filterPayMode === 'PREPAID' && (o.TOPAY === 'Yes' || (o.COD && parseFloat(o.COD) > 0))) return false;

      // Search — web parity: ref/awb/names/cities/pincodes.
      if (!q) return true;
      const cnor = b2b2cMap[o.CONSIGNOR] || {};
      const cnee = b2b2cMap[o.CONSIGNEE] || {};
      const awbVal = getAwbNumber(o, shipmentsMap);
      const haystack = [
        o.REFERENCE, awbVal, cnor.NAME || o.CONSIGNOR, cnee.NAME || o.CONSIGNEE,
        cnee.CITY || o.DEST_CITY, cnee.PINCODE || o.DEST_PINCODE, cnor.CITY || o.ORIGIN_CITY,
        // Assign Global search fields (web ag-list: intl AWB, client code, zone)
        o.INTL_AWB, o.CODE, o.ZONE, o.DEST_COUNTRY, cnee.COUNTRY,
      ].filter(Boolean).map(String).join('|').toLowerCase();
      return haystack.includes(q);
    });

    const sortByDate = (a, b) => getLastUpdatedMs(b, shipmentsMap) - getLastUpdatedMs(a, shipmentsMap);

    if (viewMode === 'assign' && assignScope === 'global') {
      // Web Assign Global tile parity: global shipments only, unbooked intl
      // leg (no INTL_AWB) first, then booked — both newest-first by last update.
      const globalList = list.filter((s) => isGlobalShipmentOrder(s, b2b2cMap));
      const unassigned = globalList.filter((s) => !String(s?.INTL_AWB || '').trim()).sort(sortByDate);
      const assigned = globalList.filter((s) => String(s?.INTL_AWB || '').trim()).sort(sortByDate);
      if (assignQuickFilter === 'incomplete') return unassigned;
      if (assignQuickFilter === 'completed') return assigned;
      return [...unassigned, ...assigned];
    }

    if (viewMode === 'assign') {
      // Web Assign Carrier tile parity: last 30 days, falling back to the full
      // order list when the window is empty. Incomplete shipments (no carrier
      // or no AWB, not delivered) come first; both groups newest-first by last update.
      const cutoff = Date.now() - 30 * 24 * 60 * 60 * 1000;
      const within30Days = list.filter((s) =>
        parseOrderDateMs(s?.ORDER_DATE || s?.time) >= cutoff
      );
      const pool = within30Days.length ? within30Days : list;
      const isIncomplete = (s) => {
        const state = getOrderState(s, shipmentsMap);
        const delivered = state === 'delivered' || state === 'likelydelivered';
        return (!getCarrier(s, shipmentsMap) || !getAwbNumber(s, shipmentsMap)) && !delivered;
      };

      const incomplete = pool.filter(isIncomplete).sort(sortByDate);
      const complete = pool.filter((s) => !isIncomplete(s)).sort(sortByDate);
      if (assignQuickFilter === 'incomplete') return incomplete;
      if (assignQuickFilter === 'completed') return complete;
      return [...incomplete, ...complete];
    }

    return [...list].sort(sortByDate);
  }, [orders, query, filterStatus, filterPayMode, b2b2cMap, shipmentsMap, viewMode, assignScope, assignQuickFilter]);

  const hasActiveAdvancedFilters = filterStatus !== 'notdelivered' || filterPayMode !== 'ALL';
  const activeFilterCount = (filterStatus !== 'notdelivered' ? 1 : 0) + (filterPayMode !== 'ALL' ? 1 : 0);
  const activeFilterPills = [
    ...(filterStatus !== 'notdelivered' ? [`Status: ${optionLabel(STATUS_OPTIONS, filterStatus)}`] : []),
    ...(filterPayMode !== 'ALL' ? [`Pay: ${optionLabel(PAY_OPTIONS, filterPayMode)}`] : []),
  ];

  const handleResetAdvancedFilters = () => {
    setFilterStatus('notdelivered');
    setFilterPayMode('ALL');
    setAssignQuickFilter('incomplete');
  };

  // Search/scan — an exact AWB_NUMBER, INTL_AWB, or REFERENCE match opens the
  // mode-appropriate popup instantly (no extra tap needed).
  const handleQueryChange = (q) => {
    setQuery(q);
    const t = String(q || '').trim().toUpperCase();
    if (!t) return;
    const hit = orders.find((o) =>
      getAwbNumber(o, shipmentsMap).toUpperCase() === t ||
      String(o?.INTL_AWB || '').trim().toUpperCase() === t ||
      String(o?.REFERENCE || '').trim().toUpperCase() === t
    );
    if (hit) {
      autoOpenedRef.current = true;
      if (isGlobalScope) setGlobalTarget(hit);
      else if (viewMode === 'assign') setAssignTarget(hit);
      else if (viewMode === 'docket') setTarget(hit);
    }
  };

  const clearAutoQuery = () => {
    if (autoOpenedRef.current) {
      autoOpenedRef.current = false;
      setQuery('');
    }
  };

  const closeModal = () => {
    clearAutoQuery();
    setTarget(null);
  };

  const handleRefresh = () => {
    setRefreshing(true);
    Promise.resolve(onRefresh?.()).finally(() => setTimeout(() => setRefreshing(false), 600));
  };

  const handleSuccess = (reference, primaryStatus, remark) => {
    setRecent((prev) => [
      { reference, primaryStatus, remark, time: Date.now() },
      ...prev,
    ].slice(0, 10));
    showToast({ title: 'Status Updated', msg: `${reference} → ${primaryStatus}`, tone: 'success' });
    if (onRefresh) onRefresh();
  };

  const recentBlock = recent.length > 0 ? (
    <View style={styles.recentBox}>
      <View style={styles.recentHead}>
        <GradientGlyph name="history" size={16} colors={SUCCESS_GRAD} />
        <GradientText colors={SUCCESS_GRAD} style={styles.recentTitle}>Recently Updated</GradientText>
      </View>
      {recent.map((r, i) => (
        <View key={`${r.reference}-${r.time}`} style={[styles.recentRow, i === 0 && styles.recentRowFirst]}>
          <GradientGlyph name="check-circle" size={16} colors={SUCCESS_GRAD} style={styles.recentGlyph} />
          <View style={styles.recentBody}>
            <View style={styles.recentTop}>
              <Text style={styles.recentRef} numberOfLines={1}>{r.reference}</Text>
              <LinearGradient colors={SUCCESS_GRAD} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={styles.recentChip}>
                <Text style={styles.recentChipText} numberOfLines={1}>{r.primaryStatus}</Text>
              </LinearGradient>
            </View>
            {r.remark ? <Text style={styles.recentRemark} numberOfLines={1}>{r.remark}</Text> : null}
            <Text style={styles.recentTime}>{timeAgo(r.time)}</Text>
          </View>
        </View>
      ))}
    </View>
  ) : null;

  const topHeader = (
    <>
      <PageHeader
        title="Update Status"
        subtitle="Assign shipments, update docket lifecycle & generate manifests"
      />
      {/* ── Assign / Docket / Runsheet / Manifest mode switch ── */}
      <View style={styles.viewToggleRow}>
        <SegmentedToggle options={VIEW_MODES} value={viewMode} onChange={handleViewModeChange} colors={PAGE_GRAD} size="md" />
      </View>

      {/* ── Assign scope: Domestic (Assign Carrier) / Global (Assign Global) ── */}
      {viewMode === 'assign' ? (
        <View style={styles.scopeToggleRow}>
          <SegmentedToggle
            options={ASSIGN_SCOPES}
            value={assignScope}
            onChange={handleAssignScopeChange}
            colors={PAGE_GRAD}
            size="sm"
          />
        </View>
      ) : null}
    </>
  );

  const listHeader = (
    <>
      {topHeader}
      {/* Search + filter — same row as the Orders page */}
      <View style={styles.searchFilterRow}>
        <SearchBar
          placeholder="Search AWB, Ref, Client..."
          hints={['Scan or type an AWB…', 'Try a reference…', 'Try a consignee…', 'Try a city…']}
          value={query}
          onChangeText={handleQueryChange}
          onFilterPress={() => setFilterModalVisible(true)}
          filterActive={hasActiveAdvancedFilters}
          filterCount={activeFilterCount}
          style={styles.searchFilterInput}
        />
      </View>

      {/* Quick filter chips */}
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.quickFilterRow}
      >
        {(viewMode === 'assign' ? ASSIGN_QUICK_FILTERS : DOCKET_QUICK_FILTERS).map((chip) => {
          const active = viewMode === 'assign'
            ? assignQuickFilter === chip.value
            : filterStatus === chip.value;
          return (
            <TouchableOpacity
              key={chip.value}
              activeOpacity={0.8}
              onPress={() => (
                viewMode === 'assign'
                  ? setAssignQuickFilter(chip.value)
                  : setFilterStatus(chip.value)
              )}
              style={[styles.quickChip, active && styles.quickChipActive]}
            >
              <Text style={[styles.quickChipText, active && styles.quickChipTextActive]}>
                {chip.label}
              </Text>
            </TouchableOpacity>
          );
        })}
      </ScrollView>

      <FilterBar pills={activeFilterPills} onReset={handleResetAdvancedFilters} />
      {recentBlock}

      <View style={styles.listSectionHeader}>
        <GradientIcon
          name={isGlobalScope ? 'earth' : viewMode === 'assign' ? 'truck-check' : 'status'}
          size={28}
          iconSize={14}
          colors={PAGE_GRAD}
        />
        <GradientText colors={PAGE_GRAD} style={styles.listSectionTitle}>
          {isGlobalScope
            ? `Assign Global (${filtered.length})`
            : viewMode === 'assign'
              ? `Assign Carrier (${filtered.length})`
              : `Shipments (${filtered.length})`}
        </GradientText>
      </View>
    </>
  );

  return (
    <View style={styles.container}>
      {viewMode === 'docket' || viewMode === 'assign' ? (
        <FlatList
          data={filtered}
          keyExtractor={(o, i) => o?.REFERENCE || o?.AWB_NUMBER || String(i)}
          initialNumToRender={10}
          maxToRenderPerBatch={10}
          windowSize={7}
          removeClippedSubviews={Platform.OS === 'android'}
          renderItem={({ item }) =>
            isGlobalScope ? (
              <AssignGlobalRow
                order={item}
                b2b2cMap={b2b2cMap}
                onSelect={setGlobalTarget}
              />
            ) : viewMode === 'assign' ? (
              <AssignRow
                order={item}
                b2b2cMap={b2b2cMap}
                shipmentsMap={shipmentsMap}
                onSelect={setAssignTarget}
              />
            ) : (
              <StatusRow
                order={item}
                b2b2cMap={b2b2cMap}
                modesMap={modesMap}
                shipmentsMap={shipmentsMap}
                isAssignMode={false}
                onSelect={setTarget}
              />
            )
          }
          ListHeaderComponent={listHeader}
          ListEmptyComponent={
            <View style={styles.empty}>
              <GradientGlyph name={orders.length ? 'magnify-close' : 'clipboard-alert-outline'} size={30} colors={['#cbd5e1', '#94a3b8']} />
              <Text style={styles.emptyTitle}>
                {orders.length
                  ? 'No shipments match your search'
                  : isGlobalScope ? 'No global shipments synced yet' : 'No shipments synced yet'}
              </Text>
              <Text style={styles.emptySub}>
                {orders.length
                  ? isGlobalScope
                    ? 'Try a different intl AWB, reference, client or country.'
                    : 'Try a different reference, AWB, consignee or city.'
                  : 'Pull down to refresh, or wait for the background sync.'}
              </Text>
            </View>
          }
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={handleRefresh}
              tintColor={COLORS.primary}
              colors={[COLORS.primary]}
            />
          }
          contentContainerStyle={styles.listContent}
          keyboardShouldPersistTaps="handled"
          automaticallyAdjustKeyboardInsets={true}
          showsVerticalScrollIndicator={false}
        />
      ) : (
        /* ── Runsheet / Manifest module — not implemented yet ── */
        <ScrollView contentContainerStyle={styles.listContent} showsVerticalScrollIndicator={false}>
          {topHeader}
          <Tray title={modeCfg.label} icon={modeCfg.icon} iconColors={PAGE_GRAD}>
            <View style={styles.placeholder}>
              <GradientGlyph name="tools" size={40} colors={['#cbd5e1', '#94a3b8']} />
              <Text style={styles.placeholderTitle}>{modeCfg.label} module coming soon</Text>
              <Text style={styles.placeholderSub}>
                Status updates currently cover Docket shipments only. The {modeCfg.label}
                flow isn't implemented yet.
              </Text>
            </View>
          </Tray>
        </ScrollView>
      )}

      {filterModalVisible ? (
        <FilterModal
          visible={filterModalVisible}
          title="Filter Shipments"
          // Show the result count only when filters are actually active (Orders parity).
          resultCount={hasActiveAdvancedFilters ? filtered.length : undefined}
          sections={[
            { title: 'SHIPMENT STATUS', options: STATUS_OPTIONS, selected: filterStatus, onSelect: setFilterStatus, half: true },
            { title: 'PAYMENT MODE', options: PAY_OPTIONS, selected: filterPayMode, onSelect: setFilterPayMode, half: true },
          ]}
          onApply={() => setFilterModalVisible(false)}
          onReset={handleResetAdvancedFilters}
          onClose={() => setFilterModalVisible(false)}
        />
      ) : null}

      {target ? (
        <UpdateStatusModal
          visible={!!target}
          onClose={closeModal}
          order={target}
          token={token}
          apiBase={apiBase}
          role={role}
          defaultStatus="Delivered"
          b2b2cMap={b2b2cMap}
          onSuccess={handleSuccess}
        />
      ) : null}

      {assignTarget ? (
        <AssignCarrierModal
          visible={!!assignTarget}
          onClose={() => { clearAutoQuery(); setAssignTarget(null); }}
          order={assignTarget}
          token={token}
          user={user}
          apiBase={apiBase}
          b2b2cMap={b2b2cMap}
          carriersMap={carriersMap}
          isManagerPlus={(ROLE_LEVELS[String(role || '').toUpperCase()] || 0) >= (ROLE_LEVELS.MANAGER || 50)}
          onSuccess={(ref, carrier, awb) => {
            showToast({ title: 'Carrier & AWB Assigned', msg: `${ref} → ${carrier} (${awb})`, tone: 'success' });
            if (onRefresh) onRefresh();
          }}
        />
      ) : null}

      {globalTarget ? (
        <AssignGlobalModal
          visible={!!globalTarget}
          onClose={() => { clearAutoQuery(); setGlobalTarget(null); }}
          order={globalTarget}
          token={token}
          apiBase={apiBase}
          b2b2cMap={b2b2cMap}
          boxes={multiboxMap[globalTarget?.REFERENCE] || []}
          products={productsMap[globalTarget?.REFERENCE] || []}
          onSuccess={({ reference, awb, booked }) => {
            showToast({
              title: booked ? 'Global Booking Confirmed' : 'Intl AWB Saved',
              msg: booked ? `${reference} → Intl AWB ${awb || 'Generated'}` : `${reference} → ${awb}`,
              tone: 'success',
            });
            if (onRefresh) onRefresh();
          }}
        />
      ) : null}
    </View>
  );
});

export default StatusUpdateScreen;

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#f8fafc', paddingHorizontal: 14, paddingTop: 12 },

  screenHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 4,
  },
  backIconButton: {
    padding: 4,
    borderRadius: 8,
  },

  // Page title block — Orders parity.
  pageTitleBlock: { alignItems: 'center', marginBottom: 6 },
  pageTitle: { fontSize: 24, fontWeight: '900', letterSpacing: 0.5 },
  pageTitleBar: { width: 46, height: 3, borderRadius: 2, marginTop: 8 },
  pageSubtitle: { fontSize: 12, color: '#64748b', marginBottom: 14, textAlign: 'center' },
  // ── Docket / Runsheet / Manifest mode switch (shell lives in components/SegmentedToggle.js) ──
  viewToggleRow: { alignItems: 'center', marginBottom: 12 },
  // Assign scope switch (Domestic / Global) — sits right under the mode bar.
  scopeToggleRow: { alignItems: 'center', marginTop: -4, marginBottom: 12 },

  // Runsheet placeholder.
  placeholder: { alignItems: 'center', paddingVertical: 28, gap: 8, paddingHorizontal: 16 },
  placeholderTitle: { color: '#475569', fontSize: 14, fontWeight: '800', textAlign: 'center' },
  placeholderSub: { color: '#94a3b8', fontSize: 12, fontWeight: '600', textAlign: 'center', lineHeight: 17 },

  // Search + filter row — same as the Orders page.
  searchFilterRow: { flexDirection: 'row', gap: 8, marginBottom: 10, alignItems: 'flex-start' },
  searchFilterInput: { flex: 1 },
  quickFilterRow: { flexDirection: 'row', gap: 7, paddingBottom: 10, paddingRight: 4 },
  quickChip: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: '#cbd5e1',
    backgroundColor: '#ffffff',
  },
  quickChipActive: {
    backgroundColor: '#9C2007',
    borderColor: '#9C2007',
  },
  quickChipText: { fontSize: 11.5, fontWeight: '700', color: '#475569' },
  quickChipTextActive: { color: '#ffffff' },

  // Tray-wrapped list — flex fill + tighter header (shell lives in components/Tray.js).
  listTrayFill: { flex: 1 },
  listTrayHeader: { marginBottom: 8 },
  listSectionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 12,
    paddingVertical: 10,
    backgroundColor: '#ffffff',
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#e2e8f0',
    marginBottom: 10,
  },
  listSectionTitle: { fontSize: 13.5, fontWeight: '900', letterSpacing: -0.2 },

  // Recently Updated block (list header — success-green, not a nested tray).
  recentBox: {
    backgroundColor: '#f0fdf4',
    borderWidth: 1,
    borderColor: '#bbf7d0',
    borderRadius: 12,
    padding: 12,
    marginBottom: 12,
  },
  recentHead: { flexDirection: 'row', alignItems: 'center', gap: 7, marginBottom: 4 },
  recentTitle: { fontSize: 12, fontWeight: '800', letterSpacing: 0.3 },
  recentRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 10, paddingVertical: 7, borderTopWidth: 1, borderTopColor: '#bbf7d0' },
  recentRowFirst: { borderTopWidth: 0, paddingTop: 2 },
  recentGlyph: { marginTop: 1 },
  recentBody: { flex: 1, minWidth: 0 },
  recentTop: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  recentRef: { flex: 1, color: '#0f172a', fontSize: 12.5, fontWeight: '700' },
  recentChip: { borderRadius: 6, paddingHorizontal: 8, paddingVertical: 3, maxWidth: 130 },
  recentChipText: { color: '#ffffff', fontSize: 9.5, fontWeight: '800', letterSpacing: 0.3, textTransform: 'uppercase' },
  recentRemark: { color: '#64748b', fontSize: 11, fontWeight: '600', marginTop: 2 },
  recentTime: { color: '#94a3b8', fontSize: 10, fontWeight: '600', marginTop: 2 },

  // Assign Carrier incomplete row (web #ac-list li.incomplete amber highlight)
  assignRowIncomplete: {
    backgroundColor: '#fffbeb',
    borderWidth: 1,
    borderColor: '#fcd34d',
    borderRadius: 16,
    marginBottom: 2,
  },

  listContent: { paddingTop: 12, paddingBottom: 10 },
  empty: { alignItems: 'center', paddingVertical: 44, gap: 6, paddingHorizontal: 24 },
  emptyTitle: { color: '#475569', fontSize: 13, fontWeight: '800', textAlign: 'center' },
  emptySub: { color: '#94a3b8', fontSize: 11.5, fontWeight: '600', textAlign: 'center' },
});
