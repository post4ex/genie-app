import React, { useState, useMemo, useEffect, useRef, useCallback } from 'react';
import {
  StyleSheet, Text, View, ScrollView, FlatList, TextInput,
  TouchableOpacity, RefreshControl, Modal, Alert, Clipboard, Linking, ActivityIndicator, Share, Platform, BackHandler,
  useWindowDimensions
} from 'react-native';
import { COLORS } from '../styles/theme';
import { ROLE_LEVELS } from '../core/config';
import AggregatorSyncPanel, { isAutoSyncCarrier } from '../components/AggregatorSyncPanel';
import AggregatorCalcPanel from '../components/AggregatorCalcPanel';
import { getSheet, deleteFromSheet } from '../core/storage';
import { fmtDate, parseDate } from '../utils/formatIST';
import * as docgen from '../utils/docgen.js';
import * as Print from 'expo-print';
import * as ExpoLinking from 'expo-linking';
import { UploadViewer, resolveUploadUri, isPdfUpload, downloadUploadNative, shareUploadNative } from '../utils/upload-viewer';
import UploaderScreen from './UploaderScreen';
import { useToast } from '../components/Toast';
import { shareViewAsImage } from '../utils/capture';
import { extractTrackingContacts } from '../utils/track-contacts';
import UpdateStatusModal from '../components/UpdateStatusModal';
import AssignCarrierModal from '../components/AssignCarrierModal';
import TraceModal from '../components/TraceModal';
import ShipmentsReportModal from '../components/ShipmentsReportModal';
import ShipmentsAnalyticsModal from '../components/ShipmentsAnalyticsModal';
import SearchBar from '../components/SearchBar';
import FilterBar from '../components/FilterBar';
import FilterModal from '../components/FilterModal';
import DatePickerModal from '../components/DatePickerModal';
import ListItem from '../components/ListItem';
import { accentSparkle } from '../components/Tile';
import Icon, { GradientGlyph, GradientIcon } from '../components/icons';
import GradientText from '../components/GradientText';
import PageHeader from '../components/PageHeader';
import Tray from '../components/Tray';
import Button from '../components/Button';
import { useOtpGate } from '../components/OtpGate';
import DocCenterPane from '../components/DocCenterPane';
import ShipmentDetailsPane from '../components/ShipmentDetailsPane';
import TrackingPane from '../components/TrackingPane';
import { useLoadingOverlay } from '../components/LoadingOverlay';
import PartiesPane from '../components/PartiesPane';
import PackagingsPane from '../components/PackagingsPane';
import { LinearGradient } from 'expo-linear-gradient';

// ── Shipment Tiles (Total → Delivered → OFD → In Transit → TATs → …) ──────────
// Per-tile identity: bold MaterialCommunityIcons glyph painted in the tile's
// gradient, plus a soft web-matching tint + border for the card.
// (Assign Carrier moves to the Scans screen; Reports is a utility tile.)
// Web tile order (jawaS/shipments.js _tileLabels) + React-only In Transit and
// Reports extras. Assign Carrier keeps its dedicated split view.
const TILES = [
  { id: 'all',           label: 'Total',            icon: 'package-variant-closed', grad: ['#64748b', '#475569'], bg: '#f8fafc', border: '#e2e8f0' },
  { id: 'assign-carrier',label: 'Assign Carrier',   icon: 'truck-delivery',        grad: ['#0284c7', '#0ea5e9'], bg: '#f0f9ff', border: '#bae6fd' },
  { id: 'overduetat',    label: 'Overdue TAT',      icon: 'timer-sand',            grad: ['#ef4444', '#f97316'], bg: '#fef2f2', border: '#fecaca' },
  { id: 'exceptions',    label: 'Exceptions',       icon: 'alert',                 grad: ['#f43f5e', '#ef4444'], bg: '#fff1f1', border: '#fecaca' },
  { id: 'pending-pod',   label: 'Pending PODs',     icon: 'file-sign',             grad: ['#a855f7', '#7c3aed'], bg: '#faf5ff', border: '#e9d5ff' },
  { id: 'topay',         label: 'To Pay',           icon: 'cash',                  grad: ['#f59e0b', '#ea580c'], bg: '#fffbeb', border: '#fde68a' },
  { id: 'cod',           label: 'COD',              icon: 'credit-card',           grad: ['#8b5cf6', '#6d28d9'], bg: '#f5f3ff', border: '#ddd6fe' },
  { id: 'ofd',           label: 'Out for Delivery', icon: 'truck-fast',            grad: ['#3b82f6', '#06b6d4'], bg: '#eff6ff', border: '#bfdbfe' },
  { id: 'tat',           label: 'TAT Due',          icon: 'timer-outline',         grad: ['#ef4444', '#dc2626'], bg: '#fef2f2', border: '#fca5a5' },
  { id: 'heavy',         label: 'Heavy (>25 kg)',   icon: 'weight-lifter',         grad: ['#059669', '#10b981'], bg: '#ecfdf5', border: '#a7f3d0' },
  { id: 'highvalue',     label: 'High Value (>1L)', icon: 'diamond-stone',         grad: ['#1d4ed8', '#3b82f6'], bg: '#eff6ff', border: '#93c5fd' },
  { id: 'fov',           label: 'FOV',              icon: 'file-document',         grad: ['#0d9488', '#14b8a6'], bg: '#f0fdf4', border: '#99f6e4' },
  { id: 'delivered',     label: 'Delivered',        icon: 'check-circle',          grad: ['#16a34a', '#22c55e'], bg: '#f0fdf4', border: '#86efac' },
  { id: 'intransit',     label: 'In Transit',       icon: 'truck-delivery',        grad: ['#ea580c', '#f59e0b'], bg: '#fffbeb', border: '#fde68a' },
  { id: 'reports',       label: 'Reports',          icon: 'chart-bar',             grad: ['#6366f1', '#8b5cf6'], bg: '#f5f3ff', border: '#ddd6fe' },
  { id: 'analytics',     label: 'Analytics',        icon: 'chart-line',            grad: ['#0ea5e9', '#6366f1'], bg: '#eff6ff', border: '#c7d2fe' },
];

const STATE_CONFIG = {
  delivered:       { label: 'Delivered',        bg: '#dcfce7', color: '#15803d' },
  likelydelivered: { label: 'Delivered',        bg: '#dcfce7', color: '#15803d' },
  rto:             { label: 'RTO',              bg: '#fee2e2', color: '#b91c1c' },
  outfordelivery:  { label: 'Out for Delivery', bg: '#dbeafe', color: '#1d4ed8' },
  exception:       { label: 'Exception',        bg: '#ffedd5', color: '#c2410c' },
  offload:         { label: 'OffLoad',          bg: '#fef3c7', color: '#92400e' },
  intransit:       { label: 'In Transit',       bg: '#fef3c7', color: '#b45309' },
  pending:         { label: 'Pending',          bg: '#f1f5f9', color: '#475569' },
  booked:          { label: 'Booked',           bg: '#e0e7ff', color: '#3730a3' },
  pickup:          { label: 'Pickup',           bg: '#f3e8ff', color: '#6b21a8' },
  outforpickup:    { label: 'Out for Pickup',   bg: '#cffafe', color: '#0e7490' },
  deleted:         { label: 'Deleted',          bg: '#fee2e2', color: '#b91c1c' },
};

// ── Web-parity helpers (GENIE_WEB jawaS/shipments.js 1-to-1) ──────────────────
// ORDER_DATE may be unix seconds or milliseconds — normalize (>1e10 → ms).
const _orderMs = (o) => {
  const t = parseFloat(o?.ORDER_DATE);
  if (!t) return 0;
  return t > 1e10 ? t : t * 1000;
};

const _isTatDue = (o) => {
  const tat = parseInt(o?.TAT, 10);
  if (!tat || !o.ORDER_DATE) return false;
  const dueMs = _orderMs(o) + tat * 86400000;
  const today = new Date(); today.setHours(0, 0, 0, 0);
  const limit = new Date(today); limit.setDate(today.getDate() + 3); limit.setHours(23, 59, 59, 999);
  return dueMs >= today.getTime() && dueMs <= limit.getTime();
};

const _isOverdueTat = (o, state) => {
  const tat = parseInt(o?.TAT, 10);
  if (!tat || !o.ORDER_DATE) return false;
  const dueMs = _orderMs(o) + tat * 86400000;
  const today = new Date(); today.setHours(0, 0, 0, 0);
  const monthAgo = new Date(today); monthAgo.setDate(today.getDate() - 30);
  // Overdue = past due date, but not older than 1 month, and not delivered
  if (!(dueMs < today.getTime() && dueMs >= monthAgo.getTime())) return false;
  if (isDeliveredState(state)) return false;
  return true;
};

// Shipment state values arrive from different carriers with spaces, hyphens, or
// underscores (for example, "Out for Delivery"). The web compares canonical
// values such as `outfordelivery`, so use the same normalization for every tile,
// count, filter, and TAT quick-filter predicate.
const normalizeShipmentState = (value) => String(value ?? '')
  .trim()
  .toLowerCase()
  .replace(/[\s_-]+/g, '');

// Web parity (_isDelivered): the carrier reports both values as delivered.
const isDeliveredState = (state) => state === 'delivered' || state === 'likelydelivered';

const ASSIGN_DATE_RE = /^(\d{4})-(\d{2})-(\d{2})$/;
const parseAssignmentDate = (value) => {
  const match = ASSIGN_DATE_RE.exec(String(value ?? '').trim());
  if (!match) return null;
  const date = new Date(`${value}T00:00:00Z`);
  if (Number.isNaN(date.getTime())) return null;
  // Date.parse normalizes impossible dates (e.g. 2025-02-31), so reject them.
  if (date.getUTCFullYear() !== Number(match[1]) ||
      date.getUTCMonth() + 1 !== Number(match[2]) ||
      date.getUTCDate() !== Number(match[3])) return null;
  return date;
};

// Full-name option lists for the filter dropdowns (cool, human-readable).
const STATUS_OPTIONS = [
  { value: 'ALL', label: 'All Statuses' },
  { value: 'delivered', label: 'Delivered' },
  { value: 'outfordelivery', label: 'Out for Delivery' },
  { value: 'intransit', label: 'In Transit' },
  { value: 'offload', label: 'OffLoad' },
  { value: 'exception', label: 'Exception' },
  { value: 'pending', label: 'Pending' },
  { value: 'outforpickup', label: 'Out for Pickup' },
];
const PAY_OPTIONS = [
  { value: 'ALL', label: 'All Payment Modes' },
  { value: 'TOPAY', label: 'To Pay' },
  { value: 'COD', label: 'Cash on Delivery' },
  { value: 'PREPAID', label: 'Prepaid' },
];
const optionLabel = (options, v) => (options.find(o => o.value === v) || {}).label || v;

