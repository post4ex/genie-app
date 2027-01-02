import React, { useState, useEffect, useMemo, useRef, useCallback, forwardRef, memo, useImperativeHandle } from 'react';
import {
  StyleSheet, Text, View, ScrollView, FlatList, TextInput, TouchableOpacity, Pressable,
  Alert, Modal, useWindowDimensions,
  KeyboardAvoidingView, Platform, Keyboard, BackHandler, findNodeHandle
} from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { COLORS } from '../styles/theme';
import GradientText from '../components/GradientText';
import PageHeader from '../components/PageHeader';
import Tray from '../components/Tray';
import Button from '../components/Button';
import Dropdown from '../components/Dropdown';
import DatePickerModal from '../components/DatePickerModal';
import SegmentedToggle from '../components/SegmentedToggle';
import { useOtpGate } from '../components/OtpGate';
import { useToast } from '../components/Toast';
import LoadingOverlay, { useLoadingOverlay } from '../components/LoadingOverlay';
import StyledTable from '../components/StyledTable';
import SearchBar from '../components/SearchBar';
import ListItem from '../components/ListItem';
import FilterModal from '../components/FilterModal';
import Icon, { GradientGlyph, GradientIcon } from '../components/icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { CameraView, useCameraPermissions } from 'expo-camera';
import { startWebBarcodeScan } from '../utils/web-barcode';

// GENIE_WEB parity — reuse the exact shared engines instead of inlined copies
// (Point 2 & 13: single source of truth with GENIE_WEB utils/calculations.js etc.)
import { getHelperTableData, calculateFreight, calculateAllCharges, recalculateAllBoxWeights } from '../utils/calculations';
import { generateInvoiceId } from '../utils/invoice-utils';
import { detectCarrierFromAWB, detectProductFromAWB, detectProductCode } from '../utils/awb-detect';
import { searchPin } from '../utils/searchpin';
import { getMetadata, setMetadata, getSession } from '../core/storage';
import { API_BASE, ROLE_LEVELS } from '../core/config';
import { calculateCarrierBuyCost } from '../utils/carrier-calc';
import { calculateIntlFreight } from '../utils/intl-calculations';
import * as Print from 'expo-print';
import * as docgen from '../utils/docgen.js';
import { InputValidator } from '../utils/input-validator';

// Brand accent for section trays + page title (modal/status BRAND parity).
const BOOK_GRAD = ['#9C2007', '#f59e0b'];

// Multi-flag Segmented Toggle row matching the app's SegmentedToggle language
const PaymentSegmentedToggle = ({ options = [], colors = BOOK_GRAD }) => (
  <View style={styles.segGroup}>
    {options.map((item) => {
      const active = Boolean(item.value);
      return (
        <Pressable
          key={item.key}
          onPress={() => !item.disabled && item.onChange(!active)}
          disabled={item.disabled}
          accessibilityRole="tab"
          accessibilityState={{ selected: active, disabled: item.disabled }}
          style={({ pressed }) => [
            styles.segBtn,
            styles.segBtnFlex,
            active && (Platform.OS === 'web'
              ? { boxShadow: '0 2px 8px rgba(156,32,7,0.35)' }
              : { shadowColor: colors[0], shadowOpacity: 0.35, shadowRadius: 6, shadowOffset: { width: 0, height: 2 }, elevation: 3 }),
            item.disabled && styles.segDisabled,
            pressed && styles.segPressed,
          ]}
        >
          {active ? (
            <LinearGradient
              colors={colors}
              start={{ x: 0, y: 0 }}
              end={{ x: 1, y: 1 }}
              style={styles.segItem}
            >
              <Text style={styles.segTextActive} numberOfLines={1}>
                {item.label}
              </Text>
            </LinearGradient>
          ) : (
            <View style={styles.segItem}>
              <Text style={styles.segText} numberOfLines={1}>
                {item.label}
              </Text>
            </View>
          )}
        </Pressable>
      );
    })}
  </View>
);

const digitsOnlyHelper = (value, maxLength) => String(value || '').replace(/\D/g, '').slice(0, maxLength);
const decimalOnlyHelper = (value) => {
  const cleaned = String(value || '').replace(/[^0-9.]/g, '');
  const [whole, ...fraction] = cleaned.split('.');
  return fraction.length ? `${whole}.${fraction.join('')}` : whole;
};

// Isolated memoized box-dimension entry so typing in PCS/WT/L/B/H only
// re-renders these 5 inputs instead of the full BookOrderScreen tree.
const BoxDimsEntry = memo(forwardRef(({
  boxMode,
  isMainDetailsComplete,
  onAddBox,
  ensureInputVisible,
  focusNextIfFilled,
}, ref) => {
  const [pcsCount, setPcsCount] = useState('1');
  const [boxWgt, setBoxWgt] = useState('');
  const [boxLength, setBoxLength] = useState('');
  const [boxBreadth, setBoxBreadth] = useState('');
  const [boxHeight, setBoxHeight] = useState('');

  const pcsCountInputRef = useRef(null);
  const boxWeightInputRef = useRef(null);
  const boxLengthInputRef = useRef(null);
  const boxBreadthInputRef = useRef(null);
  const boxHeightInputRef = useRef(null);

  const resetInputs = useCallback(() => {
    setBoxWgt('');
    setBoxLength('');
    setBoxBreadth('');
    setBoxHeight('');
    setPcsCount('1');
  }, []);

  useImperativeHandle(ref, () => ({
    getWeightInputRef: () => boxWeightInputRef,
    getDraftWeight: () => parseFloat(boxWgt) || 0,
    hasDraft: () => Boolean(boxWgt.trim() || boxLength.trim() || boxBreadth.trim() || boxHeight.trim()),
    clear: resetInputs,
  }), [boxWgt, boxLength, boxBreadth, boxHeight, resetInputs]);

  const submit = () => {
    onAddBox({
      w: parseFloat(boxWgt) || 0,
      l: parseFloat(boxLength) || 0,
      b: parseFloat(boxBreadth) || 0,
      h: parseFloat(boxHeight) || 0,
      pcsMultiplier: boxMode === 'Multi' ? (parseInt(pcsCount, 10) || 1) : 1,
      onReset: resetInputs,
    });
  };

  return (
    <View style={styles.boxTableWrap}>
      <View style={styles.boxTable}>
        {boxMode === 'Multi' ? (
          <View style={[styles.boxTableCell, { flex: 0.85 }]}>
            <Text style={styles.boxCellLabel}>PCS</Text>
            <TextInput
              ref={pcsCountInputRef}
              onFocus={() => ensureInputVisible(pcsCountInputRef)}
              editable={isMainDetailsComplete}
              style={[styles.boxCellInput, !isMainDetailsComplete && styles.inputDisabled, { color: '#8b5cf6' }]}
              placeholder="1"
              placeholderTextColor="#94a3b8"
              keyboardType="numeric"
              value={pcsCount}
              onChangeText={(t) => setPcsCount(digitsOnlyHelper(t, 4))}
              returnKeyType="next"
              blurOnSubmit={false}
              onSubmitEditing={() => focusNextIfFilled(pcsCount, boxWeightInputRef)}
            />
          </View>
        ) : null}

        <View style={styles.boxTableCell}>
          <Text style={styles.boxCellLabel}>WT (KG)</Text>
          <TextInput
            ref={boxWeightInputRef}
            onFocus={() => ensureInputVisible(boxWeightInputRef)}
            editable={isMainDetailsComplete}
            style={[styles.boxCellInput, !isMainDetailsComplete && styles.inputDisabled]}
            placeholder="0.0"
            placeholderTextColor="#94a3b8"
            keyboardType="numeric"
            value={boxWgt}
            onChangeText={(t) => setBoxWgt(decimalOnlyHelper(t))}
            returnKeyType="next"
            blurOnSubmit={false}
            onSubmitEditing={() => focusNextIfFilled(boxWgt, boxLengthInputRef)}
          />
        </View>

        <View style={styles.boxTableCell}>
          <Text style={styles.boxCellLabel}>L (CM)</Text>
          <TextInput
            ref={boxLengthInputRef}
            onFocus={() => ensureInputVisible(boxLengthInputRef)}
            editable={isMainDetailsComplete}
            style={[styles.boxCellInput, !isMainDetailsComplete && styles.inputDisabled]}
            placeholder="0"
            placeholderTextColor="#94a3b8"
            keyboardType="numeric"
            value={boxLength}
            onChangeText={(t) => setBoxLength(decimalOnlyHelper(t))}
            returnKeyType="next"
            blurOnSubmit={false}
            onSubmitEditing={() => focusNextIfFilled(boxLength, boxBreadthInputRef)}
          />
        </View>

        <View style={styles.boxTableCell}>
          <Text style={styles.boxCellLabel}>B (CM)</Text>
          <TextInput
            ref={boxBreadthInputRef}
            onFocus={() => ensureInputVisible(boxBreadthInputRef)}
            editable={isMainDetailsComplete}
            style={[styles.boxCellInput, !isMainDetailsComplete && styles.inputDisabled]}
            placeholder="0"
            placeholderTextColor="#94a3b8"
            keyboardType="numeric"
            value={boxBreadth}
            onChangeText={(t) => setBoxBreadth(decimalOnlyHelper(t))}
            returnKeyType="next"
            blurOnSubmit={false}
            onSubmitEditing={() => focusNextIfFilled(boxBreadth, boxHeightInputRef)}
          />
        </View>

        <View style={[styles.boxTableCell, styles.boxTableCellLast]}>
          <Text style={styles.boxCellLabel}>H (CM)</Text>
          <TextInput
            ref={boxHeightInputRef}
            onFocus={() => ensureInputVisible(boxHeightInputRef)}
            editable={isMainDetailsComplete}
            style={[styles.boxCellInput, !isMainDetailsComplete && styles.inputDisabled]}
            placeholder="0"
            placeholderTextColor="#94a3b8"
            keyboardType="numeric"
            value={boxHeight}
            onChangeText={(t) => setBoxHeight(decimalOnlyHelper(t))}
            returnKeyType="done"
            onSubmitEditing={submit}
          />
        </View>
      </View>

      <Button
        variant="primary"
        size="md"
        icon="plus"
        iconOnly
        disabled={!isMainDetailsComplete}
        onPress={submit}
        accessibilityLabel="Add Box"
      />
    </View>
  );
}));

const MONTH_NAMES = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

const DEFAULT_MODES = [
  { code: 'S', name: 'Surface', volIngr: 4700 },
  { code: 'A', name: 'Air', volIngr: 5000 },
  { code: 'E', name: 'Express', volIngr: 5000 },
  { code: 'C', name: 'Cargo', volIngr: 4700 }
];

const DEFAULT_CARRIERS = [
  { code: 'DELHIVERY', name: 'Delhivery' },
  { code: 'BLUEDART', name: 'Blue Dart' },
  { code: 'DTDC', name: 'DTDC Express' },
  { code: 'TRACKON', name: 'Trackon Couriers' },
  { code: 'PROFESSIONAL', name: 'The Professional Couriers' },
  { code: 'SAFEXPRESS', name: 'Safexpress' },
  { code: 'SPOTON', name: 'Spoton Logistics' },
  { code: 'SPEEDPOST', name: 'India Post Speed Post' }
];

const DOX_SIZES = {
  DL: { l: 22, b: 11 },
  A4: { l: 32, b: 25 },
  BG: { l: 40, b: 30 }
};

// BookIntl shipment-type strip (web BookIntl.html input[name="intl_shipment_type"]).
// Value '2' (Courier Document) is implied by the Dox flag, exactly like web.
const INTL_SHIPMENT_TYPES = [
  { id: '1', label: 'Parcel / Sample' },
  { id: '4', label: 'Commercial' },
  { id: '5', label: 'Cargo Commercial' },
  { id: '6', label: 'E-commerce' },
  { id: '7', label: 'CSB V' },
  { id: '8', label: 'Fair & Exhibition' },
];

// Web rate tables and mode availability flags use the canonical Z1…Z14
// column names. Contacts may contain a numeric or padded legacy value, so
// normalize it once at the screen boundary before lookup, validation, or send.
const normalizeZone = (value) => {
  if (value == null || String(value).trim() === '') return '';
  const raw = String(value).trim().toUpperCase();
  const match = raw.match(/^Z?(\d+)$/);
  if (!match) return '';
  const number = Number(match[1]);
  // Only the backend's defined rate columns are valid. Treat Z15+ (or Z0)
  // as unresolved instead of allowing an invalid column into lookup/payloads.
  return number >= 1 && number <= 14 ? `Z${number}` : '';
};

const uppercaseText = (value) => String(value ?? '').toUpperCase();

// Format date into DD-MM-YYYY (e.g. 18-08-2026)
// Web edit-order list parses ORDER_DATE from either a unix second/ms stamp or a
// date string, and formats it as DD-MM-YY. Keep both helpers at module scope so
// the list and the default month window compare exactly the same values.
const parseOrderDateValue = (val) => {
  if (val == null || val === '') return null;
  const n = Number(val);
  const d = new Date(!isNaN(n) && n > 0 ? (n < 1e12 ? n * 1000 : n) : val);
  return isNaN(d.getTime()) ? null : d;
};

const formatShortOrderDate = (val) => {
  const d = parseOrderDateValue(val);
  if (!d) return '';
  return `${String(d.getDate()).padStart(2, '0')}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getFullYear()).slice(-2)}`;
};

const formatYmdLocal = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

const formatDateDisplay = (dateStr) => {
  if (!dateStr) return 'Select Date';
  if (/^\d{2}-\d{2}-\d{4}$/.test(dateStr)) return dateStr;
  const parts = String(dateStr).split('-');
  if (parts.length === 3 && parts[0].length === 4) {
    return `${parts[2]}-${parts[1]}-${parts[0]}`;
  }
  return dateStr;
};

