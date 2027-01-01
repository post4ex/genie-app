// ============================================================================
// UploaderScreen.js — 1:1 React replica of WEBAPP/uploader.html + jawaS/uploader.js
// Section order follows the web source: state → data → order list → type strip
// → pickup table → camera → upload → PDF → cropper → enhancements → preview
// → OCR/barcode → pick → staging → submit → existing uploads.
// Shared engine: core/uploader-engine.js, core/uploader-image.js, core/upload-api.js
// ============================================================================
import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Alert, BackHandler, FlatList, Image, Keyboard, KeyboardAvoidingView, Modal, PanResponder, Platform, ScrollView, StyleSheet,
  Text, TextInput, TouchableOpacity, View, useWindowDimensions,
} from 'react-native';
import * as ImagePicker from 'expo-image-picker';
import * as FileSystem from 'expo-file-system/legacy';
import * as Print from 'expo-print';
import * as DocumentPicker from 'expo-document-picker';
import { manipulateAsync, SaveFormat } from 'expo-image-manipulator';
import { Buffer } from 'buffer';
import { CameraView, scanFromURLAsync } from 'expo-camera';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import PdfPageImageModule from 'expo-pdf-page-image';
import { FilterImage } from 'react-native-svg/filter-image';
import Dropdown from '../components/Dropdown';
import { useOtpGate } from '../components/OtpGate';
import { useToast } from '../components/Toast';
import { useLoadingOverlay } from '../components/LoadingOverlay';
import PageHeader from '../components/PageHeader';
import Tray from '../components/Tray';
import Button from '../components/Button';
import SearchBar from '../components/SearchBar';
import SegmentedToggle from '../components/SegmentedToggle';
import ListItem from '../components/ListItem';
import PackagingsPane from '../components/PackagingsPane';
import BarcodeScanModal from '../components/BarcodeScanModal';
import { GradientGlyph } from '../components/icons';
import { COLORS } from '../styles/theme';
import { UploadViewer, resolveUploadUri, isPdfUpload, downloadUploadNative, shareUploadNative } from '../utils/upload-viewer';
import { buildNativeCropperHtml } from '../utils/native-cropper-html';

let NativeWebView = null;
if (Platform.OS !== 'web') {
  try { NativeWebView = require('react-native-webview').WebView; } catch (_) {}
}
import { ROLE_LEVELS } from '../core/config';
import {
  BARCODE_FORMATS, CAM_CONSTRAINTS, DEFAULT_HIDDEN_TYPES, KYC_OPTIONS, KYC_OPTION_GROUPS,
  MAX_FILES, UPLOAD_TYPES, bundleKey, restrictedUploadTypes,
  buildDynamicTasks, buildUploadPayload, describeStagedRow,
  filterOrders, getOrderParties, makeUploadRow, mergeStagedRow,
  normalizeUploaderData, validateUploadRow,
} from '../core/uploader-engine';
import { compressImage, getRotatedImage, createPdfFromImages } from '../core/uploader-image';
import { submitUpload } from '../core/upload-api';

// ── Web helpers ─────────────────────────────────────────────────────────────
// Web fmtDate(order.ORDER_DATE) — same numeric (s or ms) handling.
const displayDate = (value) => {
  const n = Number(value);
  const date = n ? new Date(n > 1e10 ? n : n * 1000) : new Date(value);
  return Number.isNaN(date.getTime()) ? 'N/A' : date.toLocaleDateString();
};

const readUriBase64 = async (uri) => {
  if (!uri) return '';
  if (String(uri).startsWith('data:')) return String(uri).split(',')[1] || '';
  try {
    return await FileSystem.readAsStringAsync(uri, { encoding: FileSystem.EncodingType.Base64 });
  } catch (_) {}
  return '';
};

const assetData = async (asset) => {
  if (asset?.base64) return `data:${asset.mimeType || 'image/jpeg'};base64,${asset.base64}`;
  if (asset?.uri && Platform.OS !== 'web') {
    const base64 = await readUriBase64(asset.uri);
    if (base64) return `data:${asset.mimeType || 'image/jpeg'};base64,${base64}`;
  }
  return asset?.uri || '';
};

const dataUrlToCacheUri = async (dataUrl) => {
  if (!String(dataUrl).startsWith('data:')) return dataUrl;
  const encoded = String(dataUrl).split(',')[1] || '';
  const mime = String(dataUrl).split(';')[0].split(':')[1] || 'image/jpeg';
  const ext = mime === 'image/png' ? 'png' : mime === 'application/pdf' ? 'pdf' : 'jpg';
  const baseDir = FileSystem.cacheDirectory || '';
  const uri = `${baseDir}genie-uploader-${Date.now()}-${Math.random().toString(36).slice(2)}.${ext}`;
  await FileSystem.writeAsStringAsync(uri, encoded, { encoding: FileSystem.EncodingType.Base64 });
  return uri;
};

// Web applyEnhancements() — exact CSS filter string. Sharpen is a web
// preview-only flag and never enters the string.
const buildFilterString = (opts = {}) => {
  if (opts.bw) return 'grayscale(100%) contrast(170%) brightness(105%)';
  if (opts.greyscale) return 'grayscale(100%)';
  const b = Number(opts.brightness) || 0;
  const c = Number(opts.contrast) || 0;
  return `brightness(${100 + b * 2}%) contrast(${100 + c * 2}%)`;
};

// Native equivalent of the CSS filter (react-native-svg FilterImage).
const buildNativeFilters = (opts = {}) => {
  const brightness = (Number(opts.brightness) || 0) / 100;
  const contrast = (100 + (Number(opts.contrast) || 0) * 2) / 100;
  const offset = 0.5 * (1 - contrast) + brightness;
  const gray = [0.2126, 0.7152, 0.0722];
  const matrix = opts.bw || opts.greyscale
    ? [gray[0] * contrast, gray[1] * contrast, gray[2] * contrast, 0, offset,
      gray[0] * contrast, gray[1] * contrast, gray[2] * contrast, 0, offset,
      gray[0] * contrast, gray[1] * contrast, gray[2] * contrast, 0, offset,
      0, 0, 0, 1, 0]
    : [contrast, 0, 0, 0, offset,
      0, contrast, 0, 0, offset,
      0, 0, contrast, 0, offset,
      0, 0, 0, 1, 0];
  if (opts.bw) {
    matrix[0] *= 1.7; matrix[1] *= 1.7; matrix[2] *= 1.7;
    matrix[5] *= 1.7; matrix[6] *= 1.7; matrix[7] *= 1.7;
    matrix[10] *= 1.7; matrix[11] *= 1.7; matrix[12] *= 1.7;
  }
  return [{ name: 'feColorMatrix', type: 'matrix', values: matrix }];
};

const NATIVE_BARCODE_TYPES = ['qr', 'code128', 'code39', 'ean13', 'ean8', 'upc_a', 'upc_e', 'itf14', 'datamatrix', 'pdf417', 'aztec', 'code93', 'codabar'];

const UPLOAD_GRAD = ['#0284c7', '#2563eb'];