function OrdersScreen({
  orders = [], searchQuery, setSearchQuery, refreshing, onRefresh,
  b2b2cMap = {}, b2bList = [], carriersMap = {}, modesMap = {}, productsMap = {}, multiboxMap = {}, uploadsMap = {}, shipmentsMap = {},
  branchesMap = {}, token = '', apiBase = '', user = null, onEditOrder = null, onOpenUploader = null, role = 'STAFF', navigationRequest = null,
  onNavigationComplete = null, onBackHome = null, isActive = true
}) {
  const requestedOrder = navigationRequest?.type === 'detail' && navigationRequest.reference != null
    ? orders.find((order) => String(order?.REFERENCE) === String(navigationRequest.reference)) || null
    : null;
  const initialView = navigationRequest?.type === 'detail' && requestedOrder
    ? 'detail'
    : navigationRequest?.type === 'tile'
      ? 'list'
      : 'tiles';

  // Initialize directly into the requested destination so Dashboard → Orders
  // does not briefly render the Orders tile grid first.
  const [currentView, setCurrentView] = useState(initialView);
  const [selectedTile, setSelectedTile] = useState(navigationRequest?.type === 'tile' ? (navigationRequest.tileId || 'all') : 'all');
  const [selectedOrder, setSelectedOrder] = useState(requestedOrder);

  const [filterModalVisible, setFilterModalVisible] = useState(false);
  const [filterStatus, setFilterStatus] = useState('ALL');
  const [filterBranch, setFilterBranch] = useState('ALL');
  const [filterCode, setFilterCode] = useState('ALL');
  const [filterCarrier, setFilterCarrier] = useState('ALL');
  const [filterPayMode, setFilterPayMode] = useState('ALL');
  const [filterStartDate, setFilterStartDate] = useState('');
  const [filterEndDate, setFilterEndDate] = useState('');

  // Dedicated Assign Carrier tile state (web shipments-assign-carrier-tile.js parity)
  const [assignSearch, setAssignSearch] = useState('');
  const [assignSelectedOrder, setAssignSelectedOrder] = useState(null);
  const [assignCarrier, setAssignCarrier] = useState('');
  const [assignAwb, setAssignAwb] = useState('');
  const [assignOrderDate, setAssignOrderDate] = useState('');
  const [assignDateTarget, setAssignDateTarget] = useState(null);
  const [notifyModal, setNotifyModal] = useState(null);
  const [notifySel, setNotifySel] = useState({ consignor: true, consignee: true, client: false, groups: false });
  const [extraNotifySel, setExtraNotifySel] = useState({});
  const [callModal, setCallModal] = useState(null);
  const [bundleDocsSel, setBundleDocsSel] = useState({ details: true, receipt: true, tracking: true, pod: false, uploads: false });
  const [bundleFrightZero, setBundleFrightZero] = useState(false);
  const [notifySending, setNotifySending] = useState(false);
  const [assignTransitDate, setAssignTransitDate] = useState('');
  const [assignSaving, setAssignSaving] = useState(false);
  const [assignMessage, setAssignMessage] = useState('');
  const [assignFormDirty, setAssignFormDirty] = useState(false);
  const [assignTab, setAssignTab] = useState('manual');
  const [traceTargetRef, setTraceTargetRef] = useState(null);
  const { width: screenWidth } = useWindowDimensions();

  // Tracking API State
  const [liveTracking, setLiveTracking] = useState(null);
  const { showOverlay, hideOverlay } = useLoadingOverlay();
  const [trackingLoading, setTrackingLoading] = useState(false);

  const transitionLayer = useCallback((label, applyFn) => {
    showOverlay(label || 'Loading...', 1500);
    requestAnimationFrame(() => {
      applyFn?.();
    });
  }, [showOverlay]);

  useEffect(() => {
    const raf = requestAnimationFrame(() => {
      hideOverlay();
    });
    return () => cancelAnimationFrame(raf);
  }, [currentView, selectedTile, selectedOrder?.REFERENCE, hideOverlay]);
  const [podImageUrl, setPodImageUrl] = useState(null); // Active upload viewer URI
  const [podViewerTitle, setPodViewerTitle] = useState('Upload preview');
  const [podViewerIsPdf, setPodViewerIsPdf] = useState(false);
  const [tatQuickFilter, setTatQuickFilter] = useState(null); // 'delivered' | 'outfordelivery' | 'intransit' | null
  const [updateStatusTargetOrder, setUpdateStatusTargetOrder] = useState(null);
  // Web parity: per-order Assign Carrier modal + Charges Breakdown modal
  const [assignTargetOrder, setAssignTargetOrder] = useState(null);
  const [chargesOrder, setChargesOrder] = useState(null);
  // Web parity: Reports tile opens the tile-specific report sheet
  const [reportVisible, setReportVisible] = useState(false);
  const [reportTile, setReportTile] = useState('all');
  const [analyticsVisible, setAnalyticsVisible] = useState(false);
  const [analyticsTile, setAnalyticsTile] = useState('all');

  // Web parity (_applyRoleVisibility / canDelete / buy cost): role levels.
  const roleLevel = ROLE_LEVELS[String(role || '').toUpperCase()] || 0;
  const isStaffPlus = roleLevel >= (ROLE_LEVELS.STAFF || 10);
  const isManagerPlus = roleLevel >= (ROLE_LEVELS.MANAGER || 50);
  const isAdminPlus = roleLevel >= (ROLE_LEVELS.ADMIN || 90);

  // Scroll preservation refs & effect
  const tilesScrollRef = useRef(null);
  const tilesScrollOffsetRef = useRef(0);
  const flatListRef = useRef(null);
  const listScrollOffsetRef = useRef(0);
  const detailScrollRef = useRef(null);
  const trackingSectionYRef = useRef(0);
  const pendingTrackFocusRef = useRef(false);

  const scrollToTrackingSection = useCallback(() => {
    if (!detailScrollRef.current || trackingSectionYRef.current <= 0) return;
    pendingTrackFocusRef.current = false;
    setTimeout(() => {
      detailScrollRef.current?.scrollTo({
        y: Math.max(0, trackingSectionYRef.current - 12),
        animated: true,
      });
      onNavigationComplete?.();
    }, 120);
  }, [onNavigationComplete]);

  const lastHandledNavReqRef = useRef(null);
  const lastTrackedOrderRef = useRef(null);

  useEffect(() => {
    if (!navigationRequest) return;
    if (lastHandledNavReqRef.current === navigationRequest) return;

    if (navigationRequest.type === 'tile') {
      lastHandledNavReqRef.current = navigationRequest;
      setSelectedTile(navigationRequest.tileId || 'all');
      setSelectedOrder(null);
      setTatQuickFilter(null);
      setCurrentView('list');
      setSearchQuery?.('');
      setTimeout(() => onNavigationComplete?.(), 80);
      return;
    }

    if (navigationRequest.type === 'detail' && (navigationRequest.reference != null || navigationRequest.awb != null)) {
      const target = orders.find((order) =>
        (navigationRequest.reference != null && String(order?.REFERENCE) === String(navigationRequest.reference)) ||
        (navigationRequest.awb != null && String(order?.AWB_NUMBER || '').trim() === String(navigationRequest.awb).trim())
      );
      if (target) {
        lastHandledNavReqRef.current = navigationRequest;
        const sameOrder = String(selectedOrder?.REFERENCE || '') === String(target.REFERENCE) && currentView === 'detail';
        setSelectedOrder(target);
        setCurrentView('detail');
        if (navigationRequest.focusSection === 'tracking') {
          pendingTrackFocusRef.current = true;
          if (sameOrder && trackingSectionYRef.current > 0) {
            scrollToTrackingSection();
          }
        } else {
          setTimeout(() => onNavigationComplete?.(), 80);
        }
      }
    }
  }, [navigationRequest, orders, scrollToTrackingSection, onNavigationComplete]);

  useEffect(() => {
    listScrollOffsetRef.current = 0;
  }, [selectedTile]);

  useEffect(() => {
    if (currentView === 'tiles' && tilesScrollOffsetRef.current > 0) {
      const timer = setTimeout(() => {
        tilesScrollRef.current?.scrollTo({
          y: tilesScrollOffsetRef.current,
          animated: false,
        });
      }, 30);
      return () => clearTimeout(timer);
    }
    if (currentView === 'list' && listScrollOffsetRef.current > 0) {
      const timer = setTimeout(() => {
        flatListRef.current?.scrollToOffset({
          offset: listScrollOffsetRef.current,
          animated: false,
        });
      }, 30);
      return () => clearTimeout(timer);
    }
  }, [currentView]);

  // Back button handling across Orders views (detail → list → tiles → dashboard)
  useEffect(() => {
    if (!isActive || (Platform.OS === 'android' && !BackHandler?.addEventListener)) return undefined;
    const handleBack = () => {
      if (analyticsVisible) {
        setAnalyticsVisible(false);
        return true;
      }
      if (reportVisible) {
        setReportVisible(false);
        return true;
      }
      if (chargesOrder !== null) {
        setChargesOrder(null);
        return true;
      }
      if (assignTargetOrder !== null) {
        setAssignTargetOrder(null);
        return true;
      }
      if (updateStatusTargetOrder !== null) {
        setUpdateStatusTargetOrder(null);
        return true;
      }
      if (uploadVisible) {
        closeUpload();
        return true;
      }
      if (podImageUrl !== null) {
        setPodImageUrl(null);
        return true;
      }
      if (filterModalVisible) {
        setFilterModalVisible(false);
        return true;
      }
      if (currentView === 'detail') {
        transitionLayer('Loading list...', () => {
          setSelectedOrder(null);
          setCurrentView('list');
        });
        return true;
      }
      if (currentView === 'list' || currentView === 'assign' || currentView === 'assign-carrier') {
        transitionLayer('Loading tiles...', () => {
          setSelectedOrder(null);
          setAssignSelectedOrder(null);
          setCurrentView('tiles');
        });
        return true;
      }
      if (currentView === 'tiles') {
        onBackHome?.();
        return true;
      }
      return false;
    };
    const sub = BackHandler.addEventListener('hardwareBackPress', handleBack);
    return () => sub.remove();
  }, [
    isActive, currentView, filterModalVisible, updateStatusTargetOrder, assignTargetOrder,
    uploadVisible, chargesOrder, reportVisible, analyticsVisible, podImageUrl, onBackHome
  ]);

  // Web parity — state comes from the SHIPMENTS sheet first (shipmentsDataMap),
  // falling back to the order record (web: `s?.state || s?.STATE || order...`).
  const getOrderState = (o) => {
    const s = shipmentsMap[o?.REFERENCE];
    return normalizeShipmentState(s?.state || s?.STATE || o?.STATE || o?.state || 'pending');
  };

  // Web parity (_hasPODUpload): delivered with no POD upload = pending POD.
  const hasPodUpload = (ref) => (uploadsMap[ref] || []).some(u => String(u.UPLOAD_TYPE || '').toUpperCase() === 'POD');

  // Web parity (_sortMovements): newest activity_stamp first, then time_stamp.
  const sortMovements = (movs) => {
    if (!movs || !movs.length) return [];
    return movs.map((m, i) => ({ m, i })).sort((a, b) => {
      const aStamp = a.m.activity_stamp || a.m.ACTIVITY_STAMP || 0;
      const bStamp = b.m.activity_stamp || b.m.ACTIVITY_STAMP || 0;
      if (aStamp !== bStamp) return bStamp - aStamp;
      const aTs = a.m.time_stamp || a.m.TIME_STAMP || 0;
      const bTs = b.m.time_stamp || b.m.TIME_STAMP || 0;
      if (aTs !== bTs) return bTs - aTs;
      return a.i - b.i;
    }).map(x => x.m);
  };

  // Web parity (callApi): POST/DELETE to the operations server with the bearer token.
  const apiCall = async (path, body, method = 'POST') => {
    const res = await fetch(`${apiBase}${path}`, {
      method,
      headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${token}` },
      // The web sends JSON for POST, PUT, and DELETE. DELETE /api/deleteOrder
      // requires { reference }; omitting it makes FastAPI reject the request.
      body: method === 'GET' || method === 'HEAD' ? undefined : JSON.stringify(body || {}),
    });
    const json = await res.json().catch(() => ({}));
    if (!res.ok || json.status === 'error') throw new Error(json.message || json.detail || `HTTP ${res.status}`);
    return json;
  };

  const partyEmails = (o) => [...new Set([b2b2cMap[o?.CONSIGNOR]?.EMAIL, b2b2cMap[o?.CONSIGNEE]?.EMAIL].filter(Boolean))];
  const partyMobiles = (o) => [b2b2cMap[o?.CONSIGNOR]?.MOBILE, b2b2cMap[o?.CONSIGNEE]?.MOBILE].filter(Boolean).join(',');

  const parseGroupList = (raw) => {
    if (!raw) return [];
    if (Array.isArray(raw)) return raw.map((x) => String(x || '').trim()).filter(Boolean);
    const s = String(raw).trim();
    if (!s) return [];
    if (s.startsWith('[')) {
      try {
        const arr = JSON.parse(s);
        if (Array.isArray(arr)) return arr.map((x) => String(x || '').trim()).filter(Boolean);
      } catch (_) {}
    }
    return s.split(',').map((x) => x.trim()).filter(Boolean);
  };

  const resolveNotifyTargets = (o, channel) => {
    const cnor = b2b2cMap[o?.CONSIGNOR] || {};
    const cnee = b2b2cMap[o?.CONSIGNEE] || {};
    const clientRec = b2bList.find((c) => String(c?.CODE || '').toUpperCase() === String(o?.CODE || '').toUpperCase()) || {};
    const pick = (rec, isClient = false) => {
      if (channel === 'mail') return String(rec?.EMAIL || '').trim();
      return String((isClient ? (rec?.MOBILE_NUMBER || rec?.MOBILE) : rec?.MOBILE) || '').trim();
    };
    const groupIds = channel === 'wa' ? parseGroupList(clientRec?.WP_GROUP) : [];
    return {
      consignor: { label: 'Consignor', name: cnor.NAME || o?.CONSIGNOR || 'Consignor', contact: pick(cnor) },
      consignee: { label: 'Consignee', name: cnee.NAME || o?.CONSIGNEE || 'Consignee', contact: pick(cnee) },
      client: { label: 'Client', name: clientRec.B2B_NAME || clientRec.NAME || o?.CODE || 'Client', contact: pick(clientRec, true) },
      ...(channel === 'wa'
        ? {
            groups: {
              label: 'Groups',
              name: clientRec.B2B_NAME || clientRec.NAME || o?.CODE || 'Client Groups',
              contact: groupIds.join(','),
              display: groupIds.length ? `${groupIds.length} group(s)` : '',
            },
          }
        : {}),
    };
  };

  const openNotifyPrompt = (channel, title, order, onConfirm, extraOpts = null) => {
    if (!order) return;
    const targets = resolveNotifyTargets(order, channel);
    const hasAny = Boolean(targets.consignor.contact || targets.consignee.contact || targets.client.contact || targets.groups?.contact);
    if (!hasAny) {
      toast(
        channel === 'mail' ? 'No Email' : 'No Mobile',
        channel === 'mail'
          ? 'No email address on file for consignor, consignee, or client.'
          : 'No mobile number or group on file for consignor, consignee, or client.',
      );
      return;
    }
    const hasParties = Boolean(targets.consignor.contact || targets.consignee.contact);
    setNotifySel({
      consignor: Boolean(targets.consignor.contact),
      consignee: Boolean(targets.consignee.contact),
      client: !hasParties && Boolean(targets.client.contact),
      groups: !hasParties && !targets.client.contact && Boolean(targets.groups?.contact),
    });
    setNotifySending(false);
    setExtraNotifySel({});
    setNotifyModal({ channel, title, order, targets, onConfirm, extraRecipients: extraOpts?.extraRecipients || [], docOptions: extraOpts?.docOptions || null, docSectionTitle: extraOpts?.docSectionTitle || 'PDF DOCUMENTS TO INCLUDE', allowEmptyDocs: !!extraOpts?.allowEmptyDocs, showFrightZero: !!extraOpts?.showFrightZero });
  };

  const confirmNotifyPrompt = async () => {
    if (!notifyModal || notifySending) return;
    const { targets, onConfirm, channel, docOptions, allowEmptyDocs, extraRecipients } = notifyModal;
    const picked = ['consignor', 'consignee', 'client', 'groups']
      .filter((k) => notifySel[k] && targets[k]?.contact)
      .flatMap((k) => String(targets[k].contact).split(',').map((x) => x.trim()).filter(Boolean));
    const pickedExtra = Array.isArray(extraRecipients)
      ? extraRecipients.filter((c) => extraNotifySel[c.waNumber]).map((c) => c.waNumber)
      : [];
    const unique = [...new Set([...picked, ...pickedExtra])];
    if (!unique.length) {
      toast('Select Recipient', `Select at least one ${channel === 'mail' ? 'email' : 'WhatsApp'} recipient.`);
      return;
    }
    const pickedDocs = Array.isArray(docOptions)
      ? docOptions.filter((d) => !d.disabled && bundleDocsSel[d.key]).map((d) => d.key)
      : null;
    if (Array.isArray(docOptions) && !allowEmptyDocs && !pickedDocs.length) {
      toast('Select Document', 'Select at least one PDF document to include.');
      return;
    }
    setNotifySending(true);
    try {
      await onConfirm(unique.join(','), pickedDocs ? { docs: pickedDocs, fright_zero: bundleFrightZero } : undefined);
      setNotifyModal(null);
    } finally {
      setNotifySending(false);
    }
  };

  // ── Advanced filters (status/branch/code/carrier/pay-mode/search) ──
  // Shared by the list view AND the tile counts, so the tiles live-update as
  // filters are applied. Date bounds are excluded here on purpose: the list
  // adds the implicit month-start default, the tiles apply only explicit dates.
  const matchAdvancedFilters = (o) => {
    const state = getOrderState(o);
    if (filterStatus === 'delivered' ? !isDeliveredState(state) : (filterStatus !== 'ALL' && state !== filterStatus)) return false;
    // Web uses exact option values for these three dynamically populated
    // selects; do not silently merge distinct backend codes by case.
    if (filterBranch !== 'ALL' && String(o.BRANCH ?? '') !== filterBranch) return false;
    if (filterCode !== 'ALL' && String(o.CODE ?? '') !== filterCode) return false;
    if (filterCarrier !== 'ALL' && String(o.CARRIER ?? '') !== filterCarrier) return false;
    if (filterPayMode === 'TOPAY' && o.TOPAY !== 'Yes') return false;
    if (filterPayMode === 'COD' && (!o.COD || parseFloat(o.COD) <= 0)) return false;
    if (filterPayMode === 'PREPAID' && (o.TOPAY === 'Yes' || (o.COD && parseFloat(o.COD) > 0))) return false;

    // ── Search (web parity: ref/awb/names/cities/pincodes) ──
    if (searchQuery) {
      const q = searchQuery.toLowerCase();
      const cnor = b2b2cMap[o.CONSIGNOR] || {};
      const cnee = b2b2cMap[o.CONSIGNEE] || {};
      const haystack = [
        o.REFERENCE, o.AWB_NUMBER, o.INVOICE_ID, o.INV_NUMBER,
        cnor.NAME || o.CONSIGNOR, cnee.NAME || o.CONSIGNEE,
        cnee.CITY || o.DEST_CITY, cnee.PINCODE || o.DEST_PINCODE, cnor.CITY || o.ORIGIN_CITY,
      ].filter(Boolean).map(String).join('|').toLowerCase();
      if (!haystack.includes(q)) return false;
    }
    return true;
  };

  // Base set the tiles count on: advanced filters + explicit dates only
  // (no implicit month start, no tile predicate).
  const tileBaseOrders = useMemo(() => {
    const startMs = filterStartDate ? new Date(filterStartDate + 'T00:00:00Z').getTime() : 0;
    const endMs = filterEndDate ? new Date(filterEndDate + 'T23:59:59Z').getTime() : 0;
    return orders.filter(o => {
      if (!matchAdvancedFilters(o)) return false;
      const orderDate = parseDate(o.ORDER_DATE);
      if (startMs || endMs) {
        if (!orderDate) return false;
        if (startMs && orderDate.getTime() < startMs) return false;
        if (endMs && orderDate.getTime() > endMs) return false;
      }
      return true;
    });
  }, [orders, filterStatus, filterBranch, filterCode, filterCarrier, filterPayMode,
    filterStartDate, filterEndDate, searchQuery, b2b2cMap, shipmentsMap]);

  const tileCounts = useMemo(() => {
    const counts = { all: tileBaseOrders.length, topay: 0, cod: 0, tat: 0, overduetat: 0, heavy: 0, highvalue: 0, exceptions: 0, ofd: 0, 'pending-pod': 0, fov: 0, delivered: 0, intransit: 0, 'assign-carrier': 0 };

    tileBaseOrders.forEach(o => {
      const state = getOrderState(o);
      const isDelivered = isDeliveredState(state);
      const weight = parseFloat(o.WEIGHT || 0);
      const val = parseFloat(o.VALUE || 0);

      // Exclude delivered from: To Pay, COD, FOV, Heavy, High Value
      if (o.TOPAY === 'Yes' && !isDelivered) counts.topay++;
      if (o.COD && parseFloat(o.COD) > 0 && !isDelivered) counts.cod++;
      if (_isTatDue(o)) counts.tat++;
      if (_isOverdueTat(o, state)) counts.overduetat++;
      if (weight > 25 && !isDelivered) counts.heavy++;
      if (val > 100000 && !isDelivered) counts.highvalue++;
      if (state === 'exception') counts.exceptions++;
      if (state === 'outfordelivery') counts.ofd++;
      if (isDelivered) counts.delivered++;
      if (state === 'intransit') counts.intransit++;
      if (o.FOV === 'Yes' && !isDelivered) counts.fov++;
      if (isDelivered && !hasPodUpload(o.REFERENCE)) counts['pending-pod']++;
    });

    // Web tile count: unassigned, not delivered, booked within the last 30 days.
    const cutoff = Date.now() - 30 * 24 * 60 * 60 * 1000;
    counts['assign-carrier'] = tileBaseOrders.filter(o => {
      if (o.CARRIER && o.AWB_NUMBER) return false;
      if (isDeliveredState(getOrderState(o))) return false;
      return (parseDate(o.ORDER_DATE)?.getTime() || 0) >= cutoff;
    }).length;

    return counts;
  }, [tileBaseOrders, uploadsMap]);

  // Web parity (applyFilters): when NO explicit filters, default the view to the
  // 1st of the current month (or 1st of the previous month when today ≤ 10th).
  const implicitDefaultStart = useMemo(() => {
    const today = new Date();
    let firstDay;
    if (today.getDate() <= 10 && today.getMonth() > 0)
      firstDay = new Date(today.getFullYear(), today.getMonth() - 1, 1);
    else if (today.getDate() <= 10 && today.getMonth() === 0)
      firstDay = new Date(today.getFullYear() - 1, 11, 1);
    else
      firstDay = new Date(today.getFullYear(), today.getMonth(), 1);
    return firstDay.toISOString().split('T')[0];
  }, []);

  // Web populateFilters keeps the actual order values (rather than a hardcoded
  // catalog), so a backend branch/code/carrier is always selectable.
  const filterBranchOptions = useMemo(() => ['ALL', ...new Set(orders.map(o => String(o?.BRANCH ?? '')).filter(Boolean).sort())], [orders]);
  const filterCodeOptions = useMemo(() => ['ALL', ...new Set(orders.map(o => String(o?.CODE ?? '')).filter(Boolean).sort())], [orders]);
  const filterCarrierOptions = useMemo(() => ['ALL', ...new Set(orders.map(o => String(o?.CARRIER ?? '')).filter(Boolean).sort())], [orders]);

  // Full-name dropdown options — branch/carrier resolve their names from the
  // master maps (with the code kept as a muted sublabel).
  const branchFilterOptions = useMemo(() => filterBranchOptions.map(v => {
    if (v === 'ALL') return { value: 'ALL', label: 'All Branches' };
    const b = branchesMap[v];
    const name = (typeof b === 'string' ? b : (b?.BRANCH_NAME || b?.NAME)) || '';
    return { value: v, label: name || v, sublabel: name ? v : undefined };
  }), [filterBranchOptions, branchesMap]);
  // Client-name lookup — the order's CODE is the B2B customer's CODE || UID
  // (see BookOrderScreen), and the names live in the B2B customers list
  // (b2bList), NOT the b2b2c contacts map. Index every customer by
  // CODE and UID so the dropdown always resolves the display name.
  const clientNameByCode = useMemo(() => {
    const map = {};
    (Array.isArray(b2bList) ? b2bList : Object.values(b2bList || {})).forEach(c => {
      const name = (typeof c === 'string' ? c : (c?.B2B_NAME || c?.NAME)) || '';
      for (const k of [c?.CODE, c?.UID]) {
        if (k) map[k] = map[k] || name;
      }
    });
    return map;
  }, [b2bList]);

  // Client dropdown — filtering stays on the order's CODE, but the dropdown
  // displays the client's name (B2B name) with the code as a muted sublabel.
  const codeFilterOptions = useMemo(() => filterCodeOptions.map(v => {
    if (v === 'ALL') return { value: 'ALL', label: 'All Clients' };
    const name = clientNameByCode[v] || '';
    return { value: v, label: name || v, sublabel: name ? v : undefined };
  }), [filterCodeOptions, clientNameByCode]);
  const carrierFilterOptions = useMemo(() => filterCarrierOptions.map(v => {
    if (v === 'ALL') return { value: 'ALL', label: 'All Carriers' };
    const c = carriersMap[v];
    const name = (typeof c === 'string' ? c : (c?.COMPANY_NAME || c?.NAME)) || '';
    return { value: v, label: name || v, sublabel: name ? v : undefined };
  }), [filterCarrierOptions, carriersMap]);
  const assignmentCarrierOptions = useMemo(() => {
    const fromData = Object.entries(carriersMap || {}).map(([key, value]) => String(value?.COMPANY_CODE || key).trim()).filter(Boolean);
    return [...new Set(fromData.length ? fromData : filterCarrierOptions.filter(v => v !== 'ALL'))].sort();
  }, [carriersMap, filterCarrierOptions]);

  const hasExplicitFilters = filterStatus !== 'ALL' || filterBranch !== 'ALL' || filterCode !== 'ALL' ||
    filterCarrier !== 'ALL' || filterPayMode !== 'ALL' || filterStartDate !== '' || filterEndDate !== '' || !!searchQuery;
  // Status/payment are React-only conveniences. Keep the web's implicit
  // month-start date when only one of those conveniences is selected; the web
  // equivalent filters (branch/code/carrier/search/date) intentionally disable it.
  const hasWebEquivalentFilters = filterBranch !== 'ALL' || filterCode !== 'ALL' ||
    filterCarrier !== 'ALL' || filterStartDate !== '' || filterEndDate !== '' || !!searchQuery;

  const filteredOrders = useMemo(() => {
    // Web parity: date bounds — explicit dates, else the implicit month start
    const effStart = filterStartDate || (!hasWebEquivalentFilters ? implicitDefaultStart : '');
    // Match the web's explicit UTC boundaries exactly; local-time parsing shifts
    // records near midnight on devices outside the server timezone.
    const startMs = effStart ? new Date(effStart + 'T00:00:00Z').getTime() : 0;
    const endMs = filterEndDate ? new Date(filterEndDate + 'T23:59:59Z').getTime() : 0;

    const list = orders.filter(o => {
      const state = getOrderState(o);
      const isDelivered = isDeliveredState(state);

      // ── Tile filters (web _tileFilterMatch parity) ──
      if (selectedTile === 'topay' && (o.TOPAY !== 'Yes' || isDelivered)) return false;
      if (selectedTile === 'cod' && (!o.COD || parseFloat(o.COD) <= 0 || isDelivered)) return false;
      if (selectedTile === 'heavy' && (parseFloat(o.WEIGHT || 0) <= 25 || isDelivered)) return false;
      if (selectedTile === 'highvalue' && (parseFloat(o.VALUE || 0) <= 100000 || isDelivered)) return false;
      if (selectedTile === 'exceptions' && state !== 'exception') return false;
      if (selectedTile === 'ofd' && state !== 'outfordelivery') return false;
      if (selectedTile === 'delivered' && !isDelivered) return false;
      if (selectedTile === 'pending-pod' && (!isDelivered || hasPodUpload(o.REFERENCE))) return false;
      if (selectedTile === 'intransit' && state !== 'intransit') return false;
      if (selectedTile === 'fov' && (o.FOV !== 'Yes' || isDelivered)) return false;
      if (selectedTile === 'tat') {
        if (!_isTatDue(o)) return false;
        if (tatQuickFilter) {
          if (tatQuickFilter === 'intransit') return state && !isDelivered && state !== 'outfordelivery';
          if (tatQuickFilter === 'delivered') return isDelivered;
          return state === tatQuickFilter;
        }
      }
      if (selectedTile === 'overduetat') {
        if (!_isOverdueTat(o, state)) return false;
        if (tatQuickFilter) {
          if (tatQuickFilter === 'intransit') return state && !isDelivered && state !== 'outfordelivery';
          if (tatQuickFilter === 'delivered') return isDelivered;
          return state === tatQuickFilter;
        }
      }

      // ── Advanced filters + search (shared with tile counts) ──
      if (!matchAdvancedFilters(o)) return false;

      // ── Date range (web applyFilters parity) ──
      const orderDate = parseDate(o.ORDER_DATE);
      // Web excludes records with an invalid/missing ORDER_DATE even when the
      // user has supplied another filter and no date range.
      if (!orderDate) return false;
      if (startMs && orderDate.getTime() < startMs) return false;
      if (endMs && (!orderDate || orderDate.getTime() > endMs)) return false;
      return true;
    });

    // ── Web tile-specific sorts (applyFilters parity) ──
    if (selectedTile === 'tat' || selectedTile === 'overduetat') {
      list.sort((a, b) => (_orderMs(a) + parseInt(a.TAT || 0, 10) * 86400000) - (_orderMs(b) + parseInt(b.TAT || 0, 10) * 86400000));
    } else if (selectedTile === 'heavy') {
      list.sort((a, b) => parseFloat(b.WEIGHT || 0) - parseFloat(a.WEIGHT || 0));
    } else if (selectedTile === 'highvalue') {
      list.sort((a, b) => parseFloat(b.VALUE || 0) - parseFloat(a.VALUE || 0));
    } else {
      list.sort((a, b) => {
        const aTime = parseDate(a.ORDER_DATE || a.TIME_STAMP || a.TRANSIT_DATE)?.getTime() || 0;
        const bTime = parseDate(b.ORDER_DATE || b.TIME_STAMP || b.TRANSIT_DATE)?.getTime() || 0;
        return bTime - aTime;
      });
    }
    return list;
  }, [orders, selectedTile, tatQuickFilter, filterStatus, filterBranch, filterCode, filterCarrier, filterPayMode,
    filterStartDate, filterEndDate, searchQuery, b2b2cMap, shipmentsMap, uploadsMap,
    implicitDefaultStart, hasWebEquivalentFilters]);

  const activeTileObj = TILES.find(t => t.id === selectedTile) || TILES[0];
  const hasActiveAdvancedFilters = filterStatus !== 'ALL' || filterBranch !== 'ALL' || filterCode !== 'ALL' ||
    filterCarrier !== 'ALL' || filterPayMode !== 'ALL' || filterStartDate !== '' || filterEndDate !== '';

  const activeFilterCount = [filterStatus, filterBranch, filterCode, filterCarrier, filterPayMode]
    .filter(v => v !== 'ALL').length + ((filterStartDate || filterEndDate) ? 1 : 0);

  // Active-filter pills — shared by the tiles and list views.
  const activeFilterPills = [
    ...(filterStatus !== 'ALL' ? [`Status: ${optionLabel(STATUS_OPTIONS, filterStatus)}`] : []),
    ...(filterBranch !== 'ALL' ? [`Branch: ${optionLabel(branchFilterOptions, filterBranch)}`] : []),
    ...(filterCode !== 'ALL' ? [`Code: ${optionLabel(codeFilterOptions, filterCode)}`] : []),
    ...(filterCarrier !== 'ALL' ? [`Carrier: ${optionLabel(carrierFilterOptions, filterCarrier)}`] : []),
    ...(filterPayMode !== 'ALL' ? [`Pay: ${optionLabel(PAY_OPTIONS, filterPayMode)}`] : []),
    ...((filterStartDate || filterEndDate) ? [`Date: ${filterStartDate || '...'} to ${filterEndDate || '...'}`] : []),
  ];

  // ── Fetch Live Tracking History API Call ──
  const fetchTrackingHistory = async (ref, live = false) => {
    if (!ref) return;
    setTrackingLoading(true);
    if (live) showOverlay('Fetching live tracking...', 15000);
    try {
      // Web parity (app-api.js): non-live = cached movements via /api/movements,
      // live = forced carrier scrape via /api/track?live=true
      const url = live
        ? `${apiBase}/api/track?ref=${encodeURIComponent(ref)}&live=true`
        : `${apiBase}/api/movements?ref=${encodeURIComponent(ref)}`;
      const res = await fetch(url, {
        headers: { 'Authorization': `Bearer ${token}` }
      });
      const json = await res.json();
      if (json && (json.shipment || json.movements)) {
        setLiveTracking(json);
      }
    } catch (e) {
      console.log('Tracking fetch error:', e);
    } finally {
      setTrackingLoading(false);
      if (live) hideOverlay();
    }
  };

  const selectedOrderRef = selectedOrder?.REFERENCE ? String(selectedOrder.REFERENCE) : '';
  useEffect(() => {
    if (currentView === 'detail' && selectedOrderRef) {
      if (lastTrackedOrderRef.current === selectedOrderRef) return;
      lastTrackedOrderRef.current = selectedOrderRef;
      setLiveTracking(null);
      setPodImageUrl(null); // don't leak a previous order's POD modal into this one
      fetchTrackingHistory(selectedOrderRef, false);
    } else if (currentView !== 'detail') {
      lastTrackedOrderRef.current = null;
    }
  }, [currentView, selectedOrderRef]);

  // Web browser back: each time we move into a sub-view push a history entry
  // so the browser's back button walks detail → list → tiles. A backHandledRef
  // guard prevents the reverse navigation from pushing a duplicate entry.
  const backHandledRef = useRef(false);
  useEffect(() => {
    if (Platform.OS !== 'web' || typeof window === 'undefined') return undefined;
    const onPopState = () => {
      backHandledRef.current = true;
      if (currentView === 'detail') {
        setSelectedOrder(null);
        setCurrentView('list');
      } else if (currentView === 'list' || currentView === 'assign-carrier') {
        setSelectedOrder(null);
        setAssignSelectedOrder(null);
        setCurrentView('tiles');
      }
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, [currentView]);

  useEffect(() => {
    if (Platform.OS !== 'web' || typeof window === 'undefined') return;
    if (backHandledRef.current) {
      backHandledRef.current = false;
      return;
    }
    if (currentView !== 'tiles') {
      window.history.pushState({ view: currentView }, '');
    }
  }, [currentView]);

  const handleSelectTile = (tileId) => {
    // Web parity: Assign Carrier is Staff+ only.
    if (tileId === 'assign-carrier' && !isStaffPlus) {
      Alert.alert('Access denied', 'Staff+ permission is required.');
      return;
    }
    const tileObj = TILES.find(t => t.id === tileId);
    const label = tileObj ? `Loading ${tileObj.label}...` : 'Loading shipments...';
    transitionLayer(label, () => {
      setSelectedTile(tileId);
      setTatQuickFilter(null);
      setAssignMessage('');
      if (tileId === 'assign-carrier') {
        setAssignSearch('');
        setAssignSelectedOrder(null);
        setCurrentView('assign-carrier');
      } else {
        setCurrentView('list');
      }
    });
  };

  // ── Web-parity Mail / WhatsApp / Delete actions (real API calls) ─────────────
  const toast = (title, msg) => Alert.alert(title, msg);

  // Escape user fields interpolated into email HTML (harden the mail templates)
  const esc = (v) => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  const resolveFileUrl = (url) => resolveUploadUri(url, apiBase, token);

  const openUploadViewer = (uploadOrUri, title = 'Upload preview') => {
    const upload = typeof uploadOrUri === 'string' ? { FILE_URL: uploadOrUri } : (uploadOrUri || {});
    const uri = resolveUploadUri(upload.FILE_URL || upload.url || upload.pod_image || upload.POD_IMAGE, apiBase, token);
    if (!uri) return;
    setPodImageUrl(uri);
    setPodViewerTitle(title || upload.UPLOAD_TYPE || 'Upload preview');
    setPodViewerIsPdf(isPdfUpload(upload));
  };

  const mailShipment = (o) => {
    openNotifyPrompt('mail', `Email Shipment · ${o.AWB_NUMBER || o.REFERENCE}`, o, async (toCsv) => {
      try {
        await apiCall('/api/mailOrder', { reference: o.REFERENCE, to: toCsv, template: 'SHIPMENT_DETAIL', template_vars: {} });
        toast('✅ Email sent', `To: ${toCsv}`);
      } catch (e) { toast('❌ Mail failed', e.message); }
    });
  };

  const mailShipmentTracking = (o) => {
    const s = liveTracking?.shipment || {};
    const movs = liveTracking?.movements || [];
    const sc = STATE_CONFIG[normalizeShipmentState(s.state)] || STATE_CONFIG.intransit;
    const movRows = movs.map(m => `<tr><td style='border:1px solid #ddd;padding:5px'>${esc(m.date)}</td><td style='border:1px solid #ddd;padding:5px'>${esc(m.time)}</td><td style='border:1px solid #ddd;padding:5px'>${esc(m.location)}</td><td style='border:1px solid #ddd;padding:5px'>${esc(m.activity)}</td></tr>`).join('');
    const movTable = movs.length
      ? `<table style='border-collapse:collapse;width:100%;font-size:12px'><thead><tr><th style='border:1px solid #ddd;padding:5px;background:#f5f5f5'>Date</th><th style='border:1px solid #ddd;padding:5px;background:#f5f5f5'>Time</th><th style='border:1px solid #ddd;padding:5px;background:#f5f5f5'>Location</th><th style='border:1px solid #ddd;padding:5px;background:#f5f5f5'>Activity</th></tr></thead><tbody>${movRows}</tbody></table>`
      : '<p style="font-size:12px;color:#999">No movement history available.</p>';
    openNotifyPrompt('mail', `Email Tracking · ${o.AWB_NUMBER || o.REFERENCE}`, o, async (toCsv) => {
      try {
        await apiCall('/api/mailOrder', {
          reference: o.REFERENCE, to: toCsv, template: 'SHIPMENT_TRACKING',
          template_vars: {
            STATUS_LABEL: sc.label,
            STATUS_ROW: s.status_raw ? `<tr><td style='padding:8px 10px;font-weight:bold;background:#f5f5f5'>Status</td><td style='padding:8px 10px'>${esc(s.status_raw)}</td></tr>` : '',
            ORIGIN_ROW: s.carrier_origin ? `<tr><td style='padding:8px 10px;font-weight:bold'>Origin</td><td style='padding:8px 10px'>${esc(s.carrier_origin)}</td></tr>` : '',
            DEST_ROW: s.carrier_destination ? `<tr><td style='padding:8px 10px;font-weight:bold;background:#f5f5f5'>Destination</td><td style='padding:8px 10px'>${esc(s.carrier_destination)}</td></tr>` : '',
            MOV_TABLE: movTable,
          },
        });
        toast('✅ Email sent', `Tracking status to ${toCsv}`);
      } catch (e) { toast('❌ Mail failed', e.message); }
    });
  };

  const mailShipmentUploads = (o) => {
    const prods = productsMap[o.REFERENCE] || [];
    const boxes = multiboxMap[o.REFERENCE] || [];
    const ups = uploadsMap[o.REFERENCE] || uploadsMap[o.AWB_NUMBER] || [];
    const row = (cells) => `<tr>${cells.map(c => `<td style='border:1px solid #ddd;padding:5px'>${esc(c)}</td>`).join('')}</tr>`;
    const prodTable = prods.length ? `<h3 style='font-size:13px;color:#1a237e;margin:16px 0 6px'>Products</h3><table style='border-collapse:collapse;width:100%;font-size:12px'><thead><tr><th style='border:1px solid #ddd;padding:5px;background:#f5f5f5'>Product</th><th style='border:1px solid #ddd;padding:5px;background:#f5f5f5'>Doc#</th><th style='border:1px solid #ddd;padding:5px;background:#f5f5f5'>EWay</th><th style='border:1px solid #ddd;padding:5px;background:#f5f5f5'>Amount</th></tr></thead><tbody>${prods.map(p => row([p.PRODUCT || '', p.DOC_NUMBER || '', p.EWAY_IF || '', parseFloat(p.AMOUNT || 0).toFixed(2)])).join('')}</tbody></table>` : '';
    const boxTable = boxes.length ? `<h3 style='font-size:13px;color:#1a237e;margin:16px 0 6px'>MultiBox</h3><table style='border-collapse:collapse;width:100%;font-size:12px'><thead><tr><th style='border:1px solid #ddd;padding:5px;background:#f5f5f5'>Box#</th><th style='border:1px solid #ddd;padding:5px;background:#f5f5f5'>Weight</th><th style='border:1px solid #ddd;padding:5px;background:#f5f5f5'>L×B×H</th><th style='border:1px solid #ddd;padding:5px;background:#f5f5f5'>ChgWt</th></tr></thead><tbody>${boxes.map(b => row([b.BOX_NUM || '', parseFloat(b.WEIGHT || 0).toFixed(2), `${parseFloat(b.LENGTH || 0)}×${parseFloat(b.BREADTH || 0)}×${parseFloat(b.HIGHT || 0)}`, parseFloat(b.CHG_WT || 0).toFixed(2)])).join('')}</tbody></table>` : '';
    const uplTable = ups.length ? `<h3 style='font-size:13px;color:#1a237e;margin:16px 0 6px'>Uploads</h3><table style='border-collapse:collapse;width:100%;font-size:12px'><thead><tr><th style='border:1px solid #ddd;padding:5px;background:#f5f5f5'>Type</th><th style='border:1px solid #ddd;padding:5px;background:#f5f5f5'>Doc#/ID</th><th style='border:1px solid #ddd;padding:5px;background:#f5f5f5'>Details</th><th style='border:1px solid #ddd;padding:5px;background:#f5f5f5'>Date</th></tr></thead><tbody>${ups.map(u => {
      const idt = u.AWB_NUMBER || u.KYC_NUMBER || u.REFERENCE || '';
      let det = u.STATUS_REMARK || '';
      if (u.UPLOAD_TYPE === 'MultiBox') det = `Child:${u.CHILD_AWB || ''}`;
      else if (u.UPLOAD_TYPE === 'KYC') det = `${u.CUSTOMER_UID || ''}(${u.KYC_TYPE || ''})`;
      else if (u.UPLOAD_TYPE === 'Product') det = `${u.DOC_NUMBER || ''}(${u.DOC_TYPE || ''})`;
      return row([u.UPLOAD_TYPE || '', idt, det, u.TIME_STAMP || '']);
    }).join('')}</tbody></table>` : '';
    openNotifyPrompt('mail', `Email Uploads · ${o.AWB_NUMBER || o.REFERENCE}`, o, async (toCsv) => {
      try {
        await apiCall('/api/mailOrder', {
          reference: o.REFERENCE, to: toCsv, template: 'SHIPMENT_UPLOADS',
          template_vars: { PRODUCTS_TABLE: prodTable, MULTIBOX_TABLE: boxTable, UPLOADS_TABLE: uplTable },
        });
        toast('✅ Email sent', `Uploads summary to ${toCsv}`);
      } catch (e) { toast('❌ Mail failed', e.message); }
    });
  };

  const waOrder = (o, payload, label = 'WhatsApp Shipment') => {
    openNotifyPrompt('wa', `${label} · ${o.AWB_NUMBER || o.REFERENCE}`, o, async (toCsv) => {
      try {
        const res = await apiCall('/api/waOrder', { reference: o.REFERENCE, to: toCsv, audience: 'b2b', ...payload });
        toast('✅ WhatsApp sent', (res.sent_to || []).join(', ') || 'Message delivered');
      } catch (e) { toast('❌ WhatsApp failed', e.message); }
    });
  };

  const waShipment = (o) => {
    const ups = uploadsMap[o.REFERENCE] || [];
    const hasPod = ups.some((u) => String(u.UPLOAD_TYPE || '').toUpperCase() === 'POD');
    const hasOtherUploads = ups.some((u) => String(u.UPLOAD_TYPE || '').toUpperCase() !== 'POD');
    setBundleDocsSel({ details: true, receipt: true, tracking: true, pod: hasPod, uploads: false });
    setBundleFrightZero(false);
    openNotifyPrompt(
      'wa',
      `WhatsApp PDF Bundle · ${o.AWB_NUMBER || o.REFERENCE}`,
      o,
      async (toCsv, meta) => {
        try {
          const res = await apiCall('/api/waOrderBundle', {
            reference: o.REFERENCE,
            to: toCsv,
            docs: meta?.docs || ['details', 'receipt', 'tracking', 'pod'],
            fright_zero: !!meta?.fright_zero,
          });
          toast('✅ WhatsApp PDF sent', `${(res.included || []).join(', ') || 'Bundle'} → ${(res.sent_to || []).join(', ')}`);
        } catch (e) { toast('❌ WhatsApp failed', e.message); }
      },
      {
        showFrightZero: true,
        docOptions: [
          { key: 'details',  label: 'Details' },
          { key: 'receipt',  label: 'Receipt' },
          { key: 'tracking', label: 'Tracking' },
          { key: 'pod',      label: 'POD', disabled: !hasPod },
          { key: 'uploads',  label: 'Uploads', disabled: !hasOtherUploads },
        ],
      },
    );
  };

  const dialPhone = async (rawPhone) => {
    const num = String(rawPhone || '').replace(/[^\d+]/g, '');
    if (!num) {
      toast('Invalid Number', 'Phone number is missing.');
      return;
    }
    const url = `tel:${num}`;
    setCallModal(null);
    try {
      await ExpoLinking.openURL(url);
    } catch (_) {
      try {
        await Linking.openURL(url);
      } catch (__) {
        try { Clipboard.setString(num); } catch (___) {}
        toast('Dialer Unavailable', `Copied ${num} to clipboard.`);
      }
    }
  };

  const callShipmentBranches = (o) => {
    const movs = (liveTracking?.movements && liveTracking.movements.length)
      ? liveTracking.movements
      : (liveTracking?.shipment?.movements || o?.movements || []);
    const contacts = extractTrackingContacts(movs);
    if (!contacts.length) {
      toast('No Contacts', 'No branch or feeder phone numbers found in tracking.');
      return;
    }
    setCallModal({ title: o.AWB_NUMBER || o.REFERENCE, contacts });
  };

  const waShipmentTracking = (o) => {
    const s = liveTracking?.shipment || {};
    const sc = STATE_CONFIG[normalizeShipmentState(s.state)] || STATE_CONFIG.intransit;
    const ups = uploadsMap[o.REFERENCE] || uploadsMap[o.AWB_NUMBER] || [];
    const hasPod = ups.some((u) => String(u.UPLOAD_TYPE || '').toUpperCase() === 'POD');
    const movs = (liveTracking?.movements && liveTracking.movements.length)
      ? liveTracking.movements
      : (liveTracking?.shipment?.movements || o?.movements || []);
    const feederMobiles = extractTrackingContacts(movs).filter((c) => c.type === 'mobile' && c.waNumber);
    const docOptions = [
      { key: 'tracking_image', label: 'Tracking Image (PNG)' },
      { key: 'details',        label: 'Shipment Details (PDF)' },
      ...(hasPod ? [{ key: 'pod', label: 'Include POD' }] : []),
    ];
    setBundleDocsSel({ tracking_image: true, details: false, pod: hasPod });
    openNotifyPrompt(
      'wa',
      `WhatsApp Tracking · ${o.AWB_NUMBER || o.REFERENCE}`,
      o,
      async (toCsv, meta) => {
        const docs = meta?.docs || ['tracking_image'];
        try {
          const res = await apiCall('/api/waOrder', {
            reference: o.REFERENCE,
            to: toCsv,
            audience: 'b2b',
            template: 'SHIPMENT_TRACKING',
            include_tracking_image: docs.includes('tracking_image'),
            include_details: docs.includes('details'),
            include_pod: docs.includes('pod'),
            template_vars: {
              status: sc.label + (s.status_raw ? ` — ${s.status_raw}` : ''),
              origin_line: s.carrier_origin ? `Origin: ${s.carrier_origin}\n` : '',
              dest_line: s.carrier_destination ? `Dest: ${s.carrier_destination}\n` : '',
              movements: '',
            },
          });
          toast('✅ Tracking queued', (res.sent_to || []).join(', ') || 'Queued');
        } catch (e) { toast('❌ WhatsApp failed', e.message); }
      },
      { docSectionTitle: 'ATTACHMENTS TO INCLUDE', docOptions, extraRecipients: feederMobiles, allowEmptyDocs: true },
    );
  };

  const waShipmentUploads = (o) => {
    const ups = uploadsMap[o.REFERENCE] || uploadsMap[o.AWB_NUMBER] || [];
    const availableTypes = [...new Set(ups.filter((u) => u.FILE_URL).map((u) => String(u.UPLOAD_TYPE || '').trim()).filter(Boolean))];
    const initSel = {};
    availableTypes.forEach((t) => { initSel[t] = true; });
    setBundleDocsSel(initSel);
    const docOptions = availableTypes.map((t) => ({ key: t, label: t === 'Reciept' ? 'Receipt' : t }));
    openNotifyPrompt(
      'wa',
      `WhatsApp Uploads · ${o.AWB_NUMBER || o.REFERENCE}`,
      o,
      async (toCsv, meta) => {
        const selected = meta?.docs || availableTypes;
        const fileUrls = ups
          .filter((u) => u.FILE_URL && selected.includes(String(u.UPLOAD_TYPE || '').trim()))
          .map((u) => ({
            url: u.FILE_URL,
            caption: `${u.UPLOAD_TYPE} — ${o.AWB_NUMBER || o.REFERENCE}`,
            filename: u.FILE_URL.split('/').pop(),
          }));
        const uploadTypes = selected.map((t) => (t === 'Reciept' ? 'Receipt' : t)).join(', ') || 'None';
        try {
          const res = await apiCall('/api/waOrder', {
            reference: o.REFERENCE,
            to: toCsv,
            audience: 'b2b',
            template: 'SHIPMENT_UPLOADS',
            template_vars: { upload_types: uploadTypes },
            file_urls: fileUrls,
          });
          toast('✅ Uploads queued', (res.sent_to || []).join(', ') || 'Queued');
        } catch (e) { toast('❌ WhatsApp failed', e.message); }
      },
      { docSectionTitle: 'UPLOADS TO INCLUDE', docOptions, allowEmptyDocs: true },
    );
  };

  // Per-doc WhatsApp — generates & sends separate backend PDF via /api/waOrderBundle
  const waDoc = (o, docType) => {
    const docMap = {
      'Label':       { title: 'Shipping Label', docs: ['label'],              fz: false },
      'Receipt':     { title: 'Receipt',        docs: ['receipt'],            fz: true  },
      'POD':         { title: 'POD',            docs: ['pod'],                fz: false },
      'Office Copy': { title: 'Office Copy',    docs: ['details', 'receipt'], fz: false },
      'Docs + Box':  { title: 'Docs + Box',     docs: ['details', 'uploads'], fz: false },
    };
    const cfg = docMap[docType] || { title: docType, docs: ['details'], fz: false };
    setBundleFrightZero(false);
    openNotifyPrompt(
      'wa',
      `WhatsApp ${cfg.title} · ${o.AWB_NUMBER || o.REFERENCE}`,
      o,
      async (toCsv, meta) => {
        try {
          const res = await apiCall('/api/waOrderBundle', {
            reference: o.REFERENCE,
            to: toCsv,
            docs: cfg.docs,
            fright_zero: !!meta?.fright_zero,
          });
          toast(`✅ ${cfg.title} sent`, `${(res.included || []).join(', ') || 'PDF'} → ${(res.sent_to || []).join(', ')}`);
        } catch (e) { toast('❌ WhatsApp failed', e.message); }
      },
      cfg.fz ? { showFrightZero: true } : null,
    );
  };

  const removeOrderFromLocalReplica = async (reference) => {
    if (!reference) return;
    const orderSheet = await getSheet('ORDERS');
    const orderKeys = Object.entries(orderSheet || {})
      .filter(([, row]) => String(row?.REFERENCE ?? '') === String(reference))
      .map(([key]) => key);
    if (orderKeys.length) await deleteFromSheet('ORDERS', orderKeys);
    for (const collection of ['MULTIBOX', 'PRODUCTS', 'UPLOADS', 'SHIPMENTS']) {
      const sheet = await getSheet(collection);
      const childKeys = Object.entries(sheet || {})
        .filter(([, row]) => String(row?.REFERENCE ?? '') === String(reference))
        .map(([key]) => key);
      if (childKeys.length) await deleteFromSheet(collection, childKeys);
    }
  };

  const deleteOrder = (o) => {
    Alert.alert('Delete order', `Delete order ${o.REFERENCE}? This cannot be undone.`, [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Delete', style: 'destructive', onPress: async () => {
          try {
            // Order delete is OTP-gated (web boDeleteOrder parity)
            const writeToken = await otpGate.open('order_write', o.REFERENCE, `Delete order ${o.REFERENCE}`);
            if (!writeToken) return;
            await apiCall('/api/deleteOrder', { reference: o.REFERENCE, write_token: writeToken }, 'DELETE');
            // Do not wait for the next SSE/full-sync cycle to remove the row:
            // the web removes it from its current replica immediately too.
            try {
              await removeOrderFromLocalReplica(o.REFERENCE);
            } catch (localError) {
              // Server deletion succeeded; a later refresh/SSE will reconcile
              // the replica even if the immediate local cleanup is unavailable.
              console.warn('[Orders] local delete cleanup:', localError.message);
            }
            toast('✅ Deleted', `Order ${o.REFERENCE} deleted`);
            setCurrentView('tiles');
            setSelectedOrder(null);
            if (onRefresh) onRefresh();
          } catch (e) { toast('❌ Delete failed', e.message); }
        },
      },
    ]);
  };

  // Web parity (resetShipmentTracking): admin-only wipe of tracking movements.
  const resetTracking = (o) => {
    if (!o?.REFERENCE) return;
    Alert.alert(
      'Reset tracking?',
      `Delete ALL tracking movements of ${o.REFERENCE} and reset the shipment to 'Pickup'?\n\nOrder / AWB / Carrier records will NOT be touched. This cannot be undone.`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Delete Movements',
          style: 'destructive',
          onPress: async () => {
            try {
              const writeToken = await otpGate.open('movements_write', o.REFERENCE, 'Reset shipment tracking');
              if (!writeToken) return;
              const res = await apiCall('/api/deleteShipmentMovements', { reference: o.REFERENCE, write_token: writeToken }, 'POST');
              toast('Tracking reset', `${res.deleted ?? 0} movements deleted — shipment is back to Pickup.`);
              fetchTrackingHistory(o.REFERENCE, false);
              onRefresh?.();
            } catch (e) {
              if (!e || e.message !== 'cancelled') toast('❌ Reset failed', (e && e.message) || 'Something went wrong');
            }
          },
        },
      ],
    );
  };

  const deleteUpload = (up) => {
    Alert.alert('Delete upload', 'Permanently remove this upload file?', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Delete', style: 'destructive', onPress: async () => {
          try {
            // Upload delete is OTP-gated
            const writeToken = await otpGate.open('upload_delete', up.UPLOAD_UID, 'Delete upload');
            if (!writeToken) return;
            await apiCall(`/api/upload/${up.UPLOAD_UID}`, { write_token: writeToken }, 'DELETE');
            toast('✅ Deleted', 'Upload record removed');
            if (onRefresh) onRefresh();
          } catch (e) { toast('❌ Delete failed', e.message); }
        },
      },
    ]);
  };

  // ── Document Center actions (web printSelectedShipment*/download*/mail* parity) ──
  const [labelLayout, setLabelLayout] = useState('4up-portrait'); // '2up-landscape' | '4up-portrait' (web window._labelLayout)
  const showToast = useToast(); // global auto-dismissing in-app notification
  const otpGate = useOtpGate({ apiBase, token, user });
  const [uploadVisible, setUploadVisible] = useState(false);
  // Capture area for the Packagings & Uploads share-image button — wraps the
  // Shipment Details → Packagings region of the detail view (utils/capture.js).
  const captureAreaRef = useRef(null);

  // Share the Shipment Details → Packagings & Uploads region as a PNG.
  const shareShipmentArea = async (o) => {
    if (!captureAreaRef.current) return;
    try {
      await shareViewAsImage(captureAreaRef, { title: `${o?.AWB_NUMBER || o?.REFERENCE || 'Shipment'} - Details & Uploads` });
      if (Platform.OS === 'web') showToast({ title: 'Image ready', msg: 'PNG downloaded', tone: 'success' });
    } catch (e) {
      showToast({ title: 'Share failed', msg: e.message, tone: 'error' });
    }
  };
  const [uploadTarget, setUploadTarget] = useState(null);

  useEffect(() => {
    docgen.setDocgenContext({
      modesDataMap: new Map(Object.entries(modesMap || {})),
      branchDataMap: new Map(Object.entries(branchesMap || {})),
      labelLayout,
    });
  }, [modesMap, branchesMap, labelLayout]);

  const DOC_KIND_SLUG = { 'Label': 'Label', 'Receipt': 'Receipt', 'POD': 'POD', 'Office Copy': 'OfficeCopy', 'Docs + Box': 'DocsAndBox' };
  const DOC_KIND_LABEL = { 'Label': 'Shipping Label', 'Receipt': 'Receipt', 'POD': 'Proof of Delivery', 'Office Copy': 'Office Copy', 'Docs + Box': 'Docs & Box Labels' };

  const _docCtx = (o) => ({
    cnor: b2b2cMap[o.CONSIGNOR],
    cnee: b2b2cMap[o.CONSIGNEE],
    products: productsMap[o.REFERENCE] || o.products || [],
    multiboxItems: multiboxMap[o.REFERENCE] || o.multibox || o.boxes || [],
    branch: branchesMap[o.BRANCH],
    layout: labelLayout,
  });

  const printDoc = async (o, kind) => {
    const slug = DOC_KIND_SLUG[kind] || kind;
    const html = docgen.buildSingleDocHtml(slug, o, _docCtx(o));
    const title = `${kind} - ${o.AWB_NUMBER || o.REFERENCE}`;
    try {
      if (Platform.OS === 'web') docgen.openDocInNewTab(title, html);
      else await Print.printAsync({ html });
    } catch (e) { toast('❌ Print failed', e.message); }
  };

  const printAllDocs = async (o) => {
    const html = docgen.buildAllDocsHtml(o, _docCtx(o));
    try {
      if (Platform.OS === 'web') docgen.openDocInNewTab(`All Docs - ${o.AWB_NUMBER || o.REFERENCE}`, html);
      else await Print.printAsync({ html });
    } catch (e) { toast('❌ Print failed', e.message); }
  };

  // Download bundles the document HTML into a PDF via the global util
  // (utils/pdf.js): native renders + save/shares, web downloads the .pdf.
  // docgen.downloadDocAsPdf handles the doc-specific print wrapper/barcodes.
  const downloadDoc = async (o, kind) => {
    const slug = DOC_KIND_SLUG[kind] || kind;
    const html = docgen.buildSingleDocHtml(slug, o, _docCtx(o));
    const title = `${slug} - ${o.AWB_NUMBER || o.REFERENCE}`;
    try {
      await docgen.downloadDocAsPdf(title, html);
      toast('✅ PDF ready', `${title}.pdf`);
    } catch (e) { toast('❌ Download failed', e.message); }
  };

  const downloadAllDocs = async (o) => {
    const title = `AllDocs - ${o.AWB_NUMBER || o.REFERENCE}`;
    try {
      const html = docgen.buildAllDocsHtml(o, _docCtx(o));
      await docgen.downloadDocAsPdf(title, html);
      toast('✅ PDF ready', `${title}.pdf`);
    } catch (e) { toast('❌ Download failed', e.message); }
  };

  const mailDoc = (o, kind) => {
    const slug = DOC_KIND_SLUG[kind] || kind;
    const label = DOC_KIND_LABEL[kind] || kind;
    openNotifyPrompt('mail', `Email ${label} · ${o.AWB_NUMBER || o.REFERENCE}`, o, async (toCsv) => {
      try {
        const html = docgen.buildSingleDocHtml(slug, o, _docCtx(o));
        const att = docgen.docToAttachment(`${slug} - ${o.AWB_NUMBER || o.REFERENCE}`, html);
        await apiCall('/api/mailOrder', {
          reference: o.REFERENCE,
          to: toCsv,
          template: 'SHIPMENT_DOC',
          template_vars: { DOC_LABEL: label },
          attachment_b64: att.b64,
          attachment_name: att.name,
        });
        toast('✅ Email sent', `Attachment to ${toCsv}`);
      } catch (e) { toast('❌ Mail failed', e.message); }
    });
  };

  const toggleLabelLayout = () => {
    const next = labelLayout === '4up-portrait' ? '2up-landscape' : '4up-portrait';
    setLabelLayout(next);
    // Self-destructive confirmation — auto-dismisses, no OK button.
    showToast({ title: 'Label Layout', msg: next === '4up-portrait' ? 'Switched to 4-up Portrait' : 'Switched to 2-up Landscape' });
  };

  const openUpload = (o, opts = {}) => {
    if (onOpenUploader) {
      onOpenUploader(o, opts);
      return;
    }
    setUploadTarget(o);
    setUploadVisible(true);
  };
  const closeUpload = () => { setUploadVisible(false); setUploadTarget(null); };

  const handleSelectOrder = React.useCallback((order) => {
    transitionLayer('Opening shipment...', () => {
      setSelectedOrder(order);
      setCurrentView('detail');
    });
  }, [transitionLayer]);

  const renderOrderItem = React.useCallback(({ item }) => (
    <WebShipmentListItem
      order={item}
      b2b2cMap={b2b2cMap}
      modesMap={modesMap}
      shipmentsMap={shipmentsMap}
      isSelected={selectedOrder?.REFERENCE === item.REFERENCE}
      onSelect={handleSelectOrder}
    />
  ), [b2b2cMap, modesMap, shipmentsMap, selectedOrder?.REFERENCE, handleSelectOrder]);

  const handleResetAdvancedFilters = () => {
    setFilterStatus('ALL');
    setFilterBranch('ALL');
    setFilterCode('ALL');
    setFilterCarrier('ALL');
    setFilterPayMode('ALL');
    setFilterStartDate('');
    setFilterEndDate('');
    setTatQuickFilter(null);
  };

  // Web Assign Carrier tile: recent shipments are sorted with incomplete rows
  // first, then complete rows, both newest-first. The tile's count itself still
  // counts only incomplete recent rows, exactly like the web.
    const assignRows = useMemo(() => {
    const cutoff = Date.now() - 30 * 24 * 60 * 60 * 1000;
    const within30 = orders.filter((o) => (parseDate(o?.ORDER_DATE)?.getTime() || 0) >= cutoff);
    // Web parity: fall back to all orders when no recent rows exist.
    const pool = within30.length ? within30 : orders;
    const q = assignSearch.trim().toLowerCase();
    const matches = (o) => {
      if (!q) return true;
      const consignor = b2b2cMap[o.CONSIGNOR]?.NAME || o.CONSIGNOR || '';
      const consignee = b2b2cMap[o.CONSIGNEE]?.NAME || o.CONSIGNEE || '';
      return [o.REFERENCE, o.AWB_NUMBER, consignor, consignee]
        .filter(Boolean).map(String).join('|').toLowerCase().includes(q);
    };
    // Web parity: unassigned + not delivered first, then everything else.
    const isIncomplete = (o) => (!o.CARRIER || !o.AWB_NUMBER) && !isDeliveredState(getOrderState(o));
    return pool.filter(matches).sort((a, b) => {
      const incompleteA = isIncomplete(a);
      const incompleteB = isIncomplete(b);
      if (incompleteA !== incompleteB) return incompleteA ? -1 : 1;
      return (parseDate(b.ORDER_DATE)?.getTime() || 0) - (parseDate(a.ORDER_DATE)?.getTime() || 0);
    });
  }, [orders, assignSearch, b2b2cMap, shipmentsMap]);

  // If SSE/full sync removes or replaces the selected record, never leave an
  // orphaned assign form editing a shipment that no longer exists. Keep the
  // input values intact so an in-progress edit is not unexpectedly overwritten.
  useEffect(() => {
    if (!assignSelectedOrder?.REFERENCE) return;
    const latest = orders.find(o => String(o?.REFERENCE) === String(assignSelectedOrder.REFERENCE));
    if (!latest) {
      setAssignSelectedOrder(null);
      setAssignFormDirty(false);
      setAssignMessage('');
      return;
    }
    if (latest !== assignSelectedOrder) {
      // Never submit a form based on a record changed by SSE while it was being
      // edited. A clean form is refreshed; a dirty form is safely invalidated.
      if (assignFormDirty) {
        setAssignSelectedOrder(null);
        setAssignFormDirty(false);
        setAssignMessage('Shipment changed on the server. Select it again.');
      } else {
        setAssignSelectedOrder(latest);
        setAssignCarrier(latest.CARRIER || '');
        setAssignAwb(latest.AWB_NUMBER || '');
        setAssignOrderDate(toAssignmentDate(latest.ORDER_DATE));
        setAssignTransitDate(toAssignmentDate(latest.TRANSIT_DATE));
      }
    }
  }, [orders, assignSelectedOrder?.REFERENCE, assignFormDirty]);

  const toAssignmentDate = (value) => {
    const date = parseDate(value);
    if (!date) return '';
    return `${date.getUTCFullYear()}-${String(date.getUTCMonth() + 1).padStart(2, '0')}-${String(date.getUTCDate()).padStart(2, '0')}`;
  };

  const selectAssignOrder = (order) => {
    setAssignSelectedOrder(order);
    setAssignFormDirty(false);
    setAssignCarrier(order.CARRIER || '');
    setAssignAwb(order.AWB_NUMBER || '');
    setAssignOrderDate(toAssignmentDate(order.ORDER_DATE));
    setAssignTransitDate(toAssignmentDate(order.TRANSIT_DATE));
    setAssignMessage('');
    setAssignTab('manual');
  };

  const saveAssignOrder = async () => {
    if (!assignSelectedOrder) return;
    if (isManagerPlus && !assignAwb.trim() && isAutoSyncCarrier(assignCarrier)) {
      setAssignTab('sync');
      return;
    }
    if (!assignCarrier.trim() || !assignAwb.trim()) {
      setAssignMessage('Carrier and AWB are required.');
      return;
    }
    const orderDate = assignOrderDate ? parseAssignmentDate(assignOrderDate) : null;
    const transitDate = assignTransitDate ? parseAssignmentDate(assignTransitDate) : null;
    if ((assignOrderDate && !orderDate) || (assignTransitDate && !transitDate)) {
      setAssignMessage('Dates must be valid YYYY-MM-DD values.');
      return;
    }
    const fields = {
      CARRIER: assignCarrier.trim(),
      AWB_NUMBER: assignAwb.trim(),
    };
    if (orderDate) fields.ORDER_DATE = orderDate.getTime();
    if (transitDate) fields.TRANSIT_DATE = transitDate.getTime();

    setAssignSaving(true);
    setAssignMessage('Updating…');
    try {
      await apiCall('/api/updateOrder', { reference: assignSelectedOrder.REFERENCE, ...fields }, 'PATCH');
      const updated = { ...assignSelectedOrder, ...fields };
      setAssignSelectedOrder(updated);
      setAssignFormDirty(false);
      setAssignMessage('Order updated successfully.');
      onRefresh?.();
    } catch (error) {
      setAssignMessage(`Update failed: ${error.message}`);
    } finally {
      setAssignSaving(false);
    }
  };

  // ────────────────────────────────────────────────────────────────────────────
  // STAGE VIEWS RENDER
  // ────────────────────────────────────────────────────────────────────────────
  const renderContent = () => {
    if (currentView === 'tiles') {
      return (
      <ScrollView
        ref={tilesScrollRef}
        style={styles.container}
        onScroll={(e) => {
          tilesScrollOffsetRef.current = e.nativeEvent.contentOffset.y;
        }}
        scrollEventThrottle={16}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={COLORS.primary} />}
      >
        <PageHeader
          title="Shipments"
          subtitle="Select a category tile to view shipments"
        />

        <View style={styles.searchFilterRow}>
          <SearchBar
            placeholder="Search shipments…"
            hints={['Try an AWB number…', 'Try a consignee name…', 'Try a reference…', 'Try a destination city…']}
            value={searchQuery}
            onChangeText={setSearchQuery}
            onSubmitEditing={() => {
              if (String(searchQuery || '').trim()) {
                setSelectedTile('all');
                setCurrentView('list');
              }
            }}
            onFilterPress={() => setFilterModalVisible(true)}
            filterActive={hasActiveAdvancedFilters}
            filterCount={activeFilterCount}
            style={styles.searchFilterInput}
          />
        </View>

        <FilterBar pills={activeFilterPills} onReset={handleResetAdvancedFilters} />

        <Tray title="Shipment Categories">
          <View style={styles.tileGrid}>
            {TILES.map(tile => {
              const isReports = tile.id === 'reports';
              const isAnalytics = tile.id === 'analytics';
              const count = (isReports || isAnalytics) ? null : (tileCounts[tile.id] ?? 0);
              const isSel = selectedTile === tile.id;
              return (
                <TouchableOpacity
                  key={tile.id}
                  activeOpacity={0.85}
                  style={[styles.gridTile, { backgroundColor: tile.bg }, accentSparkle(tile.grad[0], isSel)]}
                  onPress={() => {
                    if (isReports) {
                      setReportTile(selectedTile !== 'reports' && selectedTile !== 'analytics' ? selectedTile : 'all');
                      setReportVisible(true);
                      return;
                    }
                    if (isAnalytics) {
                      setAnalyticsTile(selectedTile !== 'reports' && selectedTile !== 'analytics' ? selectedTile : 'all');
                      setAnalyticsVisible(true);
                      return;
                    }
                    handleSelectTile(tile.id);
                  }}
                >
                  <GradientGlyph name={tile.icon} size={34} colors={tile.grad} />
                  {count != null ? (
                    <GradientText colors={tile.grad} style={styles.gridTileCount}>{count}</GradientText>
                  ) : null}
                  <Text style={styles.gridTileLabel}>{tile.label}</Text>
                </TouchableOpacity>
              );
            })}
          </View>
        </Tray>
      </ScrollView>
    );
  }

  // ────────────────────────────────────────────────────────────────────────────
  // ASSIGN CARRIER VIEW (GENIE_WEB shipments-assign-carrier-tile.js parity)
  // ────────────────────────────────────────────────────────────────────────────
  if (currentView === 'assign-carrier') {
    const isCompact = screenWidth < 720;
    return (
      <View style={styles.container}>
        <View style={styles.navHeader}>
          <Text style={styles.navTitle}>🚚 Assign Carrier</Text>
          <Button
            variant="secondary"
            size="sm"
            icon="chart-bar"
            label="Reports"
            onPress={() => {
              setReportTile('assign-carrier');
              setReportVisible(true);
            }}
          />
        </View>
        <View style={[styles.assignLayout, isCompact && styles.assignLayoutCompact]}>
          {(!isCompact || !assignSelectedOrder) && (
            <View style={[isCompact ? { flex: 1 } : styles.assignListPane, !isCompact && { backgroundColor: 'transparent', borderWidth: 0, padding: 0 }]}>
              <SearchBar
                placeholder="Search AWB, Ref, Consignor, Consignee..."
                value={assignSearch}
                onChangeText={setAssignSearch}
                style={styles.searchGap}
              />
              <Tray
                title={`Assign Carrier (${assignRows.length})`}
                icon="truck-delivery"
                iconColors={['#0284c7', '#0ea5e9']}
                headerStyle={styles.listTrayHeader}
                style={styles.listTrayFill}
              >
                <FlatList
                  data={assignRows}
                  keyExtractor={(item, idx) => String(item?.REFERENCE || idx)}
                  contentContainerStyle={{ paddingTop: 12, paddingBottom: 10 }}
                  initialNumToRender={10}
                  maxToRenderPerBatch={10}
                  windowSize={7}
                  removeClippedSubviews={Platform.OS === 'android'}
                  renderItem={({ item: order }) => {
                    const incomplete = (!order.CARRIER || !order.AWB_NUMBER) && !isDeliveredState(getOrderState(order));
                    const consignor = b2b2cMap[order.CONSIGNOR]?.NAME || order.CONSIGNOR || 'Unknown';
                    const consignee = b2b2cMap[order.CONSIGNEE]?.NAME || order.CONSIGNEE || 'Unknown';
                    return (
                      <ListItem
                        title={order.AWB_NUMBER || 'No AWB'}
                        subtitle={[
                          `${consignor} → ${consignee}`,
                          `Ref: ${order.REFERENCE} | ${fmtDate(order.ORDER_DATE, 'display')}`,
                          order.CARRIER || 'No Carrier',
                        ]}
                        status={incomplete ? 'UNASSIGNED' : (order.CARRIER || 'ASSIGNED')}
                        statusColor={incomplete ? ['#f59e0b', '#d97706'] : ['#0ea5e9', '#2563eb']}
                        onPress={() => selectAssignOrder(order)}
                        style={[
                          incomplete && { backgroundColor: '#fffbeb', borderColor: '#fcd34d' },
                          assignSelectedOrder?.REFERENCE === order.REFERENCE && styles.listItemSelected,
                        ]}
                      />
                    );
                  }}
                  ListEmptyComponent={
                    <View style={styles.emptyBox}>
                      <Text style={styles.emptyIcon}>🚚</Text>
                      <Text style={styles.emptyTitle}>No recent shipments found.</Text>
                    </View>
                  }
                />
              </Tray>
            </View>
          )}

          {(!isCompact || assignSelectedOrder) && (
            <ScrollView style={[styles.assignFormPane, isCompact && styles.assignFormPaneCompact]} contentContainerStyle={styles.assignFormContent} keyboardShouldPersistTaps="handled" automaticallyAdjustKeyboardInsets>
              {!assignSelectedOrder ? (
                <Text style={styles.placeholder}>Select a shipment to assign its carrier and AWB.</Text>
              ) : (
                <>
                  {isCompact ? (
                    <TouchableOpacity style={styles.assignBackToListBtn} onPress={() => setAssignSelectedOrder(null)}>
                      <Text style={styles.assignBackToListBtnText}>‹ Back to Shipments List</Text>
                    </TouchableOpacity>
                  ) : null}
                  <Text style={styles.assignFormTitle}>Update Shipment</Text>
                  <Text style={styles.assignFormRef}>Reference: {assignSelectedOrder.REFERENCE}</Text>
                  {isManagerPlus ? (
                    <View style={{ flexDirection: 'row', gap: 6, marginBottom: 12 }}>
                      <TouchableOpacity
                        style={[styles.assignChip, { flex: 1, alignItems: 'center' }, assignTab === 'manual' && styles.assignChipActive]}
                        onPress={() => setAssignTab('manual')}
                      >
                        <Text style={[styles.assignChipText, assignTab === 'manual' && styles.assignChipTextActive]}>Manual</Text>
                      </TouchableOpacity>
                      <TouchableOpacity
                        style={[styles.assignChip, { flex: 1, alignItems: 'center' }, assignTab === 'calc' && styles.assignChipActive]}
                        onPress={() => setAssignTab('calc')}
                      >
                        <Text style={[styles.assignChipText, assignTab === 'calc' && styles.assignChipTextActive]}>Calculate</Text>
                      </TouchableOpacity>
                      <TouchableOpacity
                        style={[styles.assignChip, { flex: 1, alignItems: 'center' }, assignTab === 'sync' && styles.assignChipActive]}
                        onPress={() => setAssignTab('sync')}
                      >
                        <Text style={[styles.assignChipText, assignTab === 'sync' && styles.assignChipTextActive]}>Sync (API)</Text>
                      </TouchableOpacity>
                    </View>
                  ) : null}
                  {assignTab === 'calc' && isManagerPlus ? (
                    <AggregatorCalcPanel
                      reference={String(assignSelectedOrder.REFERENCE)}
                      apiBase={apiBase}
                      token={token}
                      isManagerPlus={isManagerPlus}
                    />
                  ) : assignTab === 'sync' && isManagerPlus ? (
                    <AggregatorSyncPanel
                      reference={String(assignSelectedOrder.REFERENCE)}
                      apiBase={apiBase}
                      token={token}
                      user={user}
                      isManagerPlus={isManagerPlus}
                      onSuccess={(res) => {
                        if (res.carrier_code) setAssignCarrier(res.carrier_code);
                        if (res.final_awb) setAssignAwb(res.final_awb);
                        setAssignFormDirty(false);
                        onRefresh?.();
                      }}
                    />
                  ) : (
                    <>
                  <Text style={styles.assignLabel}>Carrier *</Text>
                  <View style={styles.assignChipRow}>
                    {assignmentCarrierOptions.map((carrier) => (
                      <TouchableOpacity key={carrier} style={[styles.assignChip, assignCarrier === carrier && styles.assignChipActive]} onPress={() => { setAssignFormDirty(true); setAssignCarrier(carrier); }}>
                        <Text style={[styles.assignChipText, assignCarrier === carrier && styles.assignChipTextActive]}>{carrier}</Text>
                      </TouchableOpacity>
                    ))}
                  </View>
                  <TextInput style={styles.assignInput} placeholder="Carrier code" placeholderTextColor="#94a3b8" value={assignCarrier} onChangeText={(value) => { setAssignFormDirty(true); setAssignCarrier(value); }} />
                  <Text style={styles.assignLabel}>AWB Number</Text>
                  <TextInput style={styles.assignInput} placeholder="Enter AWB number (blank for API sync)" placeholderTextColor="#94a3b8" value={assignAwb} onChangeText={(value) => { setAssignFormDirty(true); setAssignAwb(value); }} autoCapitalize="characters" />
                  <Text style={styles.assignLabel}>Order Date</Text>
                  <TouchableOpacity
                    style={[styles.assignInput, { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }]}
                    onPress={() => setAssignDateTarget('order')}
                    activeOpacity={0.75}
                  >
                    <Text style={{ fontSize: 13, fontWeight: '700', color: assignOrderDate ? '#0f172a' : '#94a3b8' }}>
                      {assignOrderDate || 'YYYY-MM-DD'}
                    </Text>
                    <Icon name="calendar" size={14} color={COLORS.primary} />
                  </TouchableOpacity>
                  <Text style={styles.assignLabel}>Transit Date</Text>
                  <TouchableOpacity
                    style={[styles.assignInput, { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }]}
                    onPress={() => setAssignDateTarget('transit')}
                    activeOpacity={0.75}
                  >
                    <Text style={{ fontSize: 13, fontWeight: '700', color: assignTransitDate ? '#0f172a' : '#94a3b8' }}>
                      {assignTransitDate || 'YYYY-MM-DD'}
                    </Text>
                    <Icon name="calendar" size={14} color={COLORS.primary} />
                  </TouchableOpacity>
                  {assignMessage ? <Text style={[styles.assignMessage, assignMessage.includes('failed') || assignMessage.includes('required') ? styles.assignMessageError : styles.assignMessageSuccess]}>{assignMessage}</Text> : null}
                  <TouchableOpacity style={[styles.assignSubmit, assignSaving && styles.btnDisabled]} disabled={assignSaving} onPress={saveAssignOrder}>
                    {assignSaving ? <ActivityIndicator color="#fff" /> : <Text style={styles.assignSubmitText}>Update Order</Text>}
                  </TouchableOpacity>
                    </>
                  )}
                </>
              )}
            </ScrollView>
          )}
        </View>
        <DatePickerModal
          visible={!!assignDateTarget}
          value={assignDateTarget === 'order' ? assignOrderDate : assignTransitDate}
          onChange={(ymd) => {
            setAssignFormDirty(true);
            if (assignDateTarget === 'order') setAssignOrderDate(ymd);
            else if (assignDateTarget === 'transit') setAssignTransitDate(ymd);
            setAssignDateTarget(null);
          }}
          onClose={() => setAssignDateTarget(null)}
        />
      </View>
    );
  }

  // ────────────────────────────────────────────────────────────────────────────
  // STAGE 2 & 3: LIST VIEW & DETAIL VIEW (Preserves Scroll Position)
  // ────────────────────────────────────────────────────────────────────────────
  if (currentView === 'list' || (currentView === 'detail' && selectedOrder)) {
    const o = selectedOrder;
    const stateRaw = o ? getOrderState(o) : 'pending';
    const stateCfg = STATE_CONFIG[stateRaw] || STATE_CONFIG.pending;

    const cnorObj = o ? (b2b2cMap[o.CONSIGNOR] || {}) : {};
    const cneeObj = o ? (b2b2cMap[o.CONSIGNEE] || {}) : {};

    const cnorName = cnorObj.NAME || o?.CONSIGNOR || '';
    const cnorCity = cnorObj.CITY || o?.ORIGIN_CITY || '';
    const cnorPin  = cnorObj.PINCODE || o?.ORIGIN_PINCODE || o?.CONSIGNOR_PINCODE || '';
    const cnorState= cnorObj.STATE || o?.CONSIGNOR_STATE || '';
    const cnorAddr = cnorObj.ADDRESS || o?.CONSIGNOR_ADDRESS || '';
    const cnorMob  = cnorObj.MOBILE || o?.CONSIGNOR_MOBILE || '';

    const cneeName = cneeObj.NAME || o?.CONSIGNEE || '';
    const cneeCity = cneeObj.CITY || o?.DEST_CITY || '';
    const cneePin  = cneeObj.PINCODE || o?.DEST_PINCODE || o?.CONSIGNEE_PINCODE || '';
    const cneeState= cneeObj.STATE || o?.CONSIGNEE_STATE || '';
    const cneeAddr = cneeObj.ADDRESS || o?.CONSIGNEE_ADDRESS || '';
    const cneeMob  = cneeObj.MOBILE || o?.CONSIGNEE_MOBILE || '';

    const carrierRecord = o ? carriersMap[o.CARRIER] : null;
    const carrierName = (typeof carrierRecord === 'string' ? carrierRecord : (carrierRecord?.COMPANY_NAME || carrierRecord?.NAME)) || o?.CARRIER || 'N/A';
    const modeRecord = o ? modesMap[o.MODE] : null;
    const modeName = (typeof modeRecord === 'string' ? modeRecord : (modeRecord?.MODE || modeRecord?.NAME)) || o?.MODE || 'N/A';

    const formattedOrderDate   = o ? fmtDate(o.ORDER_DATE, 'date') : '';

    const products  = o ? (productsMap[o.REFERENCE] || o.products || []) : [];
    const boxes     = o ? (multiboxMap[o.REFERENCE] || o.multibox || []) : [];
    const uploads   = o ? (uploadsMap[o.REFERENCE] || uploadsMap[o.AWB_NUMBER] || o.uploads || o.UPLOADS || []) : [];
    const shipment  = o ? (liveTracking?.shipment || shipmentsMap[o.REFERENCE] || {}) : {};
    const movements = o ? sortMovements(liveTracking?.movements || shipment.movements || o.movements || []) : [];

    const buildOrderText = () => {
      if (!o) return '';
      const totalChgWt = boxes.reduce((s, b) => s + parseFloat(b.CHG_WT || 0), 0);
      const lines = [
        `Date: ${fmtDate(o.ORDER_DATE)}, AWB: ${o.AWB_NUMBER || 'N/A'},`,
        `Carrier: ${carrierName}`,
        o.TOPAY === 'Yes' ? `ToPay: Yes (${o.TOTAL || 'N/A'})` : null,
        o.COD && parseFloat(o.COD) > 0 ? `COD: ${o.COD}` : null,
        ``,
        `Consignee: ${cneeName || 'N/A'}`,
        cneeAddr ? `  ${cneeAddr}` : null,
        cneeCity ? `  ${cneeCity} - ${cneePin}` : null,
        cneeMob  ? `  Ph: ${cneeMob}` : null,
        ``,
        `Consignor: ${cnorName || 'N/A'}`,
        cnorCity ? `  ${cnorCity} - ${cnorPin}` : null,
        cnorMob  ? `  Ph: ${cnorMob}` : null,
        products.length > 0 ? `` : null,
        products.length > 0 ? `Products: Value: ${o.VALUE || 'N/A'}` : null,
        ...products.map(p => `  ${p.PRODUCT || 'N/A'} | Doc: ${p.DOC_NUMBER || 'N/A'} | Amt: ${p.AMOUNT || 0}`),
        boxes.length > 0 ? `` : null,
        boxes.length > 0 ? `Boxes:  Pcs: ${o.PIECS || 'N/A'},  Wt: ${o.WEIGHT ? parseFloat(o.WEIGHT).toFixed(2) : 'N/A'} kg, Chg: ${totalChgWt.toFixed(2)} kg` : null,
        ...boxes.map(b => `  Box#${b.BOX_NUM || 'N/A'} | Wt:${parseFloat(b.WEIGHT || 0).toFixed(2)} | ${parseFloat(b.LENGTH)||0}x${parseFloat(b.BREADTH)||0}x${parseFloat(b.HIGHT)||0} | ChgWt:${parseFloat(b.CHG_WT||0).toFixed(2)}`),
      ];
      return lines.filter(l => l !== null).join('\n');
    };

    const handleCopy = () => {
      if (!o) return;
      Clipboard.setString(buildOrderText());
      Alert.alert('✅ Copied', 'Shipment details copied to clipboard!');
    };

    const handleShare = async () => {
      if (!o) return;
      try { await Share.share({ message: buildOrderText() }); } catch (e) { /* dismissed */ }
    };

    const shipmentDetailsTable = o ? [
      { l: 'Carrier',   v: carrierName, full: true },
      { l: 'Mode',      v: modeName },
      { l: 'TAT',       v: o.TAT || '—' },
      { l: 'Zone',      v: o.ZONE || '—' },
      { l: 'Wt(kg)',    v: o.WEIGHT || '—' },
      { l: 'ChgWt(kg)', v: (o.CHG_WT || o.WEIGHT) ? parseFloat(o.CHG_WT || o.WEIGHT).toFixed(2) : '—' },
      { l: 'Pcs',       v: o.PIECS || o.PIECES || '1' },
      { l: 'Value',     v: o.VALUE ? `₹${o.VALUE}` : '—' },
      { l: 'COD',       v: o.COD && parseFloat(o.COD) > 0 ? `₹${o.COD}` : 'No' },
      { l: 'ToPay',     v: o.TOPAY || 'No' },
      { l: 'FOV',       v: o.FOV || 'No' },
    ] : [];

    return (
      <View style={{ flex: 1 }}>
        {/* STAGE 2: LIST VIEW — kept mounted with display toggle so scroll state is 100% preserved */}
        <View style={[styles.container, { display: currentView === 'list' ? 'flex' : 'none' }]}>
          <View style={styles.searchFilterRow}>
            <SearchBar
              placeholder="Search AWB, Ref, Client..."
              value={searchQuery}
              onChangeText={setSearchQuery}
              onFilterPress={() => setFilterModalVisible(true)}
              filterActive={hasActiveAdvancedFilters}
              filterCount={activeFilterCount}
              style={styles.searchFilterInput}
            />
          </View>

          <FilterBar pills={activeFilterPills} onReset={handleResetAdvancedFilters} />

          {/* ── TAT Quick Filters (web _renderTatQuickFilters parity) ── */}
          {(selectedTile === 'tat' || selectedTile === 'overduetat') && (
            <View style={styles.tatPillsRow}>
              {[
                { key: 'delivered', label: 'Delivered' },
                { key: 'outfordelivery', label: 'OFD' },
                { key: 'intransit', label: 'In Transit' },
              ].map(p => (
                <TouchableOpacity
                  key={p.key}
                  style={[styles.tatPill, tatQuickFilter === p.key && styles.tatPillActive]}
                  onPress={() => setTatQuickFilter(tatQuickFilter === p.key ? null : p.key)}
                >
                  <Text style={[styles.tatPillText, tatQuickFilter === p.key && styles.tatPillTextActive]}>{p.label}</Text>
                </TouchableOpacity>
              ))}
            </View>
          )}

          {!hasWebEquivalentFilters && (
            <Text style={styles.defaultViewNote}>Default view from {implicitDefaultStart} — use filters to widen</Text>
          )}

          {/* ── Tray-wrapped list (centralized Tray — same as Dashboard) ── */}
          <Tray
            title={`${activeTileObj.label} (${filteredOrders.length})`}
            icon={activeTileObj.icon}
            iconColors={activeTileObj.grad}
            headerStyle={styles.listTrayHeader}
            style={styles.listTrayFill}
            right={
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                <Button
                  variant="secondary"
                  size="sm"
                  icon="chart-bar"
                  label="Reports"
                  onPress={() => {
                    setReportTile(selectedTile || 'all');
                    setReportVisible(true);
                  }}
                />
                <Button
                  variant="tint"
                  size="sm"
                  iconOnly
                  icon="chart-line"
                  accessibilityLabel="Analytics"
                  onPress={() => {
                    setAnalyticsTile(selectedTile || 'all');
                    setAnalyticsVisible(true);
                  }}
                />
              </View>
            }
          >
            <FlatList
              ref={flatListRef}
              data={filteredOrders}
              keyExtractor={(item, index) => item.REFERENCE || item.id || index.toString()}
              refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={COLORS.primary} />}
              contentContainerStyle={{ paddingTop: 12, paddingBottom: 10 }}
              initialNumToRender={10}
              maxToRenderPerBatch={10}
              windowSize={7}
              removeClippedSubviews={Platform.OS === 'android'}
              onScroll={(e) => {
                listScrollOffsetRef.current = e.nativeEvent.contentOffset.y;
              }}
              scrollEventThrottle={16}
              renderItem={renderOrderItem}
              ListEmptyComponent={
                <View style={styles.emptyBox}>
                  <Text style={styles.emptyIcon}>📦</Text>
                  <Text style={styles.emptyTitle}>No orders match filters.</Text>
                </View>
              }
            />
          </Tray>
        </View>

        {/* STAGE 3: DETAIL VIEW */}
        {currentView === 'detail' && selectedOrder ? (
          <ScrollView ref={detailScrollRef} style={styles.container} contentContainerStyle={{ paddingBottom: 30 }}>
            {/* Navigation Header — premium breadcrumb */}
            <View style={styles.navHeader}>
              <View style={styles.navTitleBlock}>
                <Text style={styles.navCrumb}>Orders › Detail</Text>
                <GradientText colors={['#0ea5e9', '#2563eb']} style={styles.navTitleGradient} numberOfLines={1}>
                  Order — {o.REFERENCE}
                </GradientText>
                <Text style={styles.navSubtitle} numberOfLines={1}>
                  AWB {o.AWB_NUMBER || 'Pending'} · {formattedOrderDate}
                </Text>
              </View>

              <View style={[styles.navStatusBadge, { backgroundColor: stateCfg.bg }]}>
                <Text style={[styles.navStatusText, { color: stateCfg.color }]}>{stateCfg.label}</Text>
              </View>
            </View>

            {/* ── CARD 1: Document Center (centralized DocCenterPane) ── */}
            <DocCenterPane
              order={o}
              onUpload={openUpload}
              onToggleLayout={toggleLabelLayout}
              onPrintAll={printAllDocs}
              onDownloadAll={downloadAllDocs}
              onMailAll={mailShipment}
              onWhatsAppAll={waShipment}
              onPrintDoc={printDoc}
              onMailDoc={mailDoc}
              onDownloadDoc={downloadDoc}
              onWhatsAppDoc={waDoc}
            />

            {/* ── Cards 2–5: Shipment Details → Packagings & Uploads, wrapped in a
                capture ref so the pane's share-image button can share this whole
                area as a picture (utils/capture.js). ── */}
            <View ref={captureAreaRef} collapsable={false}>
              {/* ── CARD 2: Shipment Details (centralized ShipmentDetailsPane) ── */}
              <ShipmentDetailsPane
                rows={shipmentDetailsTable}
                canEdit={!o.INV_NUMBER}
                onUpdateStatus={() => setUpdateStatusTargetOrder(o)}
                onEdit={() => (onEditOrder ? onEditOrder({ ...o, boxes: multiboxMap[o.REFERENCE] || [], products: productsMap[o.REFERENCE] || [] }) : toast('Edit', 'Edit order ' + o.REFERENCE))}
                onCopy={handleCopy}
                onShare={handleShare}
                onMail={() => mailShipment(o)}
                onWhatsApp={() => waShipment(o)}
                onDelete={() => deleteOrder(o)}
                onCharges={isStaffPlus ? () => setChargesOrder(o) : null}
                onAssignCarrier={isStaffPlus ? () => setAssignTargetOrder(o) : null}
                isOnTrace={!!shipmentsMap[o.REFERENCE]?.ON_TRACE}
                onTrace={
                  String(shipmentsMap[o.REFERENCE]?.STATE || shipmentsMap[o.REFERENCE]?.state || '').trim().toLowerCase() === 'delivered'
                    ? null
                    : () => setTraceTargetRef(String(o.REFERENCE))
                }
              />

              {/* ── CARD 3+4: Consignor & Consignee (centralized PartiesPane) ── */}
              <PartiesPane
                consignor={[
                  { l: 'Name', v: cnorName },
                  { l: 'Origin', v: [cnorCity, cnorPin, cnorState].filter(Boolean).join(', ') },
                  { l: 'Address', v: cnorAddr },
                  { l: 'Mobile', v: cnorMob },
                ]}
                consignee={[
                  { l: 'Name', v: cneeName },
                  { l: 'Destination', v: [cneeCity, cneePin, cneeState].filter(Boolean).join(', ') },
                  { l: 'Address', v: cneeAddr },
                  { l: 'Mobile', v: cneeMob },
                ]}
              />

              {/* ── CARD 5: Packagings & Uploads (centralized PackagingsPane) ── */}
              <PackagingsPane
                products={products}
                boxes={boxes}
                uploads={uploads}
                onUpload={() => openUpload(o)}
                onMailAll={() => mailShipmentUploads(o)}
                onWhatsAppAll={() => waShipmentUploads(o)}
                onDownloadUpload={(up) => downloadUploadNative(resolveFileUrl(up.FILE_URL), `${up.UPLOAD_TYPE || 'Upload'}_${o.AWB_NUMBER || o.REFERENCE}`)}
                onShareUpload={(up) => shareUploadNative(resolveFileUrl(up.FILE_URL), `${up.UPLOAD_TYPE || 'Upload'} - ${o.AWB_NUMBER || o.REFERENCE}`)}
                onDeleteUpload={deleteUpload}
                onShareArea={() => shareShipmentArea(o)}
                resolveUrl={resolveFileUrl}
              />
            </View>

            {/* ── CARD 6/7: Tracking Status + History (centralized TrackingPane) ── */}
            <View
              collapsable={false}
              onLayout={(e) => {
                trackingSectionYRef.current = e.nativeEvent.layout.y;
                if (pendingTrackFocusRef.current) {
                  scrollToTrackingSection();
                }
              }}
            >
            <TrackingPane
              shipment={shipment}
              movements={movements}
              title="Tracking and History"
              loading={trackingLoading}
              infoRows={[
                { l: 'AWB Number', v: o.AWB_NUMBER || shipment.awb_number || 'N/A' },
                { l: 'Order Date', v: formattedOrderDate },
                // Web parity (renderTrackingStatus static grid)
                { l: 'Transit Date', v: fmtDate(o.TRANSIT_DATE, 'date') },
                { l: 'Document Date', v: (o.INVOICE_DATE && o.INVOICE_DATE !== '0' && o.INVOICE_DATE !== 0) ? fmtDate(o.INVOICE_DATE, 'date') : 'N/A' },
                { l: 'Origin', v: shipment.carrier_origin },
                { l: 'Destination', v: shipment.carrier_destination },
                { l: 'Info', v: shipment.additional_info, full: true },
              ].filter(row => row.v !== null && row.v !== undefined && row.v !== '')}
              onCall={() => callShipmentBranches(o)}
              onMail={() => mailShipmentTracking(o)}
              onWhatsApp={() => waShipmentTracking(o)}
              onRefresh={() => fetchTrackingHistory(o.REFERENCE, true)}
              onResetTracking={isAdminPlus ? () => resetTracking(o) : null}
              onViewPod={shipment.pod_image
                ? () => openUploadViewer(shipment.pod_image, `POD — ${o.AWB_NUMBER || o.REFERENCE}`)
                : null}
            />
            </View>

            {/* ── Mini-uploader adapter (web mini-uploader.setReference parity) ── */}
            {uploadVisible ? (
              <Modal
                visible={uploadVisible}
                animationType="slide"
                presentationStyle="pageSheet"
                onRequestClose={closeUpload}
              >
                <UploaderScreen
                  orders={uploadTarget ? [uploadTarget] : []}
                  b2b2cMap={b2b2cMap}
                  b2bList={b2bList}
                  productsMap={productsMap}
                  uploadsMap={uploadsMap}
                  token={token}
                  apiBase={apiBase}
                  user={user}
                  role={role}
                  enforceRoleRestrictions
                  hiddenTypes={['KYC']}
                  initialOrder={uploadTarget}
                  modalMode
                  onClose={closeUpload}
                  onRefresh={onRefresh}
                />
              </Modal>
            ) : null}

            <UploadViewer
              visible={podImageUrl !== null}
              uri={podImageUrl}
              title={podViewerTitle}
              isPdf={podViewerIsPdf}
              onClose={() => setPodImageUrl(null)}
            />

          </ScrollView>
        ) : null}
      </View>
    );
  }

  return null;
};