export default memo(function BookOrderScreen({
  bookForm = {}, setBookForm, onBookOrder, bookingLoading,
  b2b2cMap = {}, b2bList = [], carriersMap = {}, modesMap = {}, ratesMap = {}, branchesMap = {},
  orders = [], productsMap = {}, multiboxMap = {},
  token = '', apiBase = '', user = null, onContactCreated = null, editOrder = null, onEditDone = null,
  onOpenUploader = null, onBackHome = null, isActive = true
}) {
  const insets = useSafeAreaInsets();
  const showToast = useToast();
  const { showOverlay, hideOverlay } = useLoadingOverlay();

  useEffect(() => {
    const raf = requestAnimationFrame(() => hideOverlay());
    return () => cancelAnimationFrame(raf);
  }, [bookingType, editRef, hideOverlay]);

  useEffect(() => {
    if (acSaving) {
      showOverlay('Saving contact...', 15000);
    } else {
      const raf = requestAnimationFrame(() => hideOverlay());
      return () => cancelAnimationFrame(raf);
    }
    return undefined;
  }, [acSaving, showOverlay, hideOverlay]);
  const otpGate = useOtpGate({ apiBase, token, user });

  // --- 1. Top Section Local States ---
  const [orderDate, setOrderDate] = useState(new Date().toISOString().split('T')[0]);
  const [orderDateModalVisible, setOrderDateModalVisible] = useState(false);

  const [clientCode, setClientCode] = useState(bookForm.code || '');
  const { width: windowWidth, height: windowHeight } = useWindowDimensions();
  const isCompactMobile = windowWidth < 640;

  // Web starts both selectors empty. In particular, do not treat App's legacy
  // display-only `bookForm.carrier` default as a real carrier selection.
  const [selectedMode, setSelectedMode] = useState(bookForm.mode || '');
  const [selectedCarrier, setSelectedCarrier] = useState('');

  // Form Locking state (GENIE_WEB isBookingLocked / wasModeUnlocked)
  const [isFormLocked, setIsFormLocked] = useState(false);
  const [modeTemporarilyUnlocked, setModeTemporarilyUnlocked] = useState(false);
  const [needsModeSelection, setNeedsModeSelection] = useState(false);
  const [lastBookedOrder, setLastBookedOrder] = useState(null);
  const [bookingType, setBookingType] = useState('domestic'); // 'domestic' | 'global' | 'edit'
  const [flagReverse, setFlagReverse] = useState(false);
  const [flagImport, setFlagImport] = useState(false);
  const isGlobalBooking = bookingType === 'global';

  // ── Global (BookIntl) state ──
  const [shipmentType, setShipmentType] = useState('1');
  const [intlRates, setIntlRates] = useState([]);
  const [intlRatesFetching, setIntlRatesFetching] = useState(false);
  const [intlRatesError, setIntlRatesError] = useState('');
  const [intlRateSeq, setIntlRateSeq] = useState(0);
  const intlRatesKeyRef = useRef('');
  const retryIntlRates = () => { intlRatesKeyRef.current = ''; setIntlRateSeq(s => s + 1); };

  // Normalize B2B Customers Array
  const clientsArray = useMemo(() => {
    return Array.isArray(b2bList) ? b2bList : Object.values(b2bList || {});
  }, [b2bList]);

  const activeClient = useMemo(() => {
    if (clientCode) {
      const found = clientsArray.find(c => (c.CODE || c.UID || '') === clientCode);
      if (found) return found;
    }
    return null;
  }, [clientsArray, clientCode]);

  const selectedClientName = activeClient ? (activeClient.B2B_NAME || activeClient.NAME || activeClient.CODE || '') : (clientCode || '');

  // Normalize B2B2C Contacts List
  const contactsList = useMemo(() => {
    if (!b2b2cMap) return [];
    return Array.isArray(b2b2cMap) ? b2b2cMap : Object.values(b2b2cMap || {});
  }, [b2b2cMap]);

  // Sender & Receiver Contact Auto-complete State
  const [senderQuery, setSenderQuery] = useState('');
  const [selectedSender, setSelectedSender] = useState(null);

  const [receiverQuery, setReceiverQuery] = useState('');
  const [selectedReceiver, setSelectedReceiver] = useState(null);

  const [destCityInput, setDestCityInput] = useState(bookForm.destCity || '');
  const [destPincodeInput, setDestPincodeInput] = useState(bookForm.destPincode || '');

  // Origin derived from sender (Web: originPincodeInput / origin city from sender contact)
  const [originCityInput, setOriginCityInput] = useState('');
  const [originPincodeInput, setOriginPincodeInput] = useState('');

  // Edit mode (Web: prefillEditOrder + editOrderRef + edit banner)
  const [editRef, setEditRef] = useState(null);
  // Manual charge overrides in Edit mode (Web EditOrder.html editable cells:
  // display_rate, display_add_rate, display_fright, and 8 otherChargeIds)
  const [manualRate, setManualRate] = useState(null);
  const [manualAddRate, setManualAddRate] = useState(null);
  const [manualFright, setManualFright] = useState(null);
  const [manualCharges, setManualCharges] = useState(null);
  // Edit Order tab (Web: editOrdersListPane — search, filters, invoice lock)
  const [editListQuery, setEditListQuery] = useState('');
  const [editFilterVisible, setEditFilterVisible] = useState(false);
  const [editFilters, setEditFilters] = useState({ start: '', end: '', branch: '', code: '', carrier: '' });
  const [editListError, setEditListError] = useState('');

  // Filter dropdown source values — Web _populateEditFilterDropdowns reads these
  // straight off the ORDERS sheet (branch / customer code / carrier).
  const editFilterOptions = useMemo(() => {
    const uniq = (key) => [...new Set((Array.isArray(orders) ? orders : [])
      .map(o => (o && o[key] != null ? String(o[key]).trim() : ''))
      .filter(Boolean))].sort();
    const opts = (values) => [{ value: '', label: 'All' }, ...values.map(v => ({ value: v, label: v }))];
    return {
      branches: opts(uniq('BRANCH')),
      codes: opts(uniq('CODE')),
      carriers: opts(uniq('CARRIER')),
    };
  }, [orders]);

  // Web _renderEditOrderList: when no search/filter is active the list defaults
  // to the current month, or the previous month when today is within the first
  // 10 days. All active filters deliberately switch that default window off.
  const editFilteredOrders = useMemo(() => {
    const q = String(editListQuery || '').trim().toLowerCase();
    const f = editFilters || {};
    const isAnyFilter = Boolean(q || f.start || f.end || f.branch || f.code || f.carrier);
    let startDate = f.start || '';
    const endDate = f.end || '';
    if (!isAnyFilter) {
      const today = new Date();
      const firstDay = today.getDate() <= 10
        ? new Date(today.getFullYear(), today.getMonth() - 1, 1)
        : new Date(today.getFullYear(), today.getMonth(), 1);
      startDate = formatYmdLocal(firstDay);
    }

    const getContact = (uid) => {
      if (!uid) return null;
      return b2b2cMap[uid]
        || contactsList.find(c => c && (c.UID === uid || c.CODE === uid))
        || null;
    };

    const startMs = startDate ? new Date(`${startDate}T00:00:00`).getTime() : null;
    const endMs = endDate ? new Date(`${endDate}T23:59:59.999`).getTime() : null;

    return (Array.isArray(orders) ? orders : [])
      .filter(o => {
        if (!o || !o.REFERENCE) return false;
        const od = parseOrderDateValue(o.ORDER_DATE);
        if (!od) return false;
        if (startMs != null && od.getTime() < startMs) return false;
        if (endMs != null && od.getTime() > endMs) return false;
        if (f.branch && o.BRANCH !== f.branch) return false;
        if (f.code && o.CODE !== f.code) return false;
        if (f.carrier && o.CARRIER !== f.carrier) return false;
        if (!q) return true;
        const cnorObj = getContact(o.CONSIGNOR);
        const cneeObj = getContact(o.CONSIGNEE);
        const cnor = cnorObj?.NAME || o.CONSIGNOR || '';
        const cnee = cneeObj?.NAME || o.CONSIGNEE || '';
        return [
          o.REFERENCE, o.AWB_NUMBER, o.INVOICE_ID, o.INV_NUMBER,
          o.CODE, cnor, cnee,
          cneeObj?.CITY || o.DEST_CITY,
          cneeObj?.PINCODE || o.DEST_PINCODE,
          cnorObj?.CITY || o.ORIGIN_CITY,
        ].some(v => String(v || '').toLowerCase().includes(q));
      })
      .sort((a, b) => {
        const at = parseOrderDateValue(a.ORDER_DATE)?.getTime() || 0;
        const bt = parseOrderDateValue(b.ORDER_DATE)?.getTime() || 0;
        return bt - at;
      });
  }, [orders, editListQuery, editFilters, b2b2cMap, contactsList]);

  const editActiveFilterCount = useMemo(() => {
    const f = editFilters || {};
    return [f.start, f.end, f.branch, f.code, f.carrier].filter(Boolean).length;
  }, [editFilters]);

  const [bookingMessage, setBookingMessage] = useState('');
  const [bookingMessageKind, setBookingMessageKind] = useState('info'); // 'info' | 'success' | 'error' | 'warn'

  // ── Booking transactions log — every submit attempt (booked / pending / error) ──
  const [bookingTxns, setBookingTxns] = useState([]);
  const txnLoadedRef = useRef(false);

  useEffect(() => {
    (async () => {
      try {
        const raw = await getMetadata('booking_txn');
        if (raw) setBookingTxns(JSON.parse(raw));
      } catch (_) {}
      finally { txnLoadedRef.current = true; }
    })();
  }, []);

  // Persist whenever the log changes (survives tab switches / app restarts).
  // Guarded so the mount-time run can't wipe saved history before it loads.
  useEffect(() => {
    if (txnLoadedRef.current) setMetadata('booking_txn', JSON.stringify(bookingTxns));
  }, [bookingTxns]);

  const recordBookingTxn = (txn) => {
    setBookingTxns((prev) => [txn, ...prev].slice(0, 15));
  };

  const clearBookingTxns = () => setBookingTxns([]);

  // AWB pattern hint (Web: validateAwbPattern)
  const [awbHint, setAwbHint] = useState(null); // { text, kind }
  const [ewayInlineError, setEwayInlineError] = useState('');

  // Mode revalidation message (Web: modeChangeMessage)
  const [modeChangeMsg, setModeChangeMsg] = useState('');

  // Web parity (revalidateMode): once the user explicitly picks a mode, stop auto-switching it
  const [userMadeInitialModeChoice, setUserMadeInitialModeChoice] = useState(false);
  // Race guard for async pincode lookup in Add Contact
  const acPinLatest = useRef('');
  // Tracks last auto-appended " - <CITY>" suffix on Add Contact name input
  const acAutoNameSuffix = useRef('');

  // Add Contact modal (Web: book-order-add-contact.js)
  const [buyCostVisible, setBuyCostVisible] = useState(false); // Manager+ carrier cost breakdown
  const [addContactVisible, setAddContactVisible] = useState(false);
  const [acKeyboardOpen, setAcKeyboardOpen] = useState(false);
  const [acKeyboardHeight, setAcKeyboardHeight] = useState(0);
  const [addContactType, setAddContactType] = useState('sender'); // 'sender' | 'receiver'
  const [acSaving, setAcSaving] = useState(false);
  const [acError, setAcError] = useState('');
  const [acEditingContact, setAcEditingContact] = useState(null);
  const [acForm, setAcForm] = useState({ name: '', mobile: '', pincode: '', address: '', email: '', gstin: '', pan: '', aadhaar: '', carrier: '', global: false, country: 'INDIA', countryCode: '', city: '', state: '' });
  const [acCountryResults, setAcCountryResults] = useState([]);
  const [acCountryMeta, setAcCountryMeta] = useState(null);
  const [acPinResult, setAcPinResult] = useState(null); // { found, city, state, stateCode, gstCode, zone, oda, tat fields, manualZone }
  const [acPinStatus, setAcPinStatus] = useState(''); // '' | '…' | '✔' | '✖' | '⚠'
  const acNameInputRef = useRef(null);
  const acMobileInputRef = useRef(null);
  const acPincodeInputRef = useRef(null);
  const acZoneInputRef = useRef(null);
  const acAddressInputRef = useRef(null);
  const acEmailInputRef = useRef(null);
  const acGstinInputRef = useRef(null);
  const acPanInputRef = useRef(null);
  const acAadhaarInputRef = useRef(null);
  const acCountryInputRef = useRef(null);
  const acCarrierInputRef = useRef(null);
  const acCityInputRef = useRef(null);
  const acStateInputRef = useRef(null);
  const acOdaInputRef = useRef(null);
  const acExpressTatInputRef = useRef(null);
  const acAirlineTatInputRef = useRef(null);
  const acSurfaceTatInputRef = useRef(null);
  const acPremiumTatInputRef = useRef(null);
  const acScrollViewRef = useRef(null);
  const acScrollContentRef = useRef(null);
  const acFocusedInputRef = useRef(null);

  // Web parity: auto-select client if only 1 client is available
  useEffect(() => {
    if (!clientCode && clientsArray.length === 1) {
      handleSelectClient(clientsArray[0]);
    }
  }, [clientsArray, clientCode]);

  // --- Handle Customer Selection (Web: handleCustomerSelectionChange) ---
  const handleSelectClient = (client) => {
    const code = client.CODE || client.UID || '';
    setClientCode(code);

    // Autofill default product if client has PRODUCT
    setProdName(client.PRODUCT || '');

    // Reset sender
    setSelectedSender(null);
    setSenderQuery('');
    setOriginPincodeInput('');
    setOriginCityInput('');

    // Reset receiver
    setSelectedReceiver(null);
    setReceiverQuery('');
    setDestCityInput('');
    setDestPincodeInput('');
    setSelectedCarrier('');
    setModeTemporarilyUnlocked(false);
    setUserMadeInitialModeChoice(false);

    // New matching logic: check B2B2C_TYPE ('CONSIGNOR' or 'CONSIGNEE') and match strictly by B2B2C_CODE.
    // No fallback to name, none/blank does not autofill.
    const b2b2cType = (client.B2B2C_TYPE || '').toUpperCase().trim();
    const b2b2cCode = (client.B2B2C_CODE || '').trim();
    const effectiveType = (!isGlobalBooking && flagReverse) || (isGlobalBooking && flagImport)
      ? (b2b2cType === 'CONSIGNOR' ? 'CONSIGNEE' : b2b2cType === 'CONSIGNEE' ? 'CONSIGNOR' : '')
      : b2b2cType;

    if (b2b2cCode && contactsList.length > 0) {
      const contactDetails = contactsList.find(c => (c.UID || '') === b2b2cCode);
      if (contactDetails) {
        if (effectiveType === 'CONSIGNOR') {
          setSelectedSender(contactDetails);
          setSenderQuery(uppercaseText(contactDetails.NAME || ''));
          if (contactDetails.PINCODE) setOriginPincodeInput(String(contactDetails.PINCODE));
          if (contactDetails.CITY) setOriginCityInput(uppercaseText(contactDetails.CITY));
          focusInput(receiverInputRef);
        } else if (effectiveType === 'CONSIGNEE') {
          setSelectedReceiver(contactDetails);
          setReceiverQuery(uppercaseText(contactDetails.NAME || ''));
          if (contactDetails.PINCODE) setDestPincodeInput(String(contactDetails.PINCODE));
          if (contactDetails.CITY) setDestCityInput(uppercaseText(contactDetails.CITY));
          if (contactDetails.CARRIER) setSelectedCarrier(String(contactDetails.CARRIER).trim());
          focusInput(senderInputRef);
        }
      } else {
        focusInput(senderInputRef);
      }
    } else {
      focusInput(senderInputRef);
    }

    // Web parity (handleCustomerSelectionChange): default mode = Express when not editing
    if (!editRef) {
      const expressOption = MODE_OPTIONS_LIST.find(m => (m.name || '').toUpperCase() === 'EXPRESS') || MODE_OPTIONS_LIST.find(m => (m.rawObj?.MODE || '').toUpperCase() === 'EXPRESS');
      if (expressOption) setSelectedMode(expressOption.code);
      else if (!selectedMode) setSelectedMode('E');
    }
  };

  // Web parity (setupAutocomplete sender): selecting a sender fills origin pincode
  const handleSelectSender = (contact) => {
    setSelectedSender(contact);
    setSenderQuery(uppercaseText(contact.NAME || ''));
    if (contact.PINCODE) setOriginPincodeInput(String(contact.PINCODE));
    if (contact.CITY) setOriginCityInput(uppercaseText(contact.CITY));
    if (!isGlobalBooking && flagReverse) {
      const rawCarrier = String(contact.CARRIER || '').trim();
      const matched = CARRIER_OPTIONS_LIST.find(c => c.code.toUpperCase() === rawCarrier.toUpperCase());
      setSelectedCarrier(matched ? matched.code : rawCarrier);
      setModeTemporarilyUnlocked(false);
      setNeedsModeSelection(false);
    }
    focusInput(receiverInputRef);
  };

  // Web parity (populateModeDropdown(zone)): mode is available only when zone key === 'Y'
  // (exactly like web's `!zone || mode[zone] === 'Y'` — missing zone key means unavailable)
  const isModeAvailableForZone = (modeObj) => {
    // BookIntl keeps every mode selectable (the intl rate engine needs only
    // VOL_INGR/SHORT); zone columns are Indian domestic zones.
    if (isGlobalBooking) return true;
    const rateParty = flagReverse ? selectedSender : selectedReceiver;
    const zone = normalizeZone(rateParty?.ZONE);
    if (!zone || !modeObj || !modeObj.rawObj) return true;
    return modeObj.rawObj[zone] === 'Y';
  };

  // Web parity (transportTypeSelect change): changing mode recalculates all box weights
  // with the NEW mode's VOL_INGR (renderMultiboxTable). This is invoked only after
  // the user explicitly chooses a mode.
  const recomputeBoxesForMode = (volIngr) => {
    if (boxes.length === 0) return;
    const mapped = boxes.map(b => ({ actualWeight: b.WEIGHT, length: b.LENGTH, breadth: b.BREADTH, height: b.HIGHT }));
    recalculateAllBoxWeights(mapped, volIngr);
    setBoxes(mapped.map((b, i) => ({
      BOX_NUM: i + 1,
      WEIGHT: b.actualWeight,
      LENGTH: b.length,
      BREADTH: b.breadth,
      HIGHT: b.height,
      VOLUME: b.volWeight,
      CHG_WT: b.chargeWeight
    })));
  };

  // Web parity (transportTypeSelect change): changing mode recalculates all box weights,
  // and marks the mode as user-chosen so revalidation stops auto-switching it
  const handleSelectMode = (modeObj) => {
    setSelectedMode(modeObj.code);
    // Any explicit choice is remembered, including a choice made during the
    // web-style temporary unlock after zone revalidation. It must not later be
    // auto-reverted by weight revalidation.
    setUserMadeInitialModeChoice(true);
    setModeTemporarilyUnlocked(false);
    setNeedsModeSelection(false);
    recomputeBoxesForMode(modeObj.volIngr);
    // Carrier selection is user-initiated only. Do not interrupt box/product
    // entry with a second popup after a mode choice.
    if (selectedCarrier) focusInput(boxEntryRef.current?.getWeightInputRef?.());
  };

  // Filtered Senders matching customer code (strictly requires clientCode)
  const filteredSenders = useMemo(() => {
    if (!clientCode || !senderQuery || selectedSender) return [];
    const q = senderQuery.toLowerCase();
    return contactsList.filter(c => {
      const matchCust = c.CODE === clientCode;
      const matchText = (c.NAME || '').toLowerCase().includes(q) || (c.MOBILE || '').includes(q);
      return matchCust && matchText;
    }).slice(0, 5);
  }, [senderQuery, selectedSender, contactsList, clientCode]);

  // Filtered Receivers matching customer code (strictly requires clientCode)
  const filteredReceivers = useMemo(() => {
    if (!clientCode || !receiverQuery || selectedReceiver) return [];
    const q = receiverQuery.toLowerCase();
    return contactsList.filter(c => {
      const matchCust = c.CODE === clientCode;
      const matchText = (c.NAME || '').toLowerCase().includes(q) || (c.MOBILE || '').includes(q) || (c.CITY || '').toLowerCase().includes(q);
      return matchCust && matchText;
    }).slice(0, 5);
  }, [receiverQuery, selectedReceiver, contactsList, clientCode]);

  // Auto-reveal Consignor & Consignee autocomplete dropdowns above soft keyboard
  useEffect(() => {
    if (senderQuery && !selectedSender && clientCode) {
      ensureInputVisible(senderInputRef, true);
    }
  }, [senderQuery, selectedSender, clientCode]);

  useEffect(() => {
    if (receiverQuery && !selectedReceiver && clientCode) {
      ensureInputVisible(receiverInputRef, true);
    }
  }, [receiverQuery, selectedReceiver, clientCode]);

  // Handle Receiver Selection (Web: autofill carrier, city, pincode, zone modes)
  const handleSelectReceiver = (contact) => {
    setSelectedReceiver(contact);
    setReceiverQuery(uppercaseText(contact.NAME || ''));
    if (contact.PINCODE) setDestPincodeInput(String(contact.PINCODE));
    if (contact.CITY) setDestCityInput(uppercaseText(contact.CITY));
    // Web assigns the rate-party contact's carrier value (Consignor in Reverse,
    // Consignee in Forward), including blank.
    if (!isGlobalBooking && !flagReverse) {
      const rawCarrier = String(contact.CARRIER || '').trim();
      const matched = CARRIER_OPTIONS_LIST.find(c => c.code.toUpperCase() === rawCarrier.toUpperCase());
      setSelectedCarrier(matched ? matched.code : rawCarrier);
      setModeTemporarilyUnlocked(false);
      setNeedsModeSelection(false);
    } else if (isGlobalBooking) {
      setSelectedCarrier('');
      setModeTemporarilyUnlocked(false);
      setNeedsModeSelection(false);
    }
    // Destination city/pincode are derived and hidden. Continue directly to
    // box entry only when it is actually editable. If the rate party has no
    // carrier, the carrier selector remains available for an explicit choice;
    // never try to focus a disabled weight input.
    const activeCarrier = (!isGlobalBooking && flagReverse)
      ? selectedCarrier
      : (isGlobalBooking ? '' : String(contact.CARRIER || '').trim());
    if (clientCode && selectedSender?.UID && selectedMode && activeCarrier) {
      focusInput(boxEntryRef.current?.getWeightInputRef?.());
    }
  };

  // Check if main details are complete (Web: areMainDetailsComplete)
  const isMainDetailsComplete = useMemo(() => {
    const hasClient = !!clientCode;
    // Match the web's areMainDetailsComplete(): typed text alone is not a
    // valid contact selection and must not be sent as a booked contact.
    const hasSender = !!selectedSender?.UID;
    const hasReceiver = !!selectedReceiver?.UID;
    const hasMode = !!selectedMode;
    const hasCarrier = !!selectedCarrier;
    // BookIntl gates weight/product entry on party details only — the intl
    // carrier is fetched AFTER box+product exist, so requiring a carrier here
    // would deadlock the Global tab.
    if (isGlobalBooking) return hasClient && hasSender && hasReceiver;
    return hasClient && hasSender && hasReceiver && hasMode && hasCarrier;
  }, [clientCode, selectedSender, senderQuery, selectedReceiver, receiverQuery, selectedMode, selectedCarrier, isGlobalBooking]);

  // Mode & Carrier Options List
  const MODE_OPTIONS_LIST = useMemo(() => {
    if (modesMap && Object.keys(modesMap).length > 0) {
      return Object.entries(modesMap).map(([k, v]) => ({
        // MODES is keyed by SHORT in the web. Prefer the record's SHORT field
        // so a legacy storage key cannot change the rate UID or freight mode.
        code: typeof v === 'object' && v?.SHORT ? String(v.SHORT).trim() : String(k).trim(),
        name: typeof v === 'string' ? v : (v.MODE || v.NAME || k),
        volIngr: parseFloat(v.VOL_INGR) || 5000,
        minWt: parseFloat(v.MIN_WT) || 0,
        rawObj: v
      }));
    }
    return DEFAULT_MODES;
  }, [modesMap]);

  const CARRIER_OPTIONS_LIST = useMemo(() => {
    if (carriersMap && Object.keys(carriersMap).length > 0) {
      return Object.entries(carriersMap).map(([k, v]) => {
        const code = (typeof v === 'object' && v?.COMPANY_CODE) ? String(v.COMPANY_CODE).trim() : String(k).trim();
        const name = (typeof v === 'object' && v?.COMPANY_NAME) ? String(v.COMPANY_NAME).trim() : (typeof v === 'string' ? v : code);
        return {
          code,
          name,
          rawObj: v
        };
      });
    }
    return DEFAULT_CARRIERS;
  }, [carriersMap]);

  // ── Shared Dropdown option lists (client / mode / carrier) ──
  const clientOptions = useMemo(() => clientsArray
    .map(c => ({
      value: c.CODE || c.UID || '',
      label: c.B2B_NAME || c.NAME || 'Unnamed Client',
      sublabel: c.CODE ? `Code: ${c.CODE}` : undefined,
    }))
    .filter(o => o.value), [clientsArray]);

  const handleClientDropdownChange = (code) => {
    const client = clientsArray.find(c => (c.CODE || c.UID || '') === code);
    if (client) handleSelectClient(client);
  };

  const modeOptions = useMemo(() => MODE_OPTIONS_LIST.map(m => {
    const available = isModeAvailableForZone(m);
    const rateParty = (!isGlobalBooking && flagReverse) ? selectedSender : selectedReceiver;
    const zone = rateParty?.ZONE || '';
    return {
      value: m.code,
      label: m.name,
      sublabel: available ? `Min Wt: ${m.minWt}kg · Divisor: ${m.volIngr}` : `Not available for Zone ${zone || 'N/A'}`,
      badge: available ? m.name.toUpperCase() : 'Unavailable',
      disabled: !available,
    };
  }), [MODE_OPTIONS_LIST, selectedReceiver?.ZONE, selectedSender?.ZONE, flagReverse, isGlobalBooking]);

  const handleModeDropdownChange = (code) => {
    const mode = MODE_OPTIONS_LIST.find(m => m.code === code);
    if (!mode || !isModeAvailableForZone(mode)) return;
    handleSelectMode(mode);
  };

  const carrierOptions = useMemo(() => {
    // Global tab: the carrier list is the live sKart intl rate list, keyed by
    // product_name exactly like BookIntl's carrier_select options.
    if (isGlobalBooking) {
      return intlRates.map(r => ({
        value: r.product_name,
        label: `${r.product_name} — ₹${Number(r.cost || 0).toFixed(2)} (${r.tat_days}d)`,
        sublabel: `Code: ${r.product_code || '—'} · Chg wt ${Number(r.chargeable_weight || 0).toFixed(2)} kg`,
        badge: r.product_code || 'INTL',
      }));
    }
    return CARRIER_OPTIONS_LIST.map(c => ({
      value: c.code,
      label: c.name && c.name !== c.code ? `${c.code} — ${c.name}` : c.code,
      sublabel: c.name && c.name !== c.code ? `Company: ${c.name}` : undefined,
      badge: c.code,
    }));
  }, [CARRIER_OPTIONS_LIST, isGlobalBooking, intlRates]);

  const handleCarrierDropdownChange = (code) => {
    setSelectedCarrier(code);
    focusInput(boxEntryRef.current?.getWeightInputRef?.());
  };

  // Payment Flags & Options
  const [flagDox, setFlagDox] = useState(false);
  const [doxWeight, setDoxWeight] = useState('0.1');
  const [doxType, setDoxType] = useState('DL');

  const [flagPcs, setFlagPcs] = useState(false);
  const [boxMode, setBoxMode] = useState('Single');

  const [flagTopay, setFlagTopay] = useState(bookForm.topay === 'Yes');
  const [flagCod, setFlagCod] = useState(false);
  const [flagFov, setFlagFov] = useState(false);
  const [flagSav, setFlagSav] = useState(false);

  // Additional Options & Notification Checkboxes (Web parity: BookOrder.html)
  const [optFrightZero, setOptFrightZero] = useState(true);
  const [optConsignor, setOptConsignor] = useState(false);
  const [optConsignee, setOptConsignee] = useState(false);
  const [optClient, setOptClient] = useState(false);
  const [optGroups, setOptGroups] = useState(false);

  // Auto-sync all booking checkboxes:
  // - Edit mode OR orderDate older than 1 day => uncheck all boxes
  // - Otherwise => FrightZero = !TOPAY, Consignee = TOPAY || COD,
  //   Consignor = true only if sender mobile is set and NOT in client WP_ALERTS,
  //   Groups/Client follow selected client's WP_GROUP
  useEffect(() => {
    let isOldDate = false;
    if (orderDate) {
      const d = new Date(String(orderDate).trim() + 'T00:00:00');
      if (!isNaN(d.getTime())) {
        const now = new Date();
        const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
        isOldDate = (today - d) > 86400000;
      }
    }
    const isEditMode = bookingType === 'edit' || !!editRef;
    if (isEditMode || isOldDate) {
      setOptFrightZero(false);
      setOptConsignor(false);
      setOptConsignee(false);
      setOptGroups(false);
      setOptClient(false);
      return;
    }
    const isClientConsignee = String(activeClient?.B2B2C_TYPE || '').trim().toUpperCase() === 'CONSIGNEE';
    setOptFrightZero(!flagTopay);
    setOptConsignee(!!(flagTopay || flagCod || isClientConsignee));

    const tail10 = (v) => {
      const digits = String(v || '').replace(/\D/g, '');
      return digits.length >= 10 ? digits.slice(-10) : digits;
    };
    const parseArr = (val) => {
      if (!val) return [];
      if (Array.isArray(val)) return val.map((v) => String(v || '').trim()).filter(Boolean);
      const s = String(val).trim();
      if (!s || s === '[]' || s === 'null' || s === 'undefined') return [];
      if (s.startsWith('[')) {
        try {
          const p = JSON.parse(s);
          if (Array.isArray(p)) return p.map((v) => String(v || '').trim()).filter(Boolean);
        } catch {}
      }
      return s.split(',').map((v) => v.trim()).filter(Boolean);
    };

    const cnorTail = tail10(selectedSender?.MOBILE);
    const alerts = parseArr(activeClient?.WP_ALERTS);
    const cnorInAlerts = !!cnorTail && alerts.some((a) => tail10(a) === cnorTail);
    setOptConsignor(!!cnorTail && !cnorInAlerts);

    if (!activeClient) {
      setOptGroups(false);
      setOptClient(false);
      return;
    }
    const hasGroup = parseArr(activeClient.WP_GROUP).length > 0;
    setOptGroups(hasGroup);
    setOptClient(!hasGroup);
  }, [activeClient, selectedSender, orderDate, bookingType, editRef, flagTopay, flagCod]);

  // Inline E-Way Barcode Scanner State (attached below Product Table)
  const [ewayPermission, requestEwayPermission] = useCameraPermissions();
  const [ewayScanning, setEwayScanning] = useState(false);
  const [ewayScanLine, setEwayScanLine] = useState(10);
  const [ewayScanError, setEwayScanError] = useState('');
  const ewayWebVideoRef = useRef(null);
  const ewayWebStopRef = useRef(null);

  useEffect(() => {
    if (!ewayScanning) return;
    let dir = 1;
    const t = setInterval(() => {
      setEwayScanLine((y) => {
        let next = y + dir * 2;
        if (next >= 85) { dir = -1; next = 85; }
        if (next <= 10) { dir = 1; next = 10; }
        return next;
      });
    }, 34);
    return () => clearInterval(t);
  }, [ewayScanning]);

  useEffect(() => {
    if (Platform.OS !== 'web' || !ewayScanning) return;
    const el = ewayWebVideoRef.current;
    if (!el) return;
    const stop = startWebBarcodeScan(el, (code) => {
      finishEwayScan(String(code).trim());
    }, (msg) => setEwayScanError(msg));
    ewayWebStopRef.current = stop;
    return () => {
      if (ewayWebStopRef.current) {
        ewayWebStopRef.current();
        ewayWebStopRef.current = null;
      }
    };
  }, [ewayScanning]);

  const stopEwayScanning = () => {
    if (ewayWebStopRef.current) {
      ewayWebStopRef.current();
      ewayWebStopRef.current = null;
    }
    setEwayScanning(false);
    setEwayScanError('');
  };

  const startEwayScanning = () => {
    setEwayScanError('');
    if (Platform.OS !== 'web' && ewayPermission && !ewayPermission.granted) {
      requestEwayPermission();
    }
    setEwayScanning(true);
  };

  const finishEwayScan = (code) => {
    if (!code) return;
    stopEwayScanning();
    const digits = digitsOnly(code, 12);
    setProdEway(digits);
    scheduleDelayedAction(() => productAmountInputRef.current?.focus?.(), 100);
  };

  // Box Adder State (inputs isolated inside memoized BoxDimsEntry for instant typing)
  const [boxes, setBoxes] = useState([]);
  const boxEntryRef = useRef(null);

  // Keyboard navigation follows the web booking form's Enter sequence. Native Tab
  // navigation remains intact; these refs only handle deliberate Enter actions.
  const senderInputRef = useRef(null);
  const receiverInputRef = useRef(null);
  const doxWeightInputRef = useRef(null);
  const productNameInputRef = useRef(null);
  const productDocNoInputRef = useRef(null);
  const productHsnInputRef = useRef(null);
  const productEwayInputRef = useRef(null);
  const productQtyInputRef = useRef(null);
  const productAmountInputRef = useRef(null);
  const awbInputRef = useRef(null);
  const keyboardScrollRef = useRef(null);
  const focusTimerRef = useRef(null);
  const delayedActionTimersRef = useRef(new Set());

  const scheduleDelayedAction = (callback, delay = 120) => {
    const timer = setTimeout(() => {
      delayedActionTimersRef.current.delete(timer);
      callback();
    }, delay);
    delayedActionTimersRef.current.add(timer);
    return timer;
  };

  // Keep the active field above the native keyboard. Refs may point to
  // composite/web wrappers, so use only the guarded ScrollView responder on
  // native and the DOM scrolling API on React Native Web.
  const ensureInputVisible = (ref, offsetOrFlag = false) => {
    const node = ref?.current;
    if (!node) return;

    if (focusTimerRef.current) {
      clearTimeout(focusTimerRef.current);
    }

    focusTimerRef.current = setTimeout(() => {
      focusTimerRef.current = null;

      const scroll = keyboardScrollRef.current;
      const responder = scroll?.getScrollResponder?.() || scroll;
      const handle = findNodeHandle(node);
      // A larger offset places autocomplete/dropdown inputs nearer the upper
      // edge, leaving room for their results below the field and above the
      // keyboard. No native measurement call is used here.
      const keyboardOffset = typeof offsetOrFlag === 'number' ? offsetOrFlag : (offsetOrFlag ? 380 : 140);

      if (
        responder &&
        handle &&
        typeof responder.scrollResponderScrollNativeHandleToKeyboard === 'function'
      ) {
        try {
          responder.scrollResponderScrollNativeHandleToKeyboard(handle, keyboardOffset, true);
        } catch (_) {
          // KeyboardAvoidingView still handles the native resize.
        }
      }

      if (Platform.OS === 'web') {
        const domNode = node.getScrollableNode?.() || node;
        if (typeof domNode?.scrollIntoView === 'function') {
          // Keep the upper-edge position below the fixed app header while
          // leaving room for autocomplete/dropdown results.
          if (offsetOrFlag && domNode.style) {
            domNode.style.scrollMarginTop = '120px';
          }
          domNode.scrollIntoView({
            block: offsetOrFlag ? 'start' : 'center',
            behavior: 'smooth'
          });
        }
      }
    }, 260);
  };

  // Scroll modal inputs above the native keyboard within the Add Contact modal
  const ensureAcInputVisible = (ref) => {
    acFocusedInputRef.current = ref;
    const node = ref?.current;
    if (!node) return;
    const scrollIntoView = () => {
      const contentNode = acScrollContentRef.current;
      const scroll = acScrollViewRef.current;
      if (contentNode && scroll && typeof node.measureLayout === 'function') {
        try {
          node.measureLayout(
            contentNode,
            (_x, y) => {
              scroll.scrollTo?.({ y: Math.max(0, y - 48), animated: true });
            },
            () => {}
          );
        } catch (_) {}
      }
      if (Platform.OS === 'web') {
        const domNode = node.getScrollableNode?.() || node;
        if (typeof domNode?.scrollIntoView === 'function') {
          domNode.scrollIntoView({ block: 'center', behavior: 'smooth' });
        }
      }
    };
    setTimeout(scrollIntoView, 120);
  };

  useEffect(() => {
    if (!addContactVisible) {
      acFocusedInputRef.current = null;
      setAcKeyboardOpen(false);
      setAcKeyboardHeight(0);
      return undefined;
    }
    const showEv = Platform.OS === 'ios' ? 'keyboardWillShow' : 'keyboardDidShow';
    const hideEv = Platform.OS === 'ios' ? 'keyboardWillHide' : 'keyboardDidHide';
    const subShow = Keyboard.addListener(showEv, (e) => {
      setAcKeyboardOpen(true);
      setAcKeyboardHeight(e?.endCoordinates?.height || 0);
      if (acFocusedInputRef.current) {
        setTimeout(() => ensureAcInputVisible(acFocusedInputRef.current), 60);
      }
    });
    const subHide = Keyboard.addListener(hideEv, () => {
      setAcKeyboardOpen(false);
      setAcKeyboardHeight(0);
    });
    return () => {
      subShow.remove();
      subHide.remove();
    };
  }, [addContactVisible]);

  const focusInput = (ref, needsDropdownRoom = false) => {
    const focusAndReveal = () => {
      const input = ref?.current;
      if (!input) return;
      input.focus?.();
      ensureInputVisible(ref, needsDropdownRoom);
    };

    // Dropdown selection closes a separate Modal. Focus once after that modal
    // closes, then retry after the next layout pass so the target TextInput is
    // mounted and the native keyboard opens reliably.
    scheduleDelayedAction(focusAndReveal, 180);
    scheduleDelayedAction(focusAndReveal, 420);
  };

  // Enter must never silently skip an empty entry field.
  const focusNextIfFilled = (value, ref) => {
    if (String(value ?? '').trim() === '') return;
    focusInput(ref);
  };

  // Product Adder State
  const [prodName, setProdName] = useState('');
  const [prodDocNo, setProdDocNo] = useState('');
  const [prodDocType, setProdDocType] = useState('INV');
  const [prodEway, setProdEway] = useState('');
  const [prodQty, setProdQty] = useState('1');
  const [prodAmount, setProdAmount] = useState('');
  const [products, setProducts] = useState([]);
  const [hsnSuggestions, setHsnSuggestions] = useState([]);
  const [hsnModalVisible, setHsnModalVisible] = useState(false);
  const [hsnModalQuery, setHsnModalQuery] = useState('');
  const [hsnModalLoading, setHsnModalLoading] = useState(false);
  const [hsnHint, setHsnHint] = useState('');
  const [hsnRestrictedWarn, setHsnRestrictedWarn] = useState('');
  // HSN picked from the suggestions — sent as PRODUCT.HSN_CODE (web payload key).
  const [prodHsn, setProdHsn] = useState('');
  const hsnSuppressRef = useRef(false);

  useEffect(() => {
    if (hsnSuppressRef.current) {
      hsnSuppressRef.current = false;
      return;
    }
    const q = (hsnModalVisible ? hsnModalQuery : prodName || '').trim();
    if (q.length < 2) {
      setHsnSuggestions([]);
      setHsnModalLoading(false);
      if (!q && !hsnModalVisible) { setHsnHint(''); setHsnRestrictedWarn(''); }
      return;
    }
    let cancelled = false;
    setHsnModalLoading(true);
    const timer = setTimeout(async () => {
      try {
        const sess = token ? null : await getSession();
        const authToken = token || sess?.token || '';
        const baseUrl = apiBase || API_BASE;
        const resp = await fetch(`${baseUrl}/api/hsn/search?q=${encodeURIComponent(q)}&limit=20`, {
          headers: authToken ? { Authorization: `Bearer ${authToken}` } : {},
        });
        if (!resp.ok) { if (!cancelled) setHsnModalLoading(false); return; }
        const json = await resp.json();
        if (!cancelled && Array.isArray(json?.data)) {
          setHsnSuggestions(json.data);
        }
      } catch (_) {
        if (!cancelled) setHsnSuggestions([]);
      } finally {
        if (!cancelled) setHsnModalLoading(false);
      }
    }, 250);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [prodName, hsnModalVisible, hsnModalQuery, apiBase, token]);

  const handleSelectHsn = (item) => {
    if (!item) return;
    hsnSuppressRef.current = true;
    const raw = String(item.description || '').trim();
    const short = raw.length <= 45 ? raw : (raw.slice(0, 45).replace(/\s+\S*$/, '').trim() || raw.slice(0, 45));
    setProdName(`${short} (HSN: ${item.hsn})`);
    setProdHsn(String(item.hsn || ''));
    setHsnHint(`${item.category} • HSN: ${item.hsn} • GST: ${item.gst}%`);
    const isRestricted = Boolean(item.restricted || item.is_restricted || item.restricted_intl);
    setHsnRestrictedWarn(isRestricted ? `Restricted HSN (${item.hsn}) for international shipping: ${item.restricted_reason || 'Check export/import compliance.'}` : '');
    setHsnSuggestions([]);
    setHsnModalVisible(false);
    focusInput(productDocNoInputRef);
  };

  // Increment Dox weight in sets of 0.25 kg (max 2.0 kg)
  const handleIncrementDoxWeight = () => {
    const cur = parseFloat(doxWeight) || 0;
    let nextVal;
    if (cur <= 0.1) {
      nextVal = 0.25;
    } else {
      nextVal = Math.round((cur + 0.25) * 100) / 100;
    }
    if (nextVal > 2.0) nextVal = 2.0;
    const clean = nextVal % 1 === 0 ? String(nextVal.toFixed(0)) : String(nextVal);
    setDoxWeight(clean);
  };

  // --- Add Dox Envelope Handler (Exact Web logic window._doxRenderEntry L1365-1395) ---
  const handleAddDoxEnvelope = (overrideType) => {
    if (!isMainDetailsComplete) {
      Alert.alert('Required Fields Missing', isGlobalBooking
        ? 'Please select Customer, Consignor and Consignee first.'
        : 'Please select Customer, Consignor, Consignee, Mode and Carrier first.');
      return;
    }
    const activeType = (typeof overrideType === 'string' && DOX_SIZES[overrideType]) ? overrideType : doxType;
    const wgt = parseFloat(doxWeight || '0.1');
    if (!wgt || wgt <= 0) {
      Alert.alert('Error', 'Please enter a valid Dox weight in kg.');
      return;
    }
    if (wgt > 2.0) {
      Alert.alert('Weight Exceeded', 'Dox weight cannot exceed 2.0 kg.');
      return;
    }
    const size = DOX_SIZES[activeType] || DOX_SIZES.DL;
    const h = wgt <= 0.1 ? 0.5 : wgt <= 0.5 ? 1 : wgt <= 1.0 ? 2 : 3;

    const modeObj = MODE_OPTIONS_LIST.find(m => m.code === selectedMode);
    const volDivisor = modeObj?.volIngr || 5000;
    // Match web _doxRenderEntry exactly: DOX uses the shared volumetric
    // recalculation, so CHG_WT is max(actual, volumetric), not always actual.
    const [doxComputed] = recalculateAllBoxWeights([{
      actualWeight: wgt,
      length: size.l,
      breadth: size.b,
      height: h
    }], volDivisor);
    const doxBox = {
      BOX_NUM: 1,
      WEIGHT: wgt,
      LENGTH: size.l,
      BREADTH: size.b,
      HIGHT: h,
      VOLUME: doxComputed.volWeight,
      CHG_WT: doxComputed.chargeWeight
    };
    const doxProd = {
      PRODUCT: 'Documents/Papers',
      DOC_NUMBER: activeType,
      DOC_TYPE: 'DOX',
      HSN_CODE: '49011010',
      QTY: 1,
      EWAY_IF: '',
      AMOUNT: 100
    };

    setBoxes([doxBox]);
    setProducts([doxProd]);
    setIsFormLocked(true);
  };

  // Live Calculations Summary (Web: updateSummaryDisplay — applies mode MIN_WT to CHG_WT)
  const summaryTotals = useMemo(() => {
    let wgt = 0;
    let chg = 0;
    let amt = 0;
    boxes.forEach(b => {
      wgt += b.WEIGHT || 0;
      chg += b.CHG_WT || 0;
    });
    products.forEach(p => {
      amt += p.AMOUNT || 0;
    });
    const modeObj = MODE_OPTIONS_LIST.find(m => m.code === selectedMode);
    const selectedClientObj = clientsArray.find(c => (c.CODE || c.UID || '') === clientCode);
    const respMinWt = (selectedClientObj?.RESP_MIN_WT || 'Y').toUpperCase().trim() !== 'N';
    // Match web updateSummaryDisplay(): MIN_WT applies whenever the
    // consignment has a box OR product and client respects min weight. It is zero only for an empty form.
    const hasConsignment = boxes.length > 0 || products.length > 0;
    const minWt = hasConsignment && respMinWt && modeObj && modeObj.minWt ? parseFloat(modeObj.minWt) : 0;
    const finalTotalChgWt = Math.max(chg, minWt);
    return {
      totalWgt: wgt,
      totalChgWt: finalTotalChgWt,
      rawChgWt: chg,
      boxCount: boxes.length,
      totalAmount: amt
    };
  }, [boxes, products, selectedMode, MODE_OPTIONS_LIST, clientCode, clientsArray]);

  // Selected international rate row (BookIntl currentCarrierBuyCost source)
  const intlMatch = useMemo(() => {
    if (!isGlobalBooking) return null;
    return intlRates.find(r => r.product_name === selectedCarrier) || null;
  }, [isGlobalBooking, intlRates, selectedCarrier]);

  // Exact Web Helper Table & Rate Lookup — now delegated to the SHARED engine
  // (GENIE_WEB/GENIE_REACT utils/calculations.js getHelperTableData + calculateFreight)
  const helperTableData = useMemo(() => {
    // Match the web's empty tables: no box/product means no billable weight,
    // no rate lookup, and no freight. This prevents stale customer rates from
    // appearing before the first consignment row is entered.
    const hasConsignment = boxes.length > 0 || products.length > 0;
    if (!hasConsignment) {
      return {
        weightCeiling: 0,
        weightZone: '---',
        rateUid: '---',
        rate: null,
        addRate: null,
        fright: 0
      };
    }
    // BookIntl (utils/intl-calculations.js getHelperTableData): ceiling is the
    // larger of form chargeable weight and the sKart rate's chargeable weight,
    // zone/UID come from the rate product code, and the freight is the sKart
    // base cost + 20% + ₹100 (helper-table defaults).
    if (isGlobalBooking) {
      const baseCost = Number(intlMatch?.cost || 0);
      const chgWt = summaryTotals.totalChgWt || 0;
      const ceiling = intlMatch?.chargeable_weight
        ? Math.max(chgWt, Number(intlMatch.chargeable_weight) || 0)
        : (Math.ceil(chgWt * 2) / 2);
      const autoRate = intlMatch ? 20 : null;
      const autoAddRate = intlMatch ? 100 : null;
      const effRate = manualRate !== null ? parseFloat(manualRate) : autoRate;
      const effAddRate = manualAddRate !== null ? parseFloat(manualAddRate) : autoAddRate;
      const safeRate = effRate != null && !isNaN(effRate) ? effRate : null;
      const safeAddRate = effAddRate != null && !isNaN(effAddRate) ? effAddRate : null;
      return {
        weightCeiling: Number((ceiling || 0).toFixed(2)),
        weightZone: intlMatch?.product_code || 'INTL',
        rateUid: intlMatch ? `${activeClient?.CODE || clientCode || 'INTL'}-${intlMatch.product_code || 'INTL'}` : '---',
        rate: safeRate,
        addRate: safeAddRate,
        fright: baseCost > 0 ? calculateIntlFreight(baseCost, safeRate ?? 20, safeAddRate ?? 100) : 0
      };
    }
    const client = activeClient || {};
    // RATES columns and MODES availability flags use Z1…Z14. When domestic
    // Reverse is active, rate lookup & zone follow Consignor instead of Consignee.
    const rateParty = flagReverse ? selectedSender : selectedReceiver;
    const receiverZone = normalizeZone(rateParty?.ZONE) || null;
    const helper = getHelperTableData(
      summaryTotals.totalChgWt || 0,
      client,
      selectedMode,
      receiverZone,
      ratesMap
    );
    const autoRate = parseFloat(helper.rate);
    const autoAddRate = parseFloat(helper.add_rate);
    const rate = manualRate !== null ? parseFloat(manualRate) : autoRate;
    const addRate = manualAddRate !== null ? parseFloat(manualAddRate) : autoAddRate;
    const weightCeiling = parseFloat(helper.weight_ceiling) || 0;
    // weight_zone is 0.5 (E/P), a number threshold, or '---' — pass through exactly like web
    const weightZone = helper.weight_zone;
    // Preserve the web's NaN sentinel for missing rate/add-rate cells. A
    // missing base rate must produce zero; a missing ADD_RATE must use the
    // standard-mode fallback (weightCeiling * rate), not silently become 0.
    const fright = calculateFreight(
      selectedMode,
      isNaN(rate) ? NaN : rate,
      isNaN(addRate) ? NaN : addRate,
      weightCeiling,
      weightZone
    );
    return {
      weightCeiling: weightCeiling,
      weightZone: weightZone,
      rateUid: helper.rate_uid,
      rate: isNaN(rate) ? null : rate,
      addRate: isNaN(addRate) ? null : addRate,
      fright: Math.max(0, fright)
    };
  }, [boxes.length, products.length, summaryTotals, activeClient, clientCode, selectedMode, selectedReceiver, selectedSender, flagReverse, ratesMap, isGlobalBooking, intlMatch, manualRate, manualAddRate]);

  // Web updateDisplayTables(): clear manual charge/rate overrides whenever
  // underlying boxes, products, mode, client, receiver, or flags change.
  useEffect(() => {
    setManualRate(null);
    setManualAddRate(null);
    setManualFright(null);
    setManualCharges(null);
  }, [boxes, products, selectedMode, selectedReceiver, clientCode, flagCod, flagTopay, flagFov, isGlobalBooking, intlMatch]);

  // Exact Web Calculation Engine — delegated to SHARED calculateAllCharges
  // (includes within-state SGST+CGST 9/9 vs inter-state IGST 18% split via branchesMap,
  //  GST_INC inclusive pricing, COD/TOPAY/FOV/EWay/AWB/Packing/Dev charges)
  // Plus EditOrder.html manual override recalculation (updateChargesFromFright / recalcTotalsFromCharges)
  const calculatedCharges = useMemo(() => {
    // Do not show customer-level AWB/fuel/packing/GST charges while the
    // multibox/product tables are empty. The web starts with a blank estimate.
    if (boxes.length === 0 && products.length === 0) {
      return {
        fright: '0.00', otherCharges: '0.00', gstTotal: '0.00', total: '0.00',
        taxable: '0.00', fuelChg: '0.00', codChg: '0.00', topayChg: '0.00',
        fovChg: '0.00', ewayChg: '0.00', awbChg: '0.00', packChg: '0.00',
        devChg: '0.00', sgst: '0.00', cgst: '0.00', igst: '0.00',
        taxMode: 'No GST'
      };
    }
    // BookIntl always bills 18% GST (Ex-GST rates) regardless of client
    // GST_INC, so force the EXCLUSIVE branch of the shared engine.
    const client = isGlobalBooking ? { ...(activeClient || {}), GST_INC: 'E' } : (activeClient || {});
    const frightValue = manualFright !== null ? (parseFloat(manualFright) || 0) : (helperTableData.fright || 0);
    // Web expects products as { type, amount, ewayBill } (lowercase keys)
    const productsMapped = products.map(p => ({ type: p.DOC_TYPE, amount: p.AMOUNT || 0, ewayBill: p.EWAY_IF || '' }));
    const charges = calculateAllCharges(
      frightValue,
      summaryTotals,
      client,
      { cod: { checked: flagCod }, topay: { checked: flagTopay }, fov: { checked: flagFov } },
      productsMapped,
      summaryTotals.totalChgWt || 0,
      branchesMap
    );

    // If user manually edited FRIGHT or any of the 8 other charges in Edit mode,
    // run exact Web recalcTotalsFromCharges(frightVal, otherCharges).
    if (manualFright !== null || manualCharges !== null) {
      const m = manualCharges || {};
      const pick = (k, fallback) => (m[k] !== undefined && m[k] !== null) ? (parseFloat(m[k]) || 0) : (parseFloat(fallback) || 0);
      const fuel = pick('fuelChg', charges.fuel_chg);
      const cod = pick('codChg', charges.cod_chg);
      const topay = pick('topayChg', charges.topay_chg);
      const fov = pick('fovChg', charges.fov_chg);
      const eway = pick('ewayChg', charges.eway_chg);
      const awb = pick('awbChg', charges.awb_chg);
      const pack = pick('packChg', charges.pack_chg);
      const dev = pick('devChg', charges.dev_chg);
      const otherSum = fuel + cod + topay + fov + eway + awb + pack + dev;
      const subtotal = frightValue + otherSum;

      let isWithinState = false;
      const customerGstCode = client?.GST_CODE;
      if (customerGstCode && branchesMap) {
        const branchCode = client?.BRANCH;
        if (branchCode) {
          const branch = Object.values(branchesMap).find(b => b.BRANCH_CODE === branchCode);
          if (branch?.GST_CODE && branch.GST_CODE === customerGstCode) {
            isWithinState = true;
          }
        }
      }
      const gstInc = String(client?.GST_INC || 'E').toUpperCase().trim();
      let sgst = 0, cgst = 0, igst = 0, total = 0;
      if (gstInc === 'I' || gstInc === 'Y') {
        if (isWithinState) { const t = subtotal / 1.18 * 0.18; sgst = cgst = t / 2; }
        else igst = subtotal / 1.18 * 0.18;
        total = subtotal;
      } else if (gstInc === 'N') {
        sgst = cgst = igst = 0;
        total = subtotal;
      } else {
        if (isWithinState) sgst = cgst = subtotal * 0.09;
        else igst = subtotal * 0.18;
        total = subtotal + sgst + cgst + igst;
      }
      const gstTotal = sgst + cgst + igst;
      return {
        fright: frightValue.toFixed(2),
        otherCharges: otherSum.toFixed(2),
        gstTotal: gstTotal.toFixed(2),
        total: total.toFixed(2),
        taxable: subtotal.toFixed(2),
        fuelChg: fuel.toFixed(2),
        codChg: cod.toFixed(2),
        topayChg: topay.toFixed(2),
        fovChg: fov.toFixed(2),
        ewayChg: eway.toFixed(2),
        awbChg: awb.toFixed(2),
        packChg: pack.toFixed(2),
        devChg: dev.toFixed(2),
        sgst: sgst.toFixed(2),
        cgst: cgst.toFixed(2),
        igst: igst.toFixed(2),
        taxMode: igst > 0 ? 'IGST (Inter-state 18%)' : ((sgst > 0 || cgst > 0) ? 'SGST + CGST (Within-state 9%+9%)' : 'No GST')
      };
    }

    const igst = parseFloat(charges.igst) || 0;
    const sgst = parseFloat(charges.sgst) || 0;
    const cgst = parseFloat(charges.cgst) || 0;
    return {
      fright: charges.fright,
      otherCharges: charges.other_chg,
      gstTotal: charges.gst_total,
      total: charges.total,
      taxable: charges.taxable,
      fuelChg: charges.fuel_chg,
      codChg: charges.cod_chg,
      topayChg: charges.topay_chg,
      fovChg: charges.fov_chg,
      ewayChg: charges.eway_chg,
      awbChg: charges.awb_chg,
      packChg: charges.pack_chg,
      devChg: charges.dev_chg,
      sgst: charges.sgst,
      cgst: charges.cgst,
      igst: charges.igst,
      taxMode: igst > 0 ? 'IGST (Inter-state 18%)' : ((sgst > 0 || cgst > 0) ? 'SGST + CGST (Within-state 9%+9%)' : 'No GST')
    };
  }, [boxes.length, products.length, helperTableData, summaryTotals, activeClient, flagCod, flagTopay, flagFov, branchesMap, isGlobalBooking, manualFright, manualCharges]);

  // Web EditOrder.html inline charge edit handlers
  const handleEditRate = (text) => {
    setManualRate(text);
    setManualFright(null);
    setManualCharges(null);
  };
  const handleEditAddRate = (text) => {
    setManualAddRate(text);
    setManualFright(null);
    setManualCharges(null);
  };
  const handleEditFright = (text) => {
    setManualFright(text);
    const frightVal = parseFloat(text) || 0;
    const base = manualCharges || {
      fuelChg: calculatedCharges.fuelChg,
      codChg: calculatedCharges.codChg,
      topayChg: calculatedCharges.topayChg,
      fovChg: calculatedCharges.fovChg,
      ewayChg: calculatedCharges.ewayChg,
      awbChg: calculatedCharges.awbChg,
      packChg: calculatedCharges.packChg,
      devChg: calculatedCharges.devChg,
    };
    const next = { ...base };
    if (activeClient && Object.keys(activeClient).length > 0) {
      const fuel = frightVal * (parseFloat(activeClient.FUEL_CHARGES) || 0);
      const dev = frightVal * (parseFloat(activeClient.DEV_CHARGES) || 0);
      const topay = (!isGlobalBooking && flagTopay && activeClient.PCT_TOPAY_IF)
        ? Math.max(150, frightVal * parseFloat(activeClient.PCT_TOPAY_IF))
        : (parseFloat(base.topayChg) || 0);
      next.fuelChg = fuel.toFixed(2);
      next.devChg = dev.toFixed(2);
      next.topayChg = topay.toFixed(2);
    }
    setManualCharges(next);
  };
  const handleEditChargeField = (key, text) => {
    setManualCharges(prev => ({
      ...(prev || {
        fuelChg: calculatedCharges.fuelChg,
        codChg: calculatedCharges.codChg,
        topayChg: calculatedCharges.topayChg,
        fovChg: calculatedCharges.fovChg,
        ewayChg: calculatedCharges.ewayChg,
        awbChg: calculatedCharges.awbChg,
        packChg: calculatedCharges.packChg,
        devChg: calculatedCharges.devChg,
      }),
      [key]: text
    }));
  };
  const handleResetManualCharges = () => {
    setManualRate(null);
    setManualAddRate(null);
    setManualFright(null);
    setManualCharges(null);
  };

  // ── Carrier buy cost (Web: updateCarrierBuyCost + utils/carrier_calc.js) ──
  // Same inputs/order as the web: selected CARRIERS record, RATES map, mode
  // SHORT, receiver ZONE, summed actual weight and the COD/ToPay/FOV options.
  // Computed for every booking (the server stores BUY_* columns) but only
  // surfaced in the UI for Manager+ — exactly like the web summary cost tile.
  const userRoleLevel = ROLE_LEVELS[user?.ROLE] || 0;
  const isClient = userRoleLevel < (ROLE_LEVELS.STAFF || 30);
  const isManagerPlus = userRoleLevel >= (ROLE_LEVELS.MANAGER || 50);
  const canDelete = userRoleLevel >= (ROLE_LEVELS.ADMIN || 70);

  const carrierBuyCost = useMemo(() => {
    // BookIntl: the buy cost IS the sKart rate row (cost + its GST), not the
    // domestic CarrierCalc engine.
    if (isGlobalBooking) {
      if (!intlMatch) return null;
      const base = Number(intlMatch.cost || 0);
      const gst = Number(intlMatch.gst ?? (base * 0.18));
      return {
        ...intlMatch,
        CARRIER: intlMatch.product_name || '',
        rateUid: intlMatch.product_code || '',
        appliedRate: null,
        actualWeight: Number(intlMatch.actual_weight || 0),
        volumetricWeight: Number(intlMatch.vol_weight || 0),
        chargeableWeight: Number(intlMatch.chargeable_weight || 0),
        volDivisor: 0,
        BUY_FREIGHT: base,
        BUY_CN_COST: 0,
        BUY_FUEL_DEV: 0,
        BUY_VAS: 0,
        OTHER_BUY_COST: 0,
        BUY_GST: gst,
        TOTAL_BUY_COST: Number(intlMatch.total_with_gst ?? (base + gst)),
        breakdown: {},
        warnings: [],
      };
    }
    if (!selectedCarrier || !selectedMode) return null;
    const carrierObj = carriersMap?.[selectedCarrier]
      || Object.values(carriersMap || {}).find(c => c && c.COMPANY_CODE === selectedCarrier);
    const rateParty = flagReverse ? selectedSender : selectedReceiver;
    const zone = normalizeZone(rateParty?.ZONE) || '';
    const actualWgt = summaryTotals.totalWgt || 0;
    if (!carrierObj || !zone || actualWgt <= 0) return null;
    try {
      return calculateCarrierBuyCost({
        carrierDetails: carrierObj,
        ratesData: ratesMap,
        mode: selectedMode,
        receiverZone: zone,
        actualWeight: actualWgt,
        // CarrierCalc box shape (lowercase) vs the screen's stored box rows
        boxes: boxes.map(b => ({
          actualWeight: parseFloat(b.WEIGHT) || 0,
          length: parseFloat(b.LENGTH) || 0,
          breadth: parseFloat(b.BREADTH) || 0,
          height: parseFloat(b.HIGHT) || 0,
        })),
        declaredValue: summaryTotals.totalAmount || 0,
        options: { cod: flagCod, topay: flagTopay, fov: flagFov },
      });
    } catch (_) {
      return null;
    }
  }, [selectedCarrier, carriersMap, selectedMode, selectedReceiver?.ZONE, selectedSender?.ZONE, flagReverse, summaryTotals.totalWgt, summaryTotals.totalAmount, boxes, flagCod, flagTopay, flagFov, ratesMap, isGlobalBooking, intlMatch]);

  // ── Global carrier rates (Web: book-intl.js fetchIntlRatesIfNeeded) ──
  // Fetches live sKart rates whenever the consignment (boxes+products), origin
  // pin, destination country, city or shipment type changes. The request key
  // mirrors the web's intlRatesKey so typing never refetches identical data.
  useEffect(() => {
    if (!isGlobalBooking) return;
    const origPin = String(originPincodeInput || selectedSender?.PINCODE || '').trim();
    const destPin = String(destPincodeInput || selectedReceiver?.PINCODE || '0000').trim() || '0000';
    const indianPin = flagImport ? destPin : origPin;
    const foreignContact = flagImport ? selectedSender : selectedReceiver;
    const countryName = String(foreignContact?.COUNTRY || selectedReceiver?.COUNTRY || '').trim();
    const rawZone = String(foreignContact?.ZONE || selectedReceiver?.ZONE || '').trim().toUpperCase();
    const countryCode = /^[A-Z]{2}$/.test(rawZone) && rawZone !== 'IN' ? rawZone : '';
    const city = String((flagImport ? originCityInput : destCityInput) || foreignContact?.CITY || '').trim();
    const stateName = String(foreignContact?.STATE || '').trim();

    if (boxes.length === 0 || products.length === 0) {
      intlRatesKeyRef.current = '';
      setIntlRates([]);
      setIntlRatesError('');
      setIntlRatesFetching(false);
      setSelectedCarrier('');
      return;
    }
    if (!/^[0-9]{6}$/.test(indianPin) || (!countryName && !countryCode)) {
      intlRatesKeyRef.current = '';
      setIntlRates([]);
      setIntlRatesError((!countryName && !countryCode)
        ? (flagImport ? 'Consignor needs an origin Country for international import rates.' : 'Consignee needs a destination Country for international rates.')
        : (flagImport ? 'Consignee needs a 6-digit Indian destination pincode for import rates.' : 'Consignor needs a 6-digit Indian origin pincode for international rates.'));
      setIntlRatesFetching(false);
      setSelectedCarrier('');
      return;
    }

    const reqKey = JSON.stringify({
      origPin, destPin, countryName, countryCode, city, stateName, shipmentType, flagDox, flagImport,
      boxes: boxes.map(b => [b.WEIGHT, b.LENGTH, b.BREADTH, b.HIGHT]),
      prods: products.map(p => [p.PRODUCT, p.HSN_CODE, p.QTY, p.AMOUNT]),
    });
    if (reqKey === intlRatesKeyRef.current) return;
    intlRatesKeyRef.current = reqKey;

    let cancelled = false;
    let completed = false;
    (async () => {
      setIntlRatesFetching(true);
      setIntlRatesError('');
      try {
        const sess = token ? null : await getSession();
        const authToken = token || sess?.token || '';
        const baseUrl = apiBase || API_BASE;
        const resp = await fetch(`${baseUrl}/api/intl/get-rates`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            ...(authToken ? { Authorization: `Bearer ${authToken}` } : {}),
          },
          body: JSON.stringify({
            origin_pincode: indianPin,
            destination_pincode: flagImport ? origPin : destPin,
            country_code: countryCode,
            country_name: countryName,
            city,
            state_name: stateName,
            shipment_type: flagDox ? '2' : shipmentType,
            booking_type: flagImport ? '2' : '1',
            boxes: boxes.map(b => ({
              actualWeight: b.WEIGHT, length: b.LENGTH, breadth: b.BREADTH, height: b.HIGHT,
            })),
            products: products.map(p => ({
              name: p.PRODUCT, hsnCode: p.HSN_CODE || '', qty: p.QTY || 1, amount: p.AMOUNT || 0,
            })),
          }),
        });
        if (cancelled) return;
        const json = await resp.json().catch(() => ({}));
        if (!resp.ok) throw new Error(json?.detail || `Rate request failed (${resp.status})`);
        const list = Array.isArray(json?.data) ? json.data : [];
        if (cancelled) return;
        completed = true;
        setIntlRates(list);
        setIntlRatesFetching(false);
        if (!list.length) {
          setIntlRatesError('No international carriers available for this consignment.');
          setSelectedCarrier('');
          return;
        }
        // BookIntl keeps the previous carrier when it is still quoted, else
        // defaults to the cheapest (API sorts by cost ascending).
        setSelectedCarrier(prev => (prev && list.some(r => r.product_name === prev))
          ? prev
          : list[0].product_name);
      } catch (err) {
        if (cancelled) return;
        completed = true;
        intlRatesKeyRef.current = '';
        setIntlRates([]);
        setIntlRatesFetching(false);
        setIntlRatesError(err?.message || 'International rate fetch failed.');
        setSelectedCarrier('');
      }
    })();
    return () => {
      cancelled = true;
      if (!completed && intlRatesKeyRef.current === reqKey) {
        intlRatesKeyRef.current = '';
      }
    };
  }, [
    isGlobalBooking, boxes, products, originPincodeInput, selectedSender?.PINCODE, selectedSender?.COUNTRY, selectedSender?.STATE, selectedSender?.ZONE,
    selectedReceiver?.COUNTRY, selectedReceiver?.STATE, selectedReceiver?.ZONE, destPincodeInput, destCityInput, originCityInput,
    selectedReceiver?.PINCODE, selectedReceiver?.CITY, shipmentType, flagDox, flagImport, apiBase, token, intlRateSeq,
  ]);

  // BookIntl drops the carrier when the global tab is left.
  useEffect(() => {
    if (isGlobalBooking) {
      setFlagTopay(false);
      setFlagCod(false);
      setFlagFov(false);
      return;
    }
    setIntlRates([]);
    setIntlRatesError('');
    setIntlRatesFetching(false);
    intlRatesKeyRef.current = '';
    if (CARRIER_OPTIONS_LIST.every(c => c.code !== selectedCarrier)) setSelectedCarrier('');
  }, [isGlobalBooking]);

  // --- Mode revalidation (Web: revalidateMode) ---
  // 1) Express weight limit: exceed customer's WEIGHT_CHANGE → switch away from Express;
  //    back within limit → revert to Express.
  const expressModeObj = useMemo(() =>
    MODE_OPTIONS_LIST.find(m => (m.name || '').toUpperCase() === 'EXPRESS' || (m.rawObj?.MODE || '').toUpperCase() === 'EXPRESS'),
    [MODE_OPTIONS_LIST]);

  useEffect(() => {
    if (editRef) return; // editing — user controls the mode
    // BookIntl's revalidateMode() is a no-op (zone/weight columns are domestic)
    if (isGlobalBooking) return;
    // A manually chosen mode is always respected. Validation can still expose
    // a message/unlock state, but it must never interrupt entry by opening a
    // selection popup on its own.
    if (userMadeInitialModeChoice) return;
    if (!expressModeObj) return;
    const weightChangeLimit = parseFloat(activeClient?.WEIGHT_CHANGE);
    if (isNaN(weightChangeLimit)) return;
    let msg = '';
    // Web revalidateMode compares summaryTotals.totalChgWt (MIN_WT-adjusted), not raw box weight
    if (summaryTotals.totalChgWt > weightChangeLimit && selectedMode === expressModeObj.code) {
      const receiverModeRaw = String(selectedReceiver?.MODE || '').trim();
      const newModeObj = MODE_OPTIONS_LIST.find(m => m.code === receiverModeRaw)
        || MODE_OPTIONS_LIST.find(m => String(m.name || '').trim().toUpperCase() === receiverModeRaw.toUpperCase());
      const newMode = newModeObj?.code || '';
      if (newMode && newMode !== selectedMode) {
        setSelectedMode(newMode);
        // Keep the selector available for an explicit user change, but do not
        // open a modal automatically while the user is entering boxes/products.
        setModeTemporarilyUnlocked(true);
        setNeedsModeSelection(true);
        // Web renderMultiboxTable() after auto-switch — CHG_WT follows the new mode's VOL_INGR
        if (newModeObj) recomputeBoxesForMode(newModeObj.volIngr);
        msg = `Mode auto-switched to ${newMode} based on weight.`;
      } else {
        msg = `Weight exceeds Express limit (${weightChangeLimit}kg). Please select a new mode.`;
        setModeTemporarilyUnlocked(true);
        setNeedsModeSelection(true);
      }
    } else if (summaryTotals.totalChgWt <= weightChangeLimit && selectedMode && selectedMode !== expressModeObj.code) {
      setSelectedMode(expressModeObj.code);
      // Web renderMultiboxTable() on revert to Express — CHG_WT follows Express VOL_INGR
      recomputeBoxesForMode(expressModeObj.volIngr);
      msg = 'Weight is within limit. Mode reverted to Express.';
    }
    setModeChangeMsg(msg);
  }, [summaryTotals.totalChgWt, selectedMode, selectedReceiver?.MODE, activeClient?.WEIGHT_CHANGE, expressModeObj, MODE_OPTIONS_LIST, editRef, userMadeInitialModeChoice, needsModeSelection, isGlobalBooking]);

  // 2) Zone availability: current mode not available for rate-party zone → auto-switch to Surface
  useEffect(() => {
    if (editRef) return;
    if (isGlobalBooking) return;
    if (userMadeInitialModeChoice && !modeTemporarilyUnlocked) return;
    const rateParty = flagReverse ? selectedSender : selectedReceiver;
    const zone = normalizeZone(rateParty?.ZONE);
    if (!zone) return;
    const modeData = MODE_OPTIONS_LIST.find(m => m.code === selectedMode);
    if (modeData && modeData.rawObj && modeData.rawObj[zone] === 'N') {
      const surface = MODE_OPTIONS_LIST.find(m => (m.name || '').toUpperCase() === 'SURFACE' || (m.rawObj?.MODE || '').toUpperCase() === 'SURFACE');
      if (surface && surface.code !== selectedMode) {
        setSelectedMode(surface.code);
        // Web revalidateMode temporarily unlocks the selector so the user can
        // choose another available mode; adding the next row re-locks it.
        setModeTemporarilyUnlocked(true);
        // Web renderMultiboxTable() after mode change — CHG_WT follows Surface VOL_INGR
        recomputeBoxesForMode(surface.volIngr);
        setModeChangeMsg(`Mode ${modeData.name} not available for ${zone}. Switched to Surface. Select another mode if needed.`);
      }
    }
  }, [selectedReceiver?.ZONE, selectedSender?.ZONE, flagReverse, selectedMode, MODE_OPTIONS_LIST, editRef, userMadeInitialModeChoice, modeTemporarilyUnlocked, isGlobalBooking]);

  // AWB Input
  // Web input-validator parity: keep numeric fields numeric at the boundary,
  // rather than allowing malformed text into calculations/payloads.
  const digitsOnly = (value, maxLength) => String(value || '').replace(/\D/g, '').slice(0, maxLength);
  const decimalOnly = (value) => {
    const cleaned = String(value || '').replace(/[^0-9.]/g, '');
    const [whole, ...fraction] = cleaned.split('.');
    return fraction.length ? `${whole}.${fraction.join('')}` : whole;
  };

  const [awbNumber, setAwbNumber] = useState(bookForm.awb || '');

  // Add Box Handler (Web: addMultiboxEntry -> requires Wgt+L+B+H, considers Pcs multiplier,
  // uses shared recalculateAllBoxWeights with the mode's VOL_INGR)
  const handleAddBox = useCallback(({ w, l, b, h, pcsMultiplier, onReset }) => {
    if (!isMainDetailsComplete) {
      Alert.alert('Required Fields Missing', 'Please select Customer, Consignor, Consignee, Mode and Carrier first.');
      return false;
    }

    // Web parity: all four of Wgt, L, B and H must be filled
    if (!w || !l || !b || !h) {
      Alert.alert('Error', 'Please fill all Wgt, L, B, and H fields to add a box.');
      return false;
    }
    const modeObj = MODE_OPTIONS_LIST.find(m => m.code === selectedMode);
    const volDivisor = modeObj ? modeObj.volIngr : 5000;
    const [computed] = recalculateAllBoxWeights([{ actualWeight: w, length: l, breadth: b, height: h }], volDivisor);
    const volWt = computed.volWeight;
    const chgWt = computed.chargeWeight;

    setBoxes(prev => {
      const addedBoxes = [];
      for (let i = 0; i < (pcsMultiplier || 1); i++) {
        addedBoxes.push({
          BOX_NUM: prev.length + i + 1,
          WEIGHT: w,
          LENGTH: l,
          BREADTH: b,
          HIGHT: h,
          VOLUME: volWt,
          CHG_WT: chgWt
        });
      }
      return [...prev, ...addedBoxes];
    });
    setIsFormLocked(true);
    setModeTemporarilyUnlocked(false);
    onReset?.();
    Alert.alert(
      'Box Added',
      'Do you want to add another box?',
      [
        { text: 'No', onPress: () => focusInput(productNameInputRef) },
        { text: 'Yes', onPress: () => focusInput(boxEntryRef.current?.getWeightInputRef?.()) }
      ],
      { cancelable: false }
    );
    return true;
  }, [isMainDetailsComplete, MODE_OPTIONS_LIST, selectedMode]);

  const handleRemoveBox = (index) => {
    const updated = boxes.filter((_, i) => i !== index);
    setBoxes(updated);
    if (updated.length === 0 && products.length === 0) setIsFormLocked(false);
  };

  const handleClearBoxes = () => {
    setBoxes([]);
    boxEntryRef.current?.clear?.();
    if (products.length === 0) setIsFormLocked(false);
  };

  // Add Product Handler (Web: addProductEntry -> requires Prod + DocNo + Amount, locks top form,
  // EWay mandatory ≥ ₹50,000 and must be 12 digits)
  const handleAddProduct = () => {
    if (!isMainDetailsComplete) {
      Alert.alert('Required Fields Missing', 'Please select Customer, Consignor, Consignee, Mode and Carrier first.');
      return false;
    }
    if (!prodName.trim() || !prodDocNo.trim() || !prodAmount.trim()) {
      Alert.alert('Error', 'Product, DocNo and Amount fields are required.');
      return false;
    }
    const amt = parseFloat(prodAmount) || 0;
    const cleanEway = isGlobalBooking ? '' : (prodEway || '').trim();
    if (!isGlobalBooking && amt >= 50000 && (!cleanEway || !/^\d{12}$/.test(cleanEway))) {
      // Smoothly shift cursor focus to 12 digit EWay field silently without popups/red banners
      scheduleDelayedAction(() => {
        productEwayInputRef.current?.focus?.();
        ensureInputVisible(productEwayInputRef, 280);
      }, 50);
      return false;
    }
    if (!isGlobalBooking && cleanEway && !/^\d{12}$/.test(cleanEway)) {
      scheduleDelayedAction(() => {
        productEwayInputRef.current?.focus?.();
        ensureInputVisible(productEwayInputRef, 280);
      }, 50);
      return false;
    }
    const cleanHsn = String(prodHsn || '').trim();
    const finalProdName = cleanHsn && !prodName.includes('HSN:')
      ? `${prodName.trim()} (HSN: ${cleanHsn})`
      : prodName.trim();
    const newProd = {
      PRODUCT: finalProdName,
      DOC_NUMBER: prodDocNo,
      DOC_TYPE: prodDocType,
      HSN_CODE: cleanHsn,
      QTY: isGlobalBooking ? (parseInt(prodQty, 10) || 1) : 1,
      EWAY_IF: cleanEway,
      AMOUNT: amt
    };
    setProducts([...products, newProd]);
    setIsFormLocked(true);
    setModeTemporarilyUnlocked(false);
    // Preserve the previous product name so the next product can reuse it or
    // edit it, matching the requested rapid-entry workflow.
    setProdDocNo('');
    setProdEway('');
    setProdQty('1');
    setProdAmount('');
    setProdDocType('INV');
    setProdHsn('');
    setHsnHint('');
    setHsnRestrictedWarn('');
    Alert.alert(
      'Product Added',
      'Do you want to enter another product?',
      [
        { text: 'No', onPress: () => { if (!isClient) focusInput(awbInputRef); } },
        { text: 'Yes', onPress: () => focusInput(productNameInputRef) }
      ],
      { cancelable: false }
    );
    return true;
  };

  const handleRemoveProduct = (index) => {
    const updated = products.filter((_, i) => i !== index);
    setProducts(updated);
    if (updated.length === 0 && boxes.length === 0) setIsFormLocked(false);
  };

  const handleClearProducts = () => {
    setProducts([]);
    if (boxes.length === 0) setIsFormLocked(false);
  };

  // AWB pattern validation (Web: validateAwbPattern — informational, does NOT block submission)
  const validateAwbPattern = (raw) => {
    const val = raw !== undefined ? raw : awbNumber;
    const trimmed = (val || '').trim();
    if (!trimmed) { setAwbHint(null); return; }
    const carrier = selectedCarrier || '';
    const mode = selectedMode || '';
    const weight = boxEntryRef.current?.getDraftWeight?.() || summaryTotals.totalWgt || 0;
    const detectedCarrier = detectCarrierFromAWB(trimmed);
    const awbProduct = detectProductFromAWB(trimmed);
    const expectedProduct = detectProductCode({
      CARRIER: carrier, MODE: mode, WEIGHT: weight,
      COD: flagCod ? 'Y' : '0', TOPAY: flagTopay ? 'Y' : 'N', TOPAY_CHG: 0
    });
    if (!detectedCarrier) {
      setAwbHint({ text: '⚠ AWB pattern not recognised — verify carrier manually', kind: 'warn' });
    } else if (carrier && detectedCarrier.toLowerCase() !== carrier.toLowerCase()) {
      setAwbHint({ text: `⚠ AWB looks like ${detectedCarrier} but carrier selected is ${carrier}`, kind: 'error' });
    } else if (expectedProduct && awbProduct && expectedProduct !== awbProduct) {
      setAwbHint({ text: `⚠ AWB series matches ${awbProduct} but shipment needs ${expectedProduct}`, kind: 'warn' });
    } else {
      setAwbHint({ text: `✓ AWB pattern matches ${expectedProduct || detectedCarrier}`, kind: 'success' });
    }
  };

  // Match the web button: AWB allocation is not implemented by the client.
  // Never synthesize an AWB locally; staff/carrier allocation or the server must
  // provide it. A blank field must remain blank in the booking payload.
  const handleGenerateAwb = () => {
    showBookingMessage('AWB fetch logic is not implemented yet. Enter an AWB manually if one was assigned.', 'info', 6000);
    awbInputRef.current?.focus?.();
  };

  // --- Payment flag helper (Web: Dox unchecks Pcs/Topay/COD/FOV; those uncheck Dox;
  //     Dox also auto-selects Express mode when not editing) ---
  const setPaymentFlag = (name, val) => {
    if (name === 'dox') {
      if (val) {
        setFlagPcs(false);
        // Web (BookOrder.html / BookIntl.html): Dox clears Pcs, ToPay, COD and FOV
        setFlagTopay(false);
        setFlagCod(false);
        setFlagFov(false);
        if (!doxWeight) setDoxWeight('0.1');
        if (!editRef && expressModeObj && !isGlobalBooking) setSelectedMode(expressModeObj.code);
      }
      setFlagDox(val);
      setBoxMode(val ? 'DOX' : 'Single');
    } else if (name === 'pcs') {
      setFlagPcs(val);
    } else if (name === 'topay') {
      setFlagTopay(val);
    } else if (name === 'cod') {
      setFlagCod(val);
    } else if (name === 'fov') {
      setFlagFov(val);
    } else if (name === 'sav' || name === 'keep') {
      setFlagSav(val);
    }
  };

  const fmtFromUnix = (u) => {
    const ms = Number(u) > 1e10 ? Number(u) : Number(u) * 1000;
    const d = new Date(ms);
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  };

  // --- Web-shaped payload builder (core/book-order.js buildBookingPayload) ---
  // DATES: must be Unix MILLISECONDS (UTC midnight) — exactly what web's toUnix()
  // (core/formatIST.js) sends. fmtDate()/the server parse numeric values as ms, so
  // sending seconds (e.g. 1775836800) renders as 1970s dates.
  const buildBookingPayload = () => {
    const unixDate = new Date(orderDate + 'T00:00:00Z').getTime() || Date.now();
    const modeObj = MODE_OPTIONS_LIST.find(m => m.code === selectedMode);
    const modeName = (modeObj?.name || selectedMode || '').toUpperCase().replace(/ /g, '_');
    const rateParty = (!isGlobalBooking && flagReverse) ? selectedSender : selectedReceiver;
    const tat = rateParty ? (rateParty[`${modeName}_TAT`] || '') : '';
    const consignorUid = selectedSender?.UID || '';
    const consigneeUid = selectedReceiver?.UID || '';
    const invoiceId = generateInvoiceId(activeClient?.CODE || clientCode, activeClient?.BILL_CYCLE, unixDate, flagTopay, flagCod);

    const isIntlContact = (c, pinVal) => {
      const norm = (v) => String(v || '').trim().toUpperCase();
      if (['Y', 'YES', '1', 'TRUE'].includes(norm(c?.GLOBAL))) return true;
      const ctry = norm(c?.COUNTRY);
      if (ctry && ctry !== 'INDIA' && ctry !== 'IN') return true;
      const z = norm(c?.ZONE);
      if (/^[A-Z]{2}$/.test(z) && z !== 'IN') return true;
      const pin = String(pinVal || c?.PINCODE || '').trim();
      if (pin && pin !== '0000' && !/^[0-9]{6}$/.test(pin)) return true;
      return false;
    };
    const isOrderOrigIntl = isIntlContact(selectedSender, originPincodeInput);
    const isOrderGlobal = isIntlContact(selectedReceiver, destPincodeInput) || isOrderOrigIntl;
    const senderZone = String(selectedSender?.ZONE || '').trim().toUpperCase();
    const doxProd = products.find(p => String(p?.DOC_TYPE || '').toUpperCase() === 'DOX');
    const domesticShipmentType = (flagDox || doxProd)
      ? (String(doxProd?.DOC_NUMBER || '').trim().toUpperCase() ? `DOX/${String(doxProd.DOC_NUMBER).trim().toUpperCase()}` : 'DOX')
      : 'NONDOX';
    // BookIntl sends the human label from the shipment-type strip, and
    // 'Courier Document' for Dox (web shipment type id 2).
    const intlShipmentLabel = flagDox
      ? 'Courier Document'
      : (INTL_SHIPMENT_TYPES.find(t => t.id === shipmentType)?.label || 'Parcel / Sample');
    const finalShipmentType = isGlobalBooking ? intlShipmentLabel : domesticShipmentType;
    const prodJoined = (products || []).map(p => String(p?.PRODUCT || '').trim()).filter(Boolean).join(' + ');
    const exportTypeVal = finalShipmentType && prodJoined ? `${finalShipmentType} (${prodJoined})` : (prodJoined || finalShipmentType);
    const foreignParty = (isGlobalBooking && flagImport) ? selectedSender : selectedReceiver;
    const foreignZoneRaw = String(foreignParty?.ZONE || '').trim().toUpperCase();
    const receiverZone = normalizeZone(selectedReceiver?.ZONE);
    const receiverZoneRaw = String(selectedReceiver?.ZONE || '').trim().toUpperCase();
    const destCountry = String(selectedReceiver?.COUNTRY || '').trim().toUpperCase();

    const order = {
      INVOICE_ID: invoiceId,
      CODE: clientCode,
      BRANCH: activeClient?.BRANCH || '',
      ORDER_DATE: unixDate,
      CARRIER: selectedCarrier,
      // Web sends exactly what is in the AWB field. In particular, blank stays
      // blank; do not invent a client-side JTL value.
      AWB_NUMBER: isClient ? '' : awbNumber.trim(),
      TRANSIT_DATE: unixDate,
      CONSIGNOR: consignorUid,
      ORIGIN_CITY: originCityInput || selectedSender?.CITY || '',
      ORIGIN_COUNTRY: String(selectedSender?.COUNTRY || '').trim().toUpperCase(),
      ORIGIN_COUNTRY_CODE: /^[A-Z]{2}$/.test(senderZone) ? senderZone : '',
      INTL_CARRIER: '',
      INTL_AWB: '',
      ORIGIN_PINCODE: originPincodeInput || '',
      CONSIGNEE: consigneeUid,
      DEST_CITY: destCityInput || selectedReceiver?.CITY || '',
      DEST_PINCODE: destPincodeInput || '',
      // TAT is a double precision column in ORDERS — numeric only. Receivers
      // without a TAT for the mode leave it blank/'N', which the DB rejects as
      // 'invalid input syntax for type double precision' when sent as a string.
      TAT: (parseFloat(tat) || 0),
      // Global contacts carry the ISO country code in ZONE (BookIntl), so pass
      // it through untouched; domestic rows use the canonical Z1…Z14 value.
      ZONE: isGlobalBooking ? (foreignZoneRaw || receiverZoneRaw || receiverZone) : (normalizeZone(rateParty?.ZONE) || receiverZone),
      MODE: selectedMode,
      GLOBAL: (isGlobalBooking || isOrderGlobal) ? 'Yes' : 'No',
      SHIPMENT_TYPE: finalShipmentType,
      EXPORT_TYPE: exportTypeVal,
      CURRENCY: 'INR',
      // BookIntl globals (core/book-order.js): booking type, destination
      // country and its ISO code travel with the order on global bookings.
      BOOKING_TYPE: (isGlobalBooking || isOrderGlobal) ? ((flagImport || isOrderOrigIntl) ? 'IMPORT' : 'EXPORT') : (flagReverse ? 'REVERSE' : 'FORWARD'),
      DEST_COUNTRY: isGlobalBooking ? destCountry : '',
      DEST_COUNTRY_CODE: isGlobalBooking ? (/^[A-Z]{2}$/.test(receiverZoneRaw) ? receiverZoneRaw : '') : '',
      COD: (!isGlobalBooking && flagCod) ? 'Yes' : 'No',
      TOPAY: (!isGlobalBooking && flagTopay) ? 'Yes' : 'No',
      FOV: (!isGlobalBooking && flagFov) ? 'Yes' : 'No',
      WEIGHT: summaryTotals.totalWgt || 0,
      CHG_WT: summaryTotals.totalChgWt || 0,
      PIECS: boxes.length || 0,
      VALUE: summaryTotals.totalAmount || 0,
      FRIGHT: parseFloat(calculatedCharges.fright) || 0,
      FUEL_CHG: parseFloat(calculatedCharges.fuelChg) || 0,
      COD_CHG: parseFloat(calculatedCharges.codChg) || 0,
      TOPAY_CHG: parseFloat(calculatedCharges.topayChg) || 0,
      FOV_CHG: parseFloat(calculatedCharges.fovChg) || 0,
      EWAY_CHG: parseFloat(calculatedCharges.ewayChg) || 0,
      AWB_CHG: parseFloat(calculatedCharges.awbChg) || 0,
      PACK_CHG: parseFloat(calculatedCharges.packChg) || 0,
      DEV_CHG: parseFloat(calculatedCharges.devChg) || 0,
      TAXABLE: parseFloat(calculatedCharges.taxable) || 0,
      SGST: parseFloat(calculatedCharges.sgst) || 0,
      CGST: parseFloat(calculatedCharges.cgst) || 0,
      IGST: parseFloat(calculatedCharges.igst) || 0,
      TOTAL: parseFloat(calculatedCharges.total) || 0,
      // Carrier buy cost — web seeds these silently from CarrierCalc on every
      // booking (BUY_* columns power the buy/sell margin reports).
      BUY_FREIGHT: parseFloat(carrierBuyCost?.BUY_FREIGHT) || 0,
      BUY_CN_COST: parseFloat(carrierBuyCost?.BUY_CN_COST) || 0,
      BUY_FUEL_DEV: parseFloat(carrierBuyCost?.BUY_FUEL_DEV) || 0,
      BUY_VAS: parseFloat(carrierBuyCost?.BUY_VAS) || 0,
      OTHER_BUY_COST: parseFloat(carrierBuyCost?.OTHER_BUY_COST) || 0,
      BUY_GST: parseFloat(carrierBuyCost?.BUY_GST) || 0,
      TOTAL_BUY_COST: parseFloat(carrierBuyCost?.TOTAL_BUY_COST) || 0,
    };
    const volDivisor = modeObj ? modeObj.volIngr : 5000;
    const multibox = boxes.map(b => ({
      WEIGHT: b.WEIGHT,
      LENGTH: b.LENGTH,
      BREADTH: b.BREADTH,
      HIGHT: b.HIGHT,
      VOLUME: b.VOLUME || ((b.LENGTH * b.BREADTH * b.HIGHT) / volDivisor),
      CHG_WT: b.CHG_WT
    }));
    const productsMapped = products.map(p => ({
      DOC_NUMBER: p.DOC_NUMBER,
      DOC_TYPE: p.DOC_TYPE || 'INV',
      PRODUCT: p.PRODUCT,
      // Web payload carries HSN_CODE and QTY for every product row (QTY falls
      // back to 1); the PRODUCTS sheet has both columns.
      HSN_CODE: p.HSN_CODE || '',
      QTY: Number(p.QTY) || 1,
      AMOUNT: p.AMOUNT || 0,
      EWAY_IF: p.EWAY_IF || ''
    }));
    return {
      order,
      multibox,
      products: productsMapped,
      notify: {
        fright_zero: optFrightZero,
        client: optClient,
        groups: optGroups,
        consignor: optConsignor,
        consignee: optConsignee,
      },
    };
  };

  // Reset after booking (Web: resetForNextBooking — SAV preserves customer/consignor/consignee/carrier)
  const resetForNextBooking = () => {
    const sav = flagSav;
    const dox = flagDox;
    setBoxes([]);
    boxEntryRef.current?.clear?.();
    setProducts([]);
    setFlagReverse(false);
    setFlagImport(false);
    const currentClient = clientsArray.find(c => (c.CODE || c.UID || '') === clientCode);
    if (currentClient?.PRODUCT) setProdName(currentClient.PRODUCT);
    setAwbNumber('');
    setAwbHint(null);
    setFlagCod(false);
    setFlagTopay(false);
    setFlagPcs(false);
    setModeChangeMsg('');
    // Global tab resets back to the default shipment type and drops the live
    // rate list (the next consignment refetches).
    setShipmentType('1');
    setIntlRates([]);
    setIntlRatesError('');
    intlRatesKeyRef.current = '';
    // The web resets the mode for every next booking, even when SAV preserves
    // the customer/sender context.
    setSelectedMode('');
    if (!sav) {
      setSelectedReceiver(null);
      setReceiverQuery('');
      setSelectedCarrier('');
      setDestCityInput('');
      setDestPincodeInput('');
    }
    if (!(sav && dox)) setFlagDox(false);
    else { setDoxWeight('0.1'); setDoxType('DL'); }
    setUserMadeInitialModeChoice(false);
    setModeTemporarilyUnlocked(false);
    setIsFormLocked(false);
  };

  // Start editing an order from its payload (Web: prefillEditOrder)
  const startEditFromPayload = (payload) => {
    const order = payload.order || payload;
    const boxesList = payload.boxes || [];
    const productsList = payload.products || [];
    setEditRef(order.REFERENCE || payload.REFERENCE || order.AWB_NUMBER || null);
    setBookingMessage('');
    setBookingMessageKind('info');
    if (order.CODE) {
      setClientCode(order.CODE);
      const client = clientsArray.find(c => (c.CODE || c.UID || '') === order.CODE);
      if (client) handleSelectClient(client);
    }
    const cnor = order.CONSIGNOR ? contactsList.find(c => c.UID === order.CONSIGNOR) : null;
    if (cnor) {
      setSelectedSender(cnor);
      setSenderQuery(cnor.NAME || '');
      if (cnor.PINCODE) setOriginPincodeInput(String(cnor.PINCODE));
      if (cnor.CITY) setOriginCityInput(cnor.CITY);
    } else {
      setSenderQuery(order.CONSIGNOR || '');
      setSelectedSender(null);
    }
    const cnee = order.CONSIGNEE ? contactsList.find(c => c.UID === order.CONSIGNEE) : null;
    if (cnee) {
      setSelectedReceiver(cnee);
      setReceiverQuery(cnee.NAME || '');
      if (cnee.PINCODE) setDestPincodeInput(String(cnee.PINCODE));
      if (cnee.CITY) setDestCityInput(cnee.CITY);
      if (cnee.CARRIER) setSelectedCarrier(cnee.CARRIER);
    } else {
      setReceiverQuery(order.CONSIGNEE || '');
      setSelectedReceiver(null);
      setDestCityInput(order.DEST_CITY || '');
      setDestPincodeInput(order.DEST_PINCODE || '');
    }
    setSelectedMode(order.MODE || '');
    setSelectedCarrier(order.CARRIER || '');
    setAwbNumber(order.AWB_NUMBER || '');
    setAwbHint(null);
    if (order.ORDER_DATE) setOrderDate(fmtFromUnix(order.ORDER_DATE));
    setFlagDox(String(order.SHIPMENT_TYPE || '').toUpperCase().startsWith('DOX'));
    setFlagTopay(order.TOPAY === 'Yes');
    setFlagCod(order.COD === 'Yes');
    setFlagFov(order.FOV === 'Yes');
    setFlagReverse(String(order.BOOKING_TYPE || '').toUpperCase() === 'REVERSE');
    setFlagImport(String(order.BOOKING_TYPE || '').toUpperCase() === 'IMPORT');
    setBoxes(boxesList.map((b, i) => ({ ...b, BOX_NUM: b.BOX_NUM || (i + 1) })));
    setProducts(productsList);
    setIsFormLocked(false);
    if (productsList.some(p => p.DOC_TYPE === 'DOX')) setFlagDox(true);
    // Global/Intl orders reopen on the Global tab with their shipment type.
    const orderIsIntl = ['INTL', 'EXPORT', 'IMPORT'].includes(String(order.BOOKING_TYPE || '').toUpperCase())
      || (String(order.GLOBAL || '').toUpperCase() === 'YES' && !!String(order.DEST_COUNTRY || '').trim());
    if (orderIsIntl) {
      setBookingType('global');
      const st = String(order.SHIPMENT_TYPE || '').trim().toLowerCase();
      const match = INTL_SHIPMENT_TYPES.find(t => t.label.toLowerCase() === st);
      setShipmentType(match ? match.id : '1');
    } else {
      setBookingType('domestic');
    }
  };

  // App-level edit navigation (Orders detail → Edit → book tab). Re-runs only when a
  // different order is picked (App clears editOrder after edit/submit via onEditDone).
  useEffect(() => {
    if (editOrder) startEditFromPayload(editOrder);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [editOrder]);

  // --- Add/Edit Contact (Web: jawaS/book-order-add-contact.js) ---
  const openAddContact = (type, contactToEdit = null) => {
    if (!clientCode) {
      showBookingMessage('Please select a Customer first before adding a contact', 'warn');
      return;
    }
    setAddContactType(type);
    setAcEditingContact(contactToEdit || null);
    acAutoNameSuffix.current = '';
    setAddContactVisible(true);
    if (contactToEdit) {
      const isGlb = String(contactToEdit.GLOBAL || '').toUpperCase() === 'Y'
        || (!!contactToEdit.COUNTRY && String(contactToEdit.COUNTRY).trim().toUpperCase() !== 'INDIA' && String(contactToEdit.COUNTRY).trim().toUpperCase() !== 'IN');
      const mob = isGlb ? String(contactToEdit.MOBILE || '') : String(contactToEdit.MOBILE || '').replace(/^91/, '');
      const z = String(contactToEdit.ZONE || '').trim().toUpperCase();
      setAcForm({
        name: contactToEdit.NAME || '',
        mobile: mob,
        pincode: String(contactToEdit.PINCODE || ''),
        address: contactToEdit.ADDRESS || '',
        email: contactToEdit.EMAIL || '',
        gstin: contactToEdit.GSTIN || '',
        pan: contactToEdit.PAN || '',
        aadhaar: contactToEdit.AADHAAR || '',
        carrier: contactToEdit.CARRIER || '',
        global: isGlb,
        country: contactToEdit.COUNTRY || (isGlb ? '' : 'INDIA'),
        countryCode: /^[A-Z]{2}$/.test(z) ? z : '',
        city: contactToEdit.CITY || '',
        state: contactToEdit.STATE || '',
      });
      setAcCountryResults([]);
      setAcCountryMeta(null);
      setAcPinResult({
        found: true,
        city: contactToEdit.CITY || '',
        state: contactToEdit.STATE || '',
        stateCode: contactToEdit.CODE_STATE || '',
        gstCode: contactToEdit.GST_CODE || '',
        zone: contactToEdit.ZONE || '',
        oda: contactToEdit.ODA || '',
        expressTat: contactToEdit.EXPRESS_TAT || '',
        airlineTat: contactToEdit.AIRLINE_TAT || '',
        surfaceTat: contactToEdit.SURFACE_TAT || '',
        premiumTat: contactToEdit.PREMIUM_TAT || '',
        manualZone: false
      });
      setAcPinStatus('✔');
    } else {
      const prefill = (type === 'sender' ? senderQuery : receiverQuery).trim();
      const defaultGlobal = isGlobalBooking && ((flagImport && type === 'sender') || (!flagImport && type === 'receiver'));
      setAcForm({
        name: prefill || '', mobile: '', pincode: '', address: '', email: '', gstin: '',
        pan: '', aadhaar: '', carrier: '', global: defaultGlobal,
        country: defaultGlobal ? '' : 'INDIA', countryCode: '', city: '', state: '',
      });
      setAcCountryResults([]);
      setAcCountryMeta(null);
      setAcPinResult(null);
      setAcPinStatus('');
    }
    setAcError('');
  };

  const handleAcCountryChange = async (q) => {
    const val = uppercaseText(q);
    setAcForm(f => ({ ...f, country: val, countryCode: '' }));
    setAcCountryMeta(null);
    if (!val.trim() || val.trim().length < 2) { setAcCountryResults([]); return; }
    try {
      const sess = await getSession();
      const resp = await fetch(`${API_BASE}/api/intl/countries?q=${encodeURIComponent(val.trim())}`, {
        headers: sess?.token ? { Authorization: `Bearer ${sess.token}` } : {},
      });
      if (!resp.ok) return;
      const json = await resp.json();
      setAcCountryResults(Array.isArray(json?.data) ? json.data.slice(0, 8) : []);
    } catch (_) {
      setAcCountryResults([]);
    }
  };

  const stripAcAutoNameSuffix = (nameVal) => {
    const suffix = acAutoNameSuffix.current;
    if (!suffix) return nameVal;
    acAutoNameSuffix.current = '';
    return nameVal.endsWith(suffix) ? nameVal.slice(0, -suffix.length) : nameVal;
  };

  const applyAcNameDestinationSuffix = (nameVal, city) => {
    const base = stripAcAutoNameSuffix(nameVal).trim();
    const cleanCity = String(city || '').trim().toUpperCase();
    if (!base || !cleanCity) return base;
    const suffix = ` - ${cleanCity}`;
    if (base.toUpperCase().endsWith(suffix)) return base;
    acAutoNameSuffix.current = suffix;
    return `${base}${suffix}`;
  };

  const handleAcPincodeChange = async (pin) => {
    acPinLatest.current = pin;
    setAcForm(f => ({ ...f, pincode: pin }));
    if (pin.length === 6 && /^\d{6}$/.test(pin)) {
      setAcPinStatus('…');
      const r = await searchPin(pin);
      // Race guard — ignore stale responses for an older pincode
      if (acPinLatest.current !== pin) return;
      if (r && r.found) {
        const isFromFallback = r.EXPRESS_TAT === null || r.EXPRESS_TAT === undefined;
        const manualZone = isFromFallback || !r.ZONE;
        if (!acEditingContact) {
          setAcForm(f => ({ ...f, name: applyAcNameDestinationSuffix(f.name, r.CITY) }));
        }
        setAcPinResult({
          found: true,
          city: r.CITY || '',
          state: r.STATE || '',
          stateCode: r.STATE_CODE || '',
          gstCode: r.GST_CODE || '',
          zone: r.ZONE || '',
          oda: r.ODA !== null && r.ODA !== undefined ? String(r.ODA) : '',
          expressTat: r.EXPRESS_TAT !== null && r.EXPRESS_TAT !== undefined ? String(r.EXPRESS_TAT) : '',
          airlineTat: r.AIRLINE_TAT !== null && r.AIRLINE_TAT !== undefined ? String(r.AIRLINE_TAT) : '',
          surfaceTat: r.SURFACE_TAT !== null && r.SURFACE_TAT !== undefined ? String(r.SURFACE_TAT) : '',
          premiumTat: r.PREMIUM_TAT !== null && r.PREMIUM_TAT !== undefined ? String(r.PREMIUM_TAT) : '',
          manualZone
        });
        setAcPinStatus(manualZone ? '⚠' : '✔');
      } else {
        if (!acEditingContact && acAutoNameSuffix.current) {
          setAcForm(f => ({ ...f, name: stripAcAutoNameSuffix(f.name) }));
        }
        setAcPinResult({
          found: false,
          city: '',
          state: '',
          stateCode: '',
          gstCode: '',
          zone: '',
          oda: '',
          expressTat: '',
          airlineTat: '',
          surfaceTat: '',
          premiumTat: '',
          manualZone: true
        });
        setAcPinStatus('✖');
      }
    } else {
      if (!acEditingContact && acAutoNameSuffix.current) {
        setAcForm(f => ({ ...f, name: stripAcAutoNameSuffix(f.name) }));
      }
      setAcPinResult(null);
      setAcPinStatus('');
    }
  };

  const handleAcSave = async () => {
    setAcError('');
    const isGlb = !!acForm.global;
    const name = acForm.name.trim();
    const mobile = acForm.mobile.trim();
    const address = acForm.address.trim();
    const pincode = acForm.pincode.trim();
    const city = (isGlb ? acForm.city : (acPinResult?.city || acForm.city || '')).trim();
    const state = (isGlb ? acForm.state : (acPinResult?.state || acForm.state || '')).trim();
    const country = isGlb ? acForm.country.trim().toUpperCase() : 'INDIA';
    const zone = (isGlb ? (acForm.countryCode || acPinResult?.zone || '') : (acPinResult?.zone || '')).trim().toUpperCase();
    const pinRequired = !isGlb || Number(acCountryMeta?.pincode_avail ?? 1) === 1;

    if (!name || !mobile || !address || (pinRequired && !pincode)) {
      setAcError(pinRequired ? 'Name, Mobile, Address and Pincode are required.' : 'Name, Mobile and Address are required.');
      return;
    }
    if (isGlb) {
      if (!country) { setAcError('Country is required for a Global contact.'); return; }
      if (mobile.length < 7) { setAcError('Enter a valid international mobile number.'); return; }
    } else {
      if (mobile.length !== 10 || !InputValidator.mobile(`91${mobile}`)) {
        setAcError('Mobile number must be exactly 10 digits.');
        return;
      }
      if (!InputValidator.pin(pincode)) {
        setAcError('Pincode must be exactly 6 digits.');
        return;
      }
    }
    if (acForm.email.trim() && !InputValidator.email(acForm.email.trim())) {
      setAcError('Enter a valid email address.');
      return;
    }
    const gstin = acForm.gstin.trim().toUpperCase();
    if (gstin && !InputValidator.gstin(gstin)) {
      setAcError('Enter a valid GSTIN.');
      return;
    }
    const pan = acForm.pan.trim().toUpperCase();
    const aadhaar = acForm.aadhaar.replace(/\D/g, '').trim();
    if (!city) {
      setAcError('City is required. Please enter City.');
      return;
    }
    if (!zone) {
      setAcError(isGlb ? 'Select a Country from suggestions to set Country Code.' : 'Zone is required. Enter Zone manually.');
      return;
    }
    setAcSaving(true);
    try {
      const payload = {
        ...(acEditingContact?.UID ? { UID: acEditingContact.UID } : {}),
        NAME: name,
        MOBILE: isGlb ? mobile : ('91' + mobile),
        ADDRESS: address,
        PINCODE: pincode || (isGlb ? '0000' : ''),
        EMAIL: acForm.email.trim() || null,
        GSTIN: gstin || null,
        PAN: pan || null,
        AADHAAR: aadhaar || null,
        CARRIER: acForm.carrier.trim() || null,
        GLOBAL: isGlb ? 'Y' : 'N',
        COUNTRY: country || 'INDIA',
        BRANCH: activeClient?.BRANCH || '',
        CODE: clientCode,
        CITY: city,
        STATE: state,
        CODE_STATE: isGlb ? '' : (acPinResult?.stateCode || ''),
        GST_CODE: isGlb ? '' : (acPinResult?.gstCode || ''),
        ZONE: zone,
        ODA: isGlb ? null : (acPinResult?.oda || null),
        EXPRESS_TAT: isGlb ? 0 : (parseFloat(acPinResult?.expressTat) || 0),
        AIRLINE_TAT: isGlb ? 0 : (parseFloat(acPinResult?.airlineTat) || 0),
        SURFACE_TAT: isGlb ? 0 : (parseFloat(acPinResult?.surfaceTat) || 0),
        PREMIUM_TAT: isGlb ? 0 : (parseFloat(acPinResult?.premiumTat) || 0),
      };
      const res = await fetch(`${apiBase}/api/writeB2B2C`, {
        method: 'POST',
        headers: { 'Authorization': `Bearer ${token}`, 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
      });
      const json = await res.json();
      if (json.status === 'error') throw new Error(json.message || 'Failed to save contact');
      const record = json.record || json.data || { ...payload };
      if (!record.UID) record.UID = json.uid || ('UID_' + Date.now());
      if (!record.NAME) record.NAME = name;
      if (onContactCreated) onContactCreated(record);
      if (addContactType === 'sender') handleSelectSender(record);
      else handleSelectReceiver(record);
      showToast({ title: acEditingContact ? 'Contact Updated' : 'Contact Added', msg: `${record.NAME} saved.`, tone: 'success' });
      setAddContactVisible(false);
    } catch (err) {
      const m = err.message || 'Failed to save contact.';
      setAcError(m);
      showToast({ title: 'Contact Error', msg: m, tone: 'error' });
    } finally {
      setAcSaving(false);
    }
  };

  // Auto-dismissing booking message — it must not linger on screen forever.
  const bookingMsgTimerRef = useRef(null);
  const showBookingMessage = (msg, kind = 'info', duration = 5000) => {
    if (bookingMsgTimerRef.current) clearTimeout(bookingMsgTimerRef.current);
    setBookingMessage(msg);
    setBookingMessageKind(kind);
    if (msg) {
      showToast({
        title: kind === 'error' ? 'Booking Error' : kind === 'success' ? 'Booking' : 'Notice',
        msg,
        tone: kind === 'error' ? 'error' : kind === 'success' ? 'success' : 'info',
      });
    }
    if (duration > 0) {
      bookingMsgTimerRef.current = setTimeout(() => {
        setBookingMessage('');
        setBookingMessageKind('info');
      }, duration);
    }
  };

  useEffect(() => () => {
    if (bookingMsgTimerRef.current) clearTimeout(bookingMsgTimerRef.current);
    if (focusTimerRef.current) clearTimeout(focusTimerRef.current);
    delayedActionTimersRef.current.forEach(timer => clearTimeout(timer));
    delayedActionTimersRef.current.clear();
    Keyboard.dismiss();
  }, []);

  // While BookOrder is mounted, Android Back never leaves the booking page.
  // An open popup gets first priority and is dismissed before the event is
  // consumed; with no popup open, the form remains exactly where it is.
  useEffect(() => {
    if (!isActive || Platform.OS !== 'android' || !BackHandler?.addEventListener) return undefined;
    const handleBookOrderBack = () => {
      // Cancel delayed focus/modal actions first. Otherwise a queued carrier,
      // focus, or mode opener could act just after Back dismissed a popup.
      if (focusTimerRef.current) {
        clearTimeout(focusTimerRef.current);
        focusTimerRef.current = null;
      }
      delayedActionTimersRef.current.forEach(timer => clearTimeout(timer));
      delayedActionTimersRef.current.clear();
      if (addContactVisible) {
        setAddContactVisible(false);
        return true;
      }
      if (hsnModalVisible) {
        setHsnModalVisible(false);
        return true;
      }
      if (buyCostVisible) {
        setBuyCostVisible(false);
        return true;
      }
      if (orderDateModalVisible) {
        setOrderDateModalVisible(false);
        return true;
      }
      if (editFilterVisible) {
        setEditFilterVisible(false);
        return true;
      }
      if (bookingType === 'edit') {
        setBookingType('domestic');
        return true;
      }
      if (onBackHome) {
        onBackHome();
        return true;
      }
      return false;
    };

    const subscription = BackHandler.addEventListener('hardwareBackPress', handleBookOrderBack);
    return () => subscription?.remove?.();
  }, [isActive, addContactVisible, hsnModalVisible, buyCostVisible, orderDateModalVisible, editFilterVisible, bookingType, onBackHome]);

  // Submit Handler (Web: book_button click — edit → PUT /api/editOrder, new → POST /api/bookOrder,
  // waits for server confirmation, then renders the last-booked card)
  const handleSubmit = async () => {
    Keyboard.dismiss();
    if (bookingMsgTimerRef.current) clearTimeout(bookingMsgTimerRef.current);
    setBookingMessage('');
    setBookingMessageKind('info');
    if (!isMainDetailsComplete) {
      showBookingMessage('Please fill Customer, Sender, Receiver, Mode and Carrier.', 'error', 6000);
      return;
    }
    if (boxes.length === 0 && products.length === 0) {
      showBookingMessage('Please add at least one Box or Product.', 'error', 6000);
      return;
    }
    if (isGlobalBooking) {
      const hasCountry = flagImport
        ? !!(String(selectedSender?.COUNTRY || '').trim() || String(selectedReceiver?.COUNTRY || '').trim())
        : !!String(selectedReceiver?.COUNTRY || '').trim();
      if (!hasCountry) {
        showBookingMessage(flagImport ? 'Consignor must have an origin Country for an import booking.' : 'Consignee must have a destination Country for a global booking.', 'error', 6000);
        return;
      }
      if (!intlMatch) {
        showBookingMessage('Select an international carrier — waiting for live rates.', 'error', 6000);
        return;
      }
    }
    const payload = buildBookingPayload();
    if (!editRef && activeClient) {
      const c = activeClient;
      const masterStatus = String(c.STATUS || 'ACTIVE').trim().toUpperCase();
      if (['BLOCKED', 'INACTIVE', 'DISCONTINUED', 'DELETED'].includes(masterStatus)) {
        showBookingMessage(`Account '${c.CODE}' is ${masterStatus}. New order booking is disabled.`, 'error', 6000);
        return;
      }
      if (String(c['20_DAYS_LIMIT'] || 'N').trim().toUpperCase() === 'Y' && Number(c.OLDEST_UNPAID_DAYS || 0) > 20) {
        showBookingMessage(`20-Days Limit Exceeded: Oldest unpaid bill is ${c.OLDEST_UNPAID_DAYS} days old.`, 'error', 6000);
        return;
      }
      const unpaidLimit = parseInt(c.UNPAID_BILL_LIMIT || 0, 10);
      const unpaidCount = parseInt(c.UNPAID_BILLS_COUNT || 0, 10);
      if (unpaidLimit > 0 && unpaidCount >= unpaidLimit) {
        showBookingMessage(`Unpaid Bill Limit Reached: ${unpaidCount} open bill(s) / Limit ${unpaidLimit}.`, 'error', 6000);
        return;
      }
      const creditLimit = parseFloat(c.CREDIT_LIMIT || 0);
      const crossAllowed = ['yes', 'y'].includes(String(c.CROSS_LIMIT || '').trim().toLowerCase());
      const exposure = parseFloat(c.USED_LIMIT || 0) + parseFloat(payload?.order?.TOTAL || 0);
      if (creditLimit > 0 && !crossAllowed && exposure > creditLimit) {
        showBookingMessage(`Credit Limit Crossed: Exposure ₹${exposure.toLocaleString('en-IN')} exceeds Limit ₹${creditLimit.toLocaleString('en-IN')}.`, 'error', 6000);
        return;
      }
      if (c.LOCK_STATUS && c.LOCK_STATUS !== 'ACTIVE') {
        const reason = (Array.isArray(c.LOCK_REASONS) && c.LOCK_REASONS[0]) || `Booking locked (${c.LOCK_STATUS}).`;
        showBookingMessage(reason, 'error', 6000);
        return;
      }
    }
    if (editRef) {
      payload.order.REFERENCE = editRef;
      payload.deleteMultibox = true;
      payload.deleteProducts = true;
    }
    setBookForm(payload);
    showOverlay(editRef ? 'Updating order...' : 'Booking order...', 30000);
    try {
      const result = await onBookOrder(payload);
      const ref = result?.reference || editRef || payload.order.AWB_NUMBER;
      if (result?.ok) {
        if (editRef) {
          showBookingMessage(result.confirmed ? `Order ${ref} updated successfully!` : `Updated (Ref: ${ref}) — server confirmation pending.`, result.confirmed ? 'success' : 'warn', 5000);
        } else {
          showBookingMessage(result.confirmed ? `Booked successfully! Reference: ${ref}` : `Booked (Ref: ${ref}) — server confirmation pending.`, result.confirmed ? 'success' : 'warn', 5000);
        }
        // Web parity (renderLastBooked): the card renders the FLAT order record —
        // NOT the nested { order, multibox, products } payload, else every field
        // shows as NaN/blank. Boxes/products ride along so Edit can re-prefill them.
        // Record the transaction (booked / pending)
        recordBookingTxn({ id: `${Date.now()}-${ref || 'x'}`, ts: Date.now(), status: result.confirmed ? 'booked' : 'pending', ref });
        setLastBookedOrder({
          ...payload.order,
          REFERENCE: payload.order.REFERENCE || ref,
          reference: ref,
          boxes: payload.multibox,
          products: payload.products,
        });
        setEditRef(null);
    setManualRate(null);
    setManualAddRate(null);
    setManualFright(null);
    setManualCharges(null);
        onEditDone && onEditDone();
        resetForNextBooking();
      } else {
        showBookingMessage(`Booking failed: ${result?.message || 'Unknown error'}`, 'error', 8000);
        recordBookingTxn({ id: `${Date.now()}-err`, ts: Date.now(), status: 'error', ref, message: result?.message || 'Unknown error' });
      }
    } catch (e) {
      showBookingMessage(`Booking failed: ${e.message}`, 'error', 8000);
      recordBookingTxn({ id: `${Date.now()}-err2`, ts: Date.now(), status: 'error', ref: editRef || payload.order.AWB_NUMBER, message: e.message });
    } finally {
      hideOverlay();
    }
  };

  // Delete order (Web: boDeleteOrder → DELETE /api/deleteOrder)
  const handlePrintLastBooked = useCallback(async (kind) => {
    if (!lastBookedOrder) return;
    try {
      docgen.setDocgenContext({
        modesDataMap: new Map(Object.entries(modesMap || {})),
        branchDataMap: new Map(Object.entries(branchesMap || {})),
        labelLayout: '4up-portrait',
      });
      const cnor = b2b2cMap?.[lastBookedOrder.CONSIGNOR] || contactsList.find(c => c.UID === lastBookedOrder.CONSIGNOR);
      const cnee = b2b2cMap?.[lastBookedOrder.CONSIGNEE] || contactsList.find(c => c.UID === lastBookedOrder.CONSIGNEE);
      const branch = branchesMap?.[lastBookedOrder.BRANCH];
      const ctx = {
        cnor,
        cnee,
        products: lastBookedOrder.products || [],
        multiboxItems: lastBookedOrder.boxes || [],
        branch,
        layout: '4up-portrait',
      };
      const awbOrRef = lastBookedOrder.AWB_NUMBER || lastBookedOrder.REFERENCE || lastBookedOrder.reference || 'Order';
      const html = docgen.buildSingleDocHtml(kind, lastBookedOrder, ctx);
      const title = `${kind === 'Label' ? 'Label' : 'Docs+Box'} - ${awbOrRef}`;
      if (Platform.OS === 'web') docgen.openDocInNewTab(title, html);
      else await Print.printAsync({ html });
    } catch (e) {
      showToast({ title: 'Print Failed', msg: e?.message || 'Unable to print document.', tone: 'error' });
    }
  }, [lastBookedOrder, modesMap, branchesMap, b2b2cMap, contactsList, showToast]);

  const handleDeleteOrder = async (ref) => {
    if (!canDelete) {
      Alert.alert('Access Denied', 'Only Admin or Master can delete orders.');
      return;
    }
    if (!ref) return;
    Alert.alert('Delete Order', `Delete order ${ref}? This cannot be undone.`, [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Delete', style: 'destructive',
        onPress: async () => {
          try {
            // Order delete is OTP-gated (web boDeleteOrder parity)
            const writeToken = await otpGate.open('order_write', ref, `Delete order ${ref}`);
            if (!writeToken) return;
            const res = await fetch(`${apiBase}/api/deleteOrder`, {
              method: 'DELETE',
              headers: { 'Authorization': `Bearer ${token}`, 'Content-Type': 'application/json' },
              body: JSON.stringify({ reference: ref, write_token: writeToken })
            });
            const json = await res.json();
            if (json.status === 'error') throw new Error(json.message);
            setLastBookedOrder(null);
            showToast({ title: 'Order Deleted', msg: `Order ${ref} deleted.`, tone: 'success' });
          } catch (err) {
            showToast({ title: 'Delete Failed', msg: err.message, tone: 'error' });
            Alert.alert('Delete Failed', err.message);
          }
        }
      }
    ]);
  };

  // Clear All Form (Web: resetFullForm)
  const handleClearAll = () => {
    Keyboard.dismiss();
    setSelectedSender(null);
    setSenderQuery('');
    setSelectedReceiver(null);
    setReceiverQuery('');
    setDestCityInput('');
    setDestPincodeInput('');
    setOriginCityInput('');
    setOriginPincodeInput('');
    setBoxes([]);
    boxEntryRef.current?.clear?.();
    setProducts([]);
    setFlagReverse(false);
    setFlagImport(false);
    setProdName('');
    setProdHsn('');
    setProdQty('1');
    setProdDocNo('');
    setProdEway('');
    setProdAmount('');
    setHsnHint('');
    setHsnRestrictedWarn('');
    setHsnSuggestions([]);
    setDoxWeight('');
    setBoxMode('Single');
    setShipmentType('1');
    setAwbNumber('');
    setAwbHint(null);
    setFlagCod(false);
    setFlagTopay(false);
    setFlagDox(false);
    setFlagPcs(false);
    setFlagSav(false);
    setClientCode('');
    setSelectedMode('');
    setSelectedCarrier('');
    setEditRef(null);
    setManualRate(null);
    setManualAddRate(null);
    setManualFright(null);
    setManualCharges(null);
    setBookingMessage('');
    setModeChangeMsg('');
    setUserMadeInitialModeChoice(false);
    setNeedsModeSelection(false);
    setModeTemporarilyUnlocked(false);
    setIsFormLocked(false);
  };

  const handleBookingTypeChange = (nextType) => {
    if (!nextType || nextType === bookingType) return;
    const hasDirty = Boolean(
      (clientCode && clientCode !== (bookForm?.code || '')) ||
      selectedSender || selectedReceiver ||
      senderQuery.trim() || receiverQuery.trim() ||
      boxes.length > 0 || products.length > 0 ||
      awbNumber.trim() || editRef ||
      prodName.trim() || prodDocNo.trim() || prodAmount.trim() || boxEntryRef.current?.hasDraft?.()
    );
    const applySwitch = () => {
      const label = nextType === 'global' ? 'Loading Global Booking...' : nextType === 'edit' ? 'Loading Edit Orders...' : 'Loading Domestic Booking...';
      showOverlay(label, 1500);
      requestAnimationFrame(() => {
        handleClearAll();
        setBookingType(nextType);
      });
    };
    if (!hasDirty) {
      applySwitch();
      return;
    }
    const msg = 'Switching booking mode will clear the current form data. Continue?';
    if (Platform.OS === 'web' && typeof window !== 'undefined' && typeof window.confirm === 'function') {
      if (window.confirm(msg)) applySwitch();
      return;
    }
    Alert.alert('Switch Mode?', msg, [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Reset & Switch', style: 'destructive', onPress: applySwitch },
    ]);
  };

  // Edit Order tab handlers (Web edit-order.js list pane + prefillEditOrder)
  const resetEditFilters = () => {
    setEditFilters({ start: '', end: '', branch: '', code: '', carrier: '' });
  };

  const handleEditAddOrder = () => {
    setEditListError('');
    setEditListQuery('');
    resetEditFilters();
    handleClearAll();
    setBookingType('domestic');
  };

  const handlePickEditOrder = (order) => {
    if (!order || isClient) return;
    // Web blocks editing once an invoice has been generated (INV_NUMBER set).
    const invNo = String(order.INV_NUMBER || '').trim();
    if (invNo) {
      setEditListError(`Cannot edit order ${order.REFERENCE}: Invoice ${invNo} is already generated.`);
      return;
    }
    setEditListError('');
    showOverlay(`Loading order ${order.REFERENCE}...`, 1500);
    // Prefill exactly like Web prefillEditOrder: order row + its MULTIBOX /
    // PRODUCTS rows, so the form reopens with every box and product. The order's
    // global flag decides whether the screen lands on the Global form.
    requestAnimationFrame(() => {
      startEditFromPayload({
        order,
        boxes: multiboxMap?.[order.REFERENCE] || [],
        products: productsMap?.[order.REFERENCE] || [],
      });
    });
  };

  const headerAndModeSwitch = (
    <>
      <PageHeader
        title="Book Order"
        subtitle="Create consignments & generate shipping labels"
      />

      {/* ── Domestic ↔ Global ↔ Edit mode switch ── */}
      <View style={styles.bookingTypeToggleRow}>
        <SegmentedToggle
          options={[
            { key: 'domestic', label: 'Domestic', icon: 'truck-delivery' },
            { key: 'global', label: 'Global', icon: 'earth' },
            ...(!isClient ? [{ key: 'edit', label: 'Edit', icon: 'pencil' }] : []),
          ]}
          value={bookingType}
          onChange={handleBookingTypeChange}
          colors={BOOK_GRAD}
          size="md"
        />
      </View>
    </>
  );

  return (
    <KeyboardAvoidingView
      style={styles.keyboardPage}
      behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
      keyboardVerticalOffset={Platform.OS === 'ios' ? 72 : 0}
    >
      {bookingType === 'edit' ? (
        <View style={[styles.scrollPage, isCompactMobile && styles.scrollPageCompact, { paddingBottom: 14 }]}>
          {headerAndModeSwitch}
          {/* ── EDIT ORDER LIST (Web: editOrdersListPane) ── */}
          <Tray
            title={`Edit Order (${editFilteredOrders.length})`}
            icon="pencil"
            iconColors={BOOK_GRAD}
            style={{ flex: 1 }}
            right={
              <TouchableOpacity style={styles.editAddBtn} onPress={handleEditAddOrder} accessibilityRole="button" accessibilityLabel="Add new order">
                <Text style={styles.editAddBtnText}>+ Add</Text>
              </TouchableOpacity>
            }
          >
            <SearchBar
              placeholder="Search AWB, Ref, Invoice, Client..."
              hints={['Try an AWB number…', 'Try a reference…', 'Try a client or consignee…']}
              value={editListQuery}
              onChangeText={setEditListQuery}
              onFilterPress={() => setEditFilterVisible(true)}
              filterActive={editActiveFilterCount > 0}
              filterCount={editActiveFilterCount}
              style={styles.editSearchBar}
            />

            {editListError ? (
              <View style={styles.editListErr}>
                <Text style={styles.editListErrText}>{editListError}</Text>
                <TouchableOpacity onPress={() => setEditListError('')} accessibilityRole="button" accessibilityLabel="Dismiss error">
                  <Text style={styles.editListErrClose}>✕</Text>
                </TouchableOpacity>
              </View>
            ) : null}

            {editFilteredOrders.length ? (
              <FlatList
                data={editFilteredOrders}
                keyExtractor={(o, i) => String(o?.REFERENCE || i)}
                style={{ flex: 1 }}
                initialNumToRender={12}
                maxToRenderPerBatch={10}
                windowSize={5}
                removeClippedSubviews={Platform.OS === 'android'}
                renderItem={({ item: o }) => {
                  const cnorObj = b2b2cMap[o.CONSIGNOR] || contactsList.find(c => c && (c.UID === o.CONSIGNOR || c.CODE === o.CONSIGNOR));
                  const cneeObj = b2b2cMap[o.CONSIGNEE] || contactsList.find(c => c && (c.UID === o.CONSIGNEE || c.CODE === o.CONSIGNEE));
                  const cnor = cnorObj?.NAME || o.CONSIGNOR || 'Unknown';
                  const cnee = cneeObj?.NAME || o.CONSIGNEE || 'Unknown';
                  const invNo = String(o.INV_NUMBER || '').trim();
                  return (
                    <ListItem
                      title={`${o.AWB_NUMBER || 'No AWB'}${o.CODE ? ` - ${o.CODE}` : ''}`}
                      subtitle={[
                        `${cnor} → ${cnee}${o.DEST_CITY ? ` - ${o.DEST_CITY}` : ''}`,
                        `Ref: ${o.REFERENCE} | ${formatShortOrderDate(o.ORDER_DATE)}`,
                      ]}
                      status={invNo ? `Inv: ${invNo}` : undefined}
                      statusColor={invNo ? ['#fbbf24', '#f59e0b'] : undefined}
                      onPress={() => handlePickEditOrder(o)}
                      style={editRef === o.REFERENCE ? styles.editListItemSelected : undefined}
                    />
                  );
                }}
              />
            ) : (
              <Text style={styles.editListEmpty}>
                {orders.length ? 'No matching orders.' : 'Loading orders…'}
              </Text>
            )}
          </Tray>

          {editFilterVisible ? (
            <FilterModal
            visible={editFilterVisible}
            title="Filter Orders"
            resultCount={editFilteredOrders.length}
            dateRange={{
              start: editFilters.start,
              end: editFilters.end,
              onStart: (v) => setEditFilters(prev => ({ ...prev, start: v })),
              onEnd: (v) => setEditFilters(prev => ({ ...prev, end: v })),
            }}
            sections={[
              { title: 'BRANCH', options: editFilterOptions.branches, selected: editFilters.branch, onSelect: (v) => setEditFilters(prev => ({ ...prev, branch: v })) },
              { title: 'CLIENT', options: editFilterOptions.codes, selected: editFilters.code, onSelect: (v) => setEditFilters(prev => ({ ...prev, code: v })) },
              { title: 'CARRIER', options: editFilterOptions.carriers, selected: editFilters.carrier, onSelect: (v) => setEditFilters(prev => ({ ...prev, carrier: v })) },
            ]}
            onApply={() => setEditFilterVisible(false)}
            onReset={resetEditFilters}
            onClose={() => setEditFilterVisible(false)}
          />
          ) : null}
        </View>
      ) : (
      <ScrollView
        ref={keyboardScrollRef}
        style={[styles.scrollPage, isCompactMobile && styles.scrollPageCompact]}
        contentContainerStyle={{ flexGrow: 1, paddingBottom: 180 }}
        keyboardShouldPersistTaps="handled"
        automaticallyAdjustKeyboardInsets={true}
        keyboardDismissMode={Platform.OS === 'ios' ? 'interactive' : 'on-drag'}
      >
        {headerAndModeSwitch}
          {/* ── EDIT BANNER (Web: prefillEditOrder banner) ── */}
          {editRef ? (
            <View style={styles.editBanner}>
              <Text style={styles.editBannerText}>✏️ Editing Order: {editRef}</Text>
              <TouchableOpacity onPress={() => { setEditRef(null); setBookingMessage(''); onEditDone && onEditDone(); setBookingType('edit'); }}>
                <Text style={{ color: '#b45309', fontWeight: '800' }}>✕</Text>
              </TouchableOpacity>
            </View>
          ) : null}

          {/* ── BOOKING MESSAGE (Web: bookingMessage) ── */}
          {bookingMessage ? (
            <View style={[styles.bookingMsgBox, bookingMessageKind === 'success' && styles.bookingMsgSuccess, bookingMessageKind === 'error' && styles.bookingMsgError, bookingMessageKind === 'warn' && styles.bookingMsgWarn]}>
              <Text style={styles.bookingMsgText}>{bookingMessage}</Text>
            </View>
          ) : null}

          {/* ── SECTION 1: Order Date & Client ── */}
          <Tray
            title="1 · Order Date"
            icon="calendar"
            iconColors={BOOK_GRAD}
            floating
            compact
            bottomTitle="2 · Client"
            bottomIcon="crm"
            bottomColors={BOOK_GRAD}
            topRight={!isGlobalBooking ? (
              <TouchableOpacity
                accessible
                accessibilityRole="checkbox"
                accessibilityState={{ checked: flagReverse }}
                disabled={isFormLocked}
                onPress={() => {
                  const nextReverse = !flagReverse;
                  setFlagReverse(nextReverse);
                  if (selectedSender || selectedReceiver) {
                    const prevSender = selectedSender;
                    const prevReceiver = selectedReceiver;
                    const prevSQ = senderQuery;
                    const prevRQ = receiverQuery;
                    const prevOP = originPincodeInput;
                    const prevDP = destPincodeInput;
                    const prevOC = originCityInput;
                    const prevDC = destCityInput;
                    setSelectedSender(prevReceiver);
                    setSenderQuery(prevRQ);
                    setOriginPincodeInput(prevDP);
                    setOriginCityInput(prevDC);
                    setSelectedReceiver(prevSender);
                    setReceiverQuery(prevSQ);
                    setDestPincodeInput(prevOP);
                    setDestCityInput(prevOC);
                    const rateContact = nextReverse ? prevReceiver : prevSender;
                    setSelectedCarrier(rateContact?.CARRIER ? String(rateContact.CARRIER).trim() : '');
                  }
                }}
                style={[styles.reverseChip, flagReverse && styles.reverseChipActive, isFormLocked && styles.btnDisabled]}
              >
                <View style={[styles.reverseCheckbox, flagReverse && styles.reverseCheckboxChecked]}>
                  {flagReverse ? <Icon name="check" size={11} color="#ffffff" /> : null}
                </View>
                <GradientText colors={BOOK_GRAD} style={styles.reverseChipText}>Reverse</GradientText>
              </TouchableOpacity>
            ) : (
              <TouchableOpacity
                accessible
                accessibilityRole="checkbox"
                accessibilityState={{ checked: flagImport }}
                disabled={isFormLocked}
                onPress={() => {
                  setFlagImport(v => !v);
                  if (selectedSender || selectedReceiver) {
                    const prevSender = selectedSender;
                    const prevReceiver = selectedReceiver;
                    const prevSQ = senderQuery;
                    const prevRQ = receiverQuery;
                    const prevOP = originPincodeInput;
                    const prevDP = destPincodeInput;
                    const prevOC = originCityInput;
                    const prevDC = destCityInput;
                    setSelectedSender(prevReceiver);
                    setSenderQuery(prevRQ);
                    setOriginPincodeInput(prevDP);
                    setOriginCityInput(prevDC);
                    setSelectedReceiver(prevSender);
                    setReceiverQuery(prevSQ);
                    setDestPincodeInput(prevOP);
                    setDestCityInput(prevOC);
                  }
                }}
                style={[styles.reverseChip, flagImport && styles.reverseChipActive, isFormLocked && styles.btnDisabled]}
              >
                <View style={[styles.reverseCheckbox, flagImport && styles.reverseCheckboxChecked]}>
                  {flagImport ? <Icon name="check" size={11} color="#ffffff" /> : null}
                </View>
                <GradientText colors={BOOK_GRAD} style={styles.reverseChipText}>Import</GradientText>
              </TouchableOpacity>
            )}
        style={[isFormLocked && styles.trayLocked, styles.compactBottomTitleTray]}
      >
        <View style={[styles.rowGrid, isCompactMobile && styles.rowGridMobile]}>
          <View style={{ flex: 2 }}>
            <TouchableOpacity
              accessible
              accessibilityRole="button"
              accessibilityLabel="Choose order date"
              disabled={isFormLocked}
              style={[styles.calendarTriggerBtn, styles.compactCalendarTrigger, isFormLocked && styles.btnDisabled]}
              onPress={() => setOrderDateModalVisible(true)}
            >
              <Icon name="calendar" size={14} color={isFormLocked ? '#94a3b8' : '#0284c7'} />
              <Text style={[styles.calendarTriggerText, isFormLocked && styles.textDisabled]}>
                {formatDateDisplay(orderDate)}
              </Text>
            </TouchableOpacity>
          </View>

          <View style={{ flex: 3 }}>
            <Dropdown
              value={clientCode}
              compact
              options={clientOptions}
              onChange={handleClientDropdownChange}
              searchable
              placeholder="Select Client"
              disabled={isFormLocked}
            />
          </View>
        </View>
      </Tray>

      {/* ── SECTION 2: Consignor & Consignee ── */}
      <Tray
        title="3 · Consignor"
        icon="package-up"
        iconColors={BOOK_GRAD}
        floating
        compact
        bottomTitle="4 · Consignee"
        bottomIcon="package-down"
        bottomColors={BOOK_GRAD}
        style={[isFormLocked && styles.trayLocked, styles.compactBottomTitleTray]}
      >
        {/* Consignor (Sender) */}
        <View style={styles.partyBlock}>
          <TextInput
            ref={senderInputRef}
            onFocus={() => {
              if (!clientCode) {
                showBookingMessage('Please select a Customer first', 'warn');
              } else {
                ensureInputVisible(senderInputRef, true);
              }
            }}
            editable={!isFormLocked && !!clientCode}
            style={[styles.inputWeb, (isFormLocked || !clientCode) && styles.inputDisabled, styles.trayInput, styles.compactTrayInput]}
            placeholder={!clientCode ? 'Select Customer first...' : 'Type consignor name or phone...'}
            placeholderTextColor="#94a3b8"
            value={senderQuery}
            onChangeText={(text) => {
              setSenderQuery(uppercaseText(text));
              if (selectedSender) setSelectedSender(null);
            }}
            returnKeyType="next"
            blurOnSubmit={false}
            onSubmitEditing={() => {
              if (filteredSenders.length > 0) {
                handleSelectSender(filteredSenders[0]);
                receiverInputRef.current?.focus?.();
              } else {
                receiverInputRef.current?.focus?.();
              }
            }}
          />

          {Boolean(senderQuery && !selectedSender && clientCode && !isFormLocked) ? (
            <View style={styles.autocompleteBox}>
              {filteredSenders.length > 0 ? (
                filteredSenders.map((c, idx) => (
                  <View key={idx} style={styles.acRowWrap}>
                    <TouchableOpacity
                      accessible
                      accessibilityRole="button"
                      accessibilityLabel={`Select sender ${c.NAME || ''}`}
                      style={styles.autocompleteItem}
                      onPress={() => handleSelectSender(c)}
                    >
                      <Text style={styles.autocompleteName}>{c.NAME}</Text>
                      {c.ADDRESS ? <Text style={styles.autocompleteAddr} numberOfLines={1}>{c.ADDRESS}</Text> : null}
                      <Text style={styles.autocompleteSub}>
                        {[c.CITY, c.PINCODE].filter(Boolean).join(' - ') || 'City N/A'}{c.MOBILE ? ` • Ph: ${c.MOBILE}` : ''}
                      </Text>
                    </TouchableOpacity>
                    <TouchableOpacity
                      accessible
                      accessibilityRole="button"
                      accessibilityLabel={`Edit sender ${c.NAME || ''}`}
                      style={styles.acEditBtn}
                      onPress={() => openAddContact('sender', c)}
                    >
                      <Icon name="edit" size={13} color="#ea580c" />
                    </TouchableOpacity>
                  </View>
                ))
              ) : (
                <View style={styles.autocompleteEmpty}>
                  <Text style={styles.autocompleteEmptyText}>No matching contacts found for “{senderQuery}”</Text>
                </View>
              )}
              <TouchableOpacity accessible accessibilityRole="button" accessibilityLabel="Add new sender contact" style={styles.autocompleteAddNew} onPress={() => { openAddContact('sender'); }}>
                <Text style={styles.autocompleteAddNewText}>+ Add New Contact</Text>
              </TouchableOpacity>
            </View>
          ) : null}

          {selectedSender ? (
            <View style={styles.selectedContactCard}>
              <Text style={styles.contactName}>{selectedSender.NAME}</Text>
              <Text style={styles.contactDetail}>{selectedSender.ADDRESS || 'No Address'}</Text>
              <Text style={styles.contactDetail}>{selectedSender.CITY} - {selectedSender.PINCODE} ({selectedSender.STATE || 'State N/A'})</Text>
              <Text style={styles.contactDetail}>Mobile: {selectedSender.MOBILE || 'N/A'}</Text>
              <Text style={styles.contactDetail}>Origin: {originCityInput || selectedSender.CITY || 'N/A'} - {originPincodeInput || selectedSender.PINCODE || 'N/A'}</Text>
            </View>
          ) : null}
        </View>

        {/* Route Separator: Matching violet line with overlapping rounded pill */}
        <View style={styles.routeSeparatorWrap}>
          <View style={styles.routeSeparatorLine} />
        </View>

        {/* Consignee (Receiver) */}
        <View style={styles.partyBlockConsignee}>
          <TextInput
            ref={receiverInputRef}
            onFocus={() => {
              if (!clientCode) {
                showBookingMessage('Please select a Customer first', 'warn');
              } else {
                ensureInputVisible(receiverInputRef, true);
              }
            }}
            editable={!isFormLocked && !!clientCode}
            style={[styles.inputWeb, (isFormLocked || !clientCode) && styles.inputDisabled, styles.trayInput, styles.compactTrayInput]}
            placeholder={!clientCode ? 'Select Customer first...' : 'Type consignee name or phone...'}
            placeholderTextColor="#94a3b8"
            value={receiverQuery}
            onChangeText={(text) => {
              setReceiverQuery(uppercaseText(text));
              if (selectedReceiver) setSelectedReceiver(null);
            }}
            returnKeyType="next"
            blurOnSubmit={false}
            onSubmitEditing={() => {
              if (filteredReceivers.length > 0) {
                handleSelectReceiver(filteredReceivers[0]);
              } else {
                receiverInputRef.current?.focus?.();
              }
            }}
          />

          {Boolean(receiverQuery && !selectedReceiver && clientCode && !isFormLocked) ? (
            <View style={styles.autocompleteBox}>
              {filteredReceivers.length > 0 ? (
                filteredReceivers.map((c, idx) => (
                  <View key={idx} style={styles.acRowWrap}>
                    <TouchableOpacity
                      accessible
                      accessibilityRole="button"
                      accessibilityLabel={`Select receiver ${c.NAME || ''}`}
                      style={styles.autocompleteItem}
                      onPress={() => handleSelectReceiver(c)}
                    >
                      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 6 }}>
                        <Text style={styles.autocompleteName}>{c.NAME}</Text>
                        {c.ZONE ? (
                          <View style={styles.acZoneBadge}>
                            <Text style={styles.acZoneBadgeText}>{c.ZONE}</Text>
                          </View>
                        ) : null}
                      </View>
                      {c.ADDRESS ? <Text style={styles.autocompleteAddr} numberOfLines={1}>{c.ADDRESS}</Text> : null}
                      <Text style={styles.autocompleteSub}>
                        {[c.CITY, c.PINCODE].filter(Boolean).join(' - ') || 'City N/A'}{c.MOBILE ? ` • Ph: ${c.MOBILE}` : ''}{c.CARRIER ? ` • Carrier: ${c.CARRIER}` : ''}
                      </Text>
                    </TouchableOpacity>
                    <TouchableOpacity
                      accessible
                      accessibilityRole="button"
                      accessibilityLabel={`Edit receiver ${c.NAME || ''}`}
                      style={styles.acEditBtn}
                      onPress={() => openAddContact('receiver', c)}
                    >
                      <Icon name="edit" size={13} color="#ea580c" />
                    </TouchableOpacity>
                  </View>
                ))
              ) : (
                <View style={styles.autocompleteEmpty}>
                  <Text style={styles.autocompleteEmptyText}>No matching contacts found for “{receiverQuery}”</Text>
                </View>
              )}
              <TouchableOpacity accessible accessibilityRole="button" accessibilityLabel="Add new receiver contact" style={styles.autocompleteAddNew} onPress={() => { openAddContact('receiver'); }}>
                <Text style={styles.autocompleteAddNewText}>+ Add New Contact</Text>
              </TouchableOpacity>
            </View>
          ) : null}

          {selectedReceiver ? (
            <View style={styles.selectedContactCard}>
              <Text style={styles.contactName}>{selectedReceiver.NAME}</Text>
              <Text style={styles.contactDetail}>{selectedReceiver.ADDRESS || 'No Address'}</Text>
              <Text style={styles.contactDetail}>{selectedReceiver.CITY} - {selectedReceiver.PINCODE} ({selectedReceiver.STATE || 'State N/A'})</Text>
              <Text style={styles.contactDetail}>Mobile: {selectedReceiver.MOBILE || 'N/A'} | Zone: {selectedReceiver.ZONE || 'N/A'}</Text>
            </View>
          ) : null}
        </View>
      </Tray>

      {/* ── SECTION 5: Mode / Shipment Type & Carrier ── */}
      <Tray
        title={isGlobalBooking ? '5 · Shipment Type' : '5 · Mode'}
        icon={isGlobalBooking ? 'earth' : 'mode'}
        iconColors={BOOK_GRAD}
        floating
        compact
        bottomTitle="6 · Carrier"
        bottomIcon="carrier"
        bottomColors={BOOK_GRAD}
        style={isFormLocked && styles.trayLocked}
      >
        <View style={[styles.rowGrid, isCompactMobile && styles.rowGridMobile]}>
          <View style={{ flex: 1 }}>
            {isGlobalBooking ? (
              <Dropdown
                value={flagDox ? '2' : shipmentType}
                compact
                options={[
                  { value: '1', label: 'Parcel / Sample' },
                  { value: '2', label: 'Courier Document' },
                  ...INTL_SHIPMENT_TYPES.filter(t => t.id !== '1').map(t => ({ value: t.id, label: t.label })),
                ]}
                onChange={(val) => {
                  if (val === '2') {
                    setPaymentFlag('dox', true);
                  } else {
                    if (flagDox) setPaymentFlag('dox', false);
                    setShipmentType(val);
                  }
                }}
                disabled={isFormLocked}
                placeholder="Shipment Type"
              />
            ) : (
              <Dropdown
                value={selectedMode}
                compact
                options={modeOptions}
                onChange={handleModeDropdownChange}
                placeholder="Select Mode"
              />
            )}
          </View>

          <View style={{ flex: 1 }}>
            <Dropdown
              value={selectedCarrier}
              compact
              options={carrierOptions}
              onChange={handleCarrierDropdownChange}
              searchable={!isGlobalBooking}
              disabled={isGlobalBooking && (intlRatesFetching || carrierOptions.length === 0)}
              placeholder={isGlobalBooking
                ? (intlRatesFetching ? 'Fetching international rates…' : (carrierOptions.length ? 'Select Intl Carrier' : 'Add Box & Product first'))
                : 'Select Carrier'}
            />
          </View>
        </View>
        {/* Web parity (modeChangeMessage): auto-switch notices */}
        {modeChangeMsg ? <Text style={styles.modeChangeMsg}>{modeChangeMsg}</Text> : null}
        {isGlobalBooking && intlRatesError ? <Text style={styles.intlRateError}>{intlRatesError}</Text> : null}
        {isGlobalBooking && !intlRatesError && intlMatch ? (
          <Text style={styles.intlRateHint}>
            {intlMatch.product_name} · {intlMatch.product_code} · TAT {intlMatch.tat_days}d · Chg wt {Number(intlMatch.chargeable_weight || 0).toFixed(2)} kg · Max invoice ₹{Number(intlMatch.max_invoice || 0).toLocaleString('en-IN')}
          </Text>
        ) : null}
      </Tray>

      {/* ── SECTION 7: Payment Type & Options (Domestic only) ── */}
      {!isGlobalBooking ? (
        <Tray title="7 · Payment Type & Options" icon="cash" iconColors={BOOK_GRAD} floating>
          <View style={{ flexDirection: 'row', gap: 10, alignItems: 'center' }}>
            <View style={{ flex: 3 }}>
              <PaymentSegmentedToggle
                options={[
                  { key: 'topay', label: 'TOPAY', value: flagTopay, disabled: isFormLocked, onChange: (v) => setPaymentFlag('topay', v) },
                  { key: 'cod', label: 'COD', value: flagCod, disabled: isFormLocked, onChange: (v) => setPaymentFlag('cod', v) },
                  { key: 'fov', label: 'FOV', value: flagFov, disabled: isFormLocked, onChange: (v) => setPaymentFlag('fov', v) },
                ]}
              />
            </View>
            <View style={{ flex: 1 }}>
              <PaymentSegmentedToggle
                options={[
                  { key: 'keep', label: 'KEEP', value: flagSav, disabled: false, onChange: (v) => setPaymentFlag('keep', v) },
                ]}
              />
            </View>
          </View>
        </Tray>
      ) : null}

      {/* ── SECTION 8 & 9: Consignment Boxes / Documents & Product Details ── */}
      <Tray
        title={boxMode === 'DOX' ? `${isGlobalBooking ? 7 : 8} · Document Envelopes (${boxes.length})` : `${isGlobalBooking ? 7 : 8} · Consignment Boxes (${boxes.length})`}
        icon={boxMode === 'DOX' ? 'envelope' : 'boxes'}
        iconColors={BOOK_GRAD}
        floating
        bottomTitle={`${isGlobalBooking ? 8 : 9} · Products & Invoice (${products.length})`}
        bottomIcon="product"
        bottomColors={BOOK_GRAD}
        style={!isMainDetailsComplete && styles.trayDisabled}
        right={
          boxes.length > 0 ? (
            <TouchableOpacity
              accessible
              accessibilityRole="button"
              accessibilityLabel="Clear all boxes"
              onPress={handleClearBoxes}
              style={styles.clearCornerIconBtn}
              hitSlop={8}
              activeOpacity={0.75}
            >
              <Icon name="trash" size={13} color="#ef4444" />
            </TouchableOpacity>
          ) : null
        }
        bottomLeft={
          products.length > 0 ? (
            <TouchableOpacity
              accessible
              accessibilityRole="button"
              accessibilityLabel="Clear all products"
              onPress={handleClearProducts}
              style={styles.clearCornerIconBtn}
              hitSlop={8}
              activeOpacity={0.75}
            >
              <Icon name="trash" size={13} color="#ef4444" />
            </TouchableOpacity>
          ) : null
        }
      >
        {!isMainDetailsComplete ? (
          <Text style={styles.lockNoticeText}>⚠️ Complete Customer, Sender, Receiver, Mode & Carrier to add boxes & products.</Text>
        ) : null}

        {/* Consignment Boxes / Document Section */}
        <View style={styles.partyBlock}>
          {boxMode === 'DOX' ? (
            <View style={styles.doxRow}>
              <View style={styles.doxInputBox}>
                <TextInput
                  ref={doxWeightInputRef}
                  onFocus={() => ensureInputVisible(doxWeightInputRef)}
                  style={styles.doxWeightInput}
                  value={doxWeight}
                  keyboardType="numeric"
                  onChangeText={(t) => setDoxWeight(decimalOnly(t))}
                  placeholder="Wgt (kg)"
                  placeholderTextColor="#94a3b8"
                  returnKeyType="done"
                  onSubmitEditing={handleAddDoxEnvelope}
                />
                <Button
                  colors={BOOK_GRAD}
                  size="sm"
                  icon="plus"
                  iconOnly
                  onPress={handleIncrementDoxWeight}
                  accessibilityLabel="Increase Dox weight by 0.25 kg"
                  style={{ marginHorizontal: 3 }}
                />
                <View style={styles.doxToggleWrap}>
                  <SegmentedToggle
                    options={[
                      { key: 'DL', label: 'DL' },
                      { key: 'A4', label: 'A4' },
                      { key: 'BG', label: 'BG' },
                    ]}
                    value={doxType}
                    onChange={(t) => {
                      setDoxType(t);
                      handleAddDoxEnvelope(t);
                    }}
                    colors={BOOK_GRAD}
                    size="md"
                    flex
                  />
                </View>
              </View>

              <Button
                variant="primary"
                size="md"
                icon="plus"
                iconOnly
                onPress={handleAddDoxEnvelope}
                accessibilityLabel={`Add Dox Envelope (${doxType})`}
              />
            </View>
          ) : (
            <BoxDimsEntry
              ref={boxEntryRef}
              boxMode={boxMode}
              isMainDetailsComplete={isMainDetailsComplete}
              onAddBox={handleAddBox}
              ensureInputVisible={ensureInputVisible}
              focusNextIfFilled={focusNextIfFilled}
            />
          )}

          {boxes.length > 0 ? (
            <View style={{ marginTop: 10 }}>
              {boxes.map((b, bi) => (
                <View key={bi} style={styles.boxRowCard}>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.boxRowTitle}>{boxMode === 'DOX' ? `Envelope #${b.BOX_NUM}` : `Box #${b.BOX_NUM}`}</Text>
                    <Text style={styles.boxRowSub}>
                      {boxMode === 'DOX'
                        ? `Weight: ${b.WEIGHT} kg | Size: ${b.LENGTH || doxType || 'DL'}`
                        : `Weight: ${b.WEIGHT} kg | ${b.LENGTH}x${b.BREADTH}x${b.HIGHT} cm | Chg Wt: ${(b.CHG_WT || b.WEIGHT).toFixed(2)} kg`}
                    </Text>
                  </View>
                  <TouchableOpacity onPress={() => handleRemoveBox(bi)} hitSlop={8} style={styles.rowRemoveBtn}>
                    <Icon name="trash" size={16} color="#ef4444" />
                  </TouchableOpacity>
                </View>
              ))}
            </View>
          ) : null}
        </View>

        {/* Middle Separator with Dual Toggles on Same Row */}
        <View style={styles.routeSeparatorWrap}>
          <View style={styles.routeSeparatorLine} />
          <View style={styles.separatorDualToggles}>
            <View style={{ flex: 1 }}>
              <SegmentedToggle
                options={[
                  { key: 'DOX', label: 'DOX' },
                  { key: 'Single', label: 'Single' },
                  { key: 'Multi', label: 'Multi' },
                ]}
                value={boxMode}
                onChange={(mode) => {
                  setPaymentFlag('dox', mode === 'DOX');
                  setBoxMode(mode);
                }}
                colors={BOOK_GRAD}
                size="sm"
                flex
              />
            </View>
            <View style={{ flex: 1 }}>
              <SegmentedToggle
                options={[
                  { key: 'INV', label: 'INV' },
                  { key: 'CLN', label: 'CLN' },
                  { key: 'DEC', label: 'DEC' },
                ]}
                value={prodDocType}
                onChange={setProdDocType}
                colors={BOOK_GRAD}
                size="sm"
                flex
              />
            </View>
          </View>
        </View>

        {/* Product & Invoice Details Section */}
        <View style={styles.partyBlockConsignee}>
          {boxMode !== 'DOX' ? (
            <View style={styles.prodTableWrap}>
              <View style={styles.prodTable}>
                {/* Row 1: Product Name & Doc # */}
                <View style={styles.prodTableRow}>
                  <View style={[styles.prodTableCell, { flex: 1.8, borderRightWidth: 1, borderRightColor: '#e2e8f0' }]}>
                    <Text style={styles.prodCellLabel}>PRODUCT NAME</Text>
                    <View style={{ flexDirection: 'row', alignItems: 'center' }}>
                      <TextInput
                        ref={productNameInputRef}
                        onFocus={() => ensureInputVisible(productNameInputRef, 280)}
                        editable={isMainDetailsComplete}
                        style={[styles.prodCellInput, { flex: 1 }, !isMainDetailsComplete && styles.inputDisabled]}
                        placeholder="Product or HSN"
                        placeholderTextColor="#94a3b8"
                        value={prodName}
                        onChangeText={(text) => {
                          setProdName(uppercaseText(text));
                          // Manual edit invalidates the previously picked HSN.
                          if (prodHsn) { setProdHsn(''); setHsnRestrictedWarn(''); }
                        }}
                        returnKeyType="next"
                        blurOnSubmit={false}
                        onSubmitEditing={() => focusInput(prodName.trim().length >= 2 && !hsnHint ? productHsnInputRef : productDocNoInputRef)}
                      />
                      <TouchableOpacity
                        disabled={!isMainDetailsComplete}
                        onPress={() => {
                          setHsnModalQuery(prodName.replace(/\s*\(HSN:.*?\)\s*$/i, '').trim());
                          setHsnModalVisible(true);
                        }}
                        hitSlop={8}
                        style={{ paddingHorizontal: 6, paddingVertical: 4 }}
                        accessibilityRole="button"
                        accessibilityLabel="Browse Product and HSN list"
                      >
                        <GradientGlyph name="chevron-down" size={16} colors={isMainDetailsComplete ? BOOK_GRAD : ['#94a3b8', '#94a3b8']} />
                      </TouchableOpacity>
                    </View>
                  </View>

                  {prodName.trim().length >= 2 && !hsnHint ? (
                    <View style={[styles.prodTableCell, { flex: 1.0, borderRightWidth: 1, borderRightColor: '#e2e8f0' }]}>
                      <Text style={styles.prodCellLabel}>HSN</Text>
                      <TextInput
                        ref={productHsnInputRef}
                        onFocus={() => ensureInputVisible(productHsnInputRef, 280)}
                        editable={isMainDetailsComplete}
                        style={[styles.prodCellInput, !isMainDetailsComplete && styles.inputDisabled]}
                        placeholder="HSN Code"
                        keyboardType="numeric"
                        maxLength={8}
                        placeholderTextColor="#94a3b8"
                        value={prodHsn}
                        onChangeText={(t) => setProdHsn(digitsOnly(t, 8))}
                        returnKeyType="next"
                        blurOnSubmit={false}
                        onSubmitEditing={() => focusInput(productDocNoInputRef)}
                      />
                    </View>
                  ) : null}

                  <View style={[styles.prodTableCell, { flex: 1.1 }]}>
                    <Text style={styles.prodCellLabel}>DOC #</Text>
                    <TextInput
                      ref={productDocNoInputRef}
                      onFocus={() => ensureInputVisible(productDocNoInputRef, 280)}
                      editable={isMainDetailsComplete}
                      style={[styles.prodCellInput, !isMainDetailsComplete && styles.inputDisabled]}
                      placeholder="Doc No"
                      placeholderTextColor="#94a3b8"
                      value={prodDocNo}
                      onChangeText={(text) => setProdDocNo(uppercaseText(text))}
                      returnKeyType="next"
                      blurOnSubmit={false}
                      onSubmitEditing={() => focusInput(isGlobalBooking ? productQtyInputRef : productEwayInputRef)}
                    />
                  </View>
                </View>

                {hsnHint ? (
                  <Text style={{ fontSize: 11, color: '#2563eb', paddingHorizontal: 8, paddingVertical: 4, backgroundColor: '#eff6ff' }}>
                    {hsnHint}
                  </Text>
                ) : null}

                {isGlobalBooking && hsnRestrictedWarn ? (
                  <View style={{ paddingHorizontal: 10, paddingVertical: 6, backgroundColor: '#fef2f2', borderBottomWidth: 1, borderBottomColor: '#fecaca' }}>
                    <Text style={{ fontSize: 11, fontWeight: '700', color: '#b91c1c' }}>⚠️ {hsnRestrictedWarn}</Text>
                  </View>
                ) : null}

                {hsnSuggestions.length > 0 ? (
                  <TouchableOpacity
                    onPress={() => {
                      setHsnModalQuery(prodName.replace(/\s*\(HSN:.*?\)\s*$/i, '').trim());
                      setHsnModalVisible(true);
                    }}
                    style={{ paddingHorizontal: 10, paddingVertical: 7, borderBottomWidth: 1, borderBottomColor: '#e2e8f0', backgroundColor: '#f8fafc', flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}
                  >
                    <Text style={{ fontSize: 11.5, fontWeight: '700', color: '#4338ca' }}>
                      {hsnSuggestions.length} HSN match(es) found — Tap to select
                    </Text>
                    <GradientGlyph name="chevron-down" size={15} colors={['#4338ca', '#6366f1']} />
                  </TouchableOpacity>
                ) : null}

                {/* Row 2: 12-Digit EWay (Domestic) / QTY (Global) & Amount */}
                <View style={[styles.prodTableRow, styles.prodTableRowLast]}>
                  {isGlobalBooking ? (
                    <View style={[styles.prodTableCell, { flex: 1.8, borderRightWidth: 1, borderRightColor: '#e2e8f0' }]}>
                      <Text style={styles.prodCellLabel}>QTY</Text>
                      <TextInput
                        ref={productQtyInputRef}
                        onFocus={() => ensureInputVisible(productQtyInputRef, 280)}
                        editable={isMainDetailsComplete}
                        style={[styles.prodCellInput, !isMainDetailsComplete && styles.inputDisabled]}
                        placeholder="1"
                        keyboardType="numeric"
                        maxLength={5}
                        placeholderTextColor="#94a3b8"
                        value={prodQty}
                        onChangeText={(t) => setProdQty(digitsOnly(t, 5))}
                        returnKeyType="next"
                        blurOnSubmit={false}
                        onSubmitEditing={() => focusInput(productAmountInputRef)}
                      />
                    </View>
                  ) : (
                    <View style={[styles.prodTableCell, { flex: 1.8, borderRightWidth: 1, borderRightColor: '#e2e8f0' }]}>
                      <Text style={styles.prodCellLabel}>12 DIGIT EWAY</Text>
                      <View style={{ flexDirection: 'row', alignItems: 'center' }}>
                        <TextInput
                          ref={productEwayInputRef}
                          onFocus={() => ensureInputVisible(productEwayInputRef, 280)}
                          editable={isMainDetailsComplete}
                          style={[styles.prodCellInput, { flex: 1 }, !isMainDetailsComplete && styles.inputDisabled]}
                          placeholder="12 digit EWay"
                          keyboardType="numeric"
                          maxLength={12}
                          placeholderTextColor="#94a3b8"
                          value={prodEway}
                          onChangeText={(t) => setProdEway(digitsOnly(t, 12))}
                          returnKeyType="next"
                          blurOnSubmit={false}
                          onSubmitEditing={() => focusInput(productAmountInputRef)}
                        />
                        <TouchableOpacity
                          onPress={() => isMainDetailsComplete && (ewayScanning ? stopEwayScanning() : startEwayScanning())}
                          disabled={!isMainDetailsComplete}
                          style={[styles.tinyBarcodeBtn, ewayScanning && styles.tinyBarcodeBtnActive]}
                          hitSlop={{ top: 8, bottom: 8, left: 6, right: 6 }}
                          accessibilityRole="button"
                          accessibilityLabel={ewayScanning ? "Close Scanner" : "Scan E-Way Barcode"}
                        >
                          <GradientGlyph
                            name={ewayScanning ? "close" : "barcode-scan"}
                            size={16}
                            colors={ewayScanning ? ['#f59e0b', '#ef4444'] : ['#0ea5e9', '#2563eb']}
                          />
                        </TouchableOpacity>
                      </View>
                    </View>
                  )}

                  <View style={[styles.prodTableCell, { flex: 1.2 }]}>
                    <Text style={styles.prodCellLabel}>AMOUNT (₹)</Text>
                    <TextInput
                      ref={productAmountInputRef}
                      onFocus={() => ensureInputVisible(productAmountInputRef, 280)}
                      editable={isMainDetailsComplete}
                      style={[styles.prodCellInput, !isMainDetailsComplete && styles.inputDisabled]}
                      placeholder="0.00"
                      keyboardType="numeric"
                      placeholderTextColor="#94a3b8"
                      value={prodAmount}
                      onChangeText={(t) => setProdAmount(decimalOnly(t))}
                      returnKeyType="done"
                      onSubmitEditing={() => { handleAddProduct(); }}
                    />
                  </View>
                </View>
              </View>

              <View style={styles.prodActionCol}>
                <TouchableOpacity
                  accessible
                  accessibilityRole="button"
                  accessibilityLabel="Add Product"
                  disabled={!isMainDetailsComplete}
                  onPress={handleAddProduct}
                  activeOpacity={0.8}
                  style={[
                    styles.prodAddBtnStretched,
                    { flex: 2, width: '100%' },
                    !isMainDetailsComplete && styles.btnDisabled,
                  ]}
                >
                  <LinearGradient
                    colors={['#9C2007', '#ef4444']}
                    start={{ x: 0, y: 0 }}
                    end={{ x: 1, y: 1 }}
                    style={styles.prodAddBtnGradient}
                  >
                    <Icon name="plus" size={18} color="#ffffff" />
                  </LinearGradient>
                </TouchableOpacity>
                <TouchableOpacity
                  accessible
                  accessibilityRole="button"
                  accessibilityLabel="Clear Product Inputs"
                  onPress={() => {
                    setProdName('');
                    setProdHsn('');
                    setProdDocNo('');
                    setProdEway('');
                    setProdQty('1');
                    setProdAmount('');
                    setProdDocType('INV');
                    setHsnHint('');
                    setHsnRestrictedWarn('');
                    setHsnSuggestions([]);
                  }}
                  activeOpacity={0.8}
                  style={styles.prodClearDraftBtn}
                >
                  <Icon name="close" size={15} color="#dc2626" />
                </TouchableOpacity>
              </View>
            </View>
          ) : null}

          {/* Inline Attached Barcode Scanner Stage (expands below product entry table) */}
          <View style={[styles.ewayScanPanel, ewayScanning && styles.ewayScanPanelOpen]}>
            {ewayScanning ? (
              <View style={styles.ewayScanStage}>
                {Platform.OS === 'web' ? (
                  React.createElement('video', {
                    ref: ewayWebVideoRef,
                    autoPlay: true,
                    playsInline: true,
                    muted: true,
                    style: { width: '100%', height: '100%', objectFit: 'cover' },
                  })
                ) : ewayPermission?.granted ? (
                  <CameraView
                    style={StyleSheet.absoluteFillObject}
                    facing="back"
                    barcodeScannerSettings={{
                      barcodeTypes: [
                        'code128', 'code39', 'code93', 'ean13', 'ean8',
                        'qr', 'pdf417', 'datamatrix', 'itf14', 'codabar', 'aztec', 'upc_a', 'upc_e',
                      ],
                    }}
                    onBarcodeScanned={(res) => finishEwayScan(res?.data || res?.raw)}
                  />
                ) : (
                  <View style={styles.ewayScanPerm}>
                    <Text style={styles.ewayScanPermText}>Camera permission required</Text>
                    <TouchableOpacity onPress={requestEwayPermission} style={styles.ewayScanPermBtn}>
                      <Text style={styles.ewayScanPermBtnText}>Grant Permission</Text>
                    </TouchableOpacity>
                  </View>
                )}

                {/* Dark vignette overlay + scanning reticle */}
                <View style={styles.ewayScanDark} pointerEvents="none">
                  <View style={styles.ewayScanFrame}>
                    <LinearGradient colors={['#f59e0b', '#fbbf24']} style={[styles.ewayCorner, styles.ewayCornerTL]} />
                    <LinearGradient colors={['#f59e0b', '#fbbf24']} style={[styles.ewayCorner, styles.ewayCornerTR]} />
                    <LinearGradient colors={['#f59e0b', '#fbbf24']} style={[styles.ewayCorner, styles.ewayCornerBL]} />
                    <LinearGradient colors={['#f59e0b', '#fbbf24']} style={[styles.ewayCorner, styles.ewayCornerBR]} />
                    <LinearGradient
                      colors={['transparent', '#ef4444', '#ef4444', 'transparent']}
                      start={{ x: 0, y: 0 }}
                      end={{ x: 1, y: 0 }}
                      style={[styles.ewayScanLine, { top: `${ewayScanLine}%` }]}
                    />
                    <Text style={styles.ewayScanHint}>Align 12-digit E-Way barcode</Text>
                  </View>
                </View>

                {/* Close scan button */}
                <TouchableOpacity
                  onPress={stopEwayScanning}
                  style={styles.ewayScanCloseBtn}
                  hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                >
                  <Icon name="close" size={13} color="#ffffff" />
                </TouchableOpacity>
              </View>
            ) : null}
          </View>

          {products.length > 0 ? (
            <View style={{ marginTop: 10 }}>
              {products.map((p, pi) => (
                <View key={pi} style={styles.boxRowCard}>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.boxRowTitle}>{p.PRODUCT}</Text>
                    <Text style={styles.boxRowSub}>
                      Doc: {p.DOC_NUMBER || 'N/A'} ({p.DOC_TYPE}) | EWay: {p.EWAY_IF || 'N/A'} | ₹{p.AMOUNT}
                    </Text>
                  </View>
                  <TouchableOpacity onPress={() => handleRemoveProduct(pi)} hitSlop={8} style={styles.rowRemoveBtn}>
                    <Icon name="trash" size={16} color="#ef4444" />
                  </TouchableOpacity>
                </View>
              ))}
            </View>
          ) : null}
          </View>
        </Tray>

      {/* ── SECTION 10 & 11: Consignment Live Totals & Charges Breakdown (Merged Tray) ── */}
      <Tray
        title={`${isGlobalBooking ? 9 : 10} · Consignment Live Totals`}
        icon="calculator-variant"
        iconColors={['#059669', '#10b981']}
        floating
        bottomTitle={`${isGlobalBooking ? 10 : 11} · Charges & Taxes Breakdown`}
        bottomIcon="chart-box-outline"
        bottomColors={['#0284c7', '#2563eb']}
      >
        {isGlobalBooking ? (
          <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8, marginBottom: 8, paddingHorizontal: 10, paddingVertical: 6, borderRadius: 8, backgroundColor: intlRatesError ? '#fef2f2' : '#f0f9ff', borderWidth: 1, borderColor: intlRatesError ? '#fecaca' : '#bae6fd' }}>
            <Text style={{ flex: 1, fontSize: 11, fontWeight: '700', color: intlRatesError ? '#b91c1c' : '#0369a1' }} numberOfLines={2}>
              {intlRatesFetching
                ? 'Fetching international rates...'
                : intlRatesError
                  ? intlRatesError
                  : intlMatch
                    ? `${intlMatch.product_name} · ₹${Number(intlMatch.cost || 0).toFixed(2)} (${intlMatch.tat_days}d)`
                    : (boxes.length === 0 || products.length === 0 ? 'Add Box & Product to fetch live rates' : 'Ready to fetch international rates')}
            </Text>
            <Button
              variant="secondary"
              size="sm"
              icon="refresh"
              label={intlRatesFetching ? '...' : 'Fetch'}
              disabled={intlRatesFetching || boxes.length === 0 || products.length === 0}
              onPress={retryIntlRates}
            />
          </View>
        ) : null}
        {/* Consignment Live Metrics & Rate Tiers */}
        <StyledTable>
          {/* Row 1: Live Totals */}
          <StyledTable.Row>
            <StyledTable.Cell label="ACTUAL WT" value={`${summaryTotals.totalWgt.toFixed(2)} kg`} />
            <StyledTable.Cell
              label="CHG WT"
              value={`${summaryTotals.totalChgWt.toFixed(2)} kg`}
              highlight
              highlightBg="#f0fdf4"
              highlightColor="#047857"
            />
            <StyledTable.Cell label="PIECES" value={String(summaryTotals.boxCount)} />
            <StyledTable.Cell label="VALUE" value={`₹${summaryTotals.totalAmount.toFixed(2)}`} last />
          </StyledTable.Row>

          {/* Row 2: Rate Tier Details (Editable in Edit mode like Web EditOrder.html) */}
          <StyledTable.Row style={{ backgroundColor: '#f8fafc' }} last={!isManagerPlus}>
            {editRef ? (
              <StyledTable.Cell label="BASE RATE">
                <TextInput
                  style={{
                    fontSize: 13,
                    fontWeight: '700',
                    color: '#0f172a',
                    backgroundColor: '#fefce8',
                    borderWidth: 1,
                    borderColor: '#facc15',
                    borderRadius: 6,
                    paddingHorizontal: 6,
                    paddingVertical: 2,
                    marginTop: 2,
                  }}
                  keyboardType="decimal-pad"
                  value={manualRate !== null ? manualRate : (helperTableData.rate != null ? String(helperTableData.rate) : '')}
                  placeholder="---"
                  placeholderTextColor="#94a3b8"
                  onChangeText={handleEditRate}
                />
              </StyledTable.Cell>
            ) : (
              <StyledTable.Cell
                label="BASE RATE"
                value={helperTableData.rate != null ? `₹${helperTableData.rate}` : '—'}
              />
            )}
            {editRef ? (
              <StyledTable.Cell label="ADD RATE">
                <TextInput
                  style={{
                    fontSize: 13,
                    fontWeight: '700',
                    color: '#0f172a',
                    backgroundColor: '#fefce8',
                    borderWidth: 1,
                    borderColor: '#facc15',
                    borderRadius: 6,
                    paddingHorizontal: 6,
                    paddingVertical: 2,
                    marginTop: 2,
                  }}
                  keyboardType="decimal-pad"
                  value={manualAddRate !== null ? manualAddRate : (helperTableData.addRate != null ? String(helperTableData.addRate) : '')}
                  placeholder="---"
                  placeholderTextColor="#94a3b8"
                  onChangeText={handleEditAddRate}
                />
              </StyledTable.Cell>
            ) : (
              <StyledTable.Cell
                label="ADD RATE"
                value={helperTableData.addRate != null ? `₹${helperTableData.addRate}` : '—'}
              />
            )}
            <StyledTable.Cell
              label="CEILING"
              value={helperTableData.weightCeiling ? `${helperTableData.weightCeiling} kg` : '—'}
            />
            <StyledTable.Cell
              label="ZONE"
              value={helperTableData.weightZone ? `${helperTableData.weightZone}${helperTableData.rateUid ? ` (${helperTableData.rateUid})` : ''}` : '—'}
              last
            />
          </StyledTable.Row>

          {/* Row 3: Carrier buy cost — Manager+ only (web: summaryCostCol) */}
          {isManagerPlus ? (
            <StyledTable.Row style={{ backgroundColor: '#eef2ff' }} last>
              <StyledTable.Cell
                flex={2}
                label="BUY COST"
                value={carrierBuyCost
                  ? `₹${Number(isGlobalBooking ? carrierBuyCost.cost : carrierBuyCost.TOTAL_BUY_COST || 0).toFixed(2)}`
                  : '—'}
                labelStyle={{ color: '#4338ca' }}
                valueStyle={{ color: '#312e81' }}
              />
              <StyledTable.Cell
                flex={2}
                label="CARRIER RATE"
                value={isGlobalBooking
                  ? (carrierBuyCost ? `${carrierBuyCost.rateUid} @ ₹${Number(carrierBuyCost.cost || 0).toFixed(2)}` : '—')
                  : (carrierBuyCost?.rateUid && carrierBuyCost?.appliedRate != null
                    ? `${carrierBuyCost.rateUid} @ ₹${carrierBuyCost.appliedRate}`
                    : '—')}
                labelStyle={{ color: '#4338ca' }}
                valueStyle={{ color: '#312e81' }}
              />
              <StyledTable.Cell flex={1} label="DETAILS">
                <TouchableOpacity
                  onPress={() => setBuyCostVisible(true)}
                  accessibilityRole="button"
                  accessibilityLabel="Open carrier cost breakdown"
                  hitSlop={6}
                  style={{ alignSelf: 'flex-start', marginTop: 2 }}
                >
                  <Icon name="info" size={17} color="#4338ca" />
                </TouchableOpacity>
              </StyledTable.Cell>
            </StyledTable.Row>
          ) : null}
        </StyledTable>

        {/* Middle Route Separator */}
        <View style={styles.routeSeparatorWrap}>
          <View style={styles.routeSeparatorLine} />
        </View>

        {/* Charges & Taxes Breakdown (Full editable table in Edit mode matching Web EditOrder.html) */}
        {editRef && (manualRate !== null || manualAddRate !== null || manualFright !== null || manualCharges !== null) ? (
          <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 6, paddingHorizontal: 8, paddingVertical: 4, borderRadius: 6, backgroundColor: '#fefce8', borderWidth: 1, borderColor: '#fde047' }}>
            <Text style={{ fontSize: 11, fontWeight: '700', color: '#854d0e' }}>Manual charge overrides active</Text>
            <TouchableOpacity onPress={handleResetManualCharges} hitSlop={6}>
              <Text style={{ fontSize: 11, fontWeight: '800', color: '#b45309', textDecorationLine: 'underline' }}>Reset Auto</Text>
            </TouchableOpacity>
          </View>
        ) : null}
        <StyledTable>
          {editRef ? (
            <>
              {/* Row 1: Editable FRIGHT, FUEL CHG, COD CHG, TOPAY CHG */}
              <StyledTable.Row>
                <StyledTable.Cell label="FRIGHT (₹)">
                  <TextInput
                    style={{ fontSize: 12, fontWeight: '700', color: '#0f172a', backgroundColor: '#fefce8', borderWidth: 1, borderColor: '#facc15', borderRadius: 6, paddingHorizontal: 6, paddingVertical: 3, marginTop: 2 }}
                    keyboardType="decimal-pad"
                    value={manualFright !== null ? manualFright : String(calculatedCharges.fright)}
                    onChangeText={handleEditFright}
                  />
                </StyledTable.Cell>
                <StyledTable.Cell label="FUEL CHG">
                  <TextInput
                    style={{ fontSize: 12, fontWeight: '700', color: '#0f172a', backgroundColor: '#fefce8', borderWidth: 1, borderColor: '#facc15', borderRadius: 6, paddingHorizontal: 6, paddingVertical: 3, marginTop: 2 }}
                    keyboardType="decimal-pad"
                    value={manualCharges?.fuelChg !== undefined ? String(manualCharges.fuelChg) : String(calculatedCharges.fuelChg)}
                    onChangeText={(t) => handleEditChargeField('fuelChg', t)}
                  />
                </StyledTable.Cell>
                <StyledTable.Cell label="COD CHG">
                  <TextInput
                    style={{ fontSize: 12, fontWeight: '700', color: '#0f172a', backgroundColor: '#fefce8', borderWidth: 1, borderColor: '#facc15', borderRadius: 6, paddingHorizontal: 6, paddingVertical: 3, marginTop: 2 }}
                    keyboardType="decimal-pad"
                    value={manualCharges?.codChg !== undefined ? String(manualCharges.codChg) : String(calculatedCharges.codChg)}
                    onChangeText={(t) => handleEditChargeField('codChg', t)}
                  />
                </StyledTable.Cell>
                <StyledTable.Cell label="TOPAY CHG" last>
                  <TextInput
                    style={{ fontSize: 12, fontWeight: '700', color: '#0f172a', backgroundColor: '#fefce8', borderWidth: 1, borderColor: '#facc15', borderRadius: 6, paddingHorizontal: 6, paddingVertical: 3, marginTop: 2 }}
                    keyboardType="decimal-pad"
                    value={manualCharges?.topayChg !== undefined ? String(manualCharges.topayChg) : String(calculatedCharges.topayChg)}
                    onChangeText={(t) => handleEditChargeField('topayChg', t)}
                  />
                </StyledTable.Cell>
              </StyledTable.Row>

              {/* Row 2: Editable FOV CHG, EWAY CHG, AWB CHG, PACK CHG */}
              <StyledTable.Row style={{ backgroundColor: '#f8fafc' }}>
                <StyledTable.Cell label="FOV CHG">
                  <TextInput
                    style={{ fontSize: 12, fontWeight: '700', color: '#0f172a', backgroundColor: '#fefce8', borderWidth: 1, borderColor: '#facc15', borderRadius: 6, paddingHorizontal: 6, paddingVertical: 3, marginTop: 2 }}
                    keyboardType="decimal-pad"
                    value={manualCharges?.fovChg !== undefined ? String(manualCharges.fovChg) : String(calculatedCharges.fovChg)}
                    onChangeText={(t) => handleEditChargeField('fovChg', t)}
                  />
                </StyledTable.Cell>
                <StyledTable.Cell label="EWAY CHG">
                  <TextInput
                    style={{ fontSize: 12, fontWeight: '700', color: '#0f172a', backgroundColor: '#fefce8', borderWidth: 1, borderColor: '#facc15', borderRadius: 6, paddingHorizontal: 6, paddingVertical: 3, marginTop: 2 }}
                    keyboardType="decimal-pad"
                    value={manualCharges?.ewayChg !== undefined ? String(manualCharges.ewayChg) : String(calculatedCharges.ewayChg)}
                    onChangeText={(t) => handleEditChargeField('ewayChg', t)}
                  />
                </StyledTable.Cell>
                <StyledTable.Cell label="AWB CHG">
                  <TextInput
                    style={{ fontSize: 12, fontWeight: '700', color: '#0f172a', backgroundColor: '#fefce8', borderWidth: 1, borderColor: '#facc15', borderRadius: 6, paddingHorizontal: 6, paddingVertical: 3, marginTop: 2 }}
                    keyboardType="decimal-pad"
                    value={manualCharges?.awbChg !== undefined ? String(manualCharges.awbChg) : String(calculatedCharges.awbChg)}
                    onChangeText={(t) => handleEditChargeField('awbChg', t)}
                  />
                </StyledTable.Cell>
                <StyledTable.Cell label="PACK CHG" last>
                  <TextInput
                    style={{ fontSize: 12, fontWeight: '700', color: '#0f172a', backgroundColor: '#fefce8', borderWidth: 1, borderColor: '#facc15', borderRadius: 6, paddingHorizontal: 6, paddingVertical: 3, marginTop: 2 }}
                    keyboardType="decimal-pad"
                    value={manualCharges?.packChg !== undefined ? String(manualCharges.packChg) : String(calculatedCharges.packChg)}
                    onChangeText={(t) => handleEditChargeField('packChg', t)}
                  />
                </StyledTable.Cell>
              </StyledTable.Row>

              {/* Row 3: Editable DEV CHG + Read-only OTHER CHARGES, TAXABLE */}
              <StyledTable.Row>
                <StyledTable.Cell label="DEV CHG">
                  <TextInput
                    style={{ fontSize: 12, fontWeight: '700', color: '#0f172a', backgroundColor: '#fefce8', borderWidth: 1, borderColor: '#facc15', borderRadius: 6, paddingHorizontal: 6, paddingVertical: 3, marginTop: 2 }}
                    keyboardType="decimal-pad"
                    value={manualCharges?.devChg !== undefined ? String(manualCharges.devChg) : String(calculatedCharges.devChg)}
                    onChangeText={(t) => handleEditChargeField('devChg', t)}
                  />
                </StyledTable.Cell>
                <StyledTable.Cell label="OTHER CHARGES" value={`₹${calculatedCharges.otherCharges}`} />
                <StyledTable.Cell label="TAXABLE" value={`₹${calculatedCharges.taxable}`} last />
              </StyledTable.Row>

              {/* Row 4: Tax Components (SGST, CGST, IGST, GST) */}
              <StyledTable.Row style={{ backgroundColor: '#f8fafc' }}>
                <StyledTable.Cell label="SGST" value={`₹${calculatedCharges.sgst}`} />
                <StyledTable.Cell label="CGST" value={`₹${calculatedCharges.cgst}`} />
                <StyledTable.Cell label="IGST" value={`₹${calculatedCharges.igst}`} />
                <StyledTable.Cell label="GST" value={`₹${calculatedCharges.gstTotal}`} last />
              </StyledTable.Row>
            </>
          ) : (
            <>
              {/* Row 1: Freight, Other Charges, Taxable Value */}
              <StyledTable.Row>
                <StyledTable.Cell label="FREIGHT" value={`₹${calculatedCharges.fright}`} />
                <StyledTable.Cell label="OTHER CHARGES" value={`₹${calculatedCharges.otherCharges}`} />
                <StyledTable.Cell label="TAXABLE VALUE" value={`₹${calculatedCharges.taxable}`} last />
              </StyledTable.Row>

              {/* Row 2: Tax Components (SGST, CGST, IGST) */}
              <StyledTable.Row style={{ backgroundColor: '#f8fafc' }}>
                <StyledTable.Cell label="SGST" value={`₹${calculatedCharges.sgst}`} />
                <StyledTable.Cell label="CGST" value={`₹${calculatedCharges.cgst}`} />
                <StyledTable.Cell label="IGST" value={`₹${calculatedCharges.igst}`} last />
              </StyledTable.Row>
            </>
          )}

          {/* Grand Total Banner */}
          <StyledTable.Footer
            icon={<Icon name="check-circle" size={16} color="#15803d" />}
            label="TOTAL AMOUNT"
            value={`₹${calculatedCharges.total}`}
          />
        </StyledTable>
      </Tray>

      {/* ── SECTION 12: Finalize Order ── */}
      <Tray title={`${isGlobalBooking ? 11 : 12} · Finalize Order`} icon="check-circle" iconColors={BOOK_GRAD} floating>
        <View style={styles.notifyWrap}>
          <Text style={styles.notifyTitle}>NOTIFY (WHATSAPP &amp; EMAIL)</Text>
          <View style={styles.notifyStrip}>
            {[
              { key: 'fright_zero', label: 'FrightZero', value: optFrightZero, onChange: setOptFrightZero },
              { key: 'consignor', label: 'Consignor', value: optConsignor, onChange: setOptConsignor },
              { key: 'consignee', label: 'Consignee', value: optConsignee, onChange: setOptConsignee },
              { key: 'client', label: 'Client', value: optClient, onChange: setOptClient },
              { key: 'groups', label: 'Groups', value: optGroups, onChange: setOptGroups },
            ].map(opt => (
              <TouchableOpacity
                key={opt.key}
                accessible
                accessibilityRole="checkbox"
                accessibilityState={{ checked: opt.value }}
                onPress={() => opt.onChange(v => !v)}
                style={styles.notifyCheckItem}
              >
                <View style={[styles.notifyCheckbox, opt.value && styles.notifyCheckboxChecked]}>
                  {opt.value ? <Icon name="check" size={11} color="#ffffff" /> : null}
                </View>
                <Text style={styles.notifyCheckLabel}>{opt.label}</Text>
              </TouchableOpacity>
            ))}
          </View>
        </View>

        {!isClient ? (
          <>
            <Text style={styles.labelWeb}>AWB NUMBER</Text>
            <SearchBar
              inputRef={awbInputRef}
              onFocus={() => ensureInputVisible(awbInputRef, true)}
              value={awbNumber}
              onChangeText={(t) => {
                const value = uppercaseText(t);
                setAwbNumber(value);
                validateAwbPattern(value);
              }}
              placeholder="Enter or scan AWB number"
              hints={['Enter AWB number…', 'Tap barcode to scan…', 'Tap refresh to Get AWB…']}
              onActionPress={handleGenerateAwb}
              actionIcon="refresh"
              actionLabel="Get AWB"
              actionColors={BOOK_GRAD}
              onSubmitEditing={handleSubmit}
              style={{ marginBottom: 0 }}
            />

            {/* Web parity: validateAwbPattern hint (informational) */}
            {Boolean(awbHint) ? (
              <Text style={[
                styles.awbHint,
                awbHint.kind === 'success' && styles.awbHintSuccess,
                awbHint.kind === 'error' && styles.awbHintError,
                awbHint.kind === 'warn' && styles.awbHintWarn
              ]}>
                {awbHint.text}
              </Text>
            ) : null}
          </>
        ) : null}

        <View style={{ flexDirection: 'row', gap: 10, marginTop: 20 }}>
          <Button variant="secondary" size="md" label="Clear All" onPress={handleClearAll} style={{ flex: 1 }} />
          <Button
            variant="primary"
            size="md"
            label={editRef ? 'UPDATE ORDER' : 'BOOK ORDER'}
            loading={bookingLoading}
            onPress={handleSubmit}
            style={{ flex: 2 }}
          />
        </View>
      </Tray>

      {/* ── LAST BOOKED SHIPMENT (Redesigned with Tray, StyledTable & Button components) ── */}
      {Boolean(lastBookedOrder) ? (
        <Tray
          title={`✓ Shipment Booked: ${lastBookedOrder.AWB_NUMBER || 'No AWB'}`}
          icon="check-circle"
          iconColors={['#16a34a', '#84cc16']}
          right={
            <Button
              variant="tint"
              size="sm"
              iconOnly
              icon="close"
              onPress={() => setLastBookedOrder(null)}
              accessibilityLabel="Close booked shipment tray"
            />
          }
        >
          {/* Route & Party Header */}
          <View style={{ backgroundColor: '#f0fdf4', borderWidth: 1, borderColor: '#bbf7d0', borderRadius: 12, padding: 10, marginBottom: 8 }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
              <View style={{ flex: 1 }}>
                <Text style={{ fontSize: 9, color: '#166534', fontWeight: '800', letterSpacing: 0.5 }}>SENDER</Text>
                <Text style={{ fontSize: 12, color: '#0f172a', fontWeight: '800' }} numberOfLines={1}>
                  {contactsList.find(c => c.UID === lastBookedOrder.CONSIGNOR)?.NAME || lastBookedOrder.CONSIGNOR || 'Sender'}
                </Text>
              </View>

              <View style={{ paddingHorizontal: 10, alignItems: 'center' }}>
                <GradientGlyph name="arrow-right" size={16} colors={['#16a34a', '#84cc16']} />
              </View>

              <View style={{ flex: 1, alignItems: 'flex-end' }}>
                <Text style={{ fontSize: 9, color: '#166534', fontWeight: '800', letterSpacing: 0.5 }}>RECEIVER</Text>
                <Text style={{ fontSize: 12, color: '#0f172a', fontWeight: '800' }} numberOfLines={1}>
                  {contactsList.find(c => c.UID === lastBookedOrder.CONSIGNEE)?.NAME || lastBookedOrder.CONSIGNEE || 'Receiver'}
                </Text>
              </View>
            </View>
          </View>

          {/* Details Table using StyledTable */}
          <StyledTable>
            <StyledTable.Row>
              <StyledTable.Cell label="REF / ORDER ID" value={lastBookedOrder.reference || lastBookedOrder.REFERENCE || 'N/A'} />
              <StyledTable.Cell label="CARRIER" value={lastBookedOrder.CARRIER || 'N/A'} />
              <StyledTable.Cell label="MODE" value={lastBookedOrder.MODE || 'N/A'} last />
            </StyledTable.Row>

            <StyledTable.Row>
              <StyledTable.Cell label="WEIGHT" value={`${parseFloat(lastBookedOrder.WEIGHT) || 0} kg`} />
              <StyledTable.Cell label="CHG WT" value={`${(parseFloat(lastBookedOrder.CHG_WT) || 0).toFixed(2)} kg`} />
              <StyledTable.Cell label="PIECES" value={String(lastBookedOrder.PIECS || 0)} last />
            </StyledTable.Row>

            <StyledTable.Row>
              <StyledTable.Cell label="DESTINATION" value={`${lastBookedOrder.DEST_CITY || 'N/A'} ${lastBookedOrder.DEST_PINCODE || ''}`} />
              <StyledTable.Cell label="ZONE" value={lastBookedOrder.ZONE || 'N/A'} />
              <StyledTable.Cell label="TAT" value={lastBookedOrder.TAT || 'N/A'} last />
            </StyledTable.Row>

            <StyledTable.Row>
              <StyledTable.Cell label="VALUE" value={`₹${parseFloat(lastBookedOrder.VALUE) || 0}`} />
              <StyledTable.Cell label="DATE" value={formatDateDisplay(fmtFromUnix(lastBookedOrder.ORDER_DATE))} />
              <StyledTable.Cell
                label="PAYMENT FLAGS"
                value={
                  [
                    lastBookedOrder.COD === 'Yes' ? 'COD' : null,
                    lastBookedOrder.TOPAY === 'Yes' ? 'ToPay' : null,
                    lastBookedOrder.FOV === 'Yes' ? 'FOV' : null,
                  ].filter(Boolean).join(' · ') || 'Pre-Paid'
                }
                last
              />
            </StyledTable.Row>
          </StyledTable>

          {/* Print Row: Label & Docs+Box */}
          <View style={{ flexDirection: 'row', gap: 8, marginTop: 12 }}>
            <Button
              variant="secondary"
              size="sm"
              icon="label"
              label="Label"
              onPress={() => handlePrintLastBooked('Label')}
              style={{ flex: 1 }}
            />
            <Button
              variant="secondary"
              size="sm"
              icon="packaging"
              label="Docs + Box"
              onPress={() => handlePrintLastBooked('DocsAndBox')}
              style={{ flex: 1 }}
            />
          </View>

          {/* Action Row using Button components */}
          <View style={{ flexDirection: 'row', gap: 8, marginTop: 8 }}>
            {!isClient ? (
              <Button
                variant="secondary"
                size="sm"
                icon="pencil"
                label="Edit"
                onPress={() => startEditFromPayload(lastBookedOrder)}
                style={{ flex: 1 }}
              />
            ) : null}
            <Button
              variant="primary"
              size="sm"
              icon="upload"
              label="Upload Docs"
              onPress={() => onOpenUploader?.({
                ...lastBookedOrder,
                REFERENCE: lastBookedOrder.REFERENCE || lastBookedOrder.reference,
              })}
              style={{ flex: 1.4 }}
            />
            {canDelete ? (
              <Button
                variant="secondary"
                size="sm"
                icon="trash"
                label="Delete"
                onPress={() => handleDeleteOrder(lastBookedOrder.reference || lastBookedOrder.REFERENCE)}
                style={{ flex: 1 }}
              />
            ) : null}
          </View>
        </Tray>
      ) : null}

      {/* ── BOOKING TRANSACTIONS (booked / pending / error log) ── */}
      {bookingTxns.length > 0 ? (
        <Tray
          title="Booking Transactions"
          icon="history"
          iconColors={BOOK_GRAD}
          right={
            <TouchableOpacity onPress={clearBookingTxns} hitSlop={8}>
              <Text style={styles.clearSmallText}>Clear</Text>
            </TouchableOpacity>
          }
        >
          {bookingTxns.map((t) => (
            <View key={t.id} style={styles.txnRow}>
              <Text style={[styles.txnIcon, t.status === 'booked' && styles.txnIconOk, t.status === 'error' && styles.txnIconErr, t.status === 'pending' && styles.txnIconWarn]}>
                {t.status === 'booked' ? '✓' : t.status === 'pending' ? '⏳' : '✗'}
              </Text>
              <View style={{ flex: 1 }}>
                <Text style={styles.txnMain} numberOfLines={2}>
                  {t.status === 'booked' ? `Booked — Ref: ${t.ref}` : t.status === 'pending' ? `Pending — Ref: ${t.ref}` : `Error — ${t.message || 'Booking failed'}`}
                </Text>
                <Text style={styles.txnSub}>
                  {new Date(t.ts).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                  {t.status === 'booked' ? ' · Booked' : t.status === 'error' ? ' · Failed' : ' · Waiting'}
                </Text>
              </View>
            </View>
          ))}
        </Tray>
      ) : null}

      {/* ── Product & HSN Picker Modal (App-default Dropdown Modal style) ── */}
      {hsnModalVisible ? (
      <Modal visible={hsnModalVisible} transparent animationType="fade" onRequestClose={() => setHsnModalVisible(false)}>
        <View style={styles.hsnModalOverlay}>
          <Pressable style={StyleSheet.absoluteFill} onPress={() => setHsnModalVisible(false)} />
          <View style={styles.hsnModalCard}>
            <View style={styles.hsnModalHeader}>
              <Text style={styles.hsnModalTitle}>SELECT PRODUCT / HSN</Text>
              <Button variant="tint" size="sm" iconOnly icon="close" onPress={() => setHsnModalVisible(false)} accessibilityLabel="Close HSN picker" />
            </View>
            <View style={{ padding: 10, borderBottomWidth: 1, borderBottomColor: '#f1f5f9' }}>
              <SearchBar
                value={hsnModalQuery}
                onChangeText={(t) => setHsnModalQuery(uppercaseText(t))}
                placeholder="Search product or 8-digit HSN..."
                autoFocus
              />
            </View>
            <ScrollView style={{ maxHeight: 360 }} keyboardShouldPersistTaps="handled" contentContainerStyle={{ padding: 8 }}>
              {hsnModalQuery.trim().length < 2 ? (
                <Text style={{ textAlign: 'center', color: '#64748b', fontSize: 12.5, paddingVertical: 20 }}>
                  Type at least 2 characters to search HSN &amp; products
                </Text>
              ) : hsnModalLoading ? (
                <Text style={{ textAlign: 'center', color: '#64748b', fontSize: 12.5, paddingVertical: 20 }}>
                  Searching HSN directory...
                </Text>
              ) : hsnSuggestions.length === 0 ? (
                <View style={{ padding: 16, alignItems: 'center', gap: 10 }}>
                  <Text style={{ color: '#64748b', fontSize: 12.5 }}>No matching HSN found for “{hsnModalQuery}”</Text>
                  <Button
                    variant="secondary"
                    size="sm"
                    label={`Use "${hsnModalQuery.trim()}"`}
                    onPress={() => {
                      hsnSuppressRef.current = true;
                      setProdName(hsnModalQuery.trim());
                      setProdHsn('');
                      setHsnModalVisible(false);
                      focusInput(productHsnInputRef);
                    }}
                  />
                </View>
              ) : (
                hsnSuggestions.map((item) => {
                  const isRestr = Boolean(item.restricted || item.is_restricted || item.restricted_intl);
                  return (
                    <TouchableOpacity
                      key={item.hsn}
                      onPress={() => handleSelectHsn(item)}
                      style={[styles.hsnModalItem, prodHsn === String(item.hsn) && styles.hsnModalItemActive]}
                    >
                      <View style={{ flex: 1 }}>
                        <Text style={{ fontSize: 13, fontWeight: '700', color: '#0f172a' }}>{item.description}</Text>
                        <Text style={{ fontSize: 11, color: '#475569', marginTop: 2 }}>
                          HSN: {item.hsn} • {item.category} • GST {item.gst}%
                        </Text>
                      </View>
                      {isRestr ? (
                        <View style={{ paddingHorizontal: 6, paddingVertical: 2, borderRadius: 4, backgroundColor: '#fee2e2' }}>
                          <Text style={{ fontSize: 9.5, fontWeight: '800', color: '#b91c1c' }}>RESTRICTED</Text>
                        </View>
                      ) : null}
                    </TouchableOpacity>
                  );
                })
              )}
            </ScrollView>
          </View>
        </View>
      </Modal>
      ) : null}

      {/* ── Order Date Calendar Picker Modal (Global Component) ── */}
      {orderDateModalVisible ? (
      <DatePickerModal
        visible={orderDateModalVisible}
        value={orderDate}
        onChange={(newDate) => setOrderDate(newDate)}
        onClose={() => setOrderDateModalVisible(false)}
        colors={BOOK_GRAD}
      />
      ) : null}

      {/* ── ADD / EDIT CONTACT MODAL (Web: jawaS/book-order-add-contact.js) ── */}
      {addContactVisible ? (
      <Modal visible={addContactVisible} animationType="slide" transparent statusBarTranslucent onRequestClose={() => setAddContactVisible(false)}>
        <View
          style={[
            styles.acOverlay,
            Platform.OS === 'android' && acKeyboardOpen && acKeyboardHeight > 0
              ? { paddingBottom: acKeyboardHeight, paddingTop: Math.max(insets.top, 20) }
              : null,
          ]}
        >
          <TouchableOpacity
            activeOpacity={1}
            style={styles.acBackdrop}
            onPress={() => setAddContactVisible(false)}
            accessibilityRole="button"
            accessibilityLabel="Dismiss add contact modal backdrop"
          />
          <KeyboardAvoidingView
            behavior={Platform.OS === 'ios' ? 'padding' : undefined}
            style={[
              styles.acSheetContainer,
              Platform.OS === 'android' && acKeyboardOpen && acKeyboardHeight > 0
                ? {
                    height: '100%',
                    maxHeight: Math.max(240, Math.min(windowHeight * 0.9, windowHeight - acKeyboardHeight - Math.max(insets.top, 20))),
                    flexShrink: 1,
                  }
                : null,
            ]}
          >
            <View style={[styles.acSheet, { paddingBottom: acKeyboardOpen ? 4 : Math.max(insets.bottom, 12) }]}>
              {/* Header */}
              <View style={styles.acHeader}>
                <View style={styles.acHeaderTitleRow}>
                  <GradientGlyph name="contacts" size={22} colors={BOOK_GRAD} />
                  <View style={{ flex: 1, paddingRight: 8 }}>
                    <GradientText colors={BOOK_GRAD} style={styles.acTitle} numberOfLines={1}>
                      {acEditingContact ? 'Edit Contact' : 'Add Contact'}
                    </GradientText>
                    <Text style={styles.acMetaRow} numberOfLines={1}>
                      Client: {clientCode || '—'} · {addContactType === 'sender' ? 'Sender (Consignor)' : 'Receiver (Consignee)'}
                    </Text>
                  </View>
                  <Button
                    variant="tint"
                    size="sm"
                    iconOnly
                    icon="close"
                    onPress={() => setAddContactVisible(false)}
                    accessibilityLabel="Close contact modal"
                  />
                </View>
              </View>

              {/* Body */}
              <View style={{ flex: 1, position: 'relative' }}>
              <ScrollView
                ref={acScrollViewRef}
                style={styles.acBody}
                contentContainerStyle={[styles.acBodyContent, { paddingBottom: acKeyboardOpen ? 28 : Math.max(insets.bottom, 24) + 32 }]}
                keyboardShouldPersistTaps="handled"
                automaticallyAdjustKeyboardInsets={true}
                showsVerticalScrollIndicator={false}
              >
                <View ref={acScrollContentRef} collapsable={false}>
                {acError ? (
                  <View style={styles.errorBanner}>
                    <Text style={styles.errorBannerText}>⚠️ {acError}</Text>
                  </View>
                ) : null}

                {/* Global Toggle + Country (when Global) */}
                <View style={{ marginBottom: 12 }}>
                  <TouchableOpacity
                    accessible
                    accessibilityRole="checkbox"
                    accessibilityState={{ checked: acForm.global }}
                    onPress={() => {
                      const next = !acForm.global;
                      setAcForm(f => ({
                        ...f,
                        global: next,
                        country: next ? (f.country === 'INDIA' ? '' : f.country) : 'INDIA',
                        countryCode: next ? f.countryCode : '',
                        pincode: '',
                      }));
                      setAcCountryResults([]);
                      setAcCountryMeta(null);
                      setAcPinResult(null);
                      setAcPinStatus('');
                    }}
                    style={[styles.reverseChip, acForm.global && styles.reverseChipActive, { alignSelf: 'flex-start', marginBottom: acForm.global ? 8 : 0 }]}
                  >
                    <View style={[styles.reverseCheckbox, acForm.global && styles.reverseCheckboxChecked]}>
                      {acForm.global ? <Icon name="check" size={11} color="#ffffff" /> : null}
                    </View>
                    <Text style={[styles.notifyCheckLabel, acForm.global && { color: '#9C2007', fontWeight: '800' }]}>Global / International Contact</Text>
                  </TouchableOpacity>

                  {acForm.global ? (
                    <View>
                      <Text style={styles.fieldLabel}>COUNTRY * {acForm.countryCode ? `(${acForm.countryCode})` : ''}</Text>
                      <TextInput
                        ref={acCountryInputRef}
                        onFocus={() => ensureAcInputVisible(acCountryInputRef)}
                        style={styles.acInput}
                        placeholder="Type country name (e.g. UNITED STATES)"
                        placeholderTextColor="#94a3b8"
                        value={acForm.country}
                        onChangeText={handleAcCountryChange}
                        returnKeyType="next"
                        blurOnSubmit={false}
                        onSubmitEditing={() => acNameInputRef.current?.focus?.()}
                      />
                      {acCountryResults.length > 0 ? (
                        <View style={styles.autocompleteBox}>
                          {acCountryResults.map((c, idx) => (
                            <TouchableOpacity
                              key={`${c.country_code || idx}-${idx}`}
                              style={[styles.acRowWrap, { paddingHorizontal: 12, paddingVertical: 9 }]}
                              onPress={() => {
                                setAcCountryMeta(c);
                                setAcCountryResults([]);
                                setAcForm(f => ({
                                  ...f,
                                  country: uppercaseText(c.country_name || ''),
                                  countryCode: uppercaseText(c.country_code || ''),
                                  pincode: Number(c.pincode_avail ?? 1) === 0 ? '' : f.pincode,
                                }));
                              }}
                            >
                              <Text style={{ fontSize: 13, fontWeight: '700', color: '#0f172a' }}>{c.country_name} ({c.country_code})</Text>
                            </TouchableOpacity>
                          ))}
                        </View>
                      ) : null}
                    </View>
                  ) : null}
                </View>

                {/* Name */}
                <View style={{ marginBottom: 12 }}>
                  <Text style={styles.fieldLabel}>NAME *</Text>
                  <TextInput
                    ref={acNameInputRef}
                    onFocus={() => ensureAcInputVisible(acNameInputRef)}
                    style={styles.acInput}
                    placeholder="Full name"
                    placeholderTextColor="#94a3b8"
                    value={acForm.name}
                    onChangeText={(t) => {
                      const next = uppercaseText(t);
                      if (acAutoNameSuffix.current && !next.endsWith(acAutoNameSuffix.current)) {
                        acAutoNameSuffix.current = '';
                      }
                      setAcForm(f => ({ ...f, name: next }));
                    }}
                    returnKeyType="next"
                    blurOnSubmit={false}
                    onSubmitEditing={() => acMobileInputRef.current?.focus?.()}
                  />
                </View>

                {/* Mobile & Pincode in 3:1 ratio */}
                <View style={[styles.acRowGrid, { marginBottom: 12 }]}>
                  <View style={{ flex: 3 }}>
                    <Text style={styles.fieldLabel}>{acForm.global ? 'MOBILE (INTL) *' : 'MOBILE (10 DIGITS) *'}</Text>
                    <TextInput
                      ref={acMobileInputRef}
                      onFocus={() => ensureAcInputVisible(acMobileInputRef)}
                      style={styles.acInput}
                      placeholder={acForm.global ? 'With country code' : '10-digit mobile'}
                      keyboardType={acForm.global ? 'phone-pad' : 'numeric'}
                      maxLength={acForm.global ? 20 : 10}
                      placeholderTextColor="#94a3b8"
                      value={acForm.mobile}
                      onChangeText={(t) => setAcForm(f => ({ ...f, mobile: acForm.global ? t.replace(/[^0-9+]/g, '').slice(0, 20) : t.replace(/\D/g, '').slice(0, 10) }))}
                      returnKeyType="next"
                      blurOnSubmit={false}
                      onSubmitEditing={() => acPincodeInputRef.current?.focus?.()}
                    />
                  </View>
                  <View style={{ flex: 1.2 }}>
                    <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
                      <Text style={styles.fieldLabel}>{acForm.global ? 'ZIPCODE' : 'PINCODE *'}</Text>
                      {!acForm.global ? (
                        <Text style={[styles.acPinStatus, acPinStatus === '✔' && { color: '#15803d' }, (acPinStatus === '✖' || acPinStatus === '⚠') && { color: acPinStatus === '✖' ? '#dc2626' : '#d97706' }]}>
                          {acPinStatus}
                        </Text>
                      ) : null}
                    </View>
                    <TextInput
                      ref={acPincodeInputRef}
                      onFocus={() => ensureAcInputVisible(acPincodeInputRef)}
                      style={styles.acInput}
                      editable={!acForm.global || Number(acCountryMeta?.pincode_avail ?? 1) === 1}
                      placeholder={acForm.global ? (Number(acCountryMeta?.pincode_avail ?? 1) === 0 ? 'N/A' : 'Zip') : '6 digits'}
                      keyboardType={acForm.global ? 'default' : 'numeric'}
                      maxLength={acForm.global ? 15 : 6}
                      placeholderTextColor="#94a3b8"
                      value={acForm.pincode}
                      onChangeText={(t) => acForm.global ? setAcForm(f => ({ ...f, pincode: uppercaseText(t) })) : handleAcPincodeChange(digitsOnly(t, 6))}
                      returnKeyType="next"
                      blurOnSubmit={false}
                      onSubmitEditing={() => acAddressInputRef.current?.focus?.()}
                    />
                  </View>
                </View>

                {acForm.global ? (
                  <View style={[styles.acRowGrid, { marginBottom: 12 }]}>
                    <View style={{ flex: 1 }}>
                      <Text style={styles.fieldLabel}>CITY *</Text>
                      <TextInput
                        ref={acCityInputRef}
                        onFocus={() => ensureAcInputVisible(acCityInputRef)}
                        style={styles.acInput}
                        placeholder="City"
                        placeholderTextColor="#94a3b8"
                        value={acForm.city}
                        onChangeText={(t) => setAcForm(f => ({ ...f, city: uppercaseText(t) }))}
                        returnKeyType="next"
                        blurOnSubmit={false}
                        onSubmitEditing={() => acStateInputRef.current?.focus?.()}
                      />
                    </View>
                    <View style={{ flex: 1 }}>
                      <Text style={styles.fieldLabel}>STATE</Text>
                      <TextInput
                        ref={acStateInputRef}
                        onFocus={() => ensureAcInputVisible(acStateInputRef)}
                        style={styles.acInput}
                        placeholder="State / Province"
                        placeholderTextColor="#94a3b8"
                        value={acForm.state}
                        onChangeText={(t) => setAcForm(f => ({ ...f, state: uppercaseText(t) }))}
                        returnKeyType="next"
                        blurOnSubmit={false}
                        onSubmitEditing={() => acAddressInputRef.current?.focus?.()}
                      />
                    </View>
                  </View>
                ) : null}

                {/* Pincode Derived Summary Card (when automated by pincode) */}
                {!acForm.global && acForm.pincode.length === 6 && acPinResult?.found && acPinResult?.city ? (
                  <View style={styles.sectionCard}>
                    <Text style={styles.acDerivedRow}>
                      City: <Text style={{ fontWeight: '800', color: '#0f172a' }}>{acPinResult.city}</Text> | State: <Text style={{ fontWeight: '800', color: '#0f172a' }}>{acPinResult.state || '—'}</Text>
                      {acPinResult.zone ? <> | Zone: <Text style={{ fontWeight: '800', color: '#15803d' }}>{acPinResult.zone}</Text></> : null}
                    </Text>
                    {acPinResult.gstCode || acPinResult.oda ? (
                      <Text style={[styles.acDerivedRow, { marginTop: 2 }]}>
                        {acPinResult.gstCode ? `GST Code: ${acPinResult.gstCode}` : ''}
                        {acPinResult.gstCode && acPinResult.oda ? ' | ' : ''}
                        {acPinResult.oda ? `ODA: ${acPinResult.oda}` : ''}
                      </Text>
                    ) : null}
                    {!acPinResult.manualZone && (acPinResult.expressTat || acPinResult.airlineTat || acPinResult.surfaceTat || acPinResult.premiumTat) ? (
                      <Text style={[styles.acDerivedRow, { marginTop: 2 }]}>
                        TATs — Express: {acPinResult.expressTat || 'N'} | Airline: {acPinResult.airlineTat || 'N'} | Surface: {acPinResult.surfaceTat || 'N'} | Premium: {acPinResult.premiumTat || 'N'}
                      </Text>
                    ) : null}
                  </View>
                ) : acForm.pincode.length === 6 && acPinStatus === '✖' ? (
                  <View style={styles.errorBanner}>
                    <Text style={styles.errorBannerText}>Pincode not found in database. Please enter City, State, Zone and TATs below.</Text>
                  </View>
                ) : null}

                {/* Address */}
                <View style={{ marginBottom: 12 }}>
                  <Text style={styles.fieldLabel}>ADDRESS *</Text>
                  <TextInput
                    ref={acAddressInputRef}
                    onFocus={() => ensureAcInputVisible(acAddressInputRef)}
                    style={styles.acInput}
                    placeholder="Full street address"
                    placeholderTextColor="#94a3b8"
                    value={acForm.address}
                    onChangeText={(t) => setAcForm(f => ({ ...f, address: uppercaseText(t) }))}
                    returnKeyType="next"
                    blurOnSubmit={false}
                    onSubmitEditing={() => acEmailInputRef.current?.focus?.()}
                  />
                </View>

                {/* Email & GSTIN */}
                <View style={[styles.acRowGrid, { marginBottom: 12 }]}>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.fieldLabel}>EMAIL</Text>
                    <TextInput
                      ref={acEmailInputRef}
                      onFocus={() => ensureAcInputVisible(acEmailInputRef)}
                      style={styles.acInput}
                      placeholder="Email address"
                      placeholderTextColor="#94a3b8"
                      value={acForm.email}
                      onChangeText={(t) => setAcForm(f => ({ ...f, email: t }))}
                      keyboardType="email-address"
                      autoCapitalize="none"
                      returnKeyType="next"
                      blurOnSubmit={false}
                      onSubmitEditing={() => acGstinInputRef.current?.focus?.()}
                    />
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.fieldLabel}>GSTIN</Text>
                    <TextInput
                      ref={acGstinInputRef}
                      onFocus={() => ensureAcInputVisible(acGstinInputRef)}
                      style={styles.acInput}
                      placeholder="15-digit GSTIN"
                      maxLength={15}
                      placeholderTextColor="#94a3b8"
                      value={acForm.gstin}
                      onChangeText={(t) => setAcForm(f => ({ ...f, gstin: uppercaseText(t) }))}
                      returnKeyType="next"
                      blurOnSubmit={false}
                      onSubmitEditing={() => acPanInputRef.current?.focus?.()}
                    />
                  </View>
                </View>

                {/* PAN & AADHAAR (Web parity: ac_pan, ac_aadhaar) */}
                <View style={[styles.acRowGrid, { marginBottom: 12 }]}>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.fieldLabel}>PAN</Text>
                    <TextInput
                      ref={acPanInputRef}
                      onFocus={() => ensureAcInputVisible(acPanInputRef)}
                      style={styles.acInput}
                      placeholder="10-char PAN"
                      maxLength={10}
                      placeholderTextColor="#94a3b8"
                      value={acForm.pan}
                      onChangeText={(t) => setAcForm(f => ({ ...f, pan: uppercaseText(t) }))}
                      returnKeyType="next"
                      blurOnSubmit={false}
                      onSubmitEditing={() => acAadhaarInputRef.current?.focus?.()}
                    />
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.fieldLabel}>AADHAAR</Text>
                    <TextInput
                      ref={acAadhaarInputRef}
                      onFocus={() => ensureAcInputVisible(acAadhaarInputRef)}
                      style={styles.acInput}
                      placeholder="12-digit Aadhaar"
                      keyboardType="numeric"
                      maxLength={12}
                      placeholderTextColor="#94a3b8"
                      value={acForm.aadhaar}
                      onChangeText={(t) => setAcForm(f => ({ ...f, aadhaar: t.replace(/\D/g, '').slice(0, 12) }))}
                      returnKeyType="done"
                      onSubmitEditing={() => Keyboard.dismiss()}
                    />
                  </View>
                </View>

                {/* Carrier mapped with CARRIERS data */}
                <View style={{ marginBottom: 12 }}>
                  <Dropdown
                    label="CARRIER (OPTIONAL)"
                    value={acForm.carrier}
                    options={[
                      { value: '', label: '-- No Preferred Carrier --' },
                      ...carrierOptions
                    ]}
                    onChange={(val) => setAcForm(f => ({ ...f, carrier: val }))}
                    searchable
                    placeholder="Select Carrier (e.g. DELHIVERY)"
                  />
                </View>

                {/* Zone & TAT Fields (3 fields in 2 rows at last — ONLY when NOT filled by pincode automation) */}
                {!acForm.global && acForm.pincode.length === 6 && (!acPinResult?.found || acPinResult?.manualZone || !acPinResult?.zone) ? (
                  <View style={{ marginTop: 4, marginBottom: 8 }}>
                    {!acPinResult?.city ? (
                      <View style={[styles.acRowGrid, { marginBottom: 10 }]}>
                        <View style={{ flex: 1 }}>
                          <Text style={styles.fieldLabel}>CITY *</Text>
                          <TextInput
                            ref={acCityInputRef}
                            onFocus={() => ensureAcInputVisible(acCityInputRef)}
                            style={styles.acInput}
                            placeholder="City"
                            placeholderTextColor="#94a3b8"
                            value={acPinResult?.city || ''}
                            onChangeText={(t) => setAcPinResult(r => ({ ...(r || {}), city: uppercaseText(t) }))}
                            returnKeyType="next"
                            blurOnSubmit={false}
                            onSubmitEditing={() => focusInput(acStateInputRef)}
                          />
                        </View>
                        <View style={{ flex: 1 }}>
                          <Text style={styles.fieldLabel}>STATE *</Text>
                          <TextInput
                            ref={acStateInputRef}
                            onFocus={() => ensureAcInputVisible(acStateInputRef)}
                            style={styles.acInput}
                            placeholder="State"
                            placeholderTextColor="#94a3b8"
                            value={acPinResult?.state || ''}
                            onChangeText={(t) => setAcPinResult(r => ({ ...(r || {}), state: uppercaseText(t) }))}
                            returnKeyType="next"
                            blurOnSubmit={false}
                            onSubmitEditing={() => focusInput(acZoneInputRef)}
                          />
                        </View>
                      </View>
                    ) : null}

                    <Text style={[styles.fieldLabel, { color: '#b45309', marginBottom: 8 }]}>
                      ROUTING ZONE & TAT DETAILS (MANUAL)
                    </Text>

                    {/* Row 1: 3 fields (Zone, ODA, Express TAT) */}
                    <View style={[styles.acRowGrid, { marginBottom: 10 }]}>
                      <View style={{ flex: 1 }}>
                        <Text style={styles.fieldLabel}>ZONE *</Text>
                        <TextInput
                          ref={acZoneInputRef}
                          onFocus={() => ensureAcInputVisible(acZoneInputRef)}
                          style={styles.acInput}
                          placeholder="e.g. NORTH"
                          placeholderTextColor="#94a3b8"
                          value={acPinResult?.zone || ''}
                          onChangeText={(t) => setAcPinResult(r => ({ ...(r || {}), zone: uppercaseText(t) }))}
                          returnKeyType="next"
                          blurOnSubmit={false}
                          onSubmitEditing={() => focusInput(acOdaInputRef)}
                        />
                      </View>
                      <View style={{ flex: 1 }}>
                        <Text style={styles.fieldLabel}>ODA</Text>
                        <TextInput
                          ref={acOdaInputRef}
                          onFocus={() => ensureAcInputVisible(acOdaInputRef)}
                          style={styles.acInput}
                          placeholder="ODA / N"
                          placeholderTextColor="#94a3b8"
                          value={acPinResult?.oda || ''}
                          onChangeText={(t) => setAcPinResult(r => ({ ...(r || {}), oda: uppercaseText(t) }))}
                          returnKeyType="next"
                          blurOnSubmit={false}
                          onSubmitEditing={() => focusInput(acExpressTatInputRef)}
                        />
                      </View>
                      <View style={{ flex: 1 }}>
                        <Text style={styles.fieldLabel}>EXPRESS TAT</Text>
                        <TextInput
                          ref={acExpressTatInputRef}
                          onFocus={() => ensureAcInputVisible(acExpressTatInputRef)}
                          style={styles.acInput}
                          placeholder="Days"
                          keyboardType="numeric"
                          placeholderTextColor="#94a3b8"
                          value={String(acPinResult?.expressTat ?? '')}
                          onChangeText={(t) => setAcPinResult(r => ({ ...(r || {}), expressTat: t }))}
                          returnKeyType="next"
                          blurOnSubmit={false}
                          onSubmitEditing={() => focusInput(acAirlineTatInputRef)}
                        />
                      </View>
                    </View>

                    {/* Row 2: 3 fields (Airline TAT, Surface TAT, Premium TAT) */}
                    <View style={styles.acRowGrid}>
                      <View style={{ flex: 1 }}>
                        <Text style={styles.fieldLabel}>AIRLINE TAT</Text>
                        <TextInput
                          ref={acAirlineTatInputRef}
                          onFocus={() => ensureAcInputVisible(acAirlineTatInputRef)}
                          style={styles.acInput}
                          placeholder="Days"
                          keyboardType="numeric"
                          placeholderTextColor="#94a3b8"
                          value={String(acPinResult?.airlineTat ?? '')}
                          onChangeText={(t) => setAcPinResult(r => ({ ...(r || {}), airlineTat: t }))}
                          returnKeyType="next"
                          blurOnSubmit={false}
                          onSubmitEditing={() => focusInput(acSurfaceTatInputRef)}
                        />
                      </View>
                      <View style={{ flex: 1 }}>
                        <Text style={styles.fieldLabel}>SURFACE TAT</Text>
                        <TextInput
                          ref={acSurfaceTatInputRef}
                          onFocus={() => ensureAcInputVisible(acSurfaceTatInputRef)}
                          style={styles.acInput}
                          placeholder="Days"
                          keyboardType="numeric"
                          placeholderTextColor="#94a3b8"
                          value={String(acPinResult?.surfaceTat ?? '')}
                          onChangeText={(t) => setAcPinResult(r => ({ ...(r || {}), surfaceTat: t }))}
                          returnKeyType="next"
                          blurOnSubmit={false}
                          onSubmitEditing={() => focusInput(acPremiumTatInputRef)}
                        />
                      </View>
                      <View style={{ flex: 1 }}>
                        <Text style={styles.fieldLabel}>PREMIUM TAT</Text>
                        <TextInput
                          ref={acPremiumTatInputRef}
                          onFocus={() => ensureAcInputVisible(acPremiumTatInputRef)}
                          style={styles.acInput}
                          placeholder="Days"
                          keyboardType="numeric"
                          placeholderTextColor="#94a3b8"
                          value={String(acPinResult?.premiumTat ?? '')}
                          onChangeText={(t) => setAcPinResult(r => ({ ...(r || {}), premiumTat: t }))}
                          returnKeyType="done"
                          onSubmitEditing={() => Keyboard.dismiss()}
                        />
                      </View>
                    </View>
                  </View>
                ) : null}
                </View>
                {acKeyboardOpen ? (
                  <View style={[styles.acFooter, { paddingHorizontal: 0, marginTop: 12 }]}>
                    <Button
                      variant="secondary"
                      size="md"
                      label="Cancel"
                      onPress={() => setAddContactVisible(false)}
                      disabled={acSaving}
                      style={styles.acFooterCancel}
                    />
                    <Button
                      variant="primary"
                      size="md"
                      icon="check"
                      loading={acSaving}
                      label="Save Contact"
                      onPress={handleAcSave}
                      style={styles.acFooterSave}
                    />
                  </View>
                ) : null}
              </ScrollView>
              <LoadingOverlay visible={acSaving} text="Saving contact..." />
              </View>

              {/* Footer Actions */}
              {!acKeyboardOpen ? (
                <View style={styles.acFooter}>
                  <Button
                    variant="secondary"
                    size="md"
                    label="Cancel"
                    onPress={() => setAddContactVisible(false)}
                    disabled={acSaving}
                    style={styles.acFooterCancel}
                  />
                  <Button
                    variant="primary"
                    size="md"
                    icon="check"
                    loading={acSaving}
                    label="Save Contact"
                    onPress={handleAcSave}
                    style={styles.acFooterSave}
                  />
                </View>
              ) : null}
            </View>
          </KeyboardAvoidingView>
        </View>
      </Modal>
      ) : null}

      {/* ── CARRIER COST BREAKDOWN MODAL (Web: carrierCostModal, Manager+) ── */}
      {buyCostVisible ? (
      <Modal visible={buyCostVisible} animationType="slide" transparent onRequestClose={() => setBuyCostVisible(false)}>
        <View style={styles.acOverlay}>
          <TouchableOpacity
            activeOpacity={1}
            style={styles.acBackdrop}
            onPress={() => setBuyCostVisible(false)}
            accessibilityRole="button"
            accessibilityLabel="Dismiss carrier cost backdrop"
          />
          <View style={[styles.acSheetContainer, { height: 'auto', maxHeight: '85%' }]}>
            <View style={[styles.acSheet, { height: 'auto', paddingBottom: Math.max(insets.bottom, 12) }]}>
              <View style={styles.acHeader}>
                <View style={styles.acHeaderTitleRow}>
                  <GradientGlyph name="cash-multiple" size={22} colors={['#4338ca', '#6366f1']} />
                  <View style={{ flex: 1, paddingRight: 8 }}>
                    <GradientText colors={['#4338ca', '#6366f1']} style={styles.acTitle} numberOfLines={1}>
                      Carrier Cost Breakdown
                    </GradientText>
                    <Text style={styles.acMetaRow} numberOfLines={1}>
                      {isGlobalBooking
                        ? `${selectedCarrier || '—'} · ${intlMatch?.product_code || '—'} · TAT ${intlMatch?.tat_days ?? '—'}d`
                        : `${selectedCarrier || '—'} · ${selectedMode || '—'} · Zone ${((!isGlobalBooking && flagReverse) ? selectedSender?.ZONE : selectedReceiver?.ZONE) || '—'}`}
                    </Text>
                  </View>
                  <Button
                    variant="tint"
                    size="sm"
                    iconOnly
                    icon="close"
                    onPress={() => setBuyCostVisible(false)}
                    accessibilityLabel="Close carrier cost breakdown"
                  />
                </View>
              </View>

              <ScrollView contentContainerStyle={{ padding: 16, paddingBottom: 24 }}>
                {!carrierBuyCost ? (
                  <Text style={styles.bcEmptyText}>
                    {isGlobalBooking ? 'Add Box & Product, then select an international carrier.' : 'Select carrier, mode, consignee & weight first.'}
                  </Text>
                ) : isGlobalBooking ? (
                  <>
                    <View style={styles.bcInfoBar}>
                      <Text style={styles.bcInfoLine}>Carrier: {carrierBuyCost.product_name} · Product: {carrierBuyCost.rateUid} · TAT {carrierBuyCost.tat_days}d</Text>
                      <Text style={styles.bcInfoLine}>Chg wt: {Number(carrierBuyCost.chargeable_weight || 0).toFixed(2)} kg · Max invoice ₹{Number(carrierBuyCost.max_invoice || 0).toLocaleString('en-IN', { minimumFractionDigits: 2 })}</Text>
                    </View>

                    {[
                      ['BUY_FREIGHT', 'Base Cost (ex-GST)', ''],
                      ['BUY_GST', 'GST (18%)', ''],
                    ].map(([key, label, sub]) => (
                      <View key={key} style={styles.bcRow}>
                        <View style={{ flex: 1 }}>
                          <Text style={styles.bcRowLabel}>{label}</Text>
                          {sub ? <Text style={styles.bcRowSub}>{sub}</Text> : null}
                        </View>
                        <Text style={styles.bcRowValue}>₹{Number(carrierBuyCost[key] || 0).toFixed(2)}</Text>
                      </View>
                    ))}
                    <View style={styles.bcTotalRow}>
                      <Text style={styles.bcTotalLabel}>TOTAL BUY COST</Text>
                      <Text style={styles.bcTotalValue}>₹{Number(carrierBuyCost.TOTAL_BUY_COST || 0).toFixed(2)}</Text>
                    </View>

                    {intlRates.filter(o => o.product_name !== carrierBuyCost.product_name).length ? (
                      <View style={{ marginTop: 14, borderTopWidth: 1, borderTopColor: '#e2e8f0', paddingTop: 10 }}>
                        <Text style={styles.bcRowSub}>
                          Other international carriers ({intlRates.filter(o => o.product_name !== carrierBuyCost.product_name).length}) · sorted lowest first
                        </Text>
                        {intlRates.filter(o => o.product_name !== carrierBuyCost.product_name).map((o) => (
                          <View key={o.product_name} style={styles.bcRow}>
                            <View style={{ flex: 1 }}>
                              <Text style={styles.bcRowLabel}>{o.product_name}</Text>
                              <Text style={styles.bcRowSub}>{o.product_code} · TAT {o.tat_days}d · Chg wt {Number(o.chargeable_weight || 0).toFixed(2)} kg · GST ₹{Number(o.gst || 0).toFixed(2)}</Text>
                            </View>
                            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                              <Text style={styles.bcRowValue}>₹{Number(o.cost || 0).toFixed(2)}</Text>
                              <TouchableOpacity
                                accessibilityRole="button"
                                accessibilityLabel={`Use ${o.product_name}`}
                                onPress={() => setSelectedCarrier(o.product_name)}
                                style={styles.bcUseBtn}
                              >
                                <Text style={styles.bcUseBtnText}>Use</Text>
                              </TouchableOpacity>
                            </View>
                          </View>
                        ))}
                      </View>
                    ) : null}
                  </>
                ) : (
                  <>
                    <View style={styles.bcInfoBar}>
                      <Text style={styles.bcInfoLine}>Wt: {carrierBuyCost.actualWeight} kg actual · {carrierBuyCost.volumetricWeight} kg vol · {carrierBuyCost.chargeableWeight} kg chg (÷{carrierBuyCost.volDivisor})</Text>
                      <Text style={styles.bcInfoLine}>Rate: {carrierBuyCost.rateUid} @ ₹{carrierBuyCost.appliedRate ?? '—'}{carrierBuyCost.addRate != null ? ` (+₹${carrierBuyCost.addRate}/500g)` : ''}</Text>
                    </View>

                    {[
                      ['BUY_FREIGHT', 'Freight', ''] ,
                      ['BUY_CN_COST', 'CN Cost', ''],
                      ['BUY_FUEL_DEV', 'Fuel + Development', `Fuel ₹${carrierBuyCost.breakdown?.fuel || 0} + Dev ₹${carrierBuyCost.breakdown?.dev || 0}`],
                      ['BUY_VAS', 'VAS', `COD ₹${carrierBuyCost.breakdown?.cod || 0} + ToPay ₹${carrierBuyCost.breakdown?.topay || 0} + FOV ₹${carrierBuyCost.breakdown?.fov || 0}`],
                      ['OTHER_BUY_COST', 'Other Buy Cost', `Heavy ₹${carrierBuyCost.breakdown?.heavyPiece || 0} + Del ₹${carrierBuyCost.breakdown?.delivery || 0} + Pack ₹${carrierBuyCost.breakdown?.packing || 0}`],
                      ['BUY_GST', 'GST', ''],
                    ].map(([key, label, sub]) => (
                      <View key={key} style={styles.bcRow}>
                        <View style={{ flex: 1 }}>
                          <Text style={styles.bcRowLabel}>{label}</Text>
                          {sub ? <Text style={styles.bcRowSub}>{sub}</Text> : null}
                        </View>
                        <Text style={styles.bcRowValue}>₹{Number(carrierBuyCost[key] || 0).toFixed(2)}</Text>
                      </View>
                    ))}
                    <View style={styles.bcTotalRow}>
                      <Text style={styles.bcTotalLabel}>TOTAL BUY COST</Text>
                      <Text style={styles.bcTotalValue}>₹{Number(carrierBuyCost.TOTAL_BUY_COST || 0).toFixed(2)}</Text>
                    </View>

                    {carrierBuyCost.warnings?.length ? (
                      <View style={styles.bcWarningBox}>
                        {carrierBuyCost.warnings.map((w, i) => (
                          <Text key={i} style={styles.bcWarningText}>⚠ {w}</Text>
                        ))}
                      </View>
                    ) : null}
                  </>
                )}
              </ScrollView>
            </View>
          </View>
        </View>
      </Modal>
      ) : null}
      </ScrollView>
      )}
      {otpGate.gate}
    </KeyboardAvoidingView>
  );
});