function UploaderScreen({
  orders = [], b2b2cMap = {}, b2bList = [], productsMap = {}, uploadsMap = {}, token = '', apiBase = '',
  user = null, role = 'STAFF', onRefresh, onClose, initialOrder = null, initialType = null,
  defaultType = null, hiddenTypes = [], enforceRoleRestrictions = false, modalMode = false,
  launchKey = '', onBackHome = null, isActive = true,
}) {
  const { width: windowWidth, height: windowHeight } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  // Web breakpoint: stacked layout below 1024px.
  const isCompactMobile = windowWidth < 1024;
  const normalized = useMemo(
    () => normalizeUploaderData({ orders, b2b2c: b2b2cMap, products: productsMap, uploads: uploadsMap }),
    [orders, b2b2cMap, productsMap, uploadsMap],
  );
  const showToast = useToast();
  const otpGate = useOtpGate({ apiBase, token, user });

  // ── State (web globals) ───────────────────────────────────────────────────
  const [search, setSearch] = useState('');
  const [displayDays, setDisplayDays] = useState(90);          // web displayDays
  const [mobileOrderListCollapsed, setMobileOrderListCollapsed] = useState(false);
  const [selectedOrder, setSelectedOrder] = useState(null);
  // Web selectedUploadTypes = Set(['Product','MultiBox'])
  const [selectedTypes, setSelectedTypes] = useState(['Product', 'MultiBox']);
  // Web #notify-options-strip — auto-set Groups / Client from selected order's WP_GROUP.
  const [notify, setNotify] = useState({ consignor: false, consignee: false, client: false, groups: false });

  useEffect(() => {
    if (!selectedOrder) {
      setNotify((prev) => ({ ...prev, client: false, groups: false }));
      return;
    }
    const list = Array.isArray(b2bList) ? b2bList : Object.values(b2bList || {});
    const codeKey = String(selectedOrder.CODE || '').trim().toUpperCase();
    const clientRec = list.find((c) => String(c?.CODE || '').trim().toUpperCase() === codeKey);
    const raw = clientRec?.WP_GROUP;
    let hasGroup = false;
    if (Array.isArray(raw)) {
      hasGroup = raw.some((v) => String(v || '').trim().length > 0);
    } else if (raw) {
      const s = String(raw).trim();
      if (s && s !== '[]' && s !== 'null' && s !== 'undefined') {
        if (s.startsWith('[')) {
          try {
            const p = JSON.parse(s);
            hasGroup = Array.isArray(p) && p.some((v) => String(v || '').trim().length > 0);
          } catch {
            hasGroup = s.split(',').some((v) => v.trim().length > 0);
          }
        } else {
          hasGroup = s.split(',').some((v) => v.trim().length > 0);
        }
      }
    }
    setNotify((prev) => ({ ...prev, groups: hasGroup, client: !hasGroup }));
  }, [selectedOrder, b2bList]);
  const [imageQueue, setImageQueue] = useState([]);             // web imageQueue
  const [imageIndex, setImageIndex] = useState(0);              // web currentImageIndex
  const [stagedRows, setStagedRows] = useState([]);             // web #data-table-body rows
  const [rowFields, setRowFields] = useState({});               // pickup-row inputs
  const [locked, setLocked] = useState(false);                  // web isImageLocked
  const [rotation, setRotation] = useState(0);                  // web currentRotation
  const [busy, setBusy] = useState(false);
  const [processingImage, setProcessingImage] = useState(false); // web isProcessingImage
  const { showOverlay, hideOverlay } = useLoadingOverlay();

  useEffect(() => {
    if (busy) {
      showOverlay('Uploading document...', 30000);
    } else if (processingImage) {
      showOverlay('Processing image...', 30000);
    } else {
      const raf = requestAnimationFrame(() => hideOverlay());
      return () => cancelAnimationFrame(raf);
    }
    return undefined;
  }, [busy, processingImage, showOverlay, hideOverlay]);

  useEffect(() => {
    const raf = requestAnimationFrame(() => hideOverlay());
    return () => cancelAnimationFrame(raf);
  }, [selectedOrder?.REFERENCE, mobileOrderListCollapsed, hideOverlay]);
  const [status, setStatus] = useState('Select an order or start capture');
  const [statusError, setStatusError] = useState(false);
  const [enhancements, setEnhancements] = useState({ brightness: 0, contrast: 0, sharpen: false, greyscale: false, bw: false });
  const [enhancePanelVisible, setEnhancePanelVisible] = useState(false);
  const workPaneRef = useRef(null);
  const workContentRef = useRef(null);
  const orderSearchWrapRef = useRef(null);
  const taskInputWrapRefs = useRef({});
  const activeFocusNodeRef = useRef(null);
  const [keyboardHeight, setKeyboardHeight] = useState(0);
  const [isPreviewing, setIsPreviewing] = useState(false);      // web setInterfaceState('preview')
  const [selectedTaskIndex, setSelectedTaskIndex] = useState(null); // web selectedPickupRow
  const [previewVisible, setPreviewVisible] = useState(false);
  const [existingViewer, setExistingViewer] = useState(null);
  const [deletingUpload, setDeletingUpload] = useState(false);
  const [deletedUploadIds, setDeletedUploadIds] = useState(() => new Set());
  const [submitStates, setSubmitStates] = useState({});
  const [nativeProcessingSize, setNativeProcessingSize] = useState({ width: 1024, height: 1024 });

  // Web cropper (Cropper.js inline) + native crop modal
  const [cropMode, setCropMode] = useState(false);
  const [enhanceVisible, setEnhanceVisible] = useState(false);
  const [nativeCropVisible, setNativeCropVisible] = useState(false);
  const [cropImageUri, setCropImageUri] = useState('');
  const [cropPreviewUri, setCropPreviewUri] = useState('');
  const [cropBusy, setCropBusy] = useState(false);
  const [ocrResultModal, setOcrResultModal] = useState(null);
  const [previewZoom, setPreviewZoom] = useState({ scale: 1, tx: 0, ty: 0 });
  const [modalZoom, setModalZoom] = useState({ scale: 1, tx: 0, ty: 0 });
  const [ocrAreaMode, setOcrAreaMode] = useState(false);
  const [ocrDragRect, setOcrDragRect] = useState(null);
  const [previewLayout, setPreviewLayout] = useState({ width: 0, height: 0 });
  // Web getUserMedia live camera / native CameraView
  const [webCameraActive, setWebCameraActive] = useState(false);
  const [webCaptured, setWebCaptured] = useState(false);
  const [nativeCameraActive, setNativeCameraActive] = useState(false);
  const [nativeCameraReady, setNativeCameraReady] = useState(false);
  const [nativeCameraCaptured, setNativeCameraCaptured] = useState(false);
  const [cameraFocusMode, setCameraFocusMode] = useState('off');
  const [cameraFlash, setCameraFlash] = useState('off');
  const [nativeScanVisible, setNativeScanVisible] = useState(false);

  // ── Refs ──────────────────────────────────────────────────────────────────
  const webInputRef = useRef(null);
  const webCropperRef = useRef(null);
  const webCropperImgRef = useRef(null);
  const webCropperWrapRef = useRef(null);
  const webPreviewRef = useRef(null);
  const webSelectionCanvasRef = useRef(null);
  const webImageRef = useRef(null);
  const webVideoRef = useRef(null);
  const nativeCameraRef = useRef(null);
  const nativeProcessingRef = useRef(null);
  const nativeProcessingSizeRef = useRef({ width: 1024, height: 1024 });
  const nativeProcessingLayoutRef = useRef({ width: 0, height: 0 });
  const streamRef = useRef(null);
  const pdfPageUrisRef = useRef(new Set());
  const previewZoomRef = useRef({ scale: 1, tx: 0, ty: 0 });
  const modalZoomRef = useRef({ scale: 1, tx: 0, ty: 0 });
  const previewGestureRef = useRef({ mode: 'none', startDist: 0, startScale: 1, startX: 0, startY: 0, baseTx: 0, baseTy: 0, holdTimer: null, moved: false, startTime: 0, selStartX: 0, selStartY: 0 });
  const modalGestureRef = useRef({ startDist: 0, startScale: 1, startX: 0, startY: 0, baseTx: 0, baseTy: 0, lastTap: 0 });
  const previewLayoutRef = useRef({ width: 0, height: 0 });
  const ocrAreaModeRef = useRef(false);
  const ocrDragRectRef = useRef(null);
  const previewImageUriRef = useRef('');
  const previewRotationRef = useRef(0);
  const pickupAnchorRef = useRef(null);
  const pickupYRef = useRef(0);
  const rotationRef = useRef(0);
  const isSelectingRef = useRef(false);
  const isProcessingOCRRef = useRef(false);
  const selectionStateRef = useRef({ rect: { startX: 0, startY: 0 }, ctx: null });
  const applyScanResultRef = useRef(null);
  const sessionGenerationRef = useRef(0);
  const webLibrariesPromiseRef = useRef(null);
  const cropWebRef = useRef(null);
  const cropNormRectRef = useRef({ nx: 0.025, ny: 0.025, nw: 0.95, nh: 0.95 });
  const cropSourceSizeRef = useRef(null);
  const scanTargetRowRef = useRef(null);

  const reply = (message, error = false) => {
    setStatus(message);
    setStatusError(error);
    if (!message) return;
    if (error) {
      showToast({ title: 'Uploader Error', msg: message, tone: 'error' });
    } else if (/(submitted|deleted|saved|ocr|matched|filled|cleared|staged|complete|copied|ready\.)/i.test(message)) {
      showToast({ title: 'Uploader', msg: message, tone: 'success' });
    }
  };

  const scrollNodeAboveKeyboard = (node) => {
    if (!node || !workContentRef.current || !workPaneRef.current || typeof node.measureLayout !== 'function') return;
    try {
      node.measureLayout(
        workContentRef.current,
        (_x, y) => {
          workPaneRef.current?.scrollTo?.({ y: Math.max(0, y - 96), animated: true });
        },
        () => {},
      );
    } catch (_) {}
  };

  useEffect(() => {
    if (Platform.OS === 'web') return undefined;
    const showSub = Keyboard.addListener('keyboardDidShow', (event) => {
      const h = event?.endCoordinates?.height || 0;
      setKeyboardHeight(h);
      setTimeout(() => scrollNodeAboveKeyboard(activeFocusNodeRef.current), 120);
    });
    const hideSub = Keyboard.addListener('keyboardDidHide', () => {
      setKeyboardHeight(0);
    });
    return () => {
      showSub.remove();
      hideSub.remove();
    };
  }, []);

  const focusAndScrollField = (node, onExtra) => {
    activeFocusNodeRef.current = node || null;
    if (onExtra) onExtra();
    setTimeout(() => scrollNodeAboveKeyboard(node), 140);
  };

  // ── Back handling (web navigation guard substitute) ───────────────────────
  useEffect(() => {
    if (!isActive) return undefined;
    const handleBack = () => {
      if (previewVisible) { setPreviewVisible(false); return true; }
      if (existingViewer) { setExistingViewer(null); return true; }
      if (nativeScanVisible) { setNativeScanVisible(false); return true; }
      if (nativeCameraActive) { stopNativeCamera(); return true; }
      if (enhancePanelVisible) { setEnhancePanelVisible(false); return true; }
      if (nativeCropVisible) { cancelNativeCrop(); return true; }
      if (modalMode && onClose) { confirmClose(); return true; }
      if (selectedOrder) { setSelectedOrder(null); return true; }
      if (onBackHome) { onBackHome(); return true; }
      return false;
    };
    const sub = BackHandler.addEventListener('hardwareBackPress', handleBack);
    return () => sub.remove();
  }, [isActive, previewVisible, existingViewer, nativeScanVisible, nativeCameraActive, enhancePanelVisible, nativeCropVisible, modalMode, onClose, selectedOrder, onBackHome]);

  // ── Hidden / restricted types (mini-uploader RBAC parity) ─────────────────
  const hiddenTypesKey = Array.isArray(hiddenTypes) ? hiddenTypes.join('|') : '';
  const initialOrderRefKey = initialOrder?.REFERENCE ? String(initialOrder.REFERENCE) : '';
  const effectiveHiddenTypes = useMemo(() => {
    const configured = hiddenTypes?.length ? hiddenTypes : (modalMode ? DEFAULT_HIDDEN_TYPES : []);
    const result = new Set(restrictedUploadTypes(role, configured, enforceRoleRestrictions));
    // Web uploader.html shows all five type buttons; only mini-uploader contexts
    // hide KYC (DEFAULT_HIDDEN_TYPES) or pass their own list.
    // Web mini-uploader setReferenceWithDefaultType(): all other type buttons
    // are hidden until close().
    if (defaultType) UPLOAD_TYPES.filter((type) => type !== defaultType).forEach((type) => result.add(type));
    return result;
  }, [hiddenTypesKey, defaultType, modalMode, role, enforceRoleRestrictions]);

  // ── Derived data (web processAppData/filterAndRenderOrders) ───────────────
  const visibleOrders = useMemo(
    () => filterOrders(normalized.orders, normalized.contacts, search, displayDays),
    [normalized, search, displayDays],
  );
  const totalOrders = useMemo(
    () => filterOrders(normalized.orders, normalized.contacts, search, 9999999).length,
    [normalized, search],
  );
  const existingUploads = selectedOrder
    ? (normalized.uploadMap.get(String(selectedOrder.REFERENCE)) || []).filter((item) => !deletedUploadIds.has(String(item.UPLOAD_UID || '')))
    : [];
  const uploadMapForTasks = useMemo(() => {
    if (!selectedOrder) return normalized.uploadMap;
    const next = new Map(normalized.uploadMap);
    next.set(String(selectedOrder.REFERENCE), existingUploads);
    return next;
  }, [normalized.uploadMap, selectedOrder, existingUploads]);
  const tasks = useMemo(() => buildDynamicTasks(
    selectedOrder,
    normalized.contacts,
    normalized.productMap,
    uploadMapForTasks,
    selectedTypes,
    effectiveHiddenTypes,
    role,
    stagedRows,
    enforceRoleRestrictions,
  ), [selectedOrder, normalized, uploadMapForTasks, selectedTypes, effectiveHiddenTypes, role, stagedRows, enforceRoleRestrictions]);

  const currentImage = imageQueue[imageIndex] || '';
  const nativeFilters = buildNativeFilters(enhancements);
  const parties = selectedOrder ? getOrderParties(selectedOrder, normalized.contacts) : null;
  const isPdfItem = String(currentImage || '').startsWith('data:application/pdf');

  // Web processAppData(): on a data refresh the selected order is re-read from
  // the new ORDERS map, so AWB/BRANCH/CODE do not stay stale.
  useEffect(() => {
    if (!selectedOrder) return;
    const fresh = normalized.orders.find((order) => String(order.REFERENCE) === String(selectedOrder.REFERENCE));
    if (fresh && fresh !== selectedOrder) setSelectedOrder(fresh);
  }, [normalized.orders, selectedOrder]);

  // Web startup: a new reference = a new session (mini-uploader setReference).
  useEffect(() => {
    sessionGenerationRef.current += 1;
    setSearch('');
    setImageQueue([]); setImageIndex(0); setStagedRows([]); setRowFields({});
    setLocked(false); setRotation(0);
    setEnhancements({ brightness: 0, contrast: 0, sharpen: false, greyscale: false, bw: false });
    setExistingViewer(null); setDeletedUploadIds(new Set()); setSubmitStates({});
    setNativeCropVisible(false); setNativeCameraActive(false); setNativeCameraReady(false);
    setNativeCameraCaptured(false); setIsPreviewing(false); setSelectedTaskIndex(null);
    const startType = initialType || defaultType;
    const availableTypes = UPLOAD_TYPES.filter((type) => !effectiveHiddenTypes.has(type));
    setSelectedTypes(startType ? [startType] : (modalMode ? availableTypes : ['Product', 'MultiBox']));
    setMobileOrderListCollapsed(Boolean(initialOrder));
    if (!initialOrder) {
      setSelectedOrder(null);
      reply('Select an order or start capture');
      return;
    }
    setSelectedOrder(initialOrder);
    reply(`Ready. Uploading for: ${initialOrder.AWB_NUMBER || initialOrder.REFERENCE}`);
  }, [initialOrderRefKey, initialType, defaultType, launchKey, modalMode]);

  useEffect(() => {
    let active = true;
    if (Platform.OS === 'web' || !currentImage || isPdfItem) return undefined;
    (async () => {
      try {
        const uri = await dataUrlToCacheUri(currentImage);
        const size = await new Promise((resolve, reject) => Image.getSize(uri, (width, height) => resolve({ width, height }), reject));
        const scale = Math.min(1024 / size.width, 1024 / size.height, 1);
        const nextSize = { width: Math.max(1, Math.round(size.width * scale)), height: Math.max(1, Math.round(size.height * scale)) };
        if (active) {
          nativeProcessingSizeRef.current = nextSize;
          setNativeProcessingSize(nextSize);
        }
      } catch (_) {}
    })();
    return () => { active = false; };
  }, [currentImage, isPdfItem]);

  // ── Web libraries (uploader.html script order) ────────────────────────────
  const loadWebScript = (src, globalName) => new Promise((resolve, reject) => {
    if (globalThis[globalName]) { resolve(globalThis[globalName]); return; }
    const existing = document.querySelector(`script[data-genie-uploader="${globalName}"]`);
    if (existing) {
      existing.addEventListener('load', () => resolve(globalThis[globalName]), { once: true });
      existing.addEventListener('error', reject, { once: true });
      return;
    }
    const script = document.createElement('script');
    script.src = src;
    script.async = true;
    script.dataset.genieUploader = globalName;
    script.onload = () => globalThis[globalName] ? resolve(globalThis[globalName]) : reject(new Error(`${globalName} did not load`));
    script.onerror = () => reject(new Error(`Could not load ${globalName}`));
    document.head.appendChild(script);
  });
  const ensureWebLibraries = () => {
    if (Platform.OS !== 'web') return Promise.resolve();
    if (!webLibrariesPromiseRef.current) {
      const cropCss = document.querySelector('link[data-genie-uploader="cropper-css"]') || document.createElement('link');
      if (!cropCss.parentNode) {
        cropCss.rel = 'stylesheet';
        cropCss.href = 'https://cdnjs.cloudflare.com/ajax/libs/cropperjs/1.6.2/cropper.min.css';
        cropCss.dataset.genieUploader = 'cropper-css';
        document.head.appendChild(cropCss);
      }
      webLibrariesPromiseRef.current = Promise.all([
        loadWebScript('https://cdnjs.cloudflare.com/ajax/libs/cropperjs/1.6.2/cropper.min.js', 'Cropper'),
        loadWebScript('https://cdnjs.cloudflare.com/ajax/libs/pdf.js/2.16.105/pdf.min.js', 'pdfjsLib'),
        loadWebScript('https://cdn.jsdelivr.net/npm/tesseract.js@4.1.1/dist/tesseract.min.js', 'Tesseract'),
        loadWebScript('https://cdnjs.cloudflare.com/ajax/libs/jspdf/2.5.1/jspdf.umd.min.js', 'jspdf'),
      ]).catch((error) => {
        webLibrariesPromiseRef.current = null;
        throw error;
      });
    }
    return webLibrariesPromiseRef.current;
  };

  // ── Web cropper lifecycle (initCropper parity) ────────────────────────────
  useEffect(() => {
    if (Platform.OS !== 'web' || !cropMode || !currentImage) return undefined;
    const imgEl = webCropperImgRef.current;
    if (!imgEl) return undefined;
    if (webCropperRef.current) { webCropperRef.current.destroy(); webCropperRef.current = null; }
    setEnhancements({ brightness: 0, contrast: 0, sharpen: false, greyscale: false, bw: false });
    let timer;
    let initialized = false;
    let cancelled = false;
    const initialize = () => {
      if (cancelled || initialized || !imgEl.naturalWidth || typeof globalThis.Cropper !== 'function') return;
      initialized = true;
      webCropperRef.current = new globalThis.Cropper(imgEl, {
        viewMode: 1, background: false, autoCrop: true, autoCropArea: 0.95,
        zoomable: true, movable: true, scalable: true,
      });
      timer = setTimeout(() => {
        setEnhancements({ brightness: 10, contrast: 10, sharpen: true, greyscale: false, bw: false });
        setEnhanceVisible(true);
      }, 200);
    };
    imgEl.onload = initialize;
    imgEl.src = currentImage;
    ensureWebLibraries().then(() => {
      if (cancelled) return;
      if (imgEl.complete) initialize();
    }).catch((error) => {
      if (!cancelled) { reply(`Uploader libraries could not load: ${error.message}`, true); setCropMode(false); }
    });
    if (imgEl.complete) initialize();
    return () => {
      cancelled = true;
      if (timer) clearTimeout(timer);
      imgEl.onload = null;
      if (webCropperRef.current) { webCropperRef.current.destroy(); webCropperRef.current = null; }
    };
  }, [cropMode, currentImage]);

  // Live CSS filters on cropper preview (web applyEnhancements)
  useEffect(() => {
    if (Platform.OS !== 'web' || !cropMode || !webCropperWrapRef.current) return;
    const wrap = webCropperWrapRef.current;
    const filterStr = buildFilterString(enhancements);
    const canvasImg = wrap.querySelector('.cropper-canvas img');
    const viewboxImg = wrap.querySelector('.cropper-view-box img');
    if (canvasImg) canvasImg.style.filter = filterStr;
    if (viewboxImg) viewboxImg.style.filter = filterStr;
  }, [enhancements, cropMode]);

  useEffect(() => { rotationRef.current = rotation; }, [rotation]);

  useEffect(() => {
    if (!webCameraActive || !webVideoRef.current || !streamRef.current) return;
    webVideoRef.current.srcObject = streamRef.current;
    webVideoRef.current.play().catch(() => {});
  }, [webCameraActive]);

  useEffect(() => () => {
    if (streamRef.current) { streamRef.current.getTracks().forEach((t) => t.stop()); streamRef.current = null; }
    if (webCropperRef.current) { webCropperRef.current.destroy(); webCropperRef.current = null; }
    if (Platform.OS !== 'web' && pdfPageUrisRef.current.size) {
      PdfPageImageModule.cleanupPages([...pdfPageUrisRef.current]).catch(() => {});
      pdfPageUrisRef.current.clear();
    }
  }, []);

  // ── Web preview drag-selection OCR (onSelectionStart/Move/Up parity) ──────
  useEffect(() => {
    if (Platform.OS !== 'web' || cropMode || webCameraActive) return undefined;
    const node = webPreviewRef.current;
    const canvas = webSelectionCanvasRef.current;
    const imgEl = webImageRef.current;
    if (!node || !canvas || !imgEl || !currentImage) return undefined;

    const move = (e) => {
      if (!isSelectingRef.current) return;
      e.preventDefault();
      const rect = node.getBoundingClientRect();
      const point = e.touches ? e.touches[0] : e;
      const x = point.clientX - rect.left;
      const y = point.clientY - rect.top;
      const s = selectionStateRef.current;
      s.ctx.clearRect(0, 0, canvas.width, canvas.height);
      s.ctx.strokeStyle = 'red';
      s.ctx.lineWidth = 2;
      s.ctx.strokeRect(s.rect.startX, s.rect.startY, x - s.rect.startX, y - s.rect.startY);
    };

    const up = async (e) => {
      if (!isSelectingRef.current) return;
      isSelectingRef.current = false;
      window.removeEventListener('mousemove', move);
      window.removeEventListener('touchmove', move);
      canvas.style.display = 'none';
      selectionStateRef.current.ctx.clearRect(0, 0, canvas.width, canvas.height);
      const rect = node.getBoundingClientRect();
      const point = e.changedTouches ? e.changedTouches[0] : e;
      const s = selectionStateRef.current;
      const endX = point.clientX - rect.left;
      const endY = point.clientY - rect.top;
      const selX1 = Math.min(s.rect.startX, endX), selY1 = Math.min(s.rect.startY, endY);
      const selX2 = Math.max(s.rect.startX, endX), selY2 = Math.max(s.rect.startY, endY);
      const selW = selX2 - selX1, selH = selY2 - selY1;
      if (selW < 10 || selH < 10) return;
      const naturalW = imgEl.naturalWidth || 0, naturalH = imgEl.naturalHeight || 0;
      const containerW = rect.width, containerH = rect.height;
      if (!naturalW || !naturalH || !containerW || !containerH) {
        reply('OCR failed: Image dimensions are zero.', true);
        return;
      }
      const imgAspect = naturalW / naturalH, contAspect = containerW / containerH;
      let renderedW, renderedH;
      if (imgAspect > contAspect) { renderedW = containerW; renderedH = containerW / imgAspect; }
      else { renderedH = containerH; renderedW = containerH * imgAspect; }
      const offsetX = (containerW - renderedW) / 2, offsetY = (containerH - renderedH) / 2;
      const scaleFactor = naturalW / renderedW;
      const centerX = containerW / 2, centerY = containerH / 2;
      const angle = (-rotationRef.current * Math.PI) / 180, cos = Math.cos(angle), sin = Math.sin(angle);
      const unrotatePoint = (x, y) => {
        const tx = x - centerX, ty = y - centerY;
        const rx = (tx * cos) - (ty * sin), ry = (tx * sin) + (ty * cos);
        return { x: rx + centerX, y: ry + centerY };
      };
      const p1 = unrotatePoint(selX1, selY1), p2 = unrotatePoint(selX2, selY1);
      const p3 = unrotatePoint(selX1, selY2), p4 = unrotatePoint(selX2, selY2);
      const unrotatedSelX = Math.min(p1.x, p2.x, p3.x, p4.x);
      const unrotatedSelY = Math.min(p1.y, p2.y, p3.y, p4.y);
      const unrotatedSelW = Math.max(p1.x, p2.x, p3.x, p4.x) - unrotatedSelX;
      const unrotatedSelH = Math.max(p1.y, p2.y, p3.y, p4.y) - unrotatedSelY;
      const sourceX = (unrotatedSelX - offsetX) * scaleFactor;
      const sourceY = (unrotatedSelY - offsetY) * scaleFactor;
      const sourceWidth = unrotatedSelW * scaleFactor;
      const sourceHeight = unrotatedSelH * scaleFactor;
      if (sourceX < 0 || sourceY < 0 || (sourceX + sourceWidth) > naturalW || (sourceY + sourceHeight) > naturalH) {
        reply('Selection was outside the image area.', true);
        return;
      }
      const cropCanvas = document.createElement('canvas');
      cropCanvas.width = sourceWidth; cropCanvas.height = sourceHeight;
      cropCanvas.getContext('2d').drawImage(imgEl, sourceX, sourceY, sourceWidth, sourceHeight, 0, 0, sourceWidth, sourceHeight);
      if (!globalThis.Tesseract) { reply('OCR library not loaded.', true); return; }
      isProcessingOCRRef.current = true;
      reply('Running OCR on selected area...');
      try {
        const { data: { text } } = await globalThis.Tesseract.recognize(cropCanvas, 'eng');
        const ocrText = text.trim().replace(/\s+/g, '');
        if (ocrText) applyScanResultRef.current(ocrText);
        else reply('OCR could not find any text in the selected area.');
      } catch (err) { reply('OCR failed on selection.', true); }
      finally { setTimeout(() => { isProcessingOCRRef.current = false; }, 300); }
    };

    const start = (e) => {
      if (isSelectingRef.current || isProcessingOCRRef.current) return;
      e.preventDefault();
      const rect = node.getBoundingClientRect();
      canvas.width = rect.width; canvas.height = rect.height;
      canvas.style.display = 'block';
      isSelectingRef.current = true;
      const point = e.touches ? e.touches[0] : e;
      selectionStateRef.current = {
        rect: { startX: point.clientX - rect.left, startY: point.clientY - rect.top },
        ctx: canvas.getContext('2d'),
      };
      window.addEventListener('mousemove', move, { passive: false });
      window.addEventListener('touchmove', move, { passive: false });
      window.addEventListener('mouseup', up, { once: true });
      window.addEventListener('touchend', up, { once: true });
    };
    node.addEventListener('mousedown', start);
    node.addEventListener('touchstart', start, { passive: false });
    return () => {
      node.removeEventListener('mousedown', start);
      node.removeEventListener('touchstart', start);
      window.removeEventListener('mousemove', move);
      window.removeEventListener('touchmove', move);
    };
  }, [cropMode, webCameraActive, currentImage, selectedOrder]);

  // ── Web crop confirm (confirmCropHandler parity) ──────────────────────────
  const confirmWebCrop = async () => {
    const cropper = webCropperRef.current;
    if (!cropper || processingImage) return;
    setProcessingImage(true);
    try {
      const croppedCanvas = cropper.getCroppedCanvas({
        minWidth: 256, minHeight: 256, maxWidth: 4096, maxHeight: 4096,
        fillColor: '#fff', imageSmoothingEnabled: true, imageSmoothingQuality: 'high',
      });
      if (!croppedCanvas) { reply('Crop failed.', true); return; }
      const filteredCanvas = document.createElement('canvas');
      filteredCanvas.width = croppedCanvas.width;
      filteredCanvas.height = croppedCanvas.height;
      const fCtx = filteredCanvas.getContext('2d');
      const filterStr = buildFilterString(enhancements);
      if (fCtx.filter !== undefined) fCtx.filter = filterStr;
      fCtx.drawImage(croppedCanvas, 0, 0);
      const dataUrl = filteredCanvas.toDataURL('image/jpeg', 0.95);
      if (webCropperRef.current) { webCropperRef.current.destroy(); webCropperRef.current = null; }
      setCropMode(false);
      setEnhanceVisible(false);
      setImageQueue((q) => q.map((item, i) => (i === imageIndex ? dataUrl : item)));
      setRotation(0);
      setIsPreviewing(true);
      reply('Crop applied.');
      scanBarcodeFromData(dataUrl);
    } catch (err) { reply(`Crop failed: ${err.message}`, true); }
    finally { setProcessingImage(false); }
  };

  // ── Camera (web uploader-camera.js + native CameraView) ───────────────────
  const stopWebCamera = () => {
    if (streamRef.current) { streamRef.current.getTracks().forEach((t) => t.stop()); streamRef.current = null; }
    setWebCameraActive(false);
    setWebCaptured(false);
  };

  // Web centre-square frame grab (camera feeds can be wider than tall).
  const grabWebFrameDataUrl = async () => {
    const video = webVideoRef.current;
    if (!video || !streamRef.current) return '';
    const vw = video.videoWidth, vh = video.videoHeight;
    if (!vw || !vh) { reply('Camera is still starting…', true); return ''; }
    const size = Math.min(vw, vh);
    const sx = (vw - size) / 2, sy = (vh - size) / 2;
    const canvas = document.createElement('canvas');
    canvas.width = size; canvas.height = size;
    canvas.getContext('2d').drawImage(video, sx, sy, size, size, 0, 0, size, size);
    const blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/jpeg', 0.95));
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result));
      reader.onerror = reject;
      reader.readAsDataURL(blob);
    });
  };

  // Web cameraBtn while streaming: one capture, stop the stream, open the
  // cropper with that single image (imageQueue = [file]).
  const captureWebSingle = async () => {
    if (processingImage) return;
    const dataUrl = await grabWebFrameDataUrl();
    if (!dataUrl) return;
    stopWebCamera();
    setImageQueue([dataUrl]);
    setImageIndex(0);
    setRotation(0);
    setIsPreviewing(false);
    setCropMode(true);
    reply('1 image(s) captured.');
  };

  // Web tap on the camera feed: append another frame, keep streaming.
  const captureWebFrame = async () => {
    if (!streamRef.current) return;
    if (imageQueue.length >= MAX_FILES) { reply(`Maximum of ${MAX_FILES} images reached.`, true); return; }
    const dataUrl = await grabWebFrameDataUrl();
    if (!dataUrl) return;
    setImageQueue((q) => [...q, dataUrl]);
    setImageIndex(0);
    setWebCaptured(true);
    reply(`${imageQueue.length + 1} image(s) captured.`);
  };

  const startWebCamera = async () => {
    if (processingImage) return;
    if (streamRef.current) { captureWebFrame(); return; }
    resetUploader();
    reply('Starting camera...');
    let opened = null;
    for (const vc of CAM_CONSTRAINTS) {
      try { opened = await navigator.mediaDevices.getUserMedia({ video: vc }); break; } catch (_) {}
    }
    if (!opened) { reply('Could not access camera. Check permissions.', true); return; }
    streamRef.current = opened;
    const track = opened.getVideoTracks()[0];
    if (track && typeof track.applyConstraints === 'function') {
      track.applyConstraints({ advanced: [{ focusMode: 'continuous' }] }).catch(() => {});
    }
    if (typeof globalThis.ImageCapture === 'function' && track) {
      setTimeout(() => { try { new globalThis.ImageCapture(track).grabFrame().catch(() => {}); } catch (_) {} }, 600);
    }
    setWebCaptured(false);
    setIsPreviewing(false);
    setWebCameraActive(true);
  };

  const doneWebCamera = () => {
    stopWebCamera();
    if (imageQueue.length > 0) { setImageIndex(0); setCropMode(true); }
  };

  const startNativeCamera = async () => {
    if (processingImage || nativeCameraActive) return;
    resetUploader();
    const permission = await ImagePicker.requestCameraPermissionsAsync();
    if (!permission.granted) { reply('Camera permission is required.', true); return; }
    setImageQueue([]); setImageIndex(0);
    setNativeCameraReady(false); setNativeCameraCaptured(false); setIsPreviewing(false);
    setNativeCameraActive(true);
    reply('Starting camera...');
  };

  const triggerCameraFocus = () => {
    setCameraFocusMode('on');
    setTimeout(() => setCameraFocusMode('off'), 350);
  };

  const cycleCameraFlash = () => {
    setCameraFlash((mode) => (mode === 'off' ? 'on' : mode === 'on' ? 'auto' : 'off'));
  };

  const stopNativeCamera = () => {
    setNativeCameraActive(false); setNativeCameraReady(false); setNativeCameraCaptured(false);
  };

  const captureNativeFrame = async () => {
    if (processingImage || !nativeCameraRef.current || !nativeCameraReady) {
      reply('Camera is still starting…', true);
      return;
    }
    if (imageQueue.length >= MAX_FILES) { reply(`Maximum of ${MAX_FILES} images reached.`, true); return; }
    setProcessingImage(true);
    try {
      const picture = await nativeCameraRef.current.takePictureAsync({ base64: false, quality: 0.9, skipProcessing: false });
      const capturedUri = picture?.uri || (picture?.base64 ? `data:image/jpeg;base64,${picture.base64}` : '');
      if (!capturedUri) throw new Error('Camera returned no image.');
      setImageQueue((queue) => [...queue, capturedUri]);
      setImageIndex(0);
      setNativeCameraCaptured(true);
      reply(`${imageQueue.length + 1} image(s) captured.`);
    } catch (error) { reply(`Capture failed: ${error.message}`, true); }
    finally { setProcessingImage(false); }
  };

  const doneNativeCamera = () => {
    stopNativeCamera();
    if (imageQueue.length > 0) {
      setImageIndex(0); setRotation(0); setIsPreviewing(false);
      if (imageQueue[0] && !String(imageQueue[0]).startsWith('data:application/pdf')) openNativeCrop(imageQueue[0]);
      reply(`Captured ${imageQueue.length} photo(s). Crop to continue.`);
    }
  };

  const selectImageAt = (index, queueOverride = null) => {
    const activeQueue = queueOverride || imageQueue;
    setImageIndex(index);
    setIsPreviewing(false);
    if (Platform.OS === 'web') setCropMode(true);
    else if (activeQueue[index]) openNativeCrop(activeQueue[index]);
  };

  const makeCropPreviewDataUrl = async (uri) => {
    if (!uri) return '';
    try {
      const src = String(uri).startsWith('data:') ? await dataUrlToCacheUri(uri) : uri;
      const result = await manipulateAsync(src, [{ resize: { width: 900 } }], {
        compress: 0.7,
        format: SaveFormat.JPEG,
        base64: true,
      });
      if (result?.base64) return `data:image/jpeg;base64,${result.base64}`;
    } catch (_) {}
    if (!String(uri).startsWith('data:')) {
      const b64 = await readUriBase64(uri);
      if (b64) return `data:image/jpeg;base64,${b64}`;
    }
    return uri;
  };

  // ── Native crop modal (WebView 60fps HTML5 touch cropper) ─────────────────
  const openNativeCrop = async (uri) => {
    if (!uri) { reply('No image in preview. Capture or upload an image first.', true); return; }
    cropNormRectRef.current = { nx: 0.025, ny: 0.025, nw: 0.95, nh: 0.95 };
    cropSourceSizeRef.current = null;
    setCropBusy(false);
    // Web uploader-camera.js parity: auto-enhance runs on crop open
    const nextEnhance = { brightness: 10, contrast: 10, sharpen: true, greyscale: false, bw: false };
    setEnhancements(nextEnhance);
    let workingUri = uri;
    try {
      const src = String(uri).startsWith('data:') ? await dataUrlToCacheUri(uri) : uri;
      // Bake EXIF orientation once as a fast file:// URI (no multi-MB base64 bridge copy).
      const normalized = await manipulateAsync(src, [], { compress: 0.9, format: SaveFormat.JPEG, base64: false });
      if (normalized?.uri) {
        workingUri = normalized.uri;
        cropSourceSizeRef.current = { width: normalized.width, height: normalized.height };
      }
    } catch (_) {}
    const preview = await makeCropPreviewDataUrl(workingUri);
    setCropImageUri(workingUri);
    setCropPreviewUri(preview);
    setNativeCropVisible(true);
  };

  useEffect(() => {
    if (!nativeCropVisible || !cropWebRef.current) return;
    const css = buildFilterString(enhancements);
    cropWebRef.current.injectJavaScript(`window.__setFilter && window.__setFilter(${JSON.stringify(css)}); true;`);
  }, [enhancements, nativeCropVisible]);

  const rotateNativeCrop = async (delta = 90) => {
    if (cropBusy || !cropImageUri) return;
    setCropBusy(true);
    try {
      const src = await dataUrlToCacheUri(cropImageUri);
      const result = await manipulateAsync(src, [{ rotate: delta }], { compress: 0.9, format: SaveFormat.JPEG, base64: false });
      if (result?.uri) {
        cropNormRectRef.current = { nx: 0.025, ny: 0.025, nw: 0.95, nh: 0.95 };
        cropSourceSizeRef.current = result.width && result.height ? { width: result.width, height: result.height } : null;
        setCropImageUri(result.uri);
        setCropPreviewUri(await makeCropPreviewDataUrl(result.uri));
      } else reply('Rotate failed.', true);
    } catch (error) { reply(`Rotate failed: ${error.message}`, true); }
    finally { setCropBusy(false); }
  };

  const cancelNativeCrop = () => {
    setNativeCropVisible(false);
    if (imageQueue.length > 0) {
      setIsPreviewing(true);
      reply('Crop cancelled.');
    }
  };

  const confirmNativeCrop = async () => {
    if (cropBusy || !cropImageUri) return;
    setCropBusy(true);
    try {
      const norm = cropNormRectRef.current || { nx: 0.025, ny: 0.025, nw: 0.95, nh: 0.95 };
      let natW = cropSourceSizeRef.current?.width || 0;
      let natH = cropSourceSizeRef.current?.height || 0;
      if (!natW || !natH) {
        const src = cropImageUri.startsWith('data:') ? await dataUrlToCacheUri(cropImageUri) : cropImageUri;
        const size = await new Promise((resolve) => {
          Image.getSize(src, (width, height) => resolve({ width, height }), () => resolve({ width: 800, height: 800 }));
        });
        natW = size.width || 800;
        natH = size.height || 800;
      }
      const sx = Math.max(0, Math.min(natW - 10, Math.floor(norm.nx * natW)));
      const sy = Math.max(0, Math.min(natH - 10, Math.floor(norm.ny * natH)));
      const sw = Math.max(10, Math.min(natW - sx, Math.floor(norm.nw * natW)));
      const sh = Math.max(10, Math.min(natH - sy, Math.floor(norm.nh * natH)));
      console.log('[NativeCrop]', { norm, natW, natH, sx, sy, sw, sh });
      const cropped = await processNativeImage(
        cropImageUri, 0, false, modalMode ? 100 : 200, modalMode ? 1024 : 2048,
        { originX: sx, originY: sy, width: sw, height: sh },
      );
      if (cropped) {
        try {
          const croppedUri = await dataUrlToCacheUri(cropped);
          const croppedSize = await new Promise((resolve, reject) => Image.getSize(croppedUri, (width, height) => resolve({ width, height }), reject));
          const scale = Math.min(1024 / croppedSize.width, 1024 / croppedSize.height, 1);
          const nextSize = { width: Math.max(1, Math.round(croppedSize.width * scale)), height: Math.max(1, Math.round(croppedSize.height * scale)) };
          nativeProcessingSizeRef.current = nextSize;
          setNativeProcessingSize(nextSize);
        } catch (_) {}
        setImageQueue((queue) => queue.map((item, index) => (index === imageIndex ? cropped : item)));
        setRotation(0);
        setNativeCropVisible(false);
        setIsPreviewing(true);
        reply('Crop applied ✓');
        scanBarcodeFromNativeImage(cropped);
      } else {
        reply('Crop failed: invalid image data.', true);
      }
    } catch (error) { reply(`Crop failed: ${error.message}`, true); }
    finally { setCropBusy(false); }
  };

  // ── Enhancement controls (web Auto / Greyscale / B&W / Sharpen / Reset) ───
  const autoEnhance = () => { setEnhancements({ brightness: 10, contrast: 10, sharpen: true, greyscale: false, bw: false }); reply('Auto enhancement enabled.'); };
  const toggleSharpen = () => setEnhancements((value) => ({ ...value, sharpen: !value.sharpen }));
  const toggleGreyscale = () => setEnhancements((value) => ({ ...value, greyscale: !value.greyscale, bw: false }));
  const toggleBlackWhite = () => setEnhancements((value) => ({ ...value, bw: !value.bw, greyscale: false }));
  const setEnhancementValue = (key, value) => setEnhancements((current) => {
    if (value === '' || value === '-') return { ...current, [key]: value };
    const numeric = Number(value);
    return Number.isFinite(numeric) ? { ...current, [key]: Math.max(-50, Math.min(50, numeric)) } : current;
  });
  const resetEnhancements = () => { setEnhancements({ brightness: 0, contrast: 0, sharpen: false, greyscale: false, bw: false }); reply('Enhancements reset.'); };

  // ── OCR / barcode (scanBarcodeFromPreview + runOcrExtraction parity) ──────
  const runNativeOcr = async (source = currentImage) => {
    if (!source) { reply('No image in preview. Capture or upload an image first.', true); return; }
    let recognizeTextFunc = null;
    try { recognizeTextFunc = require('expo-ocr-kit').recognizeText; } catch (_) {}
    if (!recognizeTextFunc) { reply('OCR engine is active in web mode and standalone builds.', true); return; }
    setProcessingImage(true);
    reply('Running OCR…');
    try {
      const localUri = await dataUrlToCacheUri(source);
      const result = await recognizeTextFunc(localUri);
      const text = String(result?.text || '').trim();
      const cleanText = text.replace(/\s+/g, ' ');
      const mobiles = [...new Set(cleanText.match(/(?:\+91|91)?\s*[6-9]\d{9}/g) || [])];
      const gsts = [...new Set(cleanText.match(/\d{2}[A-Z]{5}\d{4}[A-Z]{1}[A-Z\d]{1}[Z]{1}[A-Z\d]{1}/gi) || [])];
      const pins = [...new Set(cleanText.match(/\b\d{6}\b/g) || [])];
      if (!text) { reply('OCR found no text.', true); return; }
      const candidate = text.replace(/\s+/g, '').trim();
      const matched = normalized.orders.find((order) => String(order.REFERENCE) === candidate || String(order.AWB_NUMBER) === candidate);
      if (matched) {
        selectOrder(matched);
        reply(`OCR matched: ${candidate}. Loading tasks...`);
      } else if (selectedTaskIndex != null && tasks[selectedTaskIndex]?.type && tasks[selectedTaskIndex].type !== 'complete') {
        applyScanResult(candidate);
      } else {
        setOcrResultModal({
          mobiles: mobiles.length ? mobiles.join(', ') : 'None found',
          gsts: gsts.length ? gsts.join(', ') : 'None found',
          pins: pins.length ? pins.join(', ') : 'None found',
          text,
        });
        reply('OCR extraction complete.');
      }
    } catch (error) { reply(`OCR failed: ${error.message}`, true); }
    finally { setProcessingImage(false); }
  };

  useEffect(() => {
    ocrAreaModeRef.current = ocrAreaMode;
  }, [ocrAreaMode]);

  useEffect(() => {
    previewImageUriRef.current = currentImage || '';
    previewRotationRef.current = rotation || 0;
  }, [currentImage, rotation]);

  useEffect(() => {
    const reset = { scale: 1, tx: 0, ty: 0 };
    previewZoomRef.current = reset;
    setPreviewZoom(reset);
    setOcrDragRect(null);
    ocrDragRectRef.current = null;
  }, [currentImage, rotation]);

  useEffect(() => {
    const reset = { scale: 1, tx: 0, ty: 0 };
    modalZoomRef.current = reset;
    setModalZoom(reset);
  }, [previewVisible, currentImage]);

  const runNativeOcrOnRect = async (rect) => {
    const src = previewImageUriRef.current;
    const { width: containerW, height: containerH } = previewLayoutRef.current;
    if (!src || !rect || rect.w < 14 || rect.h < 14 || !containerW || !containerH) return;
    try {
      let localUri = await dataUrlToCacheUri(src);
      const rot = ((previewRotationRef.current % 360) + 360) % 360;
      if (rot !== 0) {
        const rotated = await manipulateAsync(localUri, [{ rotate: rot }], { compress: 0.95, format: SaveFormat.JPEG, base64: false });
        if (rotated?.uri) localUri = rotated.uri;
      }
      const { width: natW, height: natH } = await new Promise((resolve) => {
        Image.getSize(localUri, (w, h) => resolve({ width: w, height: h }), () => resolve({ width: 0, height: 0 }));
      });
      if (!natW || !natH) { reply('OCR failed: Image dimensions are zero.', true); return; }

      const { scale, tx, ty } = previewZoomRef.current;
      const cx = containerW / 2;
      const cy = containerH / 2;
      const ux1 = (rect.x - cx - tx) / scale + cx;
      const uy1 = (rect.y - cy - ty) / scale + cy;
      const ux2 = (rect.x + rect.w - cx - tx) / scale + cx;
      const uy2 = (rect.y + rect.h - cy - ty) / scale + cy;

      const imgAspect = natW / natH;
      const contAspect = containerW / containerH;
      const renderedW = imgAspect > contAspect ? containerW : containerH * imgAspect;
      const renderedH = imgAspect > contAspect ? containerW / imgAspect : containerH;
      const offsetX = (containerW - renderedW) / 2;
      const offsetY = (containerH - renderedH) / 2;
      const scaleFactor = natW / renderedW;

      const sx1 = Math.max(0, Math.min(natW - 1, Math.round((ux1 - offsetX) * scaleFactor)));
      const sy1 = Math.max(0, Math.min(natH - 1, Math.round((uy1 - offsetY) * scaleFactor)));
      const sx2 = Math.max(0, Math.min(natW, Math.round((ux2 - offsetX) * scaleFactor)));
      const sy2 = Math.max(0, Math.min(natH, Math.round((uy2 - offsetY) * scaleFactor)));
      const cropW = sx2 - sx1;
      const cropH = sy2 - sy1;
      if (cropW < 12 || cropH < 12) {
        reply('Selection was outside the image area.', true);
        return;
      }
      const cropped = await manipulateAsync(
        localUri,
        [{ crop: { originX: sx1, originY: sy1, width: cropW, height: cropH } }],
        { compress: 0.95, format: SaveFormat.JPEG, base64: false },
      );
      if (cropped?.uri) {
        setOcrAreaMode(false);
        await runNativeOcr(cropped.uri);
      }
    } catch (error) {
      reply(`OCR area selection failed: ${error.message}`, true);
    }
  };

  const inlinePreviewPanResponder = useMemo(() => PanResponder.create({
    onStartShouldSetPanResponder: () => Platform.OS !== 'web',
    onMoveShouldSetPanResponder: () => Platform.OS !== 'web',
    onPanResponderGrant: (evt) => {
      const touches = evt.nativeEvent.touches || [];
      const g = previewGestureRef.current;
      if (g.holdTimer) { clearTimeout(g.holdTimer); g.holdTimer = null; }
      if (touches.length >= 2) {
        const dx = touches[0].pageX - touches[1].pageX;
        const dy = touches[0].pageY - touches[1].pageY;
        g.mode = 'pinch';
        g.startDist = Math.hypot(dx, dy) || 1;
        g.startScale = previewZoomRef.current.scale;
        return;
      }
      const t = touches[0] || evt.nativeEvent;
      const lx = t.locationX ?? 0;
      const ly = t.locationY ?? 0;
      g.startX = t.pageX;
      g.startY = t.pageY;
      g.selStartX = lx;
      g.selStartY = ly;
      g.baseTx = previewZoomRef.current.tx;
      g.baseTy = previewZoomRef.current.ty;
      g.moved = false;
      g.startTime = Date.now();
      if (ocrAreaModeRef.current) {
        g.mode = 'ocr';
        const r = { x: lx, y: ly, w: 0, h: 0 };
        ocrDragRectRef.current = r;
        setOcrDragRect(r);
      } else {
        g.mode = previewZoomRef.current.scale > 1.05 ? 'pan' : 'tap_or_hold';
        g.holdTimer = setTimeout(() => {
          if (!g.moved && g.mode !== 'pinch') {
            g.mode = 'ocr';
            const r = { x: g.selStartX, y: g.selStartY, w: 0, h: 0 };
            ocrDragRectRef.current = r;
            setOcrDragRect(r);
          }
        }, 220);
      }
    },
    onPanResponderMove: (evt) => {
      const touches = evt.nativeEvent.touches || [];
      const g = previewGestureRef.current;
      if (touches.length >= 2) {
        if (g.holdTimer) { clearTimeout(g.holdTimer); g.holdTimer = null; }
        const dx = touches[0].pageX - touches[1].pageX;
        const dy = touches[0].pageY - touches[1].pageY;
        const dist = Math.hypot(dx, dy) || 1;
        if (g.mode !== 'pinch') {
          g.mode = 'pinch';
          g.startDist = dist;
          g.startScale = previewZoomRef.current.scale;
          ocrDragRectRef.current = null;
          setOcrDragRect(null);
          return;
        }
        const nextScale = Math.max(1, Math.min(5, g.startScale * (dist / g.startDist)));
        const next = nextScale <= 1.02
          ? { scale: 1, tx: 0, ty: 0 }
          : { ...previewZoomRef.current, scale: nextScale };
        previewZoomRef.current = next;
        setPreviewZoom(next);
        return;
      }
      const t = touches[0] || evt.nativeEvent;
      const dxPage = t.pageX - g.startX;
      const dyPage = t.pageY - g.startY;
      if (Math.hypot(dxPage, dyPage) > 6) {
        g.moved = true;
        if (g.holdTimer) { clearTimeout(g.holdTimer); g.holdTimer = null; }
      }
      if (g.mode === 'ocr') {
        const { width: cw, height: ch } = previewLayoutRef.current;
        const curX = Math.max(0, Math.min(cw || 9999, g.selStartX + dxPage));
        const curY = Math.max(0, Math.min(ch || 9999, g.selStartY + dyPage));
        const r = {
          x: Math.min(g.selStartX, curX),
          y: Math.min(g.selStartY, curY),
          w: Math.abs(curX - g.selStartX),
          h: Math.abs(curY - g.selStartY),
        };
        ocrDragRectRef.current = r;
        setOcrDragRect(r);
      } else if (g.mode === 'pan' && previewZoomRef.current.scale > 1.05) {
        const next = { ...previewZoomRef.current, tx: g.baseTx + dxPage, ty: g.baseTy + dyPage };
        previewZoomRef.current = next;
        setPreviewZoom(next);
      }
    },
    onPanResponderRelease: () => {
      const g = previewGestureRef.current;
      if (g.holdTimer) { clearTimeout(g.holdTimer); g.holdTimer = null; }
      if (g.mode === 'ocr') {
        const rect = ocrDragRectRef.current;
        ocrDragRectRef.current = null;
        setOcrDragRect(null);
        g.mode = 'none';
        if (rect && rect.w >= 14 && rect.h >= 14) {
          runNativeOcrOnRect(rect);
        }
        return;
      }
      if (!g.moved && g.mode !== 'pinch' && Date.now() - g.startTime < 260) {
        setPreviewVisible(true);
      }
      g.mode = 'none';
    },
    onPanResponderTerminate: () => {
      const g = previewGestureRef.current;
      if (g.holdTimer) { clearTimeout(g.holdTimer); g.holdTimer = null; }
      ocrDragRectRef.current = null;
      setOcrDragRect(null);
      g.mode = 'none';
    },
  }), []);

  const modalZoomPanResponder = useMemo(() => PanResponder.create({
    onStartShouldSetPanResponder: () => Platform.OS !== 'web',
    onMoveShouldSetPanResponder: () => Platform.OS !== 'web',
    onPanResponderGrant: (evt) => {
      const touches = evt.nativeEvent.touches || [];
      const g = modalGestureRef.current;
      if (touches.length >= 2) {
        g.startDist = Math.hypot(touches[0].pageX - touches[1].pageX, touches[0].pageY - touches[1].pageY) || 1;
        g.startScale = modalZoomRef.current.scale;
        return;
      }
      const t = touches[0] || evt.nativeEvent;
      g.startX = t.pageX;
      g.startY = t.pageY;
      g.baseTx = modalZoomRef.current.tx;
      g.baseTy = modalZoomRef.current.ty;
      const now = Date.now();
      if (now - g.lastTap < 280) {
        const next = modalZoomRef.current.scale > 1.2 ? { scale: 1, tx: 0, ty: 0 } : { scale: 2.5, tx: 0, ty: 0 };
        modalZoomRef.current = next;
        setModalZoom(next);
        g.lastTap = 0;
      } else {
        g.lastTap = now;
      }
    },
    onPanResponderMove: (evt) => {
      const touches = evt.nativeEvent.touches || [];
      const g = modalGestureRef.current;
      if (touches.length >= 2) {
        const dist = Math.hypot(touches[0].pageX - touches[1].pageX, touches[0].pageY - touches[1].pageY) || 1;
        if (!g.startDist) { g.startDist = dist; g.startScale = modalZoomRef.current.scale; return; }
        const nextScale = Math.max(1, Math.min(5, g.startScale * (dist / g.startDist)));
        const next = nextScale <= 1.02 ? { scale: 1, tx: 0, ty: 0 } : { ...modalZoomRef.current, scale: nextScale };
        modalZoomRef.current = next;
        setModalZoom(next);
        return;
      }
      if (modalZoomRef.current.scale > 1.05) {
        const t = touches[0] || evt.nativeEvent;
        const next = { ...modalZoomRef.current, tx: g.baseTx + (t.pageX - g.startX), ty: g.baseTy + (t.pageY - g.startY) };
        modalZoomRef.current = next;
        setModalZoom(next);
      }
    },
    onPanResponderRelease: () => {
      modalGestureRef.current.startDist = 0;
    },
  }), []);

  const applyScanResult = (value) => {
    const targetIdx = scanTargetRowRef.current != null ? scanTargetRowRef.current : selectedTaskIndex;
    scanTargetRowRef.current = null;
    const task = targetIdx != null ? tasks[targetIdx] : null;
    if (task && task.type && task.type !== 'empty' && task.type !== 'complete') {
      if (task.type === 'KYC') setTaskField(task, targetIdx, 'kycNumber', value);
      else if (task.type === 'Product') setTaskField(task, targetIdx, 'remark', value);
      else if (task.type === 'MultiBox') setTaskField(task, targetIdx, 'childAwb', value);
      else setTaskField(task, targetIdx, 'status', value);
      reply(`Filled selected row with: ${value}`);
      return;
    }
    const matched = normalized.orders.find((o) => String(o.REFERENCE) === value || String(o.AWB_NUMBER) === value);
    if (matched) { selectOrder(matched); reply(`Matched: ${value}. Loading tasks...`); return; }
    setSearch(value);
    reply(`${value} (No exact match. Filtering list...).`);
  };
  useEffect(() => { applyScanResultRef.current = applyScanResult; });

  const scanBarcodeFromNativeImage = async (dataUrl) => {
    if (Platform.OS === 'web' || !dataUrl || String(dataUrl).startsWith('data:application/pdf')) return;
    try {
      let uri = await dataUrlToCacheUri(dataUrl);
      let barcodes = [];
      try {
        barcodes = await scanFromURLAsync(uri, NATIVE_BARCODE_TYPES);
      } catch (firstErr) {
        const reEncoded = await manipulateAsync(uri, [], { compress: 0.9, format: SaveFormat.JPEG, base64: false });
        if (reEncoded?.uri) {
          barcodes = await scanFromURLAsync(reEncoded.uri, NATIVE_BARCODE_TYPES);
        } else {
          throw firstErr;
        }
      }
      if (barcodes && barcodes.length > 0 && barcodes[0].data) {
        applyScanResult(String(barcodes[0].data || '').trim());
      } else {
        reply('No barcode found. Select an area for OCR.');
      }
    } catch (error) {
      console.warn('[Uploader] Native barcode scan failed:', error?.message);
    }
  };

  const scanBarcodeFromData = async (dataUrl) => {
    if (Platform.OS !== 'web' || !dataUrl || !globalThis.BarcodeDetector) return;
    try {
      reply('Attempting barcode scan...');
      const img = new globalThis.Image();
      img.src = dataUrl;
      await new Promise((resolve, reject) => { img.onload = resolve; img.onerror = reject; });
      const detector = new globalThis.BarcodeDetector({ formats: BARCODE_FORMATS });
      const barcodes = await detector.detect(img);
      if (barcodes.length > 0) {
        applyScanResult(String(barcodes[0].rawValue || '').trim());
      } else {
        reply('No barcode found. Select an area for OCR.');
      }
    } catch (err) {
      reply('Barcode scan failed. Select area for OCR.', true);
    }
  };

  const scanBarcode = async () => {
    if (!currentImage) { reply('No image in preview. Capture or upload an image first.', true); return; }
    if (Platform.OS === 'web') { await scanBarcodeFromData(currentImage); return; }
    openNativeScanner();
  };

  const openNativeScanner = () => {
    setNativeScanVisible(true);
  };

  const runOCR = async () => {
    if (!currentImage) { reply('No image in preview. Capture or upload an image first.', true); return; }
    if (Platform.OS !== 'web') { await runNativeOcr(currentImage); return; }
    try {
      await ensureWebLibraries();
      if (!globalThis.Tesseract) throw new Error('OCR library did not load.');
      reply('Running OCR…');
      const result = await globalThis.Tesseract.recognize(currentImage, 'eng');
      const value = String(result?.data?.text || '').trim().replace(/\s+/g, ' ');
      if (!value) { reply('OCR found no text.', true); return; }
      applyScanResult(value);
    } catch (error) { reply(`OCR failed: ${error.message}`, true); }
  };

  const runOcrExtraction = async () => {
    if (Platform.OS !== 'web') return;
    setProcessingImage(true);
    reply('Running OCR extraction... Please wait.');
    try {
      await ensureWebLibraries();
      if (!webCropperRef.current) throw new Error('Cropper is not ready.');
      const extractCanvas = webCropperRef.current.getCroppedCanvas({
        minWidth: 256, minHeight: 256, maxWidth: 2048, maxHeight: 2048,
        fillColor: '#fff', imageSmoothingEnabled: true,
      });
      const wrap = webCropperWrapRef.current;
      const canvasImg = wrap?.querySelector('.cropper-canvas img');
      const fCtx = extractCanvas.getContext('2d');
      if (canvasImg && canvasImg.style.filter && fCtx.filter !== undefined) {
        const tempCanvas = document.createElement('canvas');
        tempCanvas.width = extractCanvas.width; tempCanvas.height = extractCanvas.height;
        tempCanvas.getContext('2d').drawImage(extractCanvas, 0, 0);
        fCtx.filter = canvasImg.style.filter;
        fCtx.drawImage(tempCanvas, 0, 0);
      }
      const { data: { text } } = await globalThis.Tesseract.recognize(extractCanvas, 'eng');
      const cleanText = text.replace(/\s+/g, ' ');
      const mobiles = [...new Set(cleanText.match(/(?:\+91|91)?\s*[6-9]\d{9}/g) || [])];
      const gsts = [...new Set(cleanText.match(/\d{2}[A-Z]{5}\d{4}[A-Z]{1}[A-Z\d]{1}[Z]{1}[A-Z\d]{1}/gi) || [])];
      const pins = [...new Set(cleanText.match(/\b\d{6}\b/g) || [])];
      Alert.alert('Extraction Complete', `Mobiles: ${mobiles.length ? mobiles.join(', ') : 'None found'}\nGSTs: ${gsts.length ? gsts.join(', ') : 'None found'}\nPINs: ${pins.length ? pins.join(', ') : 'None found'}`);
      reply('Extraction complete.');
    } catch (err) { reply('OCR Extraction failed.', true); }
    finally { setProcessingImage(false); }
  };

  // ── Upload flow (web #file-input change) ──────────────────────────────────
  const rasterizePdfPages = async (uri) => {
    if (Platform.OS === 'web') return null;
    try {
      const pages = await PdfPageImageModule.generateAllPages(uri, 2);
      const uris = (pages || []).map((page) => page.uri).filter(Boolean);
      uris.forEach((pageUri) => pdfPageUrisRef.current.add(pageUri));
      return uris;
    } catch (error) {
      console.warn('[Uploader] PDF page rasterization failed, keeping raw PDF:', error?.message);
      return null;
    }
  };

  const cleanupPdfPages = () => {
    if (Platform.OS === 'web' || !pdfPageUrisRef.current.size) return;
    const uris = [...pdfPageUrisRef.current];
    pdfPageUrisRef.current.clear();
    PdfPageImageModule.cleanupPages(uris).catch(() => {});
  };

  const pickDocuments = async () => {
    if (busy || processingImage) return;
    const sessionGeneration = sessionGenerationRef.current;
    try {
      const result = await DocumentPicker.getDocumentAsync({
        type: ['image/*', 'application/pdf'],
        multiple: true,
        copyToCacheDirectory: true,
      });
      if (result.canceled || !result.assets?.length || sessionGeneration !== sessionGenerationRef.current) return;
      const next = [];
      for (const asset of result.assets) {
        if (next.length >= MAX_FILES) break;
        if (!asset?.uri) continue;
        const isPdf = asset.mimeType === 'application/pdf' || /\.pdf$/i.test(asset.name || asset.uri);
        if (isPdf) {
          const pages = await rasterizePdfPages(asset.uri);
          if (pages && pages.length) {
            for (const pageUri of pages) {
              if (next.length >= MAX_FILES) break;
              if (pageUri) next.push(pageUri);
            }
          } else {
            const base64 = await readUriBase64(asset.uri);
            if (base64) next.push(`data:application/pdf;base64,${base64}`);
          }
        } else {
          next.push(asset.uri);
        }
      }
      if (sessionGeneration !== sessionGenerationRef.current) return;
      if (!next.length) { reply('No valid files selected.', true); return; }
      setImageQueue(next);
      setImageIndex(0);
      setRotation(0);
      setNativeCropVisible(false);
      setIsPreviewing(false);
      reply(`${next.length} file(s) loaded.`);
      if (Platform.OS !== 'web' && next[0] && !String(next[0]).startsWith('data:application/pdf')) openNativeCrop(next[0]);
    } catch (error) { reply(`Could not load file: ${error.message}`, true); }
  };

  const chooseAssets = async (camera = false) => {
    if (busy || processingImage) return;
    if (camera) {
      if (Platform.OS === 'web') startWebCamera(); else startNativeCamera();
      return;
    }
    if (Platform.OS === 'web') { webInputRef.current?.click(); return; }
    await pickDocuments();
  };

  const readWebFile = (file) => new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = reject;
    reader.readAsDataURL(file);
  });

  const handleWebFiles = async (event) => {
    const sessionGeneration = sessionGenerationRef.current;
    const files = Array.from(event?.target?.files || []);
    if (!files.length) return;
    reply('Processing uploaded files...');
    try {
      const valid = files.filter((file) => file.type === 'application/pdf' || file.type.startsWith('image/'));
      if (valid.length > MAX_FILES) reply(`Max ${MAX_FILES} files allowed. Loading first ${MAX_FILES}.`, true);
      const data = [];
      for (const file of valid.slice(0, MAX_FILES)) {
        if (file.type === 'application/pdf') {
          await ensureWebLibraries();
          if (globalThis.pdfjsLib?.GlobalWorkerOptions) {
            globalThis.pdfjsLib.GlobalWorkerOptions.workerSrc = globalThis.pdfjsLib.GlobalWorkerOptions.workerSrc || 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/2.16.105/pdf.worker.min.js';
          }
          if (!globalThis.pdfjsLib?.getDocument) throw new Error('PDF renderer did not load.');
          const buffer = await file.arrayBuffer();
          const pdf = await globalThis.pdfjsLib.getDocument({ data: new Uint8Array(buffer) }).promise;
          for (let pageNo = 1; pageNo <= pdf.numPages && data.length < MAX_FILES; pageNo += 1) {
            reply(`Processing PDF page ${pageNo} of ${pdf.numPages}...`);
            const page = await pdf.getPage(pageNo);
            const viewport = page.getViewport({ scale: 2 });
            const canvas = document.createElement('canvas');
            canvas.width = viewport.width; canvas.height = viewport.height;
            await page.render({ canvasContext: canvas.getContext('2d'), viewport }).promise;
            data.push(canvas.toDataURL('image/jpeg', 0.9));
          }
        } else {
          data.push(await readWebFile(file));
        }
      }
      if (!data.length || sessionGeneration !== sessionGenerationRef.current) {
        if (!data.length) reply('No valid images or PDFs found.', true);
        return;
      }
      setImageQueue(data.slice(0, MAX_FILES));
      setImageIndex(0);
      setRotation(0);
      setIsPreviewing(false);
      reply(`${Math.min(data.length, MAX_FILES)} file(s) loaded.`);
      if (Platform.OS === 'web') setCropMode(true);
    } catch (error) { reply(`Could not process files: ${error.message}`, true); }
    finally { if (event?.target) event.target.value = ''; }
  };

  // ── Reset (web resetUploader: media only — the staged table survives) ─────
  const resetUploader = (clearOrder = false) => {
    sessionGenerationRef.current += 1;
    if (Platform.OS === 'web') {
      stopWebCamera();
      if (webCropperRef.current) { webCropperRef.current.destroy(); webCropperRef.current = null; }
      setCropMode(false);
      setEnhanceVisible(false);
    } else {
      stopNativeCamera();
      cleanupPdfPages();
    }
    setNativeScanVisible(false);
    setNativeCropVisible(false);
    setOcrAreaMode(false);
    setSelectedTaskIndex(null);
    setIsPreviewing(false);
    setImageQueue([]); setImageIndex(0);
    setLocked(false); setRotation(0);
    setEnhancements({ brightness: 0, contrast: 0, sharpen: false, greyscale: false, bw: false });
    if (clearOrder && !modalMode) {
      setSelectedOrder(null);
      setMobileOrderListCollapsed(false);
    }
    reply('Select an order or start capture');
  };

  const confirmClose = () => {
    if (!onClose) return;
    if (stagedRows.length > 0 || imageQueue.length > 0) {
      Alert.alert(
        'Discard Unsaved Uploads?',
        'You have staged or captured documents that have not been submitted yet.',
        [
          { text: 'Keep Editing', style: 'cancel' },
          { text: 'Discard', style: 'destructive', onPress: onClose },
        ]
      );
      return;
    }
    onClose();
  };

  // ── Order selection (web li click: only the order + list highlight change) ─
  const selectOrder = (order) => {
    showOverlay(`Opening ${order.AWB_NUMBER || order.REFERENCE}...`, 1500);
    requestAnimationFrame(() => {
      setSelectedOrder(order);
      setDeletedUploadIds(new Set());
      setMobileOrderListCollapsed(true);
      setSelectedTaskIndex(null);
      setExistingViewer(null);
      reply(`Ready. Uploading for: ${order.AWB_NUMBER || order.REFERENCE}`);
      setTimeout(() => {
        const targetRef = pickupAnchorRef.current;
        const contentRef = workContentRef.current;
        if (targetRef && contentRef && typeof targetRef.measureLayout === 'function') {
          targetRef.measureLayout(
            contentRef,
            (_x, y) => workPaneRef.current?.scrollTo?.({ y: Math.max(0, y - 10), animated: true }),
            () => workPaneRef.current?.scrollTo?.({ y: Math.max(0, pickupYRef.current - 10), animated: true }),
          );
        } else if (pickupYRef.current > 0) {
          workPaneRef.current?.scrollTo?.({ y: Math.max(0, pickupYRef.current - 10), animated: true });
        }
      }, 150);
    });
  };

  // ── Pickup-row inputs (web input elements per row) ────────────────────────
  const taskKey = (task, index = 0) => [task?.type || '', task?.ref || '', task?.customerUid || task?.docNumber || task?.awb || '', index].join('|');
  const getTaskFields = (task, index = 0) => rowFields[taskKey(task, index)] || {};
  const setTaskField = (task, index, key, value) => setRowFields((current) => ({
    ...current,
    [taskKey(task, index)]: { ...(current[taskKey(task, index)] || {}), [key]: value },
  }));
  const setField = (key, value) => {
    if (selectedTaskIndex == null || !tasks[selectedTaskIndex]) return;
    setTaskField(tasks[selectedTaskIndex], selectedTaskIndex, key, value);
  };

  // ── Image pipeline (web getRotatedImage + compressImage) ──────────────────
  const processNativeImage = async (dataUrl, degrees = 0, centerCrop = false, targetKB = 100, maxDimension = 1024, customCrop = null) => {
    const sourceUri = await dataUrlToCacheUri(dataUrl);
    const size = await new Promise((resolve, reject) => Image.getSize(sourceUri, (width, height) => resolve({ width, height }), reject));
    let crop = customCrop || null;
    let workingWidth = size.width;
    let workingHeight = size.height;
    if (customCrop) {
      const originX = Math.max(0, Math.min(size.width - 2, Math.floor(customCrop.originX || 0)));
      const originY = Math.max(0, Math.min(size.height - 2, Math.floor(customCrop.originY || 0)));
      const cropW = Math.max(2, Math.min(size.width - originX, Math.floor(customCrop.width || size.width)));
      const cropH = Math.max(2, Math.min(size.height - originY, Math.floor(customCrop.height || size.height)));
      crop = { originX, originY, width: cropW, height: cropH };
      workingWidth = cropW;
      workingHeight = cropH;
    } else if (centerCrop) {
      const side = Math.min(size.width, size.height);
      crop = { originX: Math.floor((size.width - side) / 2), originY: Math.floor((size.height - side) / 2), width: side, height: side };
      workingWidth = side;
      workingHeight = side;
    }
    const actions = [];
    if (crop) actions.push({ crop });
    if (workingWidth > maxDimension || workingHeight > maxDimension) {
      const scale = maxDimension / Math.max(workingWidth, workingHeight);
      actions.push({ resize: { width: Math.round(workingWidth * scale), height: Math.round(workingHeight * scale) } });
    }
    if (degrees) actions.push({ rotate: degrees });
    let result = await manipulateAsync(sourceUri, actions, { compress: 0.82, format: SaveFormat.JPEG, base64: true });
    let sizeBytes = (result.base64 || '').length * 0.75;
    const targetBytes = targetKB * 1024;
    if (sizeBytes > targetBytes && result.uri) {
      // Compress the already-cropped/resized result.uri in 1-2 fast steps instead of re-cropping from sourceUri.
      const estQuality = Math.max(0.15, Math.min(0.65, (targetBytes / sizeBytes) * 0.78));
      result = await manipulateAsync(result.uri, [], { compress: estQuality, format: SaveFormat.JPEG, base64: true });
      sizeBytes = (result.base64 || '').length * 0.75;
      if (sizeBytes > targetBytes && estQuality > 0.15 && result.uri) {
        result = await manipulateAsync(result.uri, [], { compress: 0.15, format: SaveFormat.JPEG, base64: true });
      }
    }
    if (result.base64) return `data:image/jpeg;base64,${result.base64}`;
    if (result.uri) {
      const base64 = await readUriBase64(result.uri);
      if (base64) return `data:image/jpeg;base64,${base64}`;
      return result.uri;
    }
    return dataUrl;
  };

  const prepareImageForUpload = async (dataUrl) => {
    try {
      if (Platform.OS !== 'web') {
        const targetKB = modalMode ? 100 : 200;
        const maxDim = modalMode ? 1024 : 2048;
        const hasFilter = !!(enhancements.greyscale || enhancements.bw || Number(enhancements.brightness) || Number(enhancements.contrast));
        if (!rotation && !hasFilter && String(dataUrl).startsWith('data:image/jpeg;base64,')) {
          const approxBytes = (String(dataUrl).split(',')[1] || '').length * 0.75;
          if (approxBytes > 0 && approxBytes <= targetKB * 1024) return dataUrl;
        }
        let captureRefFunc = null;
        try { captureRefFunc = require('react-native-view-shot').captureRef; } catch (_) {}
        if (hasFilter && nativeProcessingRef.current && !isPdfItem && captureRefFunc) {
          // Keep the offscreen FilterImage stage at exact aspect ratio (max 1024)
          // and NEVER pass a larger width/height to captureRef than the actual
          // laid-out view (otherwise Android allocates a larger white bitmap and
          // draws the smaller view into the top-left corner).
          const stageMax = Math.min(maxDim, 1024);
          let exactSize = nativeProcessingSizeRef.current;
          try {
            const uri = await dataUrlToCacheUri(dataUrl);
            const size = await new Promise((resolve, reject) => Image.getSize(uri, (width, height) => resolve({ width, height }), reject));
            const scale = Math.min(stageMax / size.width, stageMax / size.height, 1);
            exactSize = { width: Math.max(1, Math.round(size.width * scale)), height: Math.max(1, Math.round(size.height * scale)) };
          } catch (_) {}
          if (
            exactSize.width !== nativeProcessingSizeRef.current.width ||
            exactSize.height !== nativeProcessingSizeRef.current.height
          ) {
            nativeProcessingSizeRef.current = exactSize;
            setNativeProcessingSize(exactSize);
          }
          // Wait until Android/iOS actually lays out nativeProcessingRef at exactSize.
          let layoutMatched = false;
          for (let attempt = 0; attempt < 10; attempt += 1) {
            const laid = nativeProcessingLayoutRef.current;
            if (Math.abs(laid.width - exactSize.width) <= 2 && Math.abs(laid.height - exactSize.height) <= 2) {
              layoutMatched = true;
              break;
            }
            await new Promise((resolve) => requestAnimationFrame(() => setTimeout(resolve, 25)));
          }
          if (layoutMatched) {
            await new Promise((resolve) => setTimeout(resolve, 30));
            const filteredBase64 = await captureRefFunc(nativeProcessingRef.current, {
              format: 'jpg', quality: 0.85, result: 'base64',
            });
            if (filteredBase64) {
              const approxBytes = filteredBase64.length * 0.75;
              if (!rotation && approxBytes <= targetKB * 1024 * 1.15) {
                return `data:image/jpeg;base64,${filteredBase64}`;
              }
              return await processNativeImage(`data:image/jpeg;base64,${filteredBase64}`, rotation, false, targetKB, maxDim);
            }
          }
        }
        return await processNativeImage(dataUrl, rotation, false, targetKB, maxDim);
      }
      if (!String(dataUrl).startsWith('data:image/')) return dataUrl;
      const rotated = rotation ? await getRotatedImage(dataUrl, rotation) : dataUrl;
      return await compressImage(rotated, modalMode ? 100 : 200, modalMode ? 1024 : 2048);
    } catch (_) {
      return dataUrl;
    }
  };

  // ── Pick (web dynamic-input "Pick" button) ───────────────────────────────
  const pickTask = async (task, taskIndex = tasks.indexOf(task)) => {
    if (task.type === 'empty' || task.type === 'complete' || processingImage) return;
    if (!currentImage) { reply('No image in preview. Capture or upload an image first.', true); return; }
    const sessionGeneration = sessionGenerationRef.current;
    setProcessingImage(true);
    try {
      const fields = { ...getTaskFields(task, taskIndex), branch: selectedOrder?.BRANCH || '', code: selectedOrder?.CODE || '' };
      const preparedImage = await prepareImageForUpload(currentImage);
      if (sessionGeneration !== sessionGenerationRef.current) return;
      const row = { ...makeUploadRow(task, fields, preparedImage), rowId: `${Date.now()}-${Math.random().toString(36).slice(2)}` };
      const validation = validateUploadRow(row);
      if (validation) { reply(validation, true); return; }
      setStagedRows((current) => mergeStagedRow(current, row));
      setRowFields({});
      setSelectedTaskIndex(null);
      reply(`Added ${task.type} for ${task.ref} to table.`);
      if (!locked) {
        if (imageQueue.length > 0) {
          const nextQueue = imageQueue.filter((_, i) => i !== imageIndex);
          const remaining = nextQueue.length;
          const nextIndex = imageIndex < remaining ? imageIndex : 0;
          setImageQueue(nextQueue);
          if (remaining > 0) {
            selectImageAt(nextIndex, nextQueue);
          } else {
            setImageIndex(0);
            setRotation(0);
            reply(`Added ${task.type} for ${task.ref}. Review the table and submit.`);
          }
        } else {
          reply(`Added ${task.type} for ${task.ref}. Review the table and submit.`);
        }
      }
    } finally { setProcessingImage(false); }
  };

  // ── Type strip (web multi-select toggle) ──────────────────────────────────
  const toggleType = (type) => {
    const next = selectedTypes.includes(type)
      ? selectedTypes.filter((item) => item !== type)
      : [...selectedTypes, type];
    setSelectedTypes(next);
    const orderLabel = selectedOrder ? (selectedOrder.AWB_NUMBER || selectedOrder.REFERENCE) : '';
    if (next.length) {
      reply(selectedOrder ? `Showing ${next.join(', ')} tasks for: ${orderLabel}` : `Filter: ${next.join(', ')}. Select an order from the list.`);
    } else {
      reply(selectedOrder ? `Showing all tasks for: ${orderLabel}` : 'Filter cleared. Select an order from the list.');
    }
  };

  // ── Cancel (web cancel-btn context logic) ─────────────────────────────────
  const cancelCurrentImage = () => {
    if (processingImage) return;
    if (Platform.OS === 'web' && webCameraActive) {
      if (webCaptured && imageQueue.length > 0) doneWebCamera(); else resetUploader();
      return;
    }
    if (Platform.OS !== 'web' && nativeCameraActive) {
      if (nativeCameraCaptured && imageQueue.length > 0) doneNativeCamera(); else resetUploader();
      return;
    }
    if (locked || imageQueue.length === 0) { resetUploader(); return; }
    const nextQueue = imageQueue.filter((_, i) => i !== imageIndex);
    const remaining = nextQueue.length;
    const nextIndex = imageIndex < remaining ? imageIndex : 0;
    setImageQueue(nextQueue);
    if (remaining > 0) selectImageAt(nextIndex, nextQueue); else resetUploader();
  };

  // ── Staged rows (web #table-actions) ──────────────────────────────────────
  const stagedRowKey = (row, index = 0) => row?.rowId || [row?.uploadType, row?.refNumber, row?.awbNumber, row?.customerUid, row?.docNumber, index].join('|');

  const deleteLastStagedRow = () => {
    if (!stagedRows.length) return;
    const index = stagedRows.length - 1;
    const key = stagedRowKey(stagedRows[index], index);
    setStagedRows((rows) => rows.slice(0, -1));
    setSubmitStates((states) => { const next = { ...states }; delete next[key]; return next; });
    resetUploader();
  };

  const clearStagedRows = () => {
    setStagedRows([]);
    setSubmitStates({});
    resetUploader(true);
  };

  const deleteExistingUpload = (upload) => {
    if (!upload?.UPLOAD_UID || deletingUpload) return;
    Alert.alert('Delete upload', 'Permanently remove this upload file?', [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Delete', style: 'destructive', onPress: async () => {
        setDeletingUpload(true);
        try {
          const writeToken = await otpGate.open('upload_delete', upload.UPLOAD_UID, 'Delete upload');
          if (!writeToken) { setDeletingUpload(false); return; }
          const response = await fetch(`${apiBase}/api/upload/${encodeURIComponent(upload.UPLOAD_UID)}`, {
            method: 'DELETE', headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
            body: JSON.stringify({ write_token: writeToken }),
          });
          const json = await response.json().catch(() => ({}));
          if (!response.ok || json.status === 'error') throw new Error(json.message || json.detail || `Delete failed (${response.status})`);
          setDeletedUploadIds((current) => { const next = new Set(current); next.add(String(upload.UPLOAD_UID)); return next; });
          reply('Upload deleted successfully.');
          onRefresh?.();
        } catch (error) { reply(`Delete failed: ${error.message}`, true); }
        finally { setDeletingUpload(false); }
      } },
    ]);
  };

  // ── Submit (web submit-btn) ───────────────────────────────────────────────
  const getJsPdfConstructor = () => Platform.OS === 'web' && typeof globalThis !== 'undefined' ? globalThis.jspdf?.jsPDF : null;

  const nativeImagesAsDataUrls = async (images) => Promise.all(images.map(async (image) => {
    if (String(image).startsWith('data:')) return image;
    const base64 = await readUriBase64(image);
    return `data:image/jpeg;base64,${base64}`;
  }));

  const parseJpegHeader = (buf) => {
    if (!buf || buf.length < 4 || buf[0] !== 0xff || buf[1] !== 0xd8) return null;
    let pos = 2;
    while (pos + 4 < buf.length) {
      if (buf[pos] !== 0xff) { pos += 1; continue; }
      while (pos < buf.length && buf[pos] === 0xff) pos += 1;
      if (pos >= buf.length) break;
      const marker = buf[pos];
      pos += 1;
      if (marker === 0xd8 || marker === 0xd9 || (marker >= 0xd0 && marker <= 0xd7) || marker === 0x01) continue;
      if (pos + 2 > buf.length) break;
      const segLen = (buf[pos] << 8) | buf[pos + 1];
      if (segLen < 2 || pos + segLen > buf.length) break;
      if ((marker >= 0xc0 && marker <= 0xc3) || (marker >= 0xc5 && marker <= 0xc7) || (marker >= 0xc9 && marker <= 0xcb) || (marker >= 0xcd && marker <= 0xcf)) {
        if (pos + 7 < buf.length) {
          const height = (buf[pos + 3] << 8) | buf[pos + 4];
          const width = (buf[pos + 5] << 8) | buf[pos + 6];
          const components = buf[pos + 7];
          return { width, height, components };
        }
      }
      pos += segLen;
    }
    return null;
  };

  const buildNativeJpegPdfBase64 = async (dataUrls) => {
    const pages = [];
    for (const rawUrl of dataUrls) {
      let url = String(rawUrl || '');
      if (!url.startsWith('data:image/jpeg')) {
        const local = await dataUrlToCacheUri(url);
        const conv = await manipulateAsync(local, [], { compress: 0.92, format: SaveFormat.JPEG, base64: true });
        if (!conv?.base64) return '';
        url = `data:image/jpeg;base64,${conv.base64}`;
      }
      const b64 = url.split(',')[1] || '';
      const jpegBuf = Buffer.from(b64, 'base64');
      const info = parseJpegHeader(jpegBuf);
      if (!info || !info.width || !info.height) return '';
      pages.push({ jpegBuf, ...info });
    }
    if (!pages.length) return '';

    const pageW = 595.28;
    const pageH = 841.89;
    const margin = 8; // ~2.8mm crisp edge margin
    const maxW = pageW - margin * 2;
    const maxH = pageH - margin * 2;

    const chunks = [Buffer.from('%PDF-1.4\n%\xFF\xFF\xFF\xFF\n', 'binary')];
    const offsets = [0]; // 1-indexed object offsets
    let cursor = chunks[0].length;
    const pushObj = (id, parts) => {
      offsets[id] = cursor;
      const head = Buffer.from(`${id} 0 obj\n`, 'utf8');
      const tail = Buffer.from('\nendobj\n', 'utf8');
      chunks.push(head, ...parts, tail);
      cursor += head.length + tail.length + parts.reduce((s, p) => s + p.length, 0);
    };

    const pageIds = [];
    const totalPages = pages.length;
    // Reserve IDs: 1 = Catalog, 2 = Pages, then 3*i + 3 (Page), +4 (Content), +5 (Image)
    const kidRefs = [];
    for (let i = 0; i < totalPages; i++) kidRefs.push(`${3 + i * 3} 0 R`);

    pushObj(1, [Buffer.from('<< /Type /Catalog /Pages 2 0 R >>', 'utf8')]);
    pushObj(2, [Buffer.from(`<< /Type /Pages /Kids [${kidRefs.join(' ')}] /Count ${totalPages} >>`, 'utf8')]);

    for (let i = 0; i < totalPages; i++) {
      const { jpegBuf, width, height, components } = pages[i];
      const pageId = 3 + i * 3;
      const contentId = pageId + 1;
      const imgId = pageId + 2;
      pageIds.push(pageId);

      const scale = Math.min(maxW / width, maxH / height);
      const drawW = width * scale;
      const drawH = height * scale;
      const drawX = (pageW - drawW) / 2;
      const drawY = (pageH - drawH) / 2;
      const cs = components === 1 ? '/DeviceGray' : components === 4 ? '/DeviceCMYK' : '/DeviceRGB';

      const contentStr = `q\n${drawW.toFixed(2)} 0 0 ${drawH.toFixed(2)} ${drawX.toFixed(2)} ${drawY.toFixed(2)} cm\n/Im0 Do\nQ\n`;
      pushObj(pageId, [Buffer.from(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${pageW} ${pageH}] /Resources << /XObject << /Im0 ${imgId} 0 R >> >> /Contents ${contentId} 0 R >>`, 'utf8')]);
      pushObj(contentId, [Buffer.from(`<< /Length ${contentStr.length} >>\nstream\n${contentStr}endstream`, 'utf8')]);
      pushObj(imgId, [
        Buffer.from(`<< /Type /XObject /Subtype /Image /Width ${width} /Height ${height} /ColorSpace ${cs} /BitsPerComponent 8 /Filter /DCTDecode /Length ${jpegBuf.length} >>\nstream\n`, 'utf8'),
        jpegBuf,
        Buffer.from('\nendstream', 'utf8'),
      ]);
    }

    const xrefOffset = cursor;
    const totalObjs = 2 + totalPages * 3;
    let xref = `xref\n0 ${totalObjs + 1}\n0000000000 65535 f \n`;
    for (let id = 1; id <= totalObjs; id++) {
      xref += `${String(offsets[id]).padStart(10, '0')} 00000 n \n`;
    }
    xref += `trailer\n<< /Size ${totalObjs + 1} /Root 1 0 R >>\nstartxref\n${xrefOffset}\n%%EOF`;
    chunks.push(Buffer.from(xref, 'utf8'));
    return Buffer.concat(chunks).toString('base64');
  };

  const submitRows = async () => {
    if (busy) return;
    if (processingImage) { reply('Please wait for image processing to finish.', true); return; }
    if (!stagedRows.length) { reply('No data in the table to submit.', true); return; }
    if (!token) { reply('Authentication error: Please re-login.', true); return; }
    setBusy(true);
    const submitGeneration = sessionGenerationRef.current;
    let completed = 0;
    let aborted = false;
    const failures = [];
    const nextStates = { ...submitStates };
    const notifyPayload = {
      consignor: !!notify.consignor,
      consignee: !!notify.consignee,
      client: !!notify.client,
      groups: !!notify.groups,
    };
    try {
      if (Platform.OS === 'web') await ensureWebLibraries();
      const Pdf = getJsPdfConstructor();
      const pendingEntries = stagedRows
        .map((row, index) => ({ row, index, key: stagedRowKey(row, index) }))
        .filter(({ key }) => nextStates[key] !== 'success');
      pendingEntries.forEach(({ key }) => { nextStates[key] = 'pending'; });
      setSubmitStates({ ...nextStates });
      reply(`Submitting ${pendingEntries.length} row(s)...`);

      await Promise.all(pendingEntries.map(async ({ row, index, key }) => {
        if (submitGeneration !== sessionGenerationRef.current) { aborted = true; return; }
        const images = row.images?.length ? row.images : [row.imageData];
        try {
          const firstImage = images[0] || '';
          let fileData = firstImage.startsWith('data:') ? (firstImage.split(',')[1] || '') : '';
          let contentType = firstImage.startsWith('data:application/pdf') ? 'application/pdf' : 'image/jpeg';
          const hasPdf = images.some((image) => String(image).startsWith('data:application/pdf'));
          if (images.length > 1 && hasPdf) throw new Error('PDF files cannot be bundled with other images. Submit the PDF separately.');
          if (images.length > 1 && Platform.OS === 'web' && !Pdf) {
            throw new Error('PDF bundling is unavailable in this web build. Please select one image or enable jsPDF.');
          }
          if (images.length > 1 && Platform.OS === 'web' && Pdf) {
            const dataUri = await createPdfFromImages(images);
            fileData = dataUri.split(',')[1]; contentType = 'application/pdf';
          } else if (images.length > 1 && Platform.OS !== 'web') {
            const printableImages = await nativeImagesAsDataUrls(images);
            let nativePdfB64 = '';
            try {
              nativePdfB64 = await buildNativeJpegPdfBase64(printableImages);
            } catch (_) {
              nativePdfB64 = '';
            }
            if (nativePdfB64) {
              fileData = nativePdfB64;
            } else {
              const html = `<html><head><style>@page{size:A4;margin:2mm}html,body{margin:0;padding:0} .page{page-break-after:always;width:206mm;height:293mm;display:flex;align-items:center;justify-content:center;overflow:hidden}.page:last-child{page-break-after:auto}img{width:100%;height:100%;object-fit:contain}</style></head><body>${printableImages.map((image) => `<div class="page"><img src="${image}" /></div>`).join('')}</body></html>`;
              const pdf = await Print.printToFileAsync({ html, width: 1240, height: 1754, base64: true, margins: { left: 6, right: 6, top: 6, bottom: 6 } });
              fileData = pdf.base64 || (await readUriBase64(pdf.uri));
            }
            contentType = 'application/pdf';
          } else if (!fileData && firstImage && Platform.OS !== 'web') {
            fileData = await readUriBase64(firstImage);
          }
          if (!fileData) throw new Error('The selected file could not be converted to base64.');
          if (submitGeneration !== sessionGenerationRef.current) { aborted = true; return; }
          const payload = {
            ...buildUploadPayload(row, fileData, contentType),
            notify: notifyPayload,
          };
          await submitUpload(payload, { apiBase, token });
          nextStates[key] = 'success';
          completed += 1;
        } catch (error) {
          nextStates[key] = 'error';
          failures.push(`${index + 1}: ${error.message}`);
        }
        setSubmitStates({ ...nextStates });
      }));
      if (aborted) { reply('Submission stopped because the selected order changed.', true); return; }
      if (failures.length) {
        reply(`Failed rows: ${failures.join('; ')}. Fix and retry.`, true);
      } else {
        reply(`All ${stagedRows.length} row(s) submitted successfully.`);
        setTimeout(() => {
          if (submitGeneration !== sessionGenerationRef.current) return;
          // Web: clearAllBtn.click() → empty the table + resetUploader().
          setStagedRows([]); setSubmitStates({});
          resetUploader();
          reply('Table cleared.');
          if (modalMode && onClose) onClose();
        }, 250);
        onRefresh?.();
      }
    } finally { setBusy(false); }
  };

  const renderOrderRow = (order, idx) => {
    const party = getOrderParties(order, normalized.contacts);
    return (
      <ListItem
        key={String(order?.REFERENCE || idx)}
        compact
        title={`${order.AWB_NUMBER || order.REFERENCE} · ${order.DEST_CITY || 'N/A'} · ${displayDate(order.ORDER_DATE)}`}
        subtitle={`${party.consignorName} → ${party.consigneeName}`}
        onPress={() => selectOrder(order)}
        style={selectedOrder?.REFERENCE === order.REFERENCE ? styles.orderSelected : undefined}
      />
    );
  };

  const clearSelectedOrder = () => {
    setSelectedOrder(null);
    setSelectedTaskIndex(null);
    setDeletedUploadIds(new Set());
    setExistingViewer(null);
    setSearch('');
    reply('Order selection cleared.');
  };

  // ── Render: right panel (web .right-panel) ────────────────────────────────
  const renderOrderPane = (mobile = false) => (
    <View style={[styles.orderPane, mobile && styles.orderPaneMobile, mobile && mobileOrderListCollapsed && styles.orderPaneCollapsed]}>
      {mobile ? (
        <View style={styles.mobileOrderHeader}>
          <TouchableOpacity
            accessibilityRole="button"
            accessibilityLabel={mobileOrderListCollapsed ? 'Expand order list' : 'Collapse order list'}
            style={{ flex: 1, minWidth: 0, flexDirection: 'row', alignItems: 'center' }}
            onPress={() => setMobileOrderListCollapsed((value) => !value)}
          >
            <View style={{ flex: 1, minWidth: 0 }}>
              <Text style={styles.mobileOrderTitle}>
                {selectedOrder ? `Selected: ${selectedOrder.AWB_NUMBER || selectedOrder.REFERENCE}` : `Select Shipment (${visibleOrders.length})`}
              </Text>
              <Text style={styles.mobileOrderSummary} numberOfLines={1}>
                {selectedOrder
                  ? `${getOrderParties(selectedOrder, normalized.contacts).consignorName} → ${getOrderParties(selectedOrder, normalized.contacts).consigneeName}`
                  : 'Tap to expand and pick an order'}
              </Text>
            </View>
            <GradientGlyph name={mobileOrderListCollapsed ? 'chevron-down' : 'chevron-up'} size={20} colors={UPLOAD_GRAD} />
          </TouchableOpacity>
          {(selectedOrder || search) ? (
            <Button variant="danger" size="sm" iconOnly icon="close" accessibilityLabel="Reset selected order" onPress={clearSelectedOrder} style={{ marginLeft: 8 }} />
          ) : null}
        </View>
      ) : (selectedOrder || search) ? (
        <View style={{ flexDirection: 'row', justifyContent: 'flex-end', marginBottom: 6 }}>
          <Button variant="danger" size="sm" iconOnly icon="close" accessibilityLabel="Reset selected order" onPress={clearSelectedOrder} />
        </View>
      ) : null}
      {(!mobile || !mobileOrderListCollapsed) ? (
        <>
          <View ref={orderSearchWrapRef} collapsable={false}>
          <SearchBar
            placeholder="Filter orders..."
            value={search}
            onChangeText={setSearch}
            onFocus={() => focusAndScrollField(orderSearchWrapRef.current)}
            style={{ marginBottom: 8 }}
          />
        </View>
          <Text style={styles.listSummary}>{visibleOrders.length} orders · last {displayDays} days</Text>
          {mobile ? (
            <ScrollView nestedScrollEnabled keyboardShouldPersistTaps="handled" style={[styles.orderListMobile, { height: Math.max(240, Math.round(windowHeight * 0.42)) }]} contentContainerStyle={{ paddingBottom: 8 }}>
              {visibleOrders.length ? visibleOrders.map(renderOrderRow) : <Text style={styles.emptyText}>No matching orders found.</Text>}
              {visibleOrders.length > 0 && visibleOrders.length < totalOrders ? (
                <Button variant="secondary" size="sm" label={`Load More (${visibleOrders.length} / ${totalOrders})`} onPress={() => setDisplayDays((value) => value + 90)} style={{ marginTop: 6 }} />
              ) : null}
            </ScrollView>
          ) : (
            <FlatList
              data={visibleOrders}
              keyExtractor={(order, idx) => String(order?.REFERENCE || idx)}
              style={styles.orderList}
              initialNumToRender={12}
              maxToRenderPerBatch={10}
              windowSize={5}
              renderItem={({ item: order, index }) => renderOrderRow(order, index)}
              ListEmptyComponent={<Text style={styles.emptyText}>No matching orders found.</Text>}
              ListFooterComponent={
                visibleOrders.length > 0 && visibleOrders.length < totalOrders ? (
                  <Button variant="secondary" size="sm" label={`Load More (${visibleOrders.length} / ${totalOrders})`} onPress={() => setDisplayDays((value) => value + 90)} style={{ marginTop: 6 }} />
                ) : null
              }
            />
          )}
        </>
      ) : null}
    </View>
  );

  // ── Render: pickup table (web #dynamic-input-area) ────────────────────────
  const tableHeaderCell = (label, width) => (
    <Text key={label} style={[styles.tblTh, { width }]}>{label}</Text>
  );

  const taskInput = (task, index, fields, _compact = false) => {
    const inputKey = task.type === 'Product' ? 'remark' : task.type === 'MultiBox' ? 'childAwb' : 'status';
    const placeholder = task.type === 'POD' ? 'Delivered (default)' : task.type === 'Reciept' ? 'Booked (default)' : task.type === 'Product' ? 'PAPERS UPLOADED (default)' : `Enter Child AWB (default: ${task.awb || ''})`;
    if (task.type === 'KYC') {
      return (
        <View style={styles.kycCell}>
          <SearchBar
            value={fields.kycNumber || ''}
            onChangeText={(value) => setTaskField(task, index, 'kycNumber', value)}
            onFocus={() => focusAndScrollField(taskInputWrapRefs.current[index], () => setSelectedTaskIndex(index))}
            placeholder="KYC Number"
            style={{ width: '100%' }}
          />
          <Dropdown
            value={fields.kycType || KYC_OPTIONS[0]}
            options={KYC_OPTION_GROUPS.flatMap(group => group.options.map(option => ({ value: option, label: option, sublabel: group.label })))}
            onChange={(value) => setTaskField(task, index, 'kycType', value)}
            searchable
            placeholder="Select KYC Type"
            style={styles.kycDropdown}
          />
        </View>
      );
    }
    return (
      <SearchBar
        value={fields[inputKey] || ''}
        onChangeText={(value) => setTaskField(task, index, inputKey, value)}
        onFocus={() => focusAndScrollField(taskInputWrapRefs.current[index], () => setSelectedTaskIndex(index))}
        placeholder={placeholder}
        style={{ width: '100%' }}
      />
    );
  };

  const taskDetails = (task) => {
    if (task.type === 'KYC') return task.customerName || '';
    if (task.type === 'Product') return `Doc: ${task.docNumber || 'N/A'} (${task.docType || 'N/A'})`;
    if (task.type === 'MultiBox') return 'Child AWB';
    return 'Status';
  };

  // Web pickup rows: POD / Reciept / MultiBox print "ref / awb"; KYC and
  // Product print the reference only.
  const taskReference = (task) => (task.type === 'POD' || task.type === 'Reciept' || task.type === 'MultiBox')
    ? `${task.ref} / ${task.awb || ''}`
    : task.ref;

  const renderPickupTable = () => {
    if (!tasks.length) return null;
    const widths = [168, 128, 208, 78];
    return (
      <View style={[styles.tblWrap, styles.pickupTblWrap]}>
        <ScrollView horizontal showsHorizontalScrollIndicator>
          <View>
            <View style={styles.tblHeaderRow}>{(['TYPE / DETAILS', 'REFERENCE', 'INPUT', 'ACTION']).map((h, i) => tableHeaderCell(h, widths[i]))}</View>
            {tasks.map((task, index) => {
              if (task.type === 'empty' || task.type === 'complete') {
                return <Text key={`${task.type}-${index}`} style={[styles.tblMessage, task.type === 'complete' && styles.tblMessageOk]}>{task.message}</Text>;
              }
              const fields = getTaskFields(task, index);
              return (
                <TouchableOpacity key={`${task.type}-${index}`} style={[styles.tblRow, selectedTaskIndex === index && styles.tblRowSelected]} activeOpacity={0.75} onPress={() => setSelectedTaskIndex(index)}>
                  <Text style={[styles.tblCell, { width: 168 }]}>{`${task.type} / ${taskDetails(task)}`}</Text>
                  <Text style={[styles.tblCell, { width: 128 }]}>{taskReference(task)}</Text>
                  <View style={[styles.tblCell, { width: 208 }]}>{taskInput(task, index, fields)}</View>
                  <TouchableOpacity style={[styles.pickCellBtn, processingImage && styles.disabled]} disabled={processingImage} onPress={() => pickTask(task, index)}>
                    <Text style={styles.pickCellText}>{processingImage ? 'Picking...' : 'Pick'}</Text>
                  </TouchableOpacity>
                </TouchableOpacity>
              );
            })}
          </View>
        </ScrollView>
      </View>
    );
  };

  const renderPickupCards = () => {
    if (!tasks.length) return null;
    return (
      <Tray title="Upload Tasks" compact style={{ marginTop: 12 }}>
        {tasks.map((task, index) => {
          if (task.type === 'empty' || task.type === 'complete') {
            return <Text key={`${task.type}-${index}`} style={[styles.cardMessage, task.type === 'complete' && styles.cardMessageOk]}>{task.message}</Text>;
          }
          const fields = getTaskFields(task, index);
          return (
            <TouchableOpacity key={`${task.type}-${index}`} style={[styles.card, styles.pickupCard, selectedTaskIndex === index && styles.cardSelected]} activeOpacity={0.8} onPress={() => setSelectedTaskIndex(index)}>
              {cardRow('TYPE / DETAILS', `${task.type} / ${taskDetails(task)}`, true)}
              {cardRow('REFERENCE', taskReference(task), true)}
              <View style={styles.pickInputRow}>
                <View
                  ref={(el) => { taskInputWrapRefs.current[index] = el; }}
                  collapsable={false}
                  style={{ flex: 2, minWidth: 0 }}
                >
                  {taskInput(task, index, fields, true)}
                </View>
                <Button
                  variant="primary"
                  size="md"
                  label={processingImage ? 'Picking...' : 'Pick'}
                  loading={processingImage}
                  disabled={processingImage}
                  onPress={() => pickTask(task, index)}
                  style={{ flex: 1 }}
                />
              </View>
            </TouchableOpacity>
          );
        })}
      </Tray>
    );
  };

  const renderStagedActionButtons = () => (
    <>
      <Button variant="otp" size="sm" label="Delete Last" onPress={deleteLastStagedRow} />
      <Button variant="danger" size="sm" label="Clear All" onPress={clearStagedRows} />
      <Button variant="mint" size="sm" icon="check" label={busy ? 'Submitting...' : 'Submit'} loading={busy} disabled={busy} onPress={submitRows} />
    </>
  );

  // ── Render: staged table (web #data-table-body) ───────────────────────────
  const renderDataTable = () => {
    if (!stagedRows.length) return null;
    const widths = [150, 190, 210, 190, 92];
    return (
      <>
        <View style={styles.tblWrap}>
          <ScrollView horizontal showsHorizontalScrollIndicator>
            <View>
              <View style={styles.tblHeaderRow}>{(['STATUS', 'REFERENCE / AWB', 'CUSTOMER / KYC INFO', 'DOCUMENT INFO', 'ACTION']).map((h, i) => tableHeaderCell(h, widths[i]))}</View>
              {stagedRows.map((row, index) => {
                const detail = describeStagedRow(row);
                const state = submitStates[stagedRowKey(row, index)];
                const grouped = !!bundleKey(row);
                const statusText = grouped
                  ? `${detail.type} (${detail.imageCount} image${detail.imageCount > 1 ? 's' : ''})`
                  : `${detail.type}${detail.status ? ` - ${detail.status}` : ''}`;
                const images = row.images?.length ? row.images : [row.imageData];
                // Web bundling keeps the latest image in the row preview.
                const previewImage = images[images.length - 1] || images[0];
                const refLines = detail.refAwb.split('·');
                const kycLines = detail.customerKyc ? detail.customerKyc.split('·') : ['N/A'];
                const docLines = detail.docInfo ? detail.docInfo.split('·') : ['N/A'];
                return (
                  <View key={stagedRowKey(row, index)} style={[styles.tblRow, state === 'success' && styles.tblRowSuccess, state === 'error' && styles.tblRowError]}>
                    <Text style={[styles.tblCell, { width: 150 }]}>{statusText}</Text>
                    <View style={[styles.tblCell, { width: 190 }]}>{refLines.map((line, i) => <Text key={i} style={styles.tblCellLine}>{line}</Text>)}</View>
                    <View style={[styles.tblCell, { width: 210 }]}>{kycLines.map((line, i) => <Text key={i} style={styles.tblCellLine}>{line}</Text>)}</View>
                    <View style={[styles.tblCell, { width: 190 }]}>{docLines.map((line, i) => <Text key={i} style={styles.tblCellLine}>{line}</Text>)}</View>
                    <TouchableOpacity style={styles.previewCellBtn} onPress={() => setExistingViewer({ uri: previewImage, title: `${detail.type} — staged`, isPdf: String(previewImage).startsWith('data:application/pdf') })}><Text style={styles.previewCellText}>Preview</Text></TouchableOpacity>
                  </View>
                );
              })}
            </View>
          </ScrollView>
        </View>
        <View style={styles.tblActions}>
          {renderStagedActionButtons()}
        </View>
      </>
    );
  };

  const cardRow = (label, value, compact = false) => (
    <View style={[styles.cardRow, compact && styles.pickupCardRow]}>
      <Text style={[styles.cardLabel, compact && styles.pickupCardLabel]}>{label}</Text>
      <Text style={[styles.cardValue, compact && styles.pickupCardValue]} numberOfLines={1}>{value}</Text>
    </View>
  );

  const renderDataCards = () => {
    if (!stagedRows.length) return null;
    return (
      <Tray title="Staged Uploads" compact style={{ marginTop: 12 }}>
        {stagedRows.map((row, index) => {
          const detail = describeStagedRow(row);
          const state = submitStates[stagedRowKey(row, index)];
          const grouped = !!bundleKey(row);
          const statusText = grouped
            ? `${detail.type} (${detail.imageCount} image${detail.imageCount > 1 ? 's' : ''})`
            : `${detail.type}${detail.status ? ` - ${detail.status}` : ''}`;
          const images = row.images?.length ? row.images : [row.imageData];
          const previewImage = images[images.length - 1] || images[0];
          return (
            <View key={stagedRowKey(row, index)} style={[styles.card, state === 'success' && styles.cardSuccess, state === 'error' && styles.cardError]}>
              {cardRow('STATUS', statusText)}
              {cardRow('REFERENCE / AWB', detail.refAwb.replace(/·/g, '/'))}
              {detail.customerKyc ? cardRow('CUSTOMER / KYC INFO', detail.customerKyc.replace(/·/g, '/')) : null}
              {detail.docInfo ? cardRow('DOCUMENT INFO', detail.docInfo.replace(/·/g, '/')) : null}
              <View style={[styles.cardRow, styles.cardRowLast]}>
                <Text style={styles.cardLabel}>ACTION</Text>
                <Button variant="secondary" size="sm" icon="eye" label="Preview" onPress={() => setExistingViewer({ uri: previewImage, title: `${detail.type} — staged`, isPdf: String(previewImage).startsWith('data:application/pdf') })} />
              </View>
            </View>
          );
        })}
        <View style={[styles.tableActions, isCompactMobile && styles.tableActionsCenter]}>
          {renderStagedActionButtons()}
        </View>
      </Tray>
    );
  };

  // ── Render: existing uploads (web #existing-uploads-container) ────────────
  const existingRowData = (upload) => {
    const uri = resolveUploadUri(upload.FILE_URL || upload.url, apiBase, token);
    const refAwb = upload.UPLOAD_TYPE === 'MultiBox'
      ? `Ref: ${upload.REFERENCE || upload.AWB_NUMBER} / Child: ${upload.CHILD_AWB}`
      : `Ref: ${upload.REFERENCE || ''} / AWB: ${upload.AWB_NUMBER || ''}`;
    const customerKyc = upload.UPLOAD_TYPE === 'KYC'
      ? `Cust: ${parties?.consignorName || 'N/A'} / UID: ${upload.CUSTOMER_UID || ''} / KYC: ${upload.KYC_NUMBER} (${upload.KYC_TYPE})`
      : '';
    const docInfo = upload.UPLOAD_TYPE === 'Product'
      ? `Doc: ${upload.DOC_NUMBER || ''} / Type: ${upload.DOC_TYPE || ''} / Remark: ${upload.STATUS_REMARK || ''}`
      : '';
    let statusText = `${upload.UPLOAD_TYPE || 'N/A'} - ${upload.STATUS_REMARK || ''}`;
    if (upload.UPLOAD_TYPE === 'Reciept' && !upload.STATUS_REMARK) statusText = 'Reciept - Booked';
    if (upload.UPLOAD_TYPE === 'POD' && !upload.STATUS_REMARK) statusText = 'POD - Delivered';
    return { uri, refAwb, customerKyc, docInfo, statusText };
  };

  const renderExistingTable = () => {
    if (!existingUploads.length) return null;
    const widths = [150, 190, 210, 190, 110];
    const canDelete = (ROLE_LEVELS[role] || 0) >= ROLE_LEVELS.MANAGER;
    return (
      <View style={styles.existingSection}>
        <Text style={styles.existingHeading}>Existing Uploads for this Order</Text>
        <View style={styles.tblWrap}>
          <ScrollView horizontal showsHorizontalScrollIndicator>
            <View>
              <View style={styles.tblHeaderRow}>{(['STATUS', 'REFERENCE / AWB', 'CUSTOMER / KYC INFO', 'DOCUMENT INFO', 'ACTION']).map((h, i) => tableHeaderCell(h, widths[i]))}</View>
              {existingUploads.map((upload, index) => {
                const { uri, refAwb, customerKyc, docInfo, statusText } = existingRowData(upload);
                return (
                  <View key={upload.UPLOAD_UID || index} style={styles.tblRow}>
                    <Text style={[styles.tblCell, { width: 150 }]}>{statusText}</Text>
                    <Text style={[styles.tblCell, { width: 190 }]}>{refAwb}</Text>
                    <Text style={[styles.tblCell, { width: 210 }]}>{customerKyc || 'N/A'}</Text>
                    <Text style={[styles.tblCell, { width: 190 }]}>{docInfo || 'N/A'}</Text>
                    <View style={[styles.tblCell, { width: 110, flexDirection: 'row', gap: 4 }]}>
                      {uri ? <TouchableOpacity style={styles.previewCellBtn} onPress={() => setExistingViewer({ uri, title: `${upload.UPLOAD_TYPE || 'Upload'} — ${selectedOrder?.AWB_NUMBER || selectedOrder?.REFERENCE}`, isPdf: isPdfUpload(upload) })}><Text style={styles.previewCellText}>Preview</Text></TouchableOpacity> : null}
                      {canDelete ? <TouchableOpacity style={[styles.previewCellBtn, styles.previewCellBtnDanger]} onPress={() => deleteExistingUpload(upload)}><Text style={[styles.previewCellText, { color: '#b91c1c' }]}>Delete</Text></TouchableOpacity> : null}
                    </View>
                  </View>
                );
              })}
            </View>
          </ScrollView>
        </View>
      </View>
    );
  };

  const renderExistingCards = () => {
    if (!existingUploads.length) return null;
    const canDelete = (ROLE_LEVELS[role] || 0) >= ROLE_LEVELS.MANAGER;
    return (
      <Tray title="Existing Uploads" compact style={{ marginTop: 12 }}>
        {existingUploads.map((upload, index) => {
          const { uri, refAwb, customerKyc, docInfo, statusText } = existingRowData(upload);
          return (
            <View key={upload.UPLOAD_UID || index} style={styles.card}>
              {cardRow('STATUS', statusText)}
              {cardRow('REFERENCE / AWB', refAwb)}
              {customerKyc ? cardRow('CUSTOMER / KYC INFO', customerKyc) : null}
              {docInfo ? cardRow('DOCUMENT INFO', docInfo) : null}
              <View style={[styles.cardRow, styles.cardRowLast]}>
                <Text style={styles.cardLabel}>ACTION</Text>
                <View style={styles.cardActions}>
                  {uri ? <Button variant="secondary" size="sm" icon="eye" label="Preview" onPress={() => setExistingViewer({ uri, title: `${upload.UPLOAD_TYPE || 'Upload'} — ${selectedOrder?.AWB_NUMBER || selectedOrder?.REFERENCE}`, isPdf: isPdfUpload(upload) })} /> : null}
                  {canDelete ? <Button variant="danger" size="sm" icon="trash" label="Delete" onPress={() => deleteExistingUpload(upload)} /> : null}
                </View>
              </View>
            </View>
          );
        })}
      </Tray>
    );
  };

  // ── Render: croppers ──────────────────────────────────────────────────────
  const closeWebCropper = () => {
    if (webCropperRef.current) { webCropperRef.current.destroy(); webCropperRef.current = null; }
    setCropMode(false);
    setEnhanceVisible(false);
    if (imageQueue.length > 0) { setIsPreviewing(true); reply('Crop cancelled.'); }
    else resetUploader();
  };

  const renderWebCropper = () => (
    <View style={styles.inlineWebCropper}>
      <View style={styles.webCropCard}>
        <View ref={webCropperWrapRef} style={styles.webCropArea}>
          {React.createElement('img', { ref: webCropperImgRef, alt: 'Crop', style: { display: 'block', maxWidth: '100%' } })}
        </View>
        <View style={styles.webCropButtons}>
          <TouchableOpacity style={styles.actionButton} onPress={() => webCropperRef.current?.rotate(90)}><Text style={styles.actionText}>Rotate</Text></TouchableOpacity>
          <TouchableOpacity style={styles.actionButton} onPress={() => setEnhanceVisible((value) => !value)}><Text style={styles.actionText}>Enhance</Text></TouchableOpacity>
          <TouchableOpacity style={styles.actionButton} onPress={runOcrExtraction}><Text style={styles.actionText}>Extract Data (OCR)</Text></TouchableOpacity>
          <TouchableOpacity style={[styles.actionButton, { backgroundColor: '#15803d' }]} onPress={confirmWebCrop}><Text style={styles.actionText}>Crop</Text></TouchableOpacity>
          <TouchableOpacity style={styles.cancelButton} onPress={closeWebCropper}><Text style={styles.cancelText}>Cancel</Text></TouchableOpacity>
        </View>
        {enhanceVisible ? (
          <View style={styles.webEnhanceBox}>
            <View style={styles.webEnhanceRow}>
              <TouchableOpacity style={styles.actionButton} onPress={autoEnhance}><Text style={styles.actionText}>Auto</Text></TouchableOpacity>
              <TouchableOpacity style={[styles.actionButton, enhancements.greyscale && styles.locked]} onPress={toggleGreyscale}><Text style={styles.actionText}>Greyscale</Text></TouchableOpacity>
              <TouchableOpacity style={[styles.actionButton, enhancements.bw && styles.locked]} onPress={toggleBlackWhite}><Text style={styles.actionText}>B&amp;W Doc</Text></TouchableOpacity>
              <TouchableOpacity style={[styles.actionButton, enhancements.sharpen && styles.locked]} onPress={toggleSharpen}><Text style={styles.actionText}>Sharpen</Text></TouchableOpacity>
              <TouchableOpacity style={styles.actionButton} onPress={resetEnhancements}><Text style={styles.actionText}>Reset</Text></TouchableOpacity>
            </View>
            <View style={styles.webSliderRow}><Text style={styles.webSliderLabel}>Brightness</Text>{React.createElement('input', { type: 'range', min: -50, max: 50, value: String(enhancements.brightness), onChange: (e) => setEnhancementValue('brightness', Number(e.target.value)), style: { flexGrow: 1 } })}</View>
            <View style={styles.webSliderRow}><Text style={styles.webSliderLabel}>Contrast</Text>{React.createElement('input', { type: 'range', min: -50, max: 50, value: String(enhancements.contrast), onChange: (e) => setEnhancementValue('contrast', Number(e.target.value)), style: { flexGrow: 1 } })}</View>
          </View>
        ) : null}
      </View>
    </View>
  );

  const nativeCropHtml = useMemo(
    () => (nativeCropVisible && cropPreviewUri ? buildNativeCropperHtml(cropPreviewUri, buildFilterString(enhancements)) : ''),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [nativeCropVisible, cropPreviewUri],
  );

  const renderNativeCropModal = () => (
    <Modal visible={nativeCropVisible && Platform.OS !== 'web'} animationType="none" statusBarTranslucent hardwareAccelerated onRequestClose={cancelNativeCrop}>
      <View style={[styles.cropModalWrap, { paddingTop: Math.max(insets.top + 8, 32), paddingBottom: Math.max(insets.bottom + 14, 24) }]}>
        <View style={[styles.cropModalStage, { position: 'relative' }]}>
          {NativeWebView && nativeCropHtml ? (
            <NativeWebView
              ref={cropWebRef}
              source={{ html: nativeCropHtml }}
              originWhitelist={['*']}
              javaScriptEnabled
              domStorageEnabled
              scrollEnabled={false}
              bounces={false}
              overScrollMode="never"
              showsHorizontalScrollIndicator={false}
              showsVerticalScrollIndicator={false}
              style={{ flex: 1, backgroundColor: '#0f172a' }}
              onLoadEnd={() => {
                const css = buildFilterString(enhancements);
                cropWebRef.current?.injectJavaScript(`window.__setFilter && window.__setFilter(${JSON.stringify(css)}); true;`);
              }}
              onMessage={(event) => {
                try {
                  const payload = JSON.parse(event?.nativeEvent?.data || '{}');
                  if (payload?.type === 'cropRect') {
                    cropNormRectRef.current = {
                      nx: Number(payload.nx) || 0,
                      ny: Number(payload.ny) || 0,
                      nw: Number(payload.nw) || 0.95,
                      nh: Number(payload.nh) || 0.95,
                    };
                  }
                } catch (_) {}
              }}
            />
          ) : cropImageUri ? (
            <Image source={{ uri: cropImageUri }} style={{ flex: 1 }} resizeMode="contain" />
          ) : null}
          <View style={{ position: 'absolute', top: 10, right: 10, zIndex: 20, flexDirection: 'row', gap: 8 }}>
            <Button
              variant="glass"
              size="sm"
              iconOnly
              icon="rotate-left"
              disabled={cropBusy}
              onPress={() => rotateNativeCrop(-90)}
              accessibilityLabel="Rotate left"
            />
            <Button
              variant="glass"
              size="sm"
              iconOnly
              icon="rotate-right"
              disabled={cropBusy}
              onPress={() => rotateNativeCrop(90)}
              accessibilityLabel="Rotate right"
            />
            <Button
              variant="danger"
              size="sm"
              iconOnly
              icon="close"
              onPress={cancelNativeCrop}
              accessibilityLabel="Cancel crop"
            />
          </View>
        </View>
        {enhancePanelVisible ? (
          <View style={[styles.enhanceSliderPanel, { width: '100%', marginTop: 8, marginBottom: 4 }]}>
            <View style={styles.nativeEnhanceButtons}>
              <TouchableOpacity style={styles.nativeEnhanceBtn} onPress={autoEnhance}><Text style={styles.nativeEnhanceText}>Auto</Text></TouchableOpacity>
              <TouchableOpacity style={[styles.nativeEnhanceBtn, enhancements.greyscale && styles.nativeEnhanceBtnActive]} onPress={toggleGreyscale}><Text style={styles.nativeEnhanceText}>Grey</Text></TouchableOpacity>
              <TouchableOpacity style={[styles.nativeEnhanceBtn, enhancements.bw && styles.nativeEnhanceBtnActive]} onPress={toggleBlackWhite}><Text style={styles.nativeEnhanceText}>B&amp;W Doc</Text></TouchableOpacity>
              <TouchableOpacity style={[styles.nativeEnhanceBtn, enhancements.sharpen && styles.nativeEnhanceBtnActive]} onPress={toggleSharpen}><Text style={styles.nativeEnhanceText}>Sharpen</Text></TouchableOpacity>
              <TouchableOpacity style={styles.nativeEnhanceBtn} onPress={resetEnhancements}><Text style={styles.nativeEnhanceText}>Reset</Text></TouchableOpacity>
            </View>
            <View style={styles.enhanceSliderRow}>
              <Text style={styles.enhanceSliderLabel}>Brightness ({Number(enhancements.brightness) || 0})</Text>
              <TouchableOpacity style={styles.stepBtn} onPress={() => setEnhancementValue('brightness', Math.max(-50, (Number(enhancements.brightness) || 0) - 10))}><Text style={styles.stepBtnText}>-10</Text></TouchableOpacity>
              <TouchableOpacity style={styles.stepBtn} onPress={() => setEnhancementValue('brightness', Math.min(50, (Number(enhancements.brightness) || 0) + 10))}><Text style={styles.stepBtnText}>+10</Text></TouchableOpacity>
            </View>
            <View style={styles.enhanceSliderRow}>
              <Text style={styles.enhanceSliderLabel}>Contrast ({Number(enhancements.contrast) || 0})</Text>
              <TouchableOpacity style={styles.stepBtn} onPress={() => setEnhancementValue('contrast', Math.max(-50, (Number(enhancements.contrast) || 0) - 10))}><Text style={styles.stepBtnText}>-10</Text></TouchableOpacity>
              <TouchableOpacity style={styles.stepBtn} onPress={() => setEnhancementValue('contrast', Math.min(50, (Number(enhancements.contrast) || 0) + 10))}><Text style={styles.stepBtnText}>+10</Text></TouchableOpacity>
            </View>
          </View>
        ) : null}
        <View style={styles.cropButtonsInline}>
          <Button variant={enhancePanelVisible ? 'primary' : 'otp'} size="sm" label="Enhance" onPress={() => setEnhancePanelVisible((v) => !v)} style={{ flex: 1 }} />
          <Button variant="mint" size="sm" icon="check" label={cropBusy ? 'Cropping…' : 'Crop'} loading={cropBusy} disabled={cropBusy} onPress={confirmNativeCrop} style={{ flex: 1 }} />
        </View>
      </View>
    </Modal>
  );

  const renderNativeCameraModal = () => (
    <Modal visible={nativeCameraActive && Platform.OS !== 'web'} animationType="none" statusBarTranslucent hardwareAccelerated onRequestClose={stopNativeCamera}>
      <View style={styles.fullCameraWrap}>
        <CameraView
          ref={nativeCameraRef}
          style={StyleSheet.absoluteFill}
          facing="back"
          mode="picture"
          autofocus={cameraFocusMode}
          flash={cameraFlash}
          onCameraReady={() => setNativeCameraReady(true)}
        />
        <TouchableOpacity activeOpacity={1} style={StyleSheet.absoluteFill} onPress={triggerCameraFocus} />
        <View style={[styles.fullCameraTop, { paddingTop: Math.max(insets.top + 10, 36) }]}>
          <TouchableOpacity style={styles.fullCameraPill} onPress={stopNativeCamera}>
            <Text style={styles.fullCameraPillText}>✕ Close</Text>
          </TouchableOpacity>
          <View style={styles.fullCameraCenterPill}>
            <Text style={styles.fullCameraPillText}>Auto Focus · {imageQueue.length}/{MAX_FILES}</Text>
          </View>
          <TouchableOpacity style={styles.fullCameraPill} onPress={cycleCameraFlash}>
            <Text style={styles.fullCameraPillText}>Flash: {cameraFlash.toUpperCase()}</Text>
          </TouchableOpacity>
        </View>
        <View style={[styles.fullCameraBottom, { paddingBottom: Math.max(insets.bottom + 18, 28) }]}>
          {imageQueue.length > 0 ? (
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.fullCameraThumbs}>
              {imageQueue.map((uri, idx) => (
                <Image key={`${idx}-${String(uri).slice(-10)}`} source={{ uri }} style={styles.fullCameraThumb} />
              ))}
            </ScrollView>
          ) : (
            <Text style={styles.fullCameraHint}>Tap anywhere to focus · Tap shutter to capture</Text>
          )}
          <View style={styles.fullCameraActions}>
            <View style={{ width: 84 }} />
            <TouchableOpacity
              accessibilityRole="button"
              accessibilityLabel="Capture photo"
              disabled={!nativeCameraReady || processingImage}
              style={[styles.shutterOuter, (!nativeCameraReady || processingImage) && styles.disabled]}
              onPress={captureNativeFrame}
            >
              <View style={styles.shutterInner} />
            </TouchableOpacity>
            {imageQueue.length > 0 ? (
              <TouchableOpacity style={styles.fullCameraDoneBtn} onPress={doneNativeCamera}>
                <Text style={styles.fullCameraDoneText}>Done ({imageQueue.length})</Text>
              </TouchableOpacity>
            ) : <View style={{ width: 84 }} />}
          </View>
        </View>
      </View>
    </Modal>
  );

  // ── Render: screen ────────────────────────────────────────────────────────
  const cameraActive = Platform.OS === 'web' && webCameraActive;
  const showPreviewControls = !!currentImage && !cameraActive && !cropMode && !nativeCropVisible && (isPreviewing || imageQueue.length > 0);
  const showMainControls = !cropMode && !nativeCropVisible;
  const visibleTypeButtons = UPLOAD_TYPES.filter((type) => !effectiveHiddenTypes.has(type));
  const notifyItems = [
    ['consignor', 'Consignor'], ['consignee', 'Consignee'], ['client', 'Client'], ['groups', 'Groups'],
  ];

  return (
    <KeyboardAvoidingView
      style={styles.container}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      keyboardVerticalOffset={Platform.OS === 'ios' ? 72 : 0}
    >
      {Platform.OS === 'web' ? <>{React.createElement('input', { ref: webInputRef, type: 'file', accept: 'image/*,application/pdf', multiple: true, onChange: handleWebFiles, style: { display: 'none' } })}</> : null}
      <View style={[styles.body, isCompactMobile && styles.bodyMobile, modalMode && styles.bodyModal]}>
        <ScrollView
          ref={workPaneRef}
          scrollEnabled={!nativeCropVisible}
          nestedScrollEnabled={isCompactMobile}
          keyboardShouldPersistTaps="handled"
          automaticallyAdjustKeyboardInsets={true}
          style={styles.workPane}
          contentContainerStyle={[styles.workContent, keyboardHeight > 0 && { paddingBottom: 32 + keyboardHeight }]}
        >
          <View ref={workContentRef} collapsable={false}>
          <View style={styles.pageHeader}>
            <PageHeader title="Document Uploader" colors={UPLOAD_GRAD} />
          </View>

          <Tray compact>
          {/* Web #notify-options-strip */}
          <View style={styles.notifyStrip}>
            {notifyItems.map(([key, label]) => (
              <TouchableOpacity key={key} style={styles.notifyItem} onPress={() => setNotify((value) => ({ ...value, [key]: !value[key] }))}>
                <View style={[styles.notifyBox, notify[key] && styles.notifyBoxOn]}>{notify[key] ? <Text style={styles.notifyBoxTextOn}>✓</Text> : null}</View>
                <Text style={styles.notifyLabel} numberOfLines={1}>{label}</Text>
              </TouchableOpacity>
            ))}
          </View>

          {/* Web #main-controls-strip */}
          {showMainControls ? (
            <View style={styles.controlsStrip}>
              {!cameraActive && !showPreviewControls ? (
                <>
                  <SegmentedToggle
                    options={visibleTypeButtons.map((t) => ({ key: t, label: t === 'Reciept' ? 'Receipt' : t }))}
                    value={selectedTypes}
                    onChange={toggleType}
                    colors={['#9C2007', '#f59e0b']}
                    size="md"
                    flex
                    style={{ width: '100%' }}
                  />
                  {!isCompactMobile ? <View style={styles.stripSeparator} /> : null}
                </>
              ) : null}
              <View style={styles.buttonGroup}>
                {!showPreviewControls ? (
                  <Button
                    variant="primary"
                    size="sm"
                    icon="camera"
                    label={cameraActive ? 'Capture' : 'Camera'}
                    onPress={() => {
                      if (!cameraActive) { chooseAssets(true); return; }
                      if (Platform.OS === 'web') captureWebSingle();
                      else captureNativeFrame();
                    }}
                  />
                ) : null}
                {!cameraActive && !showPreviewControls ? (
                  <Button variant="secondary" size="sm" icon="upload" label="Upload" onPress={() => chooseAssets(false)} />
                ) : null}
                {!cameraActive && !showPreviewControls && modalMode && onClose ? (
                  <Button variant="danger" size="sm" icon="close" label="Cancel" onPress={confirmClose} accessibilityLabel="Close uploader" />
                ) : null}
                {cameraActive && imageQueue.length > 0 ? (
                  <Button
                    variant="primary"
                    size="sm"
                    icon="check"
                    label={`Done (${imageQueue.length})`}
                    onPress={() => (Platform.OS === 'web' ? doneWebCamera() : doneNativeCamera())}
                  />
                ) : null}
                {showPreviewControls ? (
                  <>
                    <Button
                      variant="secondary"
                      size="sm"
                      icon="rotate-right"
                      label="Rotate"
                      onPress={() => { setRotation((value) => (value + 90) % 360); if (Platform.OS === 'web') scanBarcodeFromData(currentImage); }}
                    />
                    <Button
                      variant={locked ? 'primary' : 'secondary'}
                      size="sm"
                      icon="lock"
                      label={locked ? 'Unlock' : 'Lock'}
                      onPress={() => {
                        const next = !locked;
                        setLocked(next);
                        reply(next ? 'Image locked. It will not be cleared after picking.' : 'Image unlocked.');
                      }}
                    />
                  </>
                ) : null}
                {(cameraActive || showPreviewControls) ? (
                  <Button variant="danger" size="sm" icon="close" label="Cancel" onPress={cancelCurrentImage} />
                ) : null}
                {showPreviewControls ? <Button variant="danger" size="sm" label="Cancel All" onPress={() => resetUploader(true)} /> : null}
              </View>
            </View>
          ) : null}

          <View style={styles.content}>
            {imageQueue.length > 0 ? (
              <View style={styles.scrollerWrap}>
                <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.scrollerContent}>
                  {imageQueue.map((image, index) => {
                    const isItemPdf = String(image || '').startsWith('data:application/pdf') || String(image || '').toLowerCase().endsWith('.pdf');
                    return (
                      <TouchableOpacity key={`${index}-${String(image).slice(-12)}`} onPress={() => selectImageAt(index)}>
                        {isItemPdf ? (
                          <View style={[styles.scrollerImg, index === imageIndex && styles.scrollerImgActive, { alignItems: 'center', justifyContent: 'center', backgroundColor: '#fee2e2' }]}>
                            <Text style={{ fontSize: 10, fontWeight: '900', color: '#b91c1c' }}>PDF</Text>
                          </View>
                        ) : (
                          <Image source={{ uri: image }} style={[styles.scrollerImg, index === imageIndex && styles.scrollerImgActive]} />
                        )}
                      </TouchableOpacity>
                    );
                  })}
                </ScrollView>
              </View>
            ) : null}

            {Platform.OS === 'web' && cropMode ? renderWebCropper() : cameraActive ? (
              <View style={[styles.viewArea, styles.cameraViewArea]}>
                {Platform.OS === 'web'
                  ? React.createElement('video', { ref: webVideoRef, autoPlay: true, playsInline: true, onClick: captureWebFrame, style: { width: '100%', height: '100%', objectFit: 'cover' } })
                  : <CameraView ref={nativeCameraRef} style={styles.nativeCamera} facing="back" mode="picture" onCameraReady={() => setNativeCameraReady(true)} />}
                <View style={styles.cameraOverlayControls}>
                  <Text style={styles.cameraOverlayText}>Tap the feed or Capture · {imageQueue.length} captured</Text>
                  {Platform.OS !== 'web' ? <TouchableOpacity style={styles.inlineCaptureBtn} onPress={captureNativeFrame}><Text style={styles.inlineCaptureText}>Capture photo</Text></TouchableOpacity> : null}
                </View>
              </View>
            ) : currentImage ? (
              <View ref={webPreviewRef} style={[styles.viewArea, { position: 'relative' }]}>
                {Platform.OS !== 'web' && !isPdfItem ? (
                  <View
                    style={[styles.viewAreaFill, { overflow: 'hidden' }]}
                    onLayout={(e) => {
                      const { width, height } = e.nativeEvent.layout;
                      previewLayoutRef.current = { width, height };
                      setPreviewLayout({ width, height });
                    }}
                    {...inlinePreviewPanResponder.panHandlers}
                  >
                    <FilterImage
                      source={{ uri: currentImage }}
                      style={[
                        styles.viewImage,
                        {
                          transform: [
                            { translateX: previewZoom.tx },
                            { translateY: previewZoom.ty },
                            { scale: previewZoom.scale },
                            { rotate: `${rotation}deg` },
                          ],
                        },
                      ]}
                      resizeMode="contain"
                      filters={nativeFilters}
                    />
                    {ocrDragRect ? (
                      <View
                        pointerEvents="none"
                        style={{
                          position: 'absolute',
                          left: ocrDragRect.x,
                          top: ocrDragRect.y,
                          width: ocrDragRect.w,
                          height: ocrDragRect.h,
                          borderWidth: 2,
                          borderColor: '#2563eb',
                          backgroundColor: 'rgba(37, 99, 235, 0.18)',
                        }}
                      />
                    ) : null}
                  </View>
                ) : (
                  <TouchableOpacity style={styles.viewAreaFill} onPress={() => setPreviewVisible(true)}>
                    {isPdfItem ? (
                      <View style={styles.pdfPreview}><Text style={styles.pdfBadge}>PDF</Text><Text style={styles.pdfPreviewText}>PDF document ready for upload</Text></View>
                    ) : (
                      <Image source={{ uri: currentImage }} style={[styles.viewImage, { transform: [{ rotate: `${rotation}deg` }] }]} resizeMode="contain" />
                    )}
                  </TouchableOpacity>
                )}
                {Platform.OS !== 'web' && !isPdfItem && previewZoom.scale > 1.05 ? (
                  <TouchableOpacity
                    style={{ position: 'absolute', top: 8, right: 8, zIndex: 15, backgroundColor: 'rgba(15,23,42,0.78)', paddingHorizontal: 10, paddingVertical: 5, borderRadius: 14 }}
                    onPress={() => {
                      const reset = { scale: 1, tx: 0, ty: 0 };
                      previewZoomRef.current = reset;
                      setPreviewZoom(reset);
                    }}
                  >
                    <Text style={{ color: '#ffffff', fontSize: 11, fontWeight: '800' }}>{previewZoom.scale.toFixed(1)}x · Reset</Text>
                  </TouchableOpacity>
                ) : null}
                {Platform.OS === 'web' ? React.createElement('canvas', { ref: webSelectionCanvasRef, style: { position: 'absolute', top: 0, left: 0, zIndex: 10, display: 'none' } }) : null}
                <Text style={styles.viewAreaHint}>
                  {imageQueue.length} file(s) · {Platform.OS === 'web' ? 'Tap to preview · Drag to OCR' : (ocrAreaMode ? 'Drag box on image to OCR' : 'Tap preview · Pinch zoom · Hold & drag OCR')}
                </Text>
              </View>
            ) : (
              <View style={styles.viewArea}><Text style={styles.viewAreaPlaceholder}>Select Camera or Upload to begin</Text></View>
            )}

            {Platform.OS !== 'web' && !!currentImage && !cameraActive && !cropMode && !nativeCropVisible && !isPdfItem ? (
              <View style={styles.utilityRow}>
                <Button variant="secondary" size="sm" iconOnly icon="crop" onPress={() => openNativeCrop(currentImage)} accessibilityLabel="Crop" style={{ flex: 1 }} />
                <Button variant={enhancePanelVisible ? 'primary' : 'secondary'} size="sm" iconOnly icon="wand-magic-sparkles" onPress={() => setEnhancePanelVisible((v) => !v)} accessibilityLabel="Enhance" style={{ flex: 1 }} />
                <Button variant="secondary" size="sm" iconOnly icon="scan" glyph onPress={() => scanBarcode()} accessibilityLabel="Scan barcode" style={{ flex: 1 }} />
                <Button variant="secondary" size="sm" iconOnly icon="file-lines" onPress={runOCR} accessibilityLabel="OCR" style={{ flex: 1 }} />
                <Button
                  variant={ocrAreaMode ? 'primary' : 'secondary'}
                  size="sm"
                  iconOnly
                  icon="vector-square"
                  accessibilityLabel="Area OCR"
                  style={{ flex: 1 }}
                  onPress={() => {
                    const next = !ocrAreaMode;
                    setOcrAreaMode(next);
                    if (next) reply('Drag a box over the image to run OCR on that area.');
                  }}
                />
              </View>
            ) : null}

            {Platform.OS !== 'web' && !!currentImage && !cameraActive && !cropMode && !nativeCropVisible && !isPdfItem && enhancePanelVisible ? (
              <View style={styles.enhanceSliderPanel}>
                <View style={styles.nativeEnhanceButtons}>
                  <TouchableOpacity style={styles.nativeEnhanceBtn} onPress={autoEnhance}><Text style={styles.nativeEnhanceText}>Auto</Text></TouchableOpacity>
                  <TouchableOpacity style={[styles.nativeEnhanceBtn, enhancements.greyscale && styles.nativeEnhanceBtnActive]} onPress={toggleGreyscale}><Text style={styles.nativeEnhanceText}>Greyscale</Text></TouchableOpacity>
                  <TouchableOpacity style={[styles.nativeEnhanceBtn, enhancements.bw && styles.nativeEnhanceBtnActive]} onPress={toggleBlackWhite}><Text style={styles.nativeEnhanceText}>B&amp;W Doc</Text></TouchableOpacity>
                  <TouchableOpacity style={[styles.nativeEnhanceBtn, enhancements.sharpen && styles.nativeEnhanceBtnActive]} onPress={toggleSharpen}><Text style={styles.nativeEnhanceText}>Sharpen</Text></TouchableOpacity>
                  <TouchableOpacity style={styles.nativeEnhanceBtn} onPress={resetEnhancements}><Text style={styles.nativeEnhanceText}>Reset</Text></TouchableOpacity>
                </View>
                <View style={styles.enhanceSliderRow}>
                  <Text style={styles.enhanceSliderLabel}>Brightness ({Number(enhancements.brightness) || 0})</Text>
                  <TouchableOpacity style={styles.stepBtn} onPress={() => setEnhancementValue('brightness', Math.max(-50, (Number(enhancements.brightness) || 0) - 10))}><Text style={styles.stepBtnText}>-10</Text></TouchableOpacity>
                  <TouchableOpacity style={styles.stepBtn} onPress={() => setEnhancementValue('brightness', Math.min(50, (Number(enhancements.brightness) || 0) + 10))}><Text style={styles.stepBtnText}>+10</Text></TouchableOpacity>
                </View>
                <View style={styles.enhanceSliderRow}>
                  <Text style={styles.enhanceSliderLabel}>Contrast ({Number(enhancements.contrast) || 0})</Text>
                  <TouchableOpacity style={styles.stepBtn} onPress={() => setEnhancementValue('contrast', Math.max(-50, (Number(enhancements.contrast) || 0) - 10))}><Text style={styles.stepBtnText}>-10</Text></TouchableOpacity>
                  <TouchableOpacity style={styles.stepBtn} onPress={() => setEnhancementValue('contrast', Math.min(50, (Number(enhancements.contrast) || 0) + 10))}><Text style={styles.stepBtnText}>+10</Text></TouchableOpacity>
                </View>
              </View>
            ) : null}

            {Platform.OS === 'web' ? React.createElement('img', { ref: webImageRef, src: currentImage || '', style: { display: 'none' } }) : null}
            {Platform.OS !== 'web' && currentImage && !isPdfItem ? (
              <View
                ref={nativeProcessingRef}
                collapsable={false}
                pointerEvents="none"
                onLayout={(e) => {
                  const { width, height } = e.nativeEvent.layout;
                  nativeProcessingLayoutRef.current = { width: Math.round(width), height: Math.round(height) };
                }}
                style={[styles.nativeProcessingStage, { width: nativeProcessingSize.width, height: nativeProcessingSize.height }]}
              >
                <FilterImage source={{ uri: currentImage }} style={styles.nativeProcessingImage} resizeMode="cover" filters={nativeFilters} />
              </View>
            ) : null}

            <View style={[styles.statusBar, statusError && styles.statusBarError]}>
              <Text style={[styles.statusBarText, statusError && styles.statusBarErrorText]}>{status}</Text>
            </View>
          </View>
          </Tray>

            {isCompactMobile && !modalMode ? renderOrderPane(true) : null}

            {!selectedOrder ? (
              <View style={styles.dynamicInputBox}><Text style={styles.placeholder}>Select an order from the list...</Text></View>
            ) : null}
            <View
              ref={pickupAnchorRef}
              collapsable={false}
              onLayout={(e) => { pickupYRef.current = e.nativeEvent.layout.y; }}
            >
              {isCompactMobile ? renderPickupCards() : renderPickupTable()}
            </View>
            {isCompactMobile ? renderDataCards() : renderDataTable()}
            {selectedOrder && existingUploads.length > 0 ? (
              <View style={{ marginTop: 18 }}>
                <PackagingsPane
                  title="Existing Uploads"
                  products={[]}
                  boxes={[]}
                  uploads={existingUploads}
                  onDownloadUpload={(up) => downloadUploadNative(resolveUploadUri(up.FILE_URL || up.url, apiBase, token), `${up.UPLOAD_TYPE || 'Upload'}_${selectedOrder?.AWB_NUMBER || selectedOrder?.REFERENCE}`)}
                  onShareUpload={(up) => shareUploadNative(resolveUploadUri(up.FILE_URL || up.url, apiBase, token), `${up.UPLOAD_TYPE || 'Upload'} - ${selectedOrder?.AWB_NUMBER || selectedOrder?.REFERENCE}`)}
                  onDeleteUpload={(ROLE_LEVELS[role] || 0) >= ROLE_LEVELS.MANAGER ? deleteExistingUpload : undefined}
                  resolveUrl={(url) => resolveUploadUri(url, apiBase, token)}
                />
              </View>
            ) : null}
          </View>
        </ScrollView>
        {!modalMode && !isCompactMobile ? renderOrderPane(false) : null}
      </View>

      {previewVisible ? (
      <Modal visible={previewVisible} transparent statusBarTranslucent animationType="fade" onRequestClose={() => setPreviewVisible(false)}>
        <View style={[styles.modal, { paddingTop: Math.max(insets.top + 8, 24), paddingBottom: Math.max(insets.bottom + 8, 20) }]}>
          <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 8 }}>
            {Platform.OS !== 'web' && !isPdfItem ? (
              <TouchableOpacity
                style={{ backgroundColor: 'rgba(255,255,255,0.14)', paddingHorizontal: 12, paddingVertical: 6, borderRadius: 14 }}
                onPress={() => {
                  const reset = { scale: 1, tx: 0, ty: 0 };
                  modalZoomRef.current = reset;
                  setModalZoom(reset);
                }}
              >
                <Text style={{ color: '#fff', fontSize: 12, fontWeight: '700' }}>
                  {modalZoom.scale > 1.05 ? `${modalZoom.scale.toFixed(1)}x · Tap to reset` : 'Pinch or double-tap to zoom'}
                </Text>
              </TouchableOpacity>
            ) : <View />}
            <TouchableOpacity onPress={() => setPreviewVisible(false)}><Text style={styles.close}>✕ Close</Text></TouchableOpacity>
          </View>
          {isPdfItem ? (
            <View style={styles.pdfLargePreview}><Text style={styles.pdfBadge}>PDF</Text><Text style={styles.pdfPreviewText}>The original PDF will be sent with this upload.</Text></View>
          ) : currentImage ? (
            Platform.OS !== 'web' ? (
              <View style={{ flex: 1, overflow: 'hidden', justifyContent: 'center', alignItems: 'center' }} {...modalZoomPanResponder.panHandlers}>
                <FilterImage
                  source={{ uri: currentImage }}
                  style={[
                    styles.largePreview,
                    {
                      height: '100%',
                      transform: [
                        { translateX: modalZoom.tx },
                        { translateY: modalZoom.ty },
                        { scale: modalZoom.scale },
                        { rotate: `${rotation}deg` },
                      ],
                    },
                  ]}
                  resizeMode="contain"
                  filters={nativeFilters}
                />
              </View>
            ) : (
              <Image source={{ uri: currentImage }} style={[styles.largePreview, { transform: [{ rotate: `${rotation}deg` }] }]} resizeMode="contain" />
            )
          ) : null}
        </View>
      </Modal>
      ) : null}

      <UploadViewer visible={!!existingViewer} uri={existingViewer?.uri} title={existingViewer?.title} isPdf={existingViewer?.isPdf} onClose={() => setExistingViewer(null)} />
      {nativeCameraActive && Platform.OS !== 'web' ? renderNativeCameraModal() : null}
      {nativeCropVisible && Platform.OS !== 'web' ? renderNativeCropModal() : null}

      <BarcodeScanModal
        visible={nativeScanVisible}
        title="Scan Barcode / QR"
        hint="Align barcode or QR code within the frame"
        onClose={() => setNativeScanVisible(false)}
        onScan={(data) => applyScanResult(String(data || '').trim())}
      />

      {ocrResultModal ? (
        <Modal visible animationType="none" transparent statusBarTranslucent hardwareAccelerated onRequestClose={() => setOcrResultModal(null)}>
          <View style={styles.previewModal}>
            <View style={[styles.previewCard, { maxWidth: 440, padding: 14 }]}>
              <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
                <View>
                  <Text style={{ fontSize: 15, fontWeight: '900', color: '#0f172a' }}>OCR Extraction Complete</Text>
                  <Text style={{ fontSize: 11, color: '#64748b' }}>Touch and hold any text below to select &amp; copy</Text>
                </View>
                <Button variant="tint" size="sm" iconOnly icon="close" onPress={() => setOcrResultModal(null)} accessibilityLabel="Close" />
              </View>
              <ScrollView style={{ maxHeight: 360 }} contentContainerStyle={{ gap: 8 }} keyboardShouldPersistTaps="handled">
                <View style={{ backgroundColor: '#f8fafc', borderRadius: 10, borderWidth: 1, borderColor: '#e2e8f0', padding: 10, gap: 4 }}>
                  <Text selectable selectionColor="#bfdbfe" style={{ fontSize: 12, color: '#0f172a' }}>
                    <Text style={{ fontWeight: '800' }}>Mobiles: </Text>{ocrResultModal.mobiles}
                  </Text>
                  <Text selectable selectionColor="#bfdbfe" style={{ fontSize: 12, color: '#0f172a' }}>
                    <Text style={{ fontWeight: '800' }}>GSTs: </Text>{ocrResultModal.gsts}
                  </Text>
                  <Text selectable selectionColor="#bfdbfe" style={{ fontSize: 12, color: '#0f172a' }}>
                    <Text style={{ fontWeight: '800' }}>PINs: </Text>{ocrResultModal.pins}
                  </Text>
                </View>
                <View style={{ backgroundColor: '#f8fafc', borderRadius: 10, borderWidth: 1, borderColor: '#e2e8f0', padding: 10 }}>
                  <Text style={{ fontSize: 10.5, fontWeight: '800', color: '#475569', marginBottom: 4 }}>EXTRACTED TEXT (HOLD TO SELECT)</Text>
                  <Text selectable selectionColor="#bfdbfe" style={{ fontSize: 12.5, lineHeight: 19, color: '#0f172a' }}>
                    {ocrResultModal.text}
                  </Text>
                </View>
              </ScrollView>
              <Button variant="primary" size="md" label="Done" onPress={() => setOcrResultModal(null)} style={{ marginTop: 10 }} />
            </View>
          </View>
        </Modal>
      ) : null}

      {otpGate.gate}
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#f8fafc' },
  body: { flex: 1, flexDirection: 'row' },
  bodyMobile: { flexDirection: 'column' },
  bodyModal: { flexDirection: 'column' },
  workPane: { flex: 1 },
  workContent: { paddingBottom: 32 },
  content: { padding: 12 },
  pageHeader: { padding: 14, backgroundColor: '#fff', borderBottomWidth: 1, borderBottomColor: '#e2e8f0', position: 'relative' },
  headerClose: { position: 'absolute', top: 14, right: 14, width: 34, height: 34, borderRadius: 17, backgroundColor: '#fee2e2', alignItems: 'center', justifyContent: 'center' },
  headerCloseText: { color: '#b91c1c', fontSize: 16, fontWeight: '800' },

  // Web #notify-options-strip
  notifyStrip: { flexDirection: 'row', flexWrap: 'nowrap', alignItems: 'center', justifyContent: 'space-between', gap: 4, borderWidth: 1, borderColor: '#e2e8f0', borderRadius: 8, paddingVertical: 7, paddingHorizontal: 6, backgroundColor: '#f8fafc', marginBottom: 8 },
  notifyItem: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 4, flexShrink: 1 },
  notifyBox: { width: 14, height: 14, borderWidth: 1, borderColor: '#94a3b8', borderRadius: 3, backgroundColor: '#fff', alignItems: 'center', justifyContent: 'center' },
  notifyBoxOn: { backgroundColor: '#2563eb', borderColor: '#2563eb' },
  notifyBoxTextOn: { color: '#fff', fontSize: 10, fontWeight: '900', lineHeight: 13 },
  notifyLabel: { color: '#334155', fontSize: 11, fontWeight: '700' },

  // Web #main-controls-strip
  controlsStrip: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', alignItems: 'center', gap: 10, paddingVertical: 8, paddingHorizontal: 2, backgroundColor: 'transparent' },
  typeStrip: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, alignItems: 'center', justifyContent: 'center' },
  buttonGroup: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, alignItems: 'center', justifyContent: 'center' },
  stripSeparator: { width: 1, height: 28, backgroundColor: '#ced4da' },
  typeBtn: { borderWidth: 1, borderColor: '#ccc', backgroundColor: '#fff', borderRadius: 4, paddingHorizontal: 14, paddingVertical: 8 },
  typeBtnActive: { backgroundColor: '#1e3a5f', borderColor: '#1e3a5f' },
  typeBtnText: { color: '#333', fontSize: 13, fontWeight: '600' },
  typeBtnTextActive: { color: '#fff' },
  actionBtn: { borderWidth: 1, borderColor: '#cbd5e1', backgroundColor: '#fff', borderRadius: 4, paddingHorizontal: 14, paddingVertical: 8 },
  actionBtnText: { color: '#0f172a', fontSize: 13, fontWeight: '600' },
  doneBtn: { backgroundColor: '#16a34a', borderColor: '#16a34a' },
  doneBtnText: { color: '#fff', fontWeight: '800' },
  dangerBtn: { borderWidth: 1, borderColor: '#dc3545', backgroundColor: '#fff', borderRadius: 4, paddingHorizontal: 14, paddingVertical: 8 },
  dangerBtnActive: { backgroundColor: '#1e3a5f', borderColor: '#1e3a5f' },
  dangerBtnText: { color: '#dc3545', fontSize: 13, fontWeight: '600' },
  dangerBtnTextActive: { color: '#fff' },
  primaryBtn: { borderWidth: 1, borderColor: '#1e3a5f', backgroundColor: '#1e3a5f', borderRadius: 4, paddingHorizontal: 16, paddingVertical: 8 },
  primaryBtnText: { color: '#fff', fontSize: 13, fontWeight: '700' },

  // Right panel (.right-panel)
  orderPane: { width: '20%', minWidth: 0, borderLeftWidth: 1, borderLeftColor: '#e2e8f0', backgroundColor: '#f7fafc', padding: 10 },
  orderPaneMobile: { width: '100%', minWidth: 0, borderLeftWidth: 0, borderWidth: 1.5, borderColor: '#8b5cf6', backgroundColor: '#ffffff', padding: 12, marginTop: 12, marginBottom: 4, borderRadius: 14, elevation: 2 },
  orderPaneCollapsed: { paddingVertical: 8 },
  mobileOrderHeader: { minHeight: 42, flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingHorizontal: 4, paddingVertical: 4 },
  mobileOrderTitle: { color: '#0f172a', fontSize: 13, fontWeight: '900' },
  mobileOrderSummary: { color: '#64748b', fontSize: 11, fontWeight: '600', marginTop: 2 },
  mobileOrderChevron: { color: '#1e3a8a', fontSize: 22, fontWeight: '900', paddingHorizontal: 8 },
  search: { borderWidth: 1, borderColor: '#cbd5e1', borderRadius: 8, paddingHorizontal: 10, paddingVertical: 8, fontSize: 12, backgroundColor: '#fff', color: '#0f172a' },
  listSummary: { color: '#64748b', fontSize: 10, fontWeight: '700', marginBottom: 8 },
  orderList: { flex: 1 },
  orderListMobile: { flexGrow: 0 },
  orderItem: { paddingVertical: 7, paddingHorizontal: 4, borderBottomWidth: 1, borderBottomColor: '#eee', borderRadius: 4, marginBottom: 2 },
  orderSelected: { backgroundColor: '#c7d2fe' },
  orderAwb: { color: '#4338ca', fontWeight: '900', fontSize: 12 },
  orderParties: { color: '#6b7280', fontSize: 11, marginTop: 2 },
  orderMeta: { color: '#374151', fontSize: 10, marginTop: 2 },
  loadMore: { padding: 8, alignItems: 'center', borderWidth: 1, borderColor: '#c7d2fe', backgroundColor: '#eef2ff', borderRadius: 6, marginVertical: 8 },
  loadMoreText: { color: '#4f46e5', fontSize: 11, fontWeight: '800' },
  emptyText: { color: '#94a3b8', fontSize: 12, padding: 12, textAlign: 'center' },

  // Image scroller (#image-scroller-container)
  scrollerWrap: { width: '100%', height: 80, backgroundColor: '#eee', borderWidth: 1, borderColor: '#ddd', borderRadius: 4, padding: 5, marginBottom: 15 },
  scrollerContent: { alignItems: 'center', gap: 5 },
  scrollerImg: { width: 70, height: 66, borderRadius: 2, borderWidth: 2, borderColor: 'transparent' },
  scrollerImgActive: { borderColor: '#1E3A8A' },

  // #image-view-area (1:1 dashed box)
  viewArea: { borderWidth: 2, borderStyle: 'dashed', borderColor: '#ccc', backgroundColor: '#f0f0f0', width: '100%', aspectRatio: 1, borderRadius: 4, alignItems: 'center', justifyContent: 'center', overflow: 'hidden' },
  viewAreaFill: { flex: 1, width: '100%', alignItems: 'center', justifyContent: 'center' },
  viewImage: { width: '100%', height: '100%' },
  viewAreaPlaceholder: { color: '#888', fontSize: 14, padding: 20, textAlign: 'center' },
  viewAreaHint: { position: 'absolute', bottom: 5, left: 0, right: 0, textAlign: 'center', color: '#cbd5e1', fontSize: 10 },
  pdfPreview: { alignItems: 'center', justifyContent: 'center', minHeight: 190 },
  pdfLargePreview: { alignItems: 'center', justifyContent: 'center', flex: 1 },
  pdfBadge: { backgroundColor: '#dc2626', color: '#fff', fontSize: 22, fontWeight: '900', paddingHorizontal: 16, paddingVertical: 8, borderRadius: 8 },
  pdfPreviewText: { color: '#475569', fontSize: 12, fontWeight: '700', marginTop: 10, textAlign: 'center' },

  // #status-bar
  statusBar: { minHeight: 40, justifyContent: 'center', alignItems: 'center', backgroundColor: '#e9ecef', borderRadius: 4, marginTop: 15, paddingHorizontal: 10, paddingVertical: 6 },
  statusBarText: { color: '#495057', fontSize: 13, textAlign: 'center' },
  statusBarError: { backgroundColor: '#fef2f2' },
  statusBarErrorText: { color: '#dc3545', fontWeight: '700' },

  // #dynamic-input-area
  dynamicInputBox: { width: '100%', marginTop: 15, borderWidth: 1, borderColor: '#e2e8f0', borderRadius: 4, backgroundColor: '#fafafa', padding: 10 },
  placeholder: { color: '#888', fontSize: 13, fontStyle: 'italic', textAlign: 'center', padding: 10 },

  // Tables
  tblWrap: { width: '100%', marginTop: 12, borderWidth: 1, borderColor: '#ccc', borderRadius: 4, backgroundColor: '#fff', overflow: 'hidden', maxHeight: 400 },
  pickupTblWrap: { maxHeight: 280 },
  tblHeaderRow: { flexDirection: 'row', backgroundColor: '#f0f0f0', borderBottomWidth: 1, borderBottomColor: '#ccc' },
  tblTh: { paddingHorizontal: 6, paddingVertical: 5, fontSize: 11, fontWeight: '700', color: '#334155', textAlign: 'left' },
  tblRow: { flexDirection: 'row', alignItems: 'center', borderBottomWidth: 1, borderBottomColor: '#f1f5f9', paddingVertical: 4, minHeight: 34, backgroundColor: '#fff' },
  tblRowSelected: { backgroundColor: '#e0e7ff' },
  tblRowSuccess: { backgroundColor: '#d4edda' },
  tblRowError: { backgroundColor: '#f8d7da' },
  tblCell: { paddingHorizontal: 8, paddingVertical: 4, fontSize: 12, color: '#334155' },
  tblCellLine: { fontSize: 11, color: '#475569', lineHeight: 15 },
  tblMessage: { padding: 14, textAlign: 'center', color: '#888' },
  tblMessageOk: { color: '#15803d', fontWeight: '700' },
  tblInput: { borderWidth: 1, borderColor: '#ccc', borderRadius: 4, paddingHorizontal: 8, paddingVertical: 6, fontSize: 12, backgroundColor: '#fff', color: '#0f172a', minWidth: 120 },
  tblInputWrap: { flexDirection: 'row', alignItems: 'center', borderWidth: 1, borderColor: '#ccc', borderRadius: 4, backgroundColor: '#fff', minWidth: 120 },
  cardInputWrap: { minWidth: 0, height: 40 },
  tblInputInner: { flex: 1, minWidth: 0, paddingHorizontal: 8, paddingVertical: 6, fontSize: 12, color: '#0f172a' },
  rowScanBtn: { paddingHorizontal: 8, height: '100%', alignItems: 'center', justifyContent: 'center' },
  kycCell: { gap: 5 },
  kycDropdown: { flex: 1 },
  pickCellBtn: { backgroundColor: '#fff', borderWidth: 1, borderColor: '#1e3a5f', borderRadius: 5, paddingHorizontal: 12, paddingVertical: 7, alignItems: 'center', justifyContent: 'center' },
  pickCellText: { color: '#1e3a5f', fontSize: 11, fontWeight: '800' },
  previewCellBtn: { backgroundColor: '#fff', borderWidth: 1, borderColor: '#cbd5e1', borderRadius: 5, paddingHorizontal: 10, paddingVertical: 6, alignItems: 'center' },
  previewCellBtnDanger: { backgroundColor: '#f8d7da', borderColor: '#f5c6cb' },
  previewCellText: { color: '#0369a1', fontSize: 10, fontWeight: '800' },
  tblActions: { flexDirection: 'row', justifyContent: 'flex-end', gap: 8, padding: 10, borderTopWidth: 1, borderTopColor: '#eee', flexWrap: 'wrap' },
  tblDangerBtn: { backgroundColor: '#f8d7da', borderWidth: 1, borderColor: '#f5c6cb', borderRadius: 5, paddingHorizontal: 12, paddingVertical: 8 },
  tblDangerText: { color: '#b91c1c', fontSize: 12, fontWeight: '700' },
  tblPrimaryBtn: { backgroundColor: '#1e3a5f', borderRadius: 5, paddingHorizontal: 16, paddingVertical: 8 },
  tblPrimaryText: { color: '#fff', fontSize: 12, fontWeight: '700' },

  // Existing uploads
  existingSection: { marginTop: 20, borderTopWidth: 2, borderTopColor: '#1E3A8A', paddingTop: 10 },
  existingHeading: { fontSize: 17, fontWeight: '700', color: '#1E3A8A', marginBottom: 8 },

  // Mobile cards (web ≤1023px table-to-card)
  cardSection: { marginTop: 15 },
  dataTableBox: { marginTop: 15, borderWidth: 1, borderColor: '#ccc', borderRadius: 4, backgroundColor: '#fff', padding: 10 },
  card: { backgroundColor: '#f8fafc', borderWidth: 1, borderColor: '#cbd5e1', borderRadius: 12, padding: 12, marginBottom: 10 },
  pickupCard: { padding: 8, marginBottom: 6, borderRadius: 10 },
  pickupCardRow: { paddingVertical: 3 },
  pickupCardLabel: { fontSize: 9.5, marginRight: 8 },
  pickupCardValue: { fontSize: 12 },
  cardSelected: { backgroundColor: '#f5f7ff', borderColor: '#818cf8' },
  cardSuccess: { backgroundColor: '#d4edda' },
  cardError: { backgroundColor: '#f8d7da' },
  cardRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingVertical: 6, borderBottomWidth: 1, borderBottomColor: '#f1f5f9' },
  cardRowLast: { borderBottomWidth: 0 },
  cardLabel: { color: '#64748b', fontSize: 10, fontWeight: '700', textTransform: 'uppercase', marginRight: 12 },
  cardValue: { color: '#333', fontSize: 13, flex: 1, textAlign: 'right' },
  cardValueFlex: { flex: 1 },
  cardInput: { minWidth: 0, height: 40, paddingVertical: 8 },
  cardMessage: { color: '#888', fontSize: 13, textAlign: 'center', padding: 16 },
  cardMessageOk: { color: '#15803d', fontWeight: '700' },
  cardActions: { flexDirection: 'row', gap: 6 },
  pickInputRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 6, marginTop: 5 },
  pickBtnInline: { flex: 1, height: 47, borderWidth: 1.5, borderColor: '#1e3a5f', backgroundColor: '#f8fafc', borderRadius: 14, paddingHorizontal: 8, alignItems: 'center', justifyContent: 'center' },
  pickBtnFull: { borderWidth: 1, borderColor: '#1e3a5f', backgroundColor: '#f8fafc', borderRadius: 4, paddingVertical: 9, alignItems: 'center', marginTop: 10 },
  pickBtnFullText: { color: '#1e3a5f', fontSize: 13, fontWeight: '700' },
  v1Btn: { borderWidth: 1, borderColor: '#ccc', backgroundColor: '#fff', borderRadius: 4, paddingHorizontal: 10, paddingVertical: 5 },
  v1BtnDanger: { backgroundColor: '#f8d7da', borderColor: '#f5c6cb' },
  v1BtnText: { color: '#0369a1', fontSize: 12, fontWeight: '500' },
  tableActions: { width: '100%', marginTop: 15, flexDirection: 'row', flexWrap: 'wrap', gap: 8, justifyContent: 'flex-end' },
  tableActionsCenter: { justifyContent: 'center' },
  disabled: { opacity: 0.45 },

  // Web cropper (#inline-cropper-wrapper)
  inlineWebCropper: { width: '100%', padding: 10, backgroundColor: '#f0f0f0', borderWidth: 2, borderStyle: 'dashed', borderColor: '#1E3A8A' },
  webCropCard: { width: '100%', backgroundColor: '#f0f0f0' },
  webCropArea: { width: '100%', height: 420, backgroundColor: '#0f172a', overflow: 'hidden' },
  webCropButtons: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, justifyContent: 'center', marginTop: 10 },
  webEnhanceBox: { marginTop: 10, paddingTop: 10, borderTopWidth: 1, borderTopColor: '#ccc' },
  webEnhanceRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, justifyContent: 'center' },
  webSliderRow: { flexDirection: 'row', alignItems: 'center', gap: 10, width: '100%', maxWidth: 280, justifyContent: 'center', marginTop: 10, alignSelf: 'center' },
  webSliderLabel: { color: '#334155', fontSize: 11, fontWeight: '700', width: 64 },
  actionButton: { borderRadius: 4, paddingHorizontal: 12, paddingVertical: 7, backgroundColor: '#1e3a5f' },
  actionText: { color: '#fff', fontSize: 12, fontWeight: '700' },
  locked: { backgroundColor: '#15803d' },
  cancelButton: { borderRadius: 4, paddingHorizontal: 12, paddingVertical: 7, backgroundColor: '#fff', borderWidth: 1, borderColor: '#dc3545' },
  cancelText: { color: '#dc3545', fontSize: 12, fontWeight: '700' },

  // Native cropper
  cropModalWrap: { flex: 1, backgroundColor: '#0f172a', paddingTop: 40, paddingHorizontal: 12, paddingBottom: 16 },
  cropModalStage: { flex: 1, backgroundColor: '#0f172a', borderRadius: 6, overflow: 'hidden' },
  inlineCropperWrap: { width: '100%', backgroundColor: '#f0f0f0', borderRadius: 6, padding: 8, borderWidth: 2, borderStyle: 'dashed', borderColor: '#1E3A8A', marginBottom: 10 },
  cropStage: { width: '100%', aspectRatio: 1, backgroundColor: '#0f172a', borderRadius: 4, overflow: 'hidden', position: 'relative' },
  cropImage: { width: '100%', height: '100%' },
  cropMask: { position: 'absolute', backgroundColor: 'rgba(2,6,23,0.55)' },
  cropBox: { position: 'absolute', borderWidth: 1.5, borderColor: '#fff', backgroundColor: 'transparent' },
  cropHandle: { position: 'absolute', width: 22, height: 22, borderWidth: 2, borderColor: '#fff', backgroundColor: '#1e3a5f' },
  cropHandleTL: { top: -2, left: -2 },
  cropHandleTR: { top: -2, right: -2 },
  cropHandleBL: { bottom: -2, left: -2 },
  cropHandleBR: { bottom: -2, right: -2 },
  cropTouchOverlay: { backgroundColor: 'rgba(0,0,0,0.001)', zIndex: 20 },
  cropButtonsInline: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, justifyContent: 'center', marginTop: 10 },

  // Camera
  fullCameraWrap: { flex: 1, backgroundColor: '#000' },
  fullCameraTop: { position: 'absolute', top: 0, left: 0, right: 0, paddingTop: 42, paddingHorizontal: 14, flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', zIndex: 10 },
  fullCameraPill: { backgroundColor: 'rgba(15,23,42,0.72)', paddingHorizontal: 12, paddingVertical: 8, borderRadius: 20, borderWidth: 1, borderColor: 'rgba(255,255,255,0.2)' },
  fullCameraCenterPill: { backgroundColor: 'rgba(15,23,42,0.58)', paddingHorizontal: 12, paddingVertical: 6, borderRadius: 16 },
  fullCameraPillText: { color: '#fff', fontSize: 12, fontWeight: '700' },
  fullCameraBottom: { position: 'absolute', left: 0, right: 0, bottom: 0, paddingTop: 12, paddingBottom: 28, paddingHorizontal: 16, backgroundColor: 'rgba(2,6,23,0.62)', alignItems: 'center', zIndex: 10 },
  fullCameraThumbs: { gap: 8, paddingBottom: 12 },
  fullCameraThumb: { width: 46, height: 46, borderRadius: 6, borderWidth: 1.5, borderColor: '#fff' },
  fullCameraHint: { color: '#cbd5e1', fontSize: 12, fontWeight: '600', marginBottom: 12 },
  fullCameraActions: { width: '100%', flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  shutterOuter: { width: 72, height: 72, borderRadius: 36, borderWidth: 4, borderColor: '#fff', alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(255,255,255,0.18)' },
  shutterInner: { width: 56, height: 56, borderRadius: 28, backgroundColor: '#fff' },
  fullCameraDoneBtn: { minWidth: 84, paddingHorizontal: 14, paddingVertical: 10, borderRadius: 22, backgroundColor: '#16a34a', alignItems: 'center' },
  fullCameraDoneText: { color: '#fff', fontSize: 13, fontWeight: '800' },
  cameraViewArea: { backgroundColor: '#020617' },
  nativeCamera: { width: '100%', height: '100%' },
  cameraOverlayControls: { position: 'absolute', left: 0, right: 0, bottom: 0, alignItems: 'center', padding: 10, backgroundColor: 'rgba(2,6,23,0.45)' },
  cameraOverlayText: { color: '#fff', fontSize: 11, fontWeight: '700', textAlign: 'center', marginBottom: 6 },
  inlineCaptureBtn: { borderRadius: 20, paddingHorizontal: 18, paddingVertical: 9, backgroundColor: '#9C2007' },
  inlineCaptureText: { color: '#fff', fontSize: 12, fontWeight: '800' },
  nativeProcessingStage: { position: 'absolute', left: -10000, top: 0, backgroundColor: '#fff', overflow: 'hidden' },
  nativeProcessingImage: { width: '100%', height: '100%' },

  // Native utilities / enhancement panel
  utilityRow: { flexDirection: 'row', flexWrap: 'nowrap', gap: 8, justifyContent: 'space-between', alignItems: 'center', marginTop: 10 },
  utilBtn: { borderWidth: 1, borderColor: '#ccc', backgroundColor: '#fff', borderRadius: 4, paddingHorizontal: 12, paddingVertical: 6 },
  utilBtnActive: { backgroundColor: '#e0e7ff', borderColor: '#c7d2fe' },
  utilBtnText: { color: '#333', fontSize: 12, fontWeight: '500' },
  enhanceSliderPanel: { backgroundColor: '#eef2f7', borderWidth: 1, borderColor: '#cbd5e1', borderRadius: 6, paddingHorizontal: 12, paddingVertical: 8, marginTop: 10 },
  nativeEnhanceButtons: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, justifyContent: 'center', marginBottom: 6 },
  nativeEnhanceBtn: { borderWidth: 1, borderColor: '#1e3a5f', borderRadius: 5, backgroundColor: '#fff', paddingHorizontal: 9, paddingVertical: 6 },
  nativeEnhanceBtnActive: { backgroundColor: '#d4edda' },
  nativeEnhanceText: { color: '#1e3a5f', fontSize: 10, fontWeight: '700' },
  enhanceSliderRow: { flexDirection: 'row', alignItems: 'center', gap: 10, marginVertical: 3 },
  enhanceSliderLabel: { minWidth: 110, color: '#334155', fontSize: 11, fontWeight: '700' },
  stepBtn: { backgroundColor: '#1e3a5f', borderRadius: 4, paddingHorizontal: 12, paddingVertical: 6, marginHorizontal: 4 },
  stepBtnText: { color: '#ffffff', fontSize: 11, fontWeight: '700' },

  // Modals
  modal: { flex: 1, backgroundColor: 'rgba(2,6,23,0.9)', padding: 16, justifyContent: 'center' },
  close: { color: '#fff', fontSize: 14, fontWeight: '800', alignSelf: 'flex-end', padding: 8 },
  largePreview: { width: '100%', height: '80%' },
});

export default React.memo(UploaderScreen);