return (
  <View style={{ flex: 1 }}>
    {renderContent()}
    {updateStatusTargetOrder !== null ? (
      <UpdateStatusModal
        visible={updateStatusTargetOrder !== null}
        onClose={() => setUpdateStatusTargetOrder(null)}
        order={updateStatusTargetOrder}
        token={token}
        apiBase={apiBase}
        role={role}
        b2b2cMap={b2b2cMap}
        onSuccess={(ref, statusRaw) => {
          if (onRefresh) onRefresh();
        }}
      />
    ) : null}
    {otpGate.gate}

    {/* ── Trace Subscription modal ── */}
    {traceTargetRef ? (
      <TraceModal
        visible={Boolean(traceTargetRef)}
        reference={traceTargetRef}
        apiBase={apiBase}
        token={token}
        onClose={() => setTraceTargetRef(null)}
        onChanged={() => onRefresh?.()}
      />
    ) : null}

    {/* ── Assign Carrier modal (web #assignCarrierOrderBtn) ── */}
    {assignTargetOrder !== null ? (
      <AssignCarrierModal
        visible={assignTargetOrder !== null}
        onClose={() => setAssignTargetOrder(null)}
        order={assignTargetOrder}
        token={token}
        user={user}
        apiBase={apiBase}
        b2b2cMap={b2b2cMap}
        carriersMap={carriersMap}
        isManagerPlus={isManagerPlus}
        onSuccess={() => onRefresh?.()}
      />
    ) : null}

    {/* ── Charges & Taxes Breakdown (web #chargesModal, Staff+) ── */}
    {chargesOrder !== null ? (
      <Modal
        visible={chargesOrder !== null}
        transparent
        animationType="fade"
        onRequestClose={() => setChargesOrder(null)}
      >
      <View style={styles.chargesOverlay}>
        <TouchableOpacity style={styles.chargesBackdrop} activeOpacity={1} onPress={() => setChargesOrder(null)} />
        <View style={styles.chargesSheet}>
          <View style={styles.chargesHeader}>
            <View style={{ flex: 1, minWidth: 0 }}>
              <Text style={styles.chargesTitle}>Charges &amp; Taxes Breakdown</Text>
              <Text style={styles.chargesSubtitle} numberOfLines={1}>
                {chargesOrder ? `Ref: ${chargesOrder.REFERENCE}${chargesOrder.AWB_NUMBER ? ' | AWB: ' + chargesOrder.AWB_NUMBER : ''}` : ''}
              </Text>
            </View>
            <TouchableOpacity onPress={() => setChargesOrder(null)} accessibilityLabel="Close charges">
              <Text style={styles.chargesClose}>✕</Text>
            </TouchableOpacity>
          </View>
          <ScrollView style={styles.chargesBody} contentContainerStyle={{ paddingBottom: 16 }}>
            {chargesOrder ? (() => {
              const money = (v) => `₹${parseFloat(v || 0).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
              const charges = [
                { label: 'Freight (Base)', v: chargesOrder.FRIGHT },
                { label: 'Fuel Surcharge', v: chargesOrder.FUEL_CHG },
                { label: 'Docket / Dev Charge', v: chargesOrder.DEV_CHG },
                { label: 'AWB Charge', v: chargesOrder.AWB_CHG },
                { label: 'Packaging Charge', v: chargesOrder.PACK_CHG },
                { label: 'COD Charge', v: chargesOrder.COD_CHG },
                { label: 'ToPay Charge', v: chargesOrder.TOPAY_CHG },
                { label: 'FOV / Insurance Charge', v: chargesOrder.FOV_CHG },
                { label: 'E-Way Bill Charge', v: chargesOrder.EWAY_CHG },
              ].filter(item => Math.abs(parseFloat(item.v || 0)) > 0.001);
              const taxes = [
                { label: 'CGST', v: chargesOrder.CGST },
                { label: 'SGST', v: chargesOrder.SGST },
                { label: 'IGST', v: chargesOrder.IGST },
              ].filter(item => Math.abs(parseFloat(item.v || 0)) > 0.001);
              const hasInvoice = chargesOrder.INVOICE_ID || chargesOrder.INV_NUMBER || chargesOrder.INVOICE_DATE;
              const buyTotal = parseFloat(chargesOrder.TOTAL_BUY_COST || 0);
              const sellTotal = parseFloat(chargesOrder.TOTAL || 0);
              return (
                <>
                  {hasInvoice ? (
                    <View style={styles.invoiceBox}>
                      <View style={styles.invoiceHeadRow}>
                        <Text style={styles.invoiceHead}>BILLING &amp; INVOICE INFO</Text>
                        <Text style={[styles.invoiceChip, chargesOrder.INV_NUMBER ? styles.invoiceChipBilled : styles.invoiceChipUnbilled]}>
                          {chargesOrder.INV_NUMBER ? 'Billed' : 'Unbilled'}
                        </Text>
                      </View>
                      <View style={styles.invoiceGrid}>
                        <View style={styles.invoiceCell}><Text style={styles.invoiceLabel}>Invoice ID</Text><Text style={styles.invoiceValue}>{chargesOrder.INVOICE_ID || '—'}</Text></View>
                        <View style={styles.invoiceCell}><Text style={styles.invoiceLabel}>Invoice No</Text><Text style={styles.invoiceValue}>{chargesOrder.INV_NUMBER || '—'}</Text></View>
                        <View style={styles.invoiceCell}><Text style={styles.invoiceLabel}>Invoice Date</Text><Text style={styles.invoiceValue}>{chargesOrder.INVOICE_DATE ? fmtDate(chargesOrder.INVOICE_DATE, 'date') : '—'}</Text></View>
                      </View>
                    </View>
                  ) : null}

                  <Text style={styles.chargesSectionTitle}>FREIGHT &amp; HANDLING</Text>
                  {charges.length ? charges.map((item, i) => (
                    <View key={i} style={styles.chargeRow}>
                      <Text style={styles.chargeLabel}>{item.label}</Text>
                      <Text style={styles.chargeValue}>{money(item.v)}</Text>
                    </View>
                  )) : (
                    <Text style={styles.chargesEmpty}>No base/handling charges applied</Text>
                  )}

                  <View style={[styles.chargeRow, styles.chargeSubtotalRow]}>
                    <Text style={styles.chargeSubtotalLabel}>Taxable Subtotal</Text>
                    <Text style={styles.chargeSubtotalValue}>{money(chargesOrder.TAXABLE)}</Text>
                  </View>

                  {taxes.length ? <Text style={styles.chargesSectionTitle}>TAXES</Text> : null}
                  {taxes.map((item, i) => (
                    <View key={`t${i}`} style={styles.chargeRow}>
                      <Text style={styles.chargeLabel}>{item.label}</Text>
                      <Text style={styles.chargeValue}>{money(item.v)}</Text>
                    </View>
                  ))}

                  <View style={[styles.chargeRow, styles.chargeTotalRow]}>
                    <Text style={styles.chargeTotalLabel}>Grand Total</Text>
                    <Text style={styles.chargeTotalValue}>{money(chargesOrder.TOTAL)}</Text>
                  </View>

                  {isManagerPlus ? (
                    <View style={styles.buyBox}>
                      <View style={styles.buyHeadRow}>
                        <Text style={styles.buyTitle}>Carrier Buy Cost ({chargesOrder.CARRIER || '—'})</Text>
                        <Text style={[styles.buyMargin, (sellTotal - buyTotal) >= 0 ? styles.buyMarginPos : styles.buyMarginNeg]}>
                          Margin: {money(sellTotal - buyTotal)}
                        </Text>
                      </View>
                      {[
                        { label: 'Buy Freight', v: chargesOrder.BUY_FREIGHT },
                        { label: 'Buy CN Cost', v: chargesOrder.BUY_CN_COST },
                        { label: 'Buy Fuel + Dev', v: chargesOrder.BUY_FUEL_DEV },
                        { label: 'Buy VAS', v: chargesOrder.BUY_VAS },
                        { label: 'Other Buy Cost', v: chargesOrder.OTHER_BUY_COST },
                        { label: 'Buy GST', v: chargesOrder.BUY_GST },
                      ].map((row, i) => (
                        <View key={`b${i}`} style={styles.chargeRow}>
                          <Text style={styles.chargeLabel}>{row.label}</Text>
                          <Text style={styles.chargeValue}>{money(row.v)}</Text>
                        </View>
                      ))}
                      <View style={[styles.chargeRow, styles.buyTotalRow]}>
                        <Text style={styles.buyTotalLabel}>Total Buy Cost</Text>
                        <Text style={styles.buyTotalValue}>{money(buyTotal)}</Text>
                      </View>
                    </View>
                  ) : null}
                </>
              );
            })() : null}
          </ScrollView>
        </View>
      </View>
    </Modal>
    ) : null}

    {callModal ? (
      <Modal visible animationType="none" transparent statusBarTranslucent hardwareAccelerated onRequestClose={() => setCallModal(null)}>
        <View style={styles.chargesOverlay}>
          <TouchableOpacity style={styles.chargesBackdrop} activeOpacity={1} onPress={() => setCallModal(null)} />
          <View style={[styles.chargesCard, { maxWidth: 420, maxHeight: '78%' }]}>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10 }}>
              <View>
                <Text style={styles.chargesTitle}>Call Branch / Feeder</Text>
                <Text style={styles.chargesSub}>{callModal.title} · {callModal.contacts.length} contact(s)</Text>
              </View>
              <TouchableOpacity onPress={() => setCallModal(null)} style={{ padding: 6 }}>
                <Icon name="close" size={18} color="#64748b" />
              </TouchableOpacity>
            </View>
            <ScrollView contentContainerStyle={{ gap: 8 }}>
              {callModal.contacts.map((c, idx) => {
                const isMob = c.type === 'mobile';
                return (
                  <TouchableOpacity
                    key={`${c.phone}-${idx}`}
                    onPress={() => dialPhone(c.phone)}
                    style={{
                      flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10,
                      paddingHorizontal: 12, paddingVertical: 10, borderRadius: 12, borderWidth: 1,
                      borderColor: '#e2e8f0', backgroundColor: '#f8fafc',
                    }}
                  >
                    <View style={{ flex: 1 }}>
                      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                        <Text style={{ fontSize: 12.5, fontWeight: '800', color: '#0f172a' }} numberOfLines={1}>{c.name || 'Contact'}</Text>
                        <View style={{ paddingHorizontal: 6, paddingVertical: 2, borderRadius: 5, backgroundColor: isMob ? '#dcfce7' : '#fef3c7' }}>
                          <Text style={{ fontSize: 9.5, fontWeight: '800', color: isMob ? '#15803d' : '#b45309' }}>{isMob ? 'Mobile' : 'Landline'}</Text>
                        </View>
                      </View>
                      <Text style={{ fontSize: 11, color: '#64748b', marginTop: 1 }} numberOfLines={1}>{c.branch || c.location || ''}</Text>
                      <Text style={{ fontSize: 12, fontWeight: '700', color: '#2563eb', marginTop: 2 }}>{c.display}</Text>
                    </View>
                    <View style={{ paddingHorizontal: 12, paddingVertical: 7, borderRadius: 8, backgroundColor: '#2563eb' }}>
                      <Text style={{ fontSize: 11.5, fontWeight: '800', color: '#fff' }}>Call</Text>
                    </View>
                  </TouchableOpacity>
                );
              })}
            </ScrollView>
          </View>
        </View>
      </Modal>
    ) : null}
    {notifyModal ? (
      <Modal visible animationType="none" transparent statusBarTranslucent hardwareAccelerated onRequestClose={() => !notifySending && setNotifyModal(null)}>
        <View style={styles.chargesOverlay}>
          <TouchableOpacity style={styles.chargesBackdrop} activeOpacity={1} onPress={() => !notifySending && setNotifyModal(null)} />
          <View style={[styles.chargesSheet, { maxWidth: 420 }]}>
            <View style={[styles.chargesHead, { borderBottomColor: '#e2e8f0', paddingBottom: 12 }]}>
              <View style={{ flex: 1 }}>
                <Text style={styles.chargesTitle}>{notifyModal.title}</Text>
                <Text style={styles.chargesSub}>Choose {notifyModal.channel === 'mail' ? 'Email' : 'WhatsApp'} recipients</Text>
              </View>
            </View>
            <View style={{ padding: 14, gap: 10 }}>
              <Text style={{ fontSize: 10.5, fontWeight: '800', color: '#475569', letterSpacing: 0.5 }}>
                NOTIFY ({notifyModal.channel === 'mail' ? 'EMAIL' : 'WHATSAPP'})
              </Text>
              <View style={{ gap: 8 }}>
                {(notifyModal.channel === 'wa' ? ['consignor', 'consignee', 'client', 'groups'] : ['consignor', 'consignee', 'client']).map((key) => {
                  const t = notifyModal.targets[key];
                  if (!t) return null;
                  const hasContact = Boolean(t?.contact);
                  const checked = Boolean(notifySel[key] && hasContact);
                  const activeAccent = notifyModal.channel === 'wa' ? '#16a34a' : '#2563eb';
                  const activeBg = notifyModal.channel === 'wa' ? '#f0fdf4' : '#eff6ff';
                  return (
                    <TouchableOpacity
                      key={key}
                      disabled={!hasContact || notifySending}
                      onPress={() => setNotifySel((s) => ({ ...s, [key]: !s[key] }))}
                      style={{
                        flexDirection: 'row',
                        alignItems: 'center',
                        gap: 10,
                        paddingHorizontal: 12,
                        paddingVertical: 10,
                        borderRadius: 12,
                        borderWidth: 1.5,
                        borderColor: checked ? activeAccent : '#e2e8f0',
                        backgroundColor: checked ? activeBg : '#f8fafc',
                        opacity: hasContact ? 1 : 0.45,
                      }}
                    >
                      <View
                        style={{
                          width: 18,
                          height: 18,
                          borderRadius: 5,
                          borderWidth: 1.5,
                          borderColor: checked ? activeAccent : '#94a3b8',
                          backgroundColor: checked ? activeAccent : '#fff',
                          alignItems: 'center',
                          justifyContent: 'center',
                        }}
                      >
                        {checked ? <Icon name="check" size={11} color="#fff" /> : null}
                      </View>
                      <View style={{ flex: 1 }}>
                        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 6 }}>
                          <Text style={{ fontSize: 12.5, fontWeight: '800', color: '#0f172a' }}>{t.label}</Text>
                          <Text style={{ fontSize: 11, fontWeight: '700', color: hasContact ? activeAccent : '#94a3b8' }} numberOfLines={1}>
                            {t.display || t.contact || 'Not on file'}
                          </Text>
                        </View>
                        {t.name && t.name !== t.label ? (
                          <Text style={{ fontSize: 11, color: '#64748b', marginTop: 1 }} numberOfLines={1}>
                            {t.name}
                          </Text>
                        ) : null}
                      </View>
                    </TouchableOpacity>
                  );
                })}
              </View>
              {Array.isArray(notifyModal.extraRecipients) && notifyModal.extraRecipients.length ? (
                <View style={{ borderTopWidth: 1, borderTopColor: '#e2e8f0', paddingTop: 10, gap: 6 }}>
                  <Text style={{ fontSize: 10, fontWeight: '800', color: '#64748b', letterSpacing: 0.6 }}>TRACKING BRANCHES / FEEDER (MOBILE)</Text>
                  <ScrollView style={{ maxHeight: 150 }} contentContainerStyle={{ gap: 6 }}>
                    {notifyModal.extraRecipients.map((c) => {
                      const on = !!extraNotifySel[c.waNumber];
                      return (
                        <TouchableOpacity
                          key={c.waNumber}
                          disabled={notifySending}
                          onPress={() => setExtraNotifySel((p) => ({ ...p, [c.waNumber]: !p[c.waNumber] }))}
                          style={{
                            flexDirection: 'row', alignItems: 'center', gap: 10,
                            paddingHorizontal: 10, paddingVertical: 8, borderRadius: 10, borderWidth: 1,
                            borderColor: on ? '#16a34a' : '#e2e8f0',
                            backgroundColor: on ? '#f0fdf4' : '#f8fafc',
                          }}
                        >
                          <View style={{ width: 16, height: 16, borderRadius: 4, borderWidth: 1.5, borderColor: on ? '#16a34a' : '#94a3b8', backgroundColor: on ? '#16a34a' : '#fff', alignItems: 'center', justifyContent: 'center' }}>
                            {on ? <Icon name="check" size={10} color="#fff" /> : null}
                          </View>
                          <View style={{ flex: 1 }}>
                            <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 6 }}>
                              <Text style={{ fontSize: 12, fontWeight: '800', color: '#0f172a', flex: 1 }} numberOfLines={1}>{c.branch || 'Branch'}</Text>
                              <Text style={{ fontSize: 11, fontWeight: '700', color: '#16a34a' }}>{c.display}</Text>
                            </View>
                            <Text style={{ fontSize: 10.5, color: '#64748b' }} numberOfLines={1}>{c.name || 'Contact'} · Mobile</Text>
                          </View>
                        </TouchableOpacity>
                      );
                    })}
                  </ScrollView>
                </View>
              ) : null}
              {Array.isArray(notifyModal.docOptions) && notifyModal.docOptions.length ? (
                <View style={{ borderTopWidth: 1, borderTopColor: '#e2e8f0', paddingTop: 10, gap: 8 }}>
                  <Text style={{ fontSize: 10, fontWeight: '800', color: '#64748b', letterSpacing: 0.6 }}>{notifyModal.docSectionTitle || 'PDF DOCUMENTS TO INCLUDE'}</Text>
                  <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
                    {notifyModal.docOptions.map((d) => {
                      const on = !d.disabled && !!bundleDocsSel[d.key];
                      return (
                        <TouchableOpacity
                          key={d.key}
                          disabled={!!d.disabled || notifySending}
                          onPress={() => setBundleDocsSel((p) => ({ ...p, [d.key]: !p[d.key] }))}
                          style={{
                            flexDirection: 'row', alignItems: 'center', gap: 6,
                            paddingHorizontal: 10, paddingVertical: 7, borderRadius: 8, borderWidth: 1,
                            borderColor: on ? '#16a34a' : '#e2e8f0',
                            backgroundColor: on ? '#f0fdf4' : '#f8fafc',
                            opacity: d.disabled ? 0.45 : 1,
                          }}
                        >
                          <View style={{ width: 15, height: 15, borderRadius: 4, borderWidth: 1.5, borderColor: on ? '#16a34a' : '#94a3b8', backgroundColor: on ? '#16a34a' : '#fff', alignItems: 'center', justifyContent: 'center' }}>
                            {on ? <Icon name="check" size={10} color="#fff" /> : null}
                          </View>
                          <Text style={{ fontSize: 11.5, fontWeight: '700', color: '#0f172a' }}>{d.label}</Text>
                        </TouchableOpacity>
                      );
                    })}
                  </View>
                  {notifyModal.showFrightZero ? (
                    <TouchableOpacity
                      disabled={notifySending}
                      onPress={() => setBundleFrightZero((v) => !v)}
                      style={{ flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 10, paddingVertical: 7, borderRadius: 8, borderWidth: 1, borderColor: bundleFrightZero ? '#2563eb' : '#e2e8f0', backgroundColor: bundleFrightZero ? '#eff6ff' : '#f8fafc' }}
                    >
                      <View style={{ width: 15, height: 15, borderRadius: 4, borderWidth: 1.5, borderColor: bundleFrightZero ? '#2563eb' : '#94a3b8', backgroundColor: bundleFrightZero ? '#2563eb' : '#fff', alignItems: 'center', justifyContent: 'center' }}>
                        {bundleFrightZero ? <Icon name="check" size={10} color="#fff" /> : null}
                      </View>
                      <Text style={{ fontSize: 11.5, fontWeight: '600', color: '#334155' }}>Hide Freight Charges on Receipt (FrightZero)</Text>
                    </TouchableOpacity>
                  ) : null}
                </View>
              ) : null}
              <View style={{ flexDirection: 'row', gap: 10, marginTop: 6 }}>
                <Button variant="secondary" size="md" label="Cancel" disabled={notifySending} onPress={() => setNotifyModal(null)} style={{ flex: 1 }} />
                <Button
                  variant={notifyModal.channel === 'wa' ? 'mint' : 'primary'}
                  size="md"
                  icon={notifyModal.channel === 'wa' ? 'whatsapp' : 'send'}
                  loading={notifySending}
                  label={notifySending ? 'Sending…' : 'Send'}
                  onPress={confirmNotifyPrompt}
                  style={{ flex: 1.3 }}
                />
              </View>
            </View>
          </View>
        </View>
      </Modal>
    ) : null}

    {/* ── Shipments Reports (web shipments-reports.js) ── */}
    {reportVisible ? (
      <ShipmentsReportModal
        visible={reportVisible}
        onClose={() => setReportVisible(false)}
        initialTile={reportTile}
        orders={orders}
        b2b2cMap={b2b2cMap}
        productsMap={productsMap}
        multiboxMap={multiboxMap}
        uploadsMap={uploadsMap}
        shipmentsMap={shipmentsMap}
        branchesMap={branchesMap}
        carriersMap={carriersMap}
        modesMap={modesMap}
        canSeeCost={isManagerPlus}
        token={token}
        apiBase={apiBase}
      />
    ) : null}

    {analyticsVisible ? (
      <ShipmentsAnalyticsModal
        visible={analyticsVisible}
        onClose={() => setAnalyticsVisible(false)}
        initialTile={analyticsTile}
        orders={orders}
        b2b2cMap={b2b2cMap}
        uploadsMap={uploadsMap}
        shipmentsMap={shipmentsMap}
        branchesMap={branchesMap}
        carriersMap={carriersMap}
        modesMap={modesMap}
        isStaffPlus={isStaffPlus}
        onOpenTile={(tileId) => {
          setAnalyticsVisible(false);
          handleSelectTile(tileId);
        }}
        onOpenReport={(tileId) => {
          setAnalyticsVisible(false);
          setReportTile(tileId || selectedTile || 'all');
          setReportVisible(true);
        }}
      />
    ) : null}

    {/* ── Filter Modal — mounted for every view (tiles + list) ── */}
    <FilterModal
      visible={filterModalVisible}
      title="Filter Shipments"
      // Show the result count only when filters are actually active — with
      // nothing selected, “Apply” alone is honest (no misleading count).
      resultCount={hasActiveAdvancedFilters ? filteredOrders.length : undefined}
      dateRange={{
        start: filterStartDate,
        end: filterEndDate,
        onStart: setFilterStartDate,
        onEnd: setFilterEndDate,
      }}
      sections={[
        { title: 'SHIPMENT STATUS', options: STATUS_OPTIONS, selected: filterStatus, onSelect: setFilterStatus, half: true },
        { title: 'PAYMENT MODE', options: PAY_OPTIONS, selected: filterPayMode, onSelect: setFilterPayMode, half: true },
        { title: 'BRANCH', options: branchFilterOptions, selected: filterBranch, onSelect: setFilterBranch, half: true, flex: 2 },
        { title: 'CLIENT', options: codeFilterOptions, selected: filterCode, onSelect: setFilterCode, half: true, flex: 3 },
        { title: 'CARRIER', options: carrierFilterOptions, selected: filterCarrier, onSelect: setFilterCarrier },
      ]}
      onApply={() => setFilterModalVisible(false)}
      onReset={handleResetAdvancedFilters}
      onClose={() => setFilterModalVisible(false)}
    />
  </View>
);
}

// ── Shipment List Row — centralized ListItem (same design as Dashboard) ────────
const WebShipmentListItem = React.memo(function WebShipmentListItem({ order, b2b2cMap, modesMap = {}, shipmentsMap = {}, isSelected, onPress, onSelect }) {
  const handlePress = React.useCallback(() => {
    if (onSelect) onSelect(order);
    else if (onPress) onPress();
  }, [onSelect, onPress, order]);
  // Web parity — state from the SHIPMENTS sheet first (shipmentsDataMap)
  const shipState = shipmentsMap[order.REFERENCE];
  const stateRaw = normalizeShipmentState(shipState?.state || shipState?.STATE || order.STATE || order.state || 'pending');
  const stateCfg = STATE_CONFIG[stateRaw] || STATE_CONFIG.pending;

  const consignee = (b2b2cMap[order.CONSIGNEE]?.NAME || order.CONSIGNEE || 'Unknown');
  const modeRec = modesMap[order.MODE];
  const modeName = (typeof modeRec === 'string' ? modeRec : (modeRec?.MODE || modeRec?.NAME)) || order.MODE || '';
  const hasCod = order.COD && parseFloat(order.COD) > 0;
  const meta = [
    order.CODE || '',
    order.WEIGHT ? `${order.WEIGHT}kg` : '',
    order.PIECS ? `${order.PIECS} pcs` : '',
    modeName,
    order.TOPAY === 'Yes' ? 'ToPay' : '',
    hasCod ? `COD ₹${order.COD}` : '',
  ].filter(Boolean).join(' | ');

  return (
    <ListItem
      title={consignee}
      subtitle={[
        `AWB: ${order.AWB_NUMBER || 'Pending'} | Carrier: ${order.CARRIER || '—'} | Ref: ${order.REFERENCE || '—'}`,
        meta,
        `📍 ${order.ORIGIN_CITY || 'DDN'} → 🏁 ${order.DEST_CITY || 'DEST'}`,
      ]}
      status={stateCfg.label}
      onPress={handlePress}
      style={isSelected ? styles.listItemSelected : undefined}
    />
  );
});

const styles = StyleSheet.create({
  container: { flex: 1, paddingHorizontal: 14, paddingTop: 12 },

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

  pageTitleBlock: { alignItems: 'center', marginBottom: 6 },
  pageTitleBar: { width: 46, height: 3, borderRadius: 2, marginTop: 8 },
  pageTitle: { fontSize: 24, fontWeight: '900', letterSpacing: 0.5 },
  pageSubtitle: { fontSize: 12, color: '#64748b', marginBottom: 14, textAlign: 'center' },
  searchGap: { marginBottom: 12 },

  // Stage 1: Tiles Grid View
  tileGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10, paddingBottom: 20 },
  gridTile: { width: '48%', minHeight: 116, borderRadius: 16, borderWidth: 1.5, padding: 14, alignItems: 'center', justifyContent: 'center', gap: 6 },
  gridTileCount: { fontSize: 20, fontWeight: '900', letterSpacing: -0.5 },
  gridTileLabel: { fontSize: 10, fontWeight: '800', textTransform: 'uppercase', marginTop: 2, color: '#475569', textAlign: 'center', letterSpacing: 0.5 },

  // Stage 2 & 3 Nav Bar
  navHeader: { flexDirection: 'row', alignItems: 'center', gap: 10, marginBottom: 12 },
  navTitle: { fontSize: 14, fontWeight: '800', color: '#1e293b', flex: 1 },
  navTitleBlock: { flex: 1, minWidth: 0 },
  navCrumb: { fontSize: 10, fontWeight: '800', color: '#94a3b8', textTransform: 'uppercase', letterSpacing: 1, marginBottom: 2 },
  navTitleGradient: { fontSize: 18, fontWeight: '900', letterSpacing: -0.4 },
  navSubtitle: { fontSize: 11, color: '#64748b', marginTop: 3 },
  navStatusBadge: { paddingHorizontal: 10, paddingVertical: 6, borderRadius: 999, alignSelf: 'flex-start' },
  navStatusText: { fontSize: 11, fontWeight: '800' },

  // Tray-wrapped list — flex fill + tighter header (shell lives in components/Tray.js)
  listTrayFill: { flex: 1 },
  listTrayHeader: { marginBottom: 8 },

  // Assign Carrier tile view
  assignLayout: { flex: 1, flexDirection: 'row', gap: 10 },
  assignLayoutCompact: { flexDirection: 'column' },
  assignListPane: { flex: 1, minWidth: 220, backgroundColor: '#fff', borderRadius: 10, borderWidth: 1, borderColor: '#e2e8f0', padding: 10 },
  assignListPaneCompact: { minWidth: 0, flex: 1, maxHeight: undefined },
  assignFormPane: { flex: 1, backgroundColor: '#fff', borderRadius: 10, borderWidth: 1, borderColor: '#e2e8f0' },
  assignFormPaneCompact: { minHeight: 0, flex: 1 },
  assignFormContent: { padding: 14, paddingBottom: 30 },
  assignList: { flex: 1 },
  assignListSummary: { color: '#64748b', fontSize: 10, fontWeight: '700', marginBottom: 8 },
  assignItem: { padding: 10, borderWidth: 1, borderColor: '#e2e8f0', borderRadius: 8, marginBottom: 7, backgroundColor: '#fff' },
  assignItemIncomplete: { borderColor: '#fcd34d', backgroundColor: '#fffbeb' },
  assignItemSelected: { borderColor: COLORS.primary, backgroundColor: '#eff6ff' },
  assignItemAwb: { color: '#0f172a', fontSize: 12, fontWeight: '900' },
  assignItemRoute: { color: '#334155', fontSize: 10, fontWeight: '700', marginTop: 3 },
  assignItemMeta: { color: '#64748b', fontSize: 9, marginTop: 3 },
  assignItemCarrier: { color: '#0369a1', fontSize: 10, fontWeight: '800', marginTop: 3 },
  assignFormTitle: { color: '#1e293b', fontSize: 17, fontWeight: '900' },
  assignFormRef: { color: '#64748b', fontSize: 11, marginTop: 3, marginBottom: 14 },
  assignLabel: { color: '#475569', fontSize: 11, fontWeight: '800', marginTop: 8, marginBottom: 5 },
  assignInput: { backgroundColor: '#fff', borderWidth: 1, borderColor: '#cbd5e1', borderRadius: 7, paddingHorizontal: 10, paddingVertical: 8, color: '#0f172a', fontSize: 12 },
  assignChipRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 5 },
  assignChip: { borderWidth: 1, borderColor: '#cbd5e1', borderRadius: 6, paddingHorizontal: 8, paddingVertical: 5, backgroundColor: '#f8fafc' },
  assignChipActive: { backgroundColor: COLORS.primary, borderColor: COLORS.primary },
  assignChipText: { color: '#475569', fontSize: 10, fontWeight: '700' },
  assignChipTextActive: { color: '#fff' },
  assignMessage: { marginTop: 12, padding: 8, borderRadius: 6, fontSize: 11, fontWeight: '700' },
  assignMessageError: { color: '#b91c1c', backgroundColor: '#fef2f2' },
  assignMessageSuccess: { color: '#166534', backgroundColor: '#f0fdf4' },
  assignSubmit: { marginTop: 14, backgroundColor: COLORS.primary, borderRadius: 7, paddingVertical: 10, alignItems: 'center' },
  assignSubmitText: { color: '#fff', fontSize: 12, fontWeight: '900' },
  assignBackToListBtn: { flexDirection: 'row', alignItems: 'center', marginBottom: 10, paddingVertical: 6, paddingHorizontal: 10, backgroundColor: '#f1f5f9', borderRadius: 6, alignSelf: 'flex-start' },
  assignBackToListBtnText: { color: '#0284c7', fontSize: 12, fontWeight: '800' },

  // flex-start keeps the filter button pinned to the top while the search bar
  // expands into its camera stage (center would float it mid-height).
  searchFilterRow: { flexDirection: 'row', gap: 8, marginBottom: 10, alignItems: 'flex-start' },
  searchFilterInput: { flex: 1 },

  // Selected row highlight (used via ListItem's style prop)
  listItemSelected: {
    borderColor: '#0284c7',
    backgroundColor: '#f0f9ff',
    ...(Platform.OS === 'web'
      ? { boxShadow: '0px 0px 0px 2px rgba(2, 132, 199, 0.2), 0px 4px 14px rgba(2, 132, 199, 0.12)' }
      : {
          shadowColor: '#0284c7',
          shadowOpacity: 0.22,
          shadowRadius: 10,
          shadowOffset: { width: 0, height: 3 },
        }),
  },

  stateBadge: { borderRadius: 4, paddingHorizontal: 6, paddingVertical: 2 },
  stateBadgeText: { fontSize: 10, fontWeight: '700' },

  // Stage 3 Detail View Cards
  card: { backgroundColor: '#ffffff', borderRadius: 10, padding: 14, borderWidth: 1, borderColor: '#e2e8f0', marginBottom: 12 },
  cardHeaderRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10, paddingBottom: 6, borderBottomWidth: 1, borderBottomColor: '#f1f5f9' },
  cardTitle: { fontSize: 14, fontWeight: '800', color: '#1e293b' },

  docHeaderActionBtn: { backgroundColor: '#f8fafc', padding: 5, borderRadius: 6, borderWidth: 1, borderColor: '#e2e8f0' },
  actionIconGroup: { flexDirection: 'row', gap: 4 },

  noSubDataText: { fontSize: 12, color: '#94a3b8', fontStyle: 'italic', paddingVertical: 4 },
  loadingText: { fontSize: 11, color: '#64748b', marginTop: 4 },

  // Tracking Movements Timeline Card
  movementItemCard: { backgroundColor: '#f8fafc', padding: 10, borderRadius: 6, borderWidth: 1, borderColor: '#e2e8f0', marginBottom: 6 },
  movementActivityText: { fontSize: 12.5, fontWeight: '800', color: '#1e293b' },
  movementDateText: { fontSize: 11, color: '#64748b', marginTop: 2 },
  movementLocationText: { fontSize: 11, fontWeight: '600', color: '#475569', marginTop: 2 },


  emptyBox: { alignItems: 'center', padding: 30 },
  emptyIcon: { fontSize: 36, marginBottom: 8 },
  emptyTitle: { fontSize: 15, fontWeight: '800', color: '#1e293b' },

  // TAT Quick Filters (web _renderTatQuickFilters parity)
  tatPillsRow: { flexDirection: 'row', gap: 6, marginBottom: 10 },
  tatPill: { paddingHorizontal: 12, paddingVertical: 5, borderRadius: 20, borderWidth: 1, borderColor: '#cbd5e1', backgroundColor: '#ffffff', opacity: 0.7 },
  tatPillActive: { opacity: 1, borderColor: COLORS.primary, backgroundColor: '#fff8f6' },
  tatPillText: { fontSize: 11, fontWeight: '700', color: '#475569' },
  tatPillTextActive: { color: COLORS.primary },

  defaultViewNote: { fontSize: 10.5, color: '#64748b', fontStyle: 'italic', marginBottom: 8 },

  // POD Image Viewer (web _showPodImage parity)
  podModalOverlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.85)', justifyContent: 'center', alignItems: 'center' },
  podModalClose: { position: 'absolute', top: 46, right: 16, zIndex: 2, backgroundColor: '#ffffff', paddingHorizontal: 14, paddingVertical: 8, borderRadius: 8 },
  podModalCloseText: { fontSize: 13, fontWeight: '800', color: '#b91c1c' },
  podImage: { width: '94%', height: '72%' },

  // Upload Modal (web mini-uploader)
  uploadModalOverlay: { flex: 1, backgroundColor: 'rgba(15,23,42,0.5)', justifyContent: 'center', alignItems: 'center', padding: 20 },
  uploadModalContent: { backgroundColor: '#ffffff', borderRadius: 16, padding: 18, width: '92%', maxWidth: 380, borderWidth: 1, borderColor: '#cbd5e1' },
  uploadModalTitle: { fontSize: 16, fontWeight: '800', color: '#1e293b', marginBottom: 2 },
  uploadModalRef: { fontSize: 11, fontWeight: '600', color: '#64748b', marginBottom: 12 },
  uploadModalLabel: { fontSize: 11, fontWeight: '700', color: '#475569', marginBottom: 8, textTransform: 'uppercase', letterSpacing: 0.5 },
  uploadTypeRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  uploadTypeChip: { paddingHorizontal: 14, paddingVertical: 8, borderRadius: 8, borderWidth: 1, borderColor: '#cbd5e1', backgroundColor: '#f8fafc' },
  uploadTypeChipActive: { backgroundColor: COLORS.primary, borderColor: COLORS.primary },
  uploadTypeChipText: { fontSize: 12, fontWeight: '700', color: '#475569' },
  uploadTypeChipTextActive: { color: '#ffffff' },

  // Charges & Taxes Breakdown modal (web #chargesModal)
  chargesOverlay: { flex: 1, backgroundColor: 'rgba(15,23,42,0.55)', justifyContent: 'center', alignItems: 'center', padding: 16 },
  chargesBackdrop: { ...StyleSheet.absoluteFillObject },
  chargesSheet: {
    width: '100%', maxWidth: 520, maxHeight: '88%',
    backgroundColor: '#ffffff', borderRadius: 16, overflow: 'hidden',
    borderWidth: 1, borderColor: '#e2e8f0',
    ...(Platform.OS === 'web'
      ? { boxShadow: '0 12px 32px rgba(15,23,42,0.25)' }
      : { shadowColor: '#0f172a', shadowOpacity: 0.25, shadowRadius: 18, shadowOffset: { width: 0, height: 8 }, elevation: 12 }),
  },
  chargesHeader: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 16, paddingVertical: 12, borderBottomWidth: 1, borderBottomColor: '#f1f5f9', backgroundColor: '#f8fafc' },
  chargesTitle: { fontSize: 14, fontWeight: '900', color: '#1e293b' },
  chargesSubtitle: { fontSize: 10.5, color: '#64748b', marginTop: 2, fontWeight: '600' },
  chargesClose: { fontSize: 16, color: '#64748b', fontWeight: '900', padding: 4 },
  chargesBody: { paddingHorizontal: 14, paddingTop: 12 },
  invoiceBox: { backgroundColor: '#eff6ff', borderWidth: 1, borderColor: '#bfdbfe', borderRadius: 10, padding: 10, marginBottom: 12 },
  invoiceHeadRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 6 },
  invoiceHead: { fontSize: 9.5, fontWeight: '900', color: '#1e3a8a', letterSpacing: 0.8 },
  invoiceChip: { fontSize: 9.5, fontWeight: '800', paddingHorizontal: 6, paddingVertical: 1, borderRadius: 4, overflow: 'hidden' },
  invoiceChipBilled: { backgroundColor: '#bfdbfe', color: '#1e3a8a' },
  invoiceChipUnbilled: { backgroundColor: '#e2e8f0', color: '#475569' },
  invoiceGrid: { flexDirection: 'row', gap: 8 },
  invoiceCell: { flex: 1, minWidth: 0 },
  invoiceLabel: { fontSize: 9.5, color: '#64748b', fontWeight: '700' },
  invoiceValue: { fontSize: 11, color: '#0f172a', fontWeight: '800', marginTop: 1 },
  chargesSectionTitle: { fontSize: 9.5, fontWeight: '900', color: '#475569', letterSpacing: 0.8, marginTop: 8, marginBottom: 4 },
  chargeRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingVertical: 6, borderBottomWidth: 1, borderBottomColor: '#f1f5f9' },
  chargeLabel: { fontSize: 11.5, color: '#475569', fontWeight: '600', flex: 1, minWidth: 0 },
  chargeValue: { fontSize: 11.5, color: '#0f172a', fontWeight: '800' },
  chargesEmpty: { fontSize: 11, color: '#94a3b8', fontStyle: 'italic', paddingVertical: 8 },
  chargeSubtotalRow: { backgroundColor: '#f8fafc', marginTop: 2 },
  chargeSubtotalLabel: { fontSize: 11.5, color: '#334155', fontWeight: '800' },
  chargeSubtotalValue: { fontSize: 11.5, color: '#0f172a', fontWeight: '900' },
  chargeTotalRow: { backgroundColor: '#eff6ff', marginTop: 6, borderBottomWidth: 0, borderRadius: 8, paddingHorizontal: 8 },
  chargeTotalLabel: { fontSize: 12.5, color: '#1e3a8a', fontWeight: '900' },
  chargeTotalValue: { fontSize: 14, color: '#1d4ed8', fontWeight: '900' },
  buyBox: { marginTop: 14, backgroundColor: '#eef2ff', borderWidth: 1, borderColor: '#c7d2fe', borderRadius: 10, padding: 10 },
  buyHeadRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8, marginBottom: 6 },
  buyTitle: { fontSize: 10, color: '#312e81', fontWeight: '900', flex: 1, minWidth: 0 },
  buyMargin: { fontSize: 9.5, fontWeight: '800', paddingHorizontal: 6, paddingVertical: 2, borderRadius: 4, overflow: 'hidden' },
  buyMarginPos: { backgroundColor: '#d1fae5', color: '#065f46' },
  buyMarginNeg: { backgroundColor: '#fee2e2', color: '#b91c1c' },
  buyTotalRow: { borderBottomWidth: 0, paddingTop: 8 },
  buyTotalLabel: { fontSize: 11.5, color: '#312e81', fontWeight: '900' },
  buyTotalValue: { fontSize: 12.5, color: '#312e81', fontWeight: '900' },
});

export default React.memo(OrdersScreen);