const styles = StyleSheet.create({
  keyboardPage: { flex: 1, minHeight: 0 },
  scrollPage: { flex: 1, padding: 14, backgroundColor: '#f8fafc' },
  scrollPageCompact: { padding: 8 },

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

  // Page title — gradient heading + underline bar (Orders parity).
  pageTitleBlock: { alignItems: 'center', marginBottom: 6 },
  pageTitle: { fontSize: 24, fontWeight: '900', letterSpacing: 0.5 },
  pageTitleBar: { width: 46, height: 3, borderRadius: 2, marginTop: 8 },
  pageSubtitle: { fontSize: 12, color: '#64748b', marginBottom: 14, textAlign: 'center' },
  bookingTypeToggleRow: { alignItems: 'center', marginBottom: 20 },

  // Tray state overrides (locking logic preserved without visual blur/fade)
  trayLocked: {},
  reverseChip: {
    flexDirection: 'row', alignItems: 'center', gap: 6,
    paddingHorizontal: 14, paddingVertical: 6, borderRadius: 999,
    backgroundColor: '#ffffff', borderWidth: 1, borderColor: '#c4b5fd',
    ...(Platform.OS === 'web'
      ? { boxShadow: '0 2px 6px rgba(15,23,42,0.08)' }
      : { shadowColor: '#0f172a', shadowOpacity: 0.08, shadowRadius: 6, shadowOffset: { width: 0, height: 2 } }),
  },
  reverseChipActive: { borderColor: '#9C2007', backgroundColor: '#fff5f5' },
  reverseCheckbox: {
    width: 15, height: 15, borderRadius: 4, borderWidth: 1.5, borderColor: '#9C2007',
    alignItems: 'center', justifyContent: 'center', backgroundColor: '#ffffff',
  },
  reverseCheckboxChecked: { borderColor: '#9C2007', backgroundColor: '#9C2007' },
  reverseChipText: { fontSize: 13, fontWeight: '900', letterSpacing: 0.3 },
  notifyWrap: { marginBottom: 12 },
  notifyTitle: { fontSize: 10, fontWeight: '700', color: '#475569', letterSpacing: 0.4, marginBottom: 4 },
  notifyStrip: {
    flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between',
    columnGap: 10, rowGap: 8, padding: 8,
    borderWidth: 1, borderColor: '#cbd5e1', borderRadius: 8, backgroundColor: '#ffffff',
  },
  notifyCheckItem: {
    flexDirection: 'row', alignItems: 'center', gap: 6, paddingVertical: 2, paddingHorizontal: 4,
  },
  notifyCheckbox: {
    width: 16, height: 16, borderRadius: 4, borderWidth: 1.5, borderColor: '#94a3b8',
    alignItems: 'center', justifyContent: 'center', backgroundColor: '#ffffff',
  },
  notifyCheckboxChecked: { borderColor: '#2563eb', backgroundColor: '#2563eb' },
  notifyCheckLabel: { fontSize: 12, fontWeight: '600', color: '#374151' },
  hsnModalOverlay: {
    flex: 1, backgroundColor: 'rgba(15, 23, 42, 0.45)',
    justifyContent: 'center', padding: 16,
  },
  hsnModalCard: {
    backgroundColor: '#ffffff', borderRadius: 16, overflow: 'hidden',
    borderWidth: 1, borderColor: '#e2e8f0', maxHeight: '80%',
  },
  hsnModalHeader: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between',
    paddingHorizontal: 14, paddingVertical: 10, borderBottomWidth: 1, borderBottomColor: '#f1f5f9',
  },
  hsnModalTitle: { fontSize: 12, fontWeight: '800', color: '#0f172a', letterSpacing: 0.6 },
  hsnModalItem: {
    flexDirection: 'row', alignItems: 'center', gap: 8,
    paddingHorizontal: 12, paddingVertical: 10, borderRadius: 10,
    borderBottomWidth: 1, borderBottomColor: '#f1f5f9',
  },
  hsnModalItemActive: { backgroundColor: '#eef2ff' },
  trayDisabled: {},
  clearCornerIconBtn: {
    width: 28,
    height: 28,
    borderRadius: 14,
    backgroundColor: '#ffffff',
    borderWidth: 1,
    borderColor: '#fca5a5',
    alignItems: 'center',
    justifyContent: 'center',
    ...(Platform.OS === 'web'
      ? { boxShadow: '0 2px 6px rgba(239,68,68,0.15)' }
      : { shadowColor: '#ef4444', shadowOpacity: 0.15, shadowRadius: 4, shadowOffset: { width: 0, height: 2 } }),
  },
  cornerPcsBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 14,
    backgroundColor: '#ffffff',
    borderWidth: 1,
    borderColor: '#c4b5fd',
    minHeight: 28,
    ...(Platform.OS === 'web'
      ? { boxShadow: '0 2px 6px rgba(15,23,42,0.08)' }
      : { shadowColor: '#0f172a', shadowOpacity: 0.08, shadowRadius: 4, shadowOffset: { width: 0, height: 2 } }),
  },
  cornerPcsBtnActive: {
    backgroundColor: '#9C2007',
    borderColor: '#9C2007',
  },
  cornerPcsBtnText: {
    fontSize: 10.5,
    fontWeight: '900',
    color: '#8b5cf6',
    letterSpacing: 0.3,
  },
  cornerPcsBtnTextActive: {
    color: '#ffffff',
  },
  pcsCountRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: '#f8fafc',
    borderRadius: 10,
    borderWidth: 1,
    borderColor: '#e2e8f0',
    paddingHorizontal: 10,
    paddingVertical: 6,
    marginBottom: 8,
  },
  pcsCountLabel: {
    fontSize: 11,
    fontWeight: '700',
    color: '#64748b',
  },
  pcsCountInput: {
    width: 60,
    height: 40,
    minHeight: 40,
    fontSize: 13,
    fontWeight: '800',
    color: '#0f172a',
    backgroundColor: '#ffffff',
    borderRadius: 6,
    borderWidth: 1,
    borderColor: '#94a3b8',
    textAlign: 'center',
    paddingVertical: 2,
    ...(Platform.OS === 'web' ? { outlineStyle: 'none' } : {}),
  },
  rowRemoveBtn: { padding: 4 },

  lockNoticeText: { fontSize: 11, fontWeight: '700', color: '#b45309', marginBottom: 10, backgroundColor: '#fef3c7', padding: 8, borderRadius: 8 },
  labelWeb: { color: '#64748b', fontSize: 10, fontWeight: '800', letterSpacing: 0.8, marginBottom: 5 },
  inputWeb: { backgroundColor: '#ffffff', borderRadius: 12, borderWidth: 1.5, borderColor: '#94a3b8', borderStyle: 'solid', color: '#0f172a', minHeight: 44, height: 44, paddingHorizontal: 12, paddingVertical: 0, fontSize: 13, fontWeight: '600', marginBottom: 10, ...(Platform.OS === 'web' ? { outlineStyle: 'none' } : {}) },
  inputDisabled: {},
  btnDisabled: {},
  textDisabled: {},
  compactBottomTitleTray: { paddingBottom: 20 },
  rowGrid: { flexDirection: 'row', gap: 10 },
  rowGridMobile: { gap: 6 },
  partyBlock: { width: '100%' },
  partyBlockConsignee: { width: '100%', paddingBottom: 6, marginBottom: 6 },
  routeSeparatorWrap: {
    position: 'relative',
    alignItems: 'center',
    justifyContent: 'center',
    marginVertical: 18,
    width: '100%',
  },
  separatorDualToggles: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
    zIndex: 2,
    width: '100%',
    paddingHorizontal: 2,
  },
  routeSeparatorLine: {
    position: 'absolute',
    left: 0,
    right: 0,
    height: 1,
    backgroundColor: '#c4b5fd',
  },
  compactTrayInput: {
    minHeight: 44,
    height: 44,
    paddingVertical: 0,
  },
  trayInput: {
    minHeight: 46,
    borderRadius: 13,
    borderWidth: 1.5,
    borderColor: '#94a3b8',
    borderStyle: 'solid',
    backgroundColor: '#ffffff',
    paddingHorizontal: 13,
    paddingVertical: 9,
    marginBottom: 0,
    ...(Platform.OS === 'web' ? { outlineStyle: 'none' } : {}),
  },
  doxRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  doxInputBox: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#ffffff',
    borderRadius: 13,
    borderWidth: 1.5,
    borderColor: '#94a3b8',
    borderStyle: 'solid',
    minHeight: 52,
    paddingLeft: 12,
    paddingRight: 4,
    paddingVertical: 3,
    marginBottom: 0,
  },
  doxWeightInput: {
    width: 65,
    minHeight: 44,
    color: '#0f172a',
    fontSize: 13.5,
    fontWeight: '700',
    paddingHorizontal: 0,
    paddingVertical: 6,
    backgroundColor: 'transparent',
    borderWidth: 0,
    ...(Platform.OS === 'web' ? { outlineStyle: 'none' } : {}),
  },
  doxToggleWrap: {
    flex: 1,
    marginLeft: 6,
    justifyContent: 'center',
  },

  // Styled Table Row for Box Entry (WT, L, B, H)
  boxTableWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  boxTable: {
    flex: 1,
    flexDirection: 'row',
    backgroundColor: '#ffffff',
    borderRadius: 13,
    borderWidth: 1.5,
    borderColor: '#94a3b8',
    borderStyle: 'solid',
    minHeight: 52,
    overflow: 'hidden',
  },
  boxTableCell: {
    flex: 1,
    paddingVertical: 5,
    paddingHorizontal: 4,
    borderRightWidth: 1,
    borderRightColor: '#e2e8f0',
    alignItems: 'center',
    justifyContent: 'center',
  },
  boxTableCellLast: {
    borderRightWidth: 0,
  },
  boxCellLabel: {
    fontSize: 9,
    fontWeight: '800',
    color: '#64748b',
    letterSpacing: 0.5,
    textAlign: 'center',
    marginBottom: 2,
  },
  boxCellInput: {
    width: '100%',
    height: 40,
    minHeight: 40,
    textAlign: 'center',
    fontSize: 13.5,
    fontWeight: '700',
    color: '#0f172a',
    paddingVertical: 0,
    paddingHorizontal: 0,
    backgroundColor: 'transparent',
    borderWidth: 0,
    ...(Platform.OS === 'web' ? { outlineStyle: 'none' } : {}),
  },

  // Styled 2-Row Table for Product & Invoice Entry
  prodTableWrap: {
    flexDirection: 'row',
    alignItems: 'stretch',
    gap: 8,
  },
  prodTable: {
    flex: 1,
    backgroundColor: '#ffffff',
    borderRadius: 13,
    borderWidth: 1.5,
    borderColor: '#94a3b8',
    borderStyle: 'solid',
    overflow: 'hidden',
  },
  prodTableRow: {
    flexDirection: 'row',
    borderBottomWidth: 1,
    borderBottomColor: '#e2e8f0',
  },
  prodTableRowLast: {
    borderBottomWidth: 0,
  },
  prodTableCell: {
    paddingVertical: 5,
    paddingHorizontal: 8,
    justifyContent: 'center',
  },
  prodCellLabel: {
    fontSize: 9,
    fontWeight: '800',
    color: '#64748b',
    letterSpacing: 0.5,
    marginBottom: 2,
  },
  prodCellInput: {
    width: '100%',
    height: 40,
    minHeight: 40,
    fontSize: 13,
    fontWeight: '700',
    color: '#0f172a',
    paddingVertical: 0,
    paddingHorizontal: 0,
    backgroundColor: 'transparent',
    borderWidth: 0,
    minHeight: 24,
    ...(Platform.OS === 'web' ? { outlineStyle: 'none' } : {}),
  },
  tinyBarcodeBtn: {
    paddingHorizontal: 4,
    paddingVertical: 2,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 6,
  },
  tinyBarcodeBtnActive: {
    backgroundColor: '#fee2e2',
  },

  // Inline Attached E-Way Barcode Scanner Stage
  ewayScanPanel: {
    height: 0,
    opacity: 0,
    overflow: 'hidden',
    ...(Platform.OS === 'web' ? { transition: 'height 0.35s cubic-bezier(0.4, 0, 0.2, 1), opacity 0.25s ease' } : null),
  },
  ewayScanPanelOpen: {
    height: 180,
    opacity: 1,
    marginTop: 8,
  },
  ewayScanStage: {
    flex: 1,
    borderRadius: 13,
    overflow: 'hidden',
    backgroundColor: '#020617',
    position: 'relative',
    alignItems: 'center',
    justifyContent: 'center',
  },
  ewayScanPerm: {
    alignItems: 'center',
    gap: 8,
    padding: 12,
  },
  ewayScanPermText: {
    color: '#ffffff',
    fontSize: 12,
    fontWeight: '700',
  },
  ewayScanPermBtn: {
    borderRadius: 8,
    backgroundColor: 'rgba(255, 255, 255, 0.15)',
    paddingHorizontal: 12,
    paddingVertical: 6,
  },
  ewayScanPermBtnText: {
    color: '#fbbf24',
    fontSize: 11,
    fontWeight: '800',
  },
  ewayScanDark: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: 'rgba(2, 6, 23, 0.45)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  ewayScanFrame: {
    width: 140,
    height: 110,
    position: 'relative',
  },
  ewayCorner: {
    position: 'absolute',
    width: 18,
    height: 18,
    borderRadius: 4,
  },
  ewayCornerTL: { top: -2, left: -2, borderTopLeftRadius: 10 },
  ewayCornerTR: { top: -2, right: -2, borderTopRightRadius: 10 },
  ewayCornerBL: { bottom: -2, left: -2, borderBottomLeftRadius: 10 },
  ewayCornerBR: { bottom: -2, right: -2, borderBottomRightRadius: 10 },
  ewayScanLine: {
    position: 'absolute',
    left: 4,
    right: 4,
    height: 2.5,
    borderRadius: 2,
    opacity: 0.95,
  },
  ewayScanHint: {
    position: 'absolute',
    bottom: 8,
    color: '#cbd5e1',
    fontSize: 9.5,
    fontWeight: '700',
    letterSpacing: 0.4,
    textAlign: 'center',
    width: '100%',
    textShadowColor: 'rgba(0,0,0,0.6)',
    textShadowRadius: 4,
  },
  ewayScanCloseBtn: {
    position: 'absolute',
    top: 8,
    right: 8,
    width: 26,
    height: 26,
    borderRadius: 13,
    backgroundColor: 'rgba(15, 23, 42, 0.7)',
    alignItems: 'center',
    justifyContent: 'center',
    zIndex: 10,
  },
  prodActionCol: {
    width: 44,
    alignSelf: 'stretch',
    gap: 6,
  },
  prodClearDraftBtn: {
    flex: 1,
    width: '100%',
    borderRadius: 11,
    borderWidth: 1,
    borderColor: '#fecaca',
    backgroundColor: '#fef2f2',
    alignItems: 'center',
    justifyContent: 'center',
  },
  prodAddBtnStretched: {
    width: 44,
    borderRadius: 13,
    overflow: 'hidden',
    alignSelf: 'stretch',
    elevation: 4,
    ...(Platform.OS === 'web'
      ? { boxShadow: '0px 5px 14px rgba(239, 68, 68, 0.35)' }
      : { shadowColor: '#ef4444', shadowOpacity: 0.35, shadowRadius: 8, shadowOffset: { width: 0, height: 3 } }),
  },
  prodAddBtnGradient: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    width: '100%',
    height: '100%',
    paddingHorizontal: 10,
  },

  placeholderTextItalic: { fontSize: 11.5, fontStyle: 'italic', color: '#94a3b8', paddingVertical: 6 },

  // Live Totals (inside the green Floating Tray)
  kpiCardsGrid: {
    flexDirection: 'row',
    gap: 8,
    width: '100%',
    marginBottom: 10,
  },
  kpiCard: {
    flex: 1,
    backgroundColor: '#f8fafc',
    borderRadius: 11,
    borderWidth: 1,
    borderColor: '#e2e8f0',
    paddingVertical: 10,
    paddingHorizontal: 6,
    alignItems: 'center',
    justifyContent: 'center',
  },
  kpiCardHighlight: {
    backgroundColor: '#f0fdf4',
    borderColor: '#bbf7d0',
  },
  kpiLabel: {
    fontSize: 9.5,
    fontWeight: '800',
    color: '#64748b',
    textTransform: 'uppercase',
    letterSpacing: 0.5,
    marginBottom: 3,
  },
  kpiValue: {
    fontSize: 13.5,
    fontWeight: '900',
    color: '#0f172a',
  },
  kpiUnit: {
    fontSize: 10.5,
    fontWeight: '700',
    color: '#94a3b8',
  },
  ratePillsRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
    alignItems: 'center',
    backgroundColor: '#f8fafc',
    borderRadius: 10,
    borderWidth: 1,
    borderColor: '#e2e8f0',
    padding: 8,
  },
  ratePill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: '#ffffff',
    borderRadius: 6,
    borderWidth: 1,
    borderColor: '#e2e8f0',
    paddingHorizontal: 8,
    paddingVertical: 4,
  },
  ratePillLabel: {
    fontSize: 10,
    fontWeight: '700',
    color: '#64748b',
  },
  ratePillVal: {
    fontSize: 10.5,
    fontWeight: '800',
    color: '#0f172a',
  },

  // Calendar Trigger Button — matches the Dropdown field height/look
  calendarTriggerBtn: { flexDirection: 'row', alignItems: 'center', gap: 8, backgroundColor: '#ffffff', borderRadius: 13, borderWidth: 1.5, borderColor: '#94a3b8', borderStyle: 'solid', paddingHorizontal: 13, paddingVertical: 9, marginBottom: 10, minHeight: 46 },
  compactCalendarTrigger: { minHeight: 40, paddingVertical: 6 },
  calendarTriggerText: { fontSize: 13, fontWeight: '700', color: '#0284c7' },

  // Modals (add-contact) — bottom-sheet pattern matching AssignCarrierModal / UpdateStatusModal exactly
  acOverlay: {
    flex: 1,
    backgroundColor: 'rgba(15, 23, 42, 0.55)',
    justifyContent: 'flex-end',
    alignItems: 'center',
    width: '100%',
  },
  acSheetContainer: {
    width: '100%',
    maxHeight: '94%',
    flex: 1,
    alignItems: 'center',
    justifyContent: 'flex-end',
  },
  acSheet: {
    width: '100%',
    maxWidth: Platform.OS === 'web' ? 720 : '100%',
    flex: 1,
    backgroundColor: '#ffffff',
    borderTopLeftRadius: 22,
    borderTopRightRadius: 22,
    alignSelf: 'center',
    overflow: 'hidden',
    ...(Platform.OS === 'web'
      ? { boxShadow: '0px -4px 24px rgba(0, 0, 0, 0.18)' }
      : { shadowColor: '#000', shadowOffset: { width: 0, height: -4 }, shadowOpacity: 0.18, shadowRadius: 24, elevation: 12 }),
  },
  acHeader: {
    paddingHorizontal: 18,
    paddingVertical: 14,
    borderBottomWidth: 1,
    borderBottomColor: '#f1f5f9',
    backgroundColor: '#f8fafc',
  },
  acHeaderTitleRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  acTitle: { fontSize: 16, fontWeight: '900' },
  acMetaRow: { fontSize: 11, color: '#475569', fontWeight: '700', marginTop: 3 },
  acBody: { flex: 1, minHeight: 0 },
  // Shared field/error styles (AssignCarrierModal / UpdateStatusModal parity)
  fieldLabel: { color: '#64748b', fontSize: 10, fontWeight: '800', letterSpacing: 1, marginBottom: 6 },
  errorBanner: { backgroundColor: '#fef2f2', borderWidth: 1, borderColor: '#fecaca', borderRadius: 10, padding: 10, marginBottom: 14 },
  errorBannerText: { color: '#b91c1c', fontSize: 12, fontWeight: '700' },
  sectionCard: { backgroundColor: '#f8fafc', borderWidth: 1, borderColor: '#e2e8f0', borderRadius: 14, padding: 12, marginBottom: 12 },
  acBodyContent: { padding: 16, paddingBottom: 24 },
  acInput: {
    backgroundColor: '#ffffff',
    borderWidth: 1,
    borderColor: '#cbd5e1',
    borderRadius: 11,
    minHeight: 44,
    height: 44,
    paddingHorizontal: 12,
    paddingVertical: 0,
    color: '#0f172a',
    fontSize: 13,
    marginBottom: 12,
    ...(Platform.OS === 'web' ? { outlineStyle: 'none' } : {}),
  },
  acRowGrid: { flexDirection: 'row', gap: 10 },
  acFooter: {
    flexDirection: 'row',
    paddingHorizontal: 16,
    paddingTop: 12,
    paddingBottom: 12,
    borderTopWidth: 1,
    borderTopColor: '#f1f5f9',
  },
  acFooterCancel: { flex: 1 },
  acFooterSave: { flex: 2 },

  // Autocomplete
  autocompleteBox: { backgroundColor: '#ffffff', borderRadius: 12, borderWidth: 1, borderColor: '#e2e8f0', marginBottom: 10, overflow: 'hidden' },
  acRowWrap: { flexDirection: 'row', alignItems: 'center', borderBottomWidth: 1, borderBottomColor: '#f1f5f9' },
  autocompleteItem: { flex: 1, paddingHorizontal: 12, paddingVertical: 9 },
  autocompleteName: { fontSize: 13, fontWeight: '800', color: '#0f172a' },
  autocompleteAddr: { fontSize: 11, color: '#64748b', marginTop: 1 },
  autocompleteSub: { fontSize: 10.5, color: '#94a3b8', marginTop: 2, fontWeight: '600' },
  acZoneBadge: { paddingHorizontal: 6, paddingVertical: 1, borderRadius: 4, backgroundColor: '#f0fdf4', borderWidth: 1, borderColor: '#bbf7d0' },
  acZoneBadgeText: { fontSize: 9.5, fontWeight: '800', color: '#16a34a' },
  acEditBtn: { padding: 10, paddingHorizontal: 12, alignItems: 'center', justifyContent: 'center' },
  autocompleteEmpty: { padding: 12, alignItems: 'center', justifyContent: 'center', backgroundColor: '#f8fafc' },
  autocompleteEmptyText: { fontSize: 11, color: '#94a3b8', fontWeight: '600' },
  autocompleteAddNew: { padding: 10, backgroundColor: '#f8fafc', borderTopWidth: 1, borderTopColor: '#e2e8f0', alignItems: 'center' },
  autocompleteAddNewText: { fontSize: 12, fontWeight: '800', color: COLORS.primary },

  selectedContactCard: { backgroundColor: '#f8fafc', borderRadius: 12, borderWidth: 1, borderColor: '#e2e8f0', padding: 12, marginBottom: 10 },
  contactName: { fontSize: 13, fontWeight: '800', color: '#0f172a' },
  contactDetail: { fontSize: 11, color: '#64748b', marginTop: 2 },

  // Chip Select (doc types)
  chipRowSelect: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginBottom: 10 },
  selectChip: { borderRadius: 999, borderWidth: 1, borderColor: '#e2e8f0', backgroundColor: '#f8fafc', paddingHorizontal: 12, paddingVertical: 7 },
  selectChipActive: { backgroundColor: COLORS.primary, borderColor: COLORS.primary },
  selectChipText: { fontSize: 11, fontWeight: '700', color: '#475569' },
  selectChipTextActive: { color: '#ffffff' },

  // Payment options — multi-flag segmented toggle matching SegmentedToggle.js design
  segGroup: {
    flexDirection: 'row',
    borderRadius: 999,
    borderWidth: 1,
    borderColor: '#e2e8f0',
    backgroundColor: '#f1f5f9',
    padding: 3,
    gap: 2,
    marginBottom: 4,
  },
  segBtn: { borderRadius: 999, overflow: 'hidden' },
  segBtnFlex: { flex: 1 },
  segDisabled: { opacity: 0.45 },
  segPressed: { opacity: 0.75 },
  segItem: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 999,
    paddingHorizontal: 8,
    paddingVertical: 7,
  },
  segText: { color: '#64748b', fontWeight: '800', letterSpacing: 0.3, fontSize: 11.5 },
  segTextActive: { color: '#ffffff', fontWeight: '900', letterSpacing: 0.3, fontSize: 11.5 },

  // Box / Product rows
  boxRowCard: { flexDirection: 'row', alignItems: 'center', backgroundColor: '#ffffff', padding: 12, borderRadius: 12, borderWidth: 1, borderColor: '#e2e8f0', marginBottom: 8 },
  boxRowTitle: { fontSize: 12.5, fontWeight: '800', color: '#0f172a' },
  boxRowSub: { fontSize: 11, color: '#64748b', marginTop: 2 },

  // AWB row
  awbInputRow: { flexDirection: 'row', gap: 8, alignItems: 'center' },

  // Charges Modern Box
  chargesModernBox: {
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#e2e8f0',
    backgroundColor: '#ffffff',
    overflow: 'hidden',
  },
  chargesModernRow: {
    flexDirection: 'row',
    borderBottomWidth: 1,
    borderBottomColor: '#f1f5f9',
  },
  chargesTaxRow: {
    backgroundColor: '#f8fafc',
  },
  chargesModernItem: {
    flex: 1,
    paddingVertical: 9,
    paddingHorizontal: 8,
    alignItems: 'center',
    justifyContent: 'center',
    borderRightWidth: 1,
    borderRightColor: '#f1f5f9',
  },
  chargesModernLabel: {
    fontSize: 9.5,
    fontWeight: '800',
    color: '#64748b',
    textTransform: 'uppercase',
    letterSpacing: 0.4,
    marginBottom: 2,
  },
  chargesModernVal: {
    fontSize: 12.5,
    fontWeight: '800',
    color: '#0f172a',
  },
  chargesGrandTotalBanner: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    backgroundColor: '#f0fdf4',
    paddingHorizontal: 14,
    paddingVertical: 11,
    borderTopWidth: 1.5,
    borderTopColor: '#bbf7d0',
  },
  chargesGrandTotalLabel: {
    fontSize: 11.5,
    fontWeight: '900',
    color: '#15803d',
    letterSpacing: 0.6,
  },
  chargesGrandTotalVal: {
    fontSize: 17,
    fontWeight: '900',
    color: '#15803d',
  },

  // Edit Banner (Web: prefillEditOrder)
  editBanner: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', backgroundColor: '#fffbeb', borderRadius: 12, borderWidth: 1, borderColor: '#fde68a', padding: 12, marginBottom: 12 },
  editBannerText: { fontSize: 13, fontWeight: '800', color: '#b45309' },

  // Edit Order tab (Web: editOrdersListPane)
  editAddBtn: { paddingHorizontal: 12, paddingVertical: 6, borderRadius: 8, borderWidth: 1, borderColor: '#e2e8f0', backgroundColor: '#f8fafc' },
  editAddBtnText: { fontSize: 12, fontWeight: '900', color: '#0f172a' },
  editSearchBar: { marginBottom: 10 },
  editListErr: { flexDirection: 'row', alignItems: 'flex-start', gap: 8, backgroundColor: '#fef2f2', borderWidth: 1, borderColor: '#fecaca', borderRadius: 8, padding: 10, marginBottom: 10 },
  editListErrText: { flex: 1, fontSize: 11.5, fontWeight: '700', color: '#b91c1c' },
  editListErrClose: { fontSize: 14, fontWeight: '900', color: '#b91c1c' },
  editListEmpty: { textAlign: 'center', color: '#64748b', fontSize: 12, fontWeight: '600', paddingVertical: 24 },
  editListItemSelected: {
    borderColor: '#0284c7',
    backgroundColor: '#f0f9ff',
    ...(Platform.OS === 'web'
      ? { boxShadow: '0px 0px 0px 2px rgba(2, 132, 199, 0.2)' }
      : { shadowColor: '#0284c7', shadowOpacity: 0.22, shadowRadius: 10, shadowOffset: { width: 0, height: 3 } }),
  },

  // Booking Message (Web: bookingMessage)
  bookingMsgBox: { backgroundColor: '#eff6ff', borderRadius: 12, borderWidth: 1, borderColor: '#bfdbfe', padding: 12, marginBottom: 12 },
  bookingMsgSuccess: { backgroundColor: '#f0fdf4', borderColor: '#bbf7d0' },
  bookingMsgError: { backgroundColor: '#fef2f2', borderColor: '#fecaca' },
  bookingMsgWarn: { backgroundColor: '#fffbeb', borderColor: '#fde68a' },
  bookingMsgText: { fontSize: 12, fontWeight: '700', color: '#0f172a', textAlign: 'center' },

  // Last Booked (inside the success Tray)
  lastBookedRoute: { fontSize: 13, color: '#0f172a', fontWeight: '800', marginBottom: 10 },
  lastBookedGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  lastBookedChip: { fontSize: 10.5, fontWeight: '800', color: '#065f46', backgroundColor: '#f0fdf4', borderWidth: 1, borderColor: '#bbf7d0', paddingHorizontal: 8, paddingVertical: 5, borderRadius: 7, overflow: 'hidden' },
  lastBookedActions: { flexDirection: 'row', gap: 8, marginTop: 12, borderTopWidth: 1, borderTopColor: '#f1f5f9', paddingTop: 12 },
  lastBookedActionBtn: { flex: 1, alignItems: 'center', backgroundColor: '#f8fafc', borderRadius: 10, borderWidth: 1, borderColor: '#e2e8f0', paddingVertical: 9 },
  lastBookedActionEdit: { fontSize: 11.5, fontWeight: '800', color: '#4338ca' },
  lastBookedActionDelete: { fontSize: 11.5, fontWeight: '800', color: '#dc2626' },
  lastBookedActionUpload: { fontSize: 11.5, fontWeight: '800', color: '#15803d' },

  // Booking transactions log (inside the Tray)
  txnRow: { flexDirection: 'row', alignItems: 'flex-start', paddingVertical: 8, borderBottomWidth: 1, borderBottomColor: '#f1f5f9' },
  txnIcon: { fontSize: 14, fontWeight: '900', marginRight: 9, marginTop: 1, color: '#64748b' },
  txnIconOk: { color: '#16a34a' },
  txnIconErr: { color: '#dc2626' },
  txnIconWarn: { color: '#d97706' },
  txnMain: { fontSize: 12.5, fontWeight: '700', color: '#0f172a', lineHeight: 17 },
  txnSub: { fontSize: 10.5, color: '#94a3b8', marginTop: 1, fontWeight: '600' },

  // Mode change message
  modeChangeMsg: { fontSize: 11, fontWeight: '700', color: '#1d4ed8', marginTop: 2 },

  // Global / BookIntl parity
  intlBanner: {
    backgroundColor: '#eff6ff',
    borderWidth: 1,
    borderColor: '#bfdbfe',
    borderRadius: 12,
    padding: 10,
    marginBottom: 14,
  },
  intlBannerTitle: { fontSize: 11, fontWeight: '900', color: '#1d4ed8', letterSpacing: 0.6 },
  intlBannerSub: { fontSize: 11, fontWeight: '600', color: '#1e40af', marginTop: 2, lineHeight: 16 },
  intlRateHint: { fontSize: 10.5, fontWeight: '700', color: '#0369a1', marginTop: 6, lineHeight: 15 },
  intlRateError: { fontSize: 10.5, fontWeight: '700', color: '#b91c1c', marginTop: 6, lineHeight: 15 },
  intlTypeGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  intlTypeChip: {
    flexGrow: 1,
    flexBasis: '30%',
    paddingVertical: 9,
    paddingHorizontal: 10,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: '#cbd5e1',
    backgroundColor: '#f8fafc',
    alignItems: 'center',
    justifyContent: 'center',
  },
  intlTypeChipActive: { backgroundColor: '#0284c7', borderColor: '#0284c7' },
  intlTypeText: { fontSize: 11.5, fontWeight: '800', color: '#475569' },
  intlTypeTextActive: { color: '#ffffff' },
  bcUseBtn: { paddingHorizontal: 8, paddingVertical: 3, borderRadius: 6, backgroundColor: '#e0e7ff' },
  bcUseBtnText: { fontSize: 10.5, fontWeight: '800', color: '#4338ca' },

  // Rate strip (Web: Helper Table)
  rateStrip: { marginTop: 10, backgroundColor: '#f0fdf4', borderRadius: 10, borderWidth: 1, borderColor: '#bbf7d0', padding: 10 },
  rateStripText: { fontSize: 10.5, fontWeight: '700', color: '#166534', lineHeight: 16 },

  // AWB pattern hint
  awbHint: { fontSize: 11, fontWeight: '700', color: '#1e293b', marginTop: 6, borderRadius: 8, padding: 8, backgroundColor: '#f8fafc', borderWidth: 1, borderColor: '#e2e8f0' },
  awbHintSuccess: { backgroundColor: '#f0fdf4', borderColor: '#bbf7d0', color: '#15803d' },
  awbHintError: { backgroundColor: '#fef2f2', borderColor: '#fecaca', color: '#b91c1c' },
  awbHintWarn: { backgroundColor: '#fffbeb', borderColor: '#fde68a', color: '#b45309' },

  // Add Contact modal — shared sub-styles
  acPinStatus: { fontSize: 18, fontWeight: '900', color: '#94a3b8', textAlign: 'center' },
  acDerivedRow: { fontSize: 10.5, fontWeight: '600', color: '#475569', lineHeight: 16 },

  // Carrier cost breakdown modal (Web: carrierCostModal)
  bcEmptyText: { fontSize: 12.5, fontWeight: '600', color: '#64748b', textAlign: 'center', paddingVertical: 18 },
  bcInfoBar: { backgroundColor: '#eef2ff', borderWidth: 1, borderColor: '#c7d2fe', borderRadius: 10, padding: 10, marginBottom: 10, gap: 2 },
  bcInfoLine: { fontSize: 11, fontWeight: '700', color: '#3730a3' },
  bcRow: { flexDirection: 'row', alignItems: 'flex-start', paddingVertical: 8, borderBottomWidth: 1, borderBottomColor: '#f1f5f9', gap: 8 },
  bcRowLabel: { fontSize: 12.5, fontWeight: '700', color: '#334155' },
  bcRowSub: { fontSize: 10.5, fontWeight: '600', color: '#94a3b8', marginTop: 1 },
  bcRowValue: { fontSize: 13, fontWeight: '800', color: '#0f172a' },
  bcTotalRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingTop: 12, marginTop: 2 },
  bcTotalLabel: { fontSize: 12, fontWeight: '900', color: '#312e81', letterSpacing: 0.4 },
  bcTotalValue: { fontSize: 17, fontWeight: '900', color: '#312e81' },
  bcWarningBox: { backgroundColor: '#fffbeb', borderWidth: 1, borderColor: '#fde68a', borderRadius: 8, padding: 8, marginTop: 12 },
  bcWarningText: { fontSize: 11, fontWeight: '700', color: '#b45309' },

  // Maintenance block for Reverse & Global mode switches
  maintenanceBlock: { alignItems: 'center', paddingVertical: 44, gap: 10, paddingHorizontal: 24 },
  maintenanceTitle: { color: '#475569', fontSize: 15, fontWeight: '800', textAlign: 'center' },
  maintenanceSub: { color: '#94a3b8', fontSize: 12.5, fontWeight: '600', textAlign: 'center', lineHeight: 18 },
});

