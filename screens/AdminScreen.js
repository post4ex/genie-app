import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import BranchSecretsCard from '../components/BranchSecretsCard';
import {
  ActivityIndicator,
  Alert,
  BackHandler,
  FlatList,
  KeyboardAvoidingView,
  Modal,
  Platform,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  TouchableOpacity,
  View,
  useWindowDimensions,
} from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { COLORS } from '../styles/theme';
import { ROLE_LEVELS } from '../core/config';
import { getAppData } from '../core/storage';
import { getPincodeCount, searchPin } from '../utils/searchpin';
import { reverseGeocodeCoords } from '../utils/geo';
import * as Location from 'expo-location';
import { accentSparkle } from '../components/Tile';
import ListItem from '../components/ListItem';
import Button from '../components/Button';
import Dropdown from '../components/Dropdown';
import SearchBar from '../components/SearchBar';
import Tray from '../components/Tray';
import Icon, { GradientGlyph, GradientIcon } from '../components/icons';
import GradientText from '../components/GradientText';
import PageHeader from '../components/PageHeader';
import { useOtpGate } from '../components/OtpGate';
import { useToast } from '../components/Toast';
import { useLoadingOverlay } from '../components/LoadingOverlay';
import { FieldValidation, InputValidator } from '../utils/input-validator';
import { fmtDate } from '../utils/formatIST';

const B2B_TYPE_OPTIONS = ['CLIENT', 'VENDOR', 'SUPPLIER', 'AGENT', 'SUPER'];
const B2B_STATUS_OPTIONS = ['ACTIVE', 'BLOCKED', 'QUOTED', 'INACTIVE'];
const B2B_RATE_LIST_OPTIONS = ['STANDARD', 'DYNAMIC', 'SIMPLIFIED'];
const B2B_SUBSCRIPTION_OPTIONS = ['BASIC', 'STANDARD', 'PREMIUM', 'ENTERPRISE'];
const B2B_ZONE_FIELDS = {
  1: ['CODE', 'BRANCH', 'B2B_NAME', 'B2B_TYPE', 'STATUS', 'RATE_LIST', 'RESP_MIN_WT', '20_DAYS_LIMIT'],
  2: ['MOBILE_NUMBER', 'EMAIL', 'B2B_ADDRESS', 'B2B_LANDMARK', 'B2B_PINCODE', 'B2B_CITY', 'B2B_STATE', 'CODE_STATE', 'WP_ALERTS', 'WP_GROUP', 'CRM_NAME', 'CRM_MOBILE', 'CSD_NAME', 'CSD_MOBILE', 'ACCOUNTS_NAME', 'ACCOUNTS_MOBILE', 'AREA_MANAGER_NAME', 'AREA_MANAGER_MOBILE', 'OPS_MOBILE', 'AREA_GROUPS'],
  3: ['GST_CODE', 'GSTIN', 'PAN', 'AADHAAR', 'GST_INC'],
  4: ['BILL_CYCLE', 'SUBSCRIPTION_TYPE', 'CREDIT_LIMIT', 'MAX_USERS_ALLOWED', 'MAX_LOGINS_PER_USER', 'UNPAID_BILL_LIMIT', 'FUEL_CHARGES', 'DEV_CHARGES', 'PCT_TOPAY_IF', 'PCT_COD_IF', 'PCT_FOV_IF', 'AWB_CHARGES', 'PACKING_CHARGES', 'CLEARING_CHG', 'EWAY_IF', 'WEIGHT_CHANGE', 'CREDIT_DAYS', 'LATE_INTEREST_PCT', 'CHEQUE_BOUNCE_CHARGE', 'CN_STD', 'CN_STD_STICKER', 'CN_PRAX', 'CN_PRAX_STICKER', 'CN_VAS', 'CN_VAS_STICKER', 'CN_PRO', 'CN_PRO_STICKER', 'CN_INTL', 'CN_INTL_STICKER', 'COD_MIN_CHARGE', 'COD_SLABS', 'TOPAY_CHARGES', 'FOV_MIN_CHARGE', 'FOV_OWNER_SLABS', 'FOV_CARRIER_SLABS', 'VOL_DIVISORS', 'VOL_DIVISORS_NORTH', 'HEAVY_PIECE_HANDLING', 'SOFTWARE_SLABS', 'ODA_CHARGES', 'EXTRA_SURCHARGES', 'LIABILITY_RULES'],
};

const B2B_BILL_CYCLE_OPTIONS = [
  { value: 'D', label: 'Daily (D)' },
  { value: 'W', label: 'Weekly (W)' },
  { value: 'H', label: 'Half Month (H)' },
  { value: 'M', label: 'Monthly (M)' },
  { value: 'E', label: 'Every (E)' },
];
const ALL_ROLES = ['MASTER', 'ADMIN', 'AUDITOR', 'ACCOUNTANT', 'MANAGER', 'STAFF', 'CLIENT', 'GUEST'];
const USER_STATUS_OPTIONS = ['ACTIVE', 'INACTIVE', 'BLOCKED'];
const BRANCH_STATUS_OPTIONS = ['Active', 'Inactive', 'Closed'];
const FULL_WIDTH_FIELDS = [
  'BRANCH_ADDRESS', 'BRANCH_LANDMARK', 'ADDRESS', 'COMPANY_ADDRESS', 'REMARKS',
  'LOGO_URL_GDRIVE', 'LOGO_URL_POSTIMG', 'OPEN_BRANCHES', 'STATE_CODE',
];
const GST_INC_OPTIONS = [
  { value: 'E', label: 'Exclusive (Tax Added)' },
  { value: 'I', label: 'Inclusive (Rates Include Tax)' },
  { value: 'N', label: 'None (No GST / 0%)' },
];
const RESP_MIN_WT_OPTIONS = [
  { value: 'Y', label: 'Yes (Respect Mode Min Wt)' },
  { value: 'N', label: 'No (Actual Weight Only)' },
];
const LIMIT_20_DAYS_OPTIONS = [
  { value: 'Y', label: 'Yes (20 Days Limit Enforced)' },
  { value: 'N', label: 'No (No 20 Days Limit)' },
];
const PERCENT_FIELDS = ['FUEL_CHARGES', 'DEV_CHARGES', 'PCT_TOPAY_IF', 'PCT_COD_IF', 'PCT_FOV_IF'];
const STATIC_WEIGHTS = ['0.5', '0.5A'];
const DYNAMIC_WEIGHTS = ['3', '10', '25', '50', '100', '500', '1000', '2000', '5000', '10000'];
const STANDARD_MODES = ['premium', 'express', 'airline', 'surface'];
const SIMPLIFIED_ZONES = [
  { label: 'REGIONAL', zones: [1, 2], badgeColor: '#4f46e5', badgeBg: '#eef2ff' },
  { label: 'NCR',      zones: [4],    badgeColor: '#0ea5e9', badgeBg: '#f0f9ff' },
  { label: 'NORTH',    zones: [3, 5, 6], badgeColor: '#059669', badgeBg: '#ecfdf5' },
  { label: 'METRO',    zones: [7, 8], badgeColor: '#d97706', badgeBg: '#fffbeb' },
  { label: 'ROI',      zones: [9, 10, 11, 12], badgeColor: '#dc2626', badgeBg: '#fef2f2' },
  { label: 'EAST',     zones: [13, 14], badgeColor: '#7c3aed', badgeBg: '#f5f3ff' },
];

const SENSITIVE_OR_INTERNAL_KEYS = [
  'id', 'created', 'updated', 'created_at', 'updated_at',
  'collectionId', 'collectionName', 'TOTP_SECRET', 'PASS', 'password', 'expand'
];

const KNOWN_LABELS = {
  USER: 'Username',
  NAME: 'Full Name',
  EMAIL: 'Email Address',
  MOBILE: 'Mobile Number',
  ROLE: 'Role',
  STATUS: 'Status',
  BRANCH: 'Assigned Branch',
  CODE: 'Client Code',
  COL_FILTER: 'Column Filter',
  FILTER_VALUE: 'Filter Value',
  IS_TOTP_ENABLED: 'Two-Factor Auth (2FA)',
  CASCADED_BLOCK: 'Cascaded Block',
  created: 'Created At',
  updated: 'Updated At',
  created_at: 'Created At',
  updated_at: 'Updated At',
  BRANCH_CODE: 'Branch Code',
  BRANCH_NAME: 'Branch Name',
  BRANCH_STATUS: 'Status',
  BRANCH_GSTIN: 'GSTIN',
  BRANCH_PAN: 'PAN',
  BRANCH_ADDRESS: 'Address',
  BRANCH_LANDMARK: 'Landmark',
  BRANCH_PINCODE: 'Pincode',
  BRANCH_CITY: 'City',
  BRANCH_STATE: 'State',
  CODE_STATE: 'State Code',
  GST_CODE: 'GST Code',
  BRANCH_MOBILE: 'Mobile',
  BRANCH_EMAIL: 'Email',
  BRANCH_MANAGER: 'Branch Manager',
  BRANCH_MANAGER_PHONE: 'Manager Phone',
  BRANCH_OPEN_TIME: 'Opening Time',
  BRANCH_CLOSE_TIME: 'Closing Time',
  BRANCH_UPI: 'UPI ID',
  BRANCH_UPI_NAME: 'UPI Account Name',
  BRANCH_BANK_AC: 'Bank Account Number',
  BRANCH_IFSC: 'IFSC Code',
  BRANCH_BANK_NAME: 'Bank Name',
  BRANCH_GEO_TEG: 'GPS Location',
  CREDIT_LIMIT: 'Credit Limit',
  CROSS_LIMIT: 'Cross Limit',
  STAFF_CODE: 'Staff Code',
  STAFF_NAME: 'Staff Name',
  DEPARTMENT: 'Department',
  GENDER: 'Gender',
  BLOOD_GROUP: 'Blood Group',
  EMERGENCY_CONTACT: 'Emergency Contact',
  ADHAR_NUM: 'Aadhaar Number',
  PAN_NUM: 'PAN Number',
  FATHERS_NAME: "Father's Name",
  DATE_BIRTH: 'Date of Birth',
  DATE_JOIN: 'Date of Joining',
  DATE_LEAVE: 'Date of Leaving',
  EPF_UID: 'EPF UID',
  ESI_UID: 'ESI UID',
  UAN: 'UAN',
  BANK_AC: 'Bank Account Number',
  BANK_IFSC: 'Bank IFSC Code',
  BANK_NAME: 'Bank Name',
  DRIVING_LICENSE: 'Driving License',
  VEHICLE_NUM: 'Vehicle Number',
  ADDRESS: 'Address',
  PINCODE: 'Pincode',
  CITY: 'City',
  STATE: 'State',
  B2B_NAME: 'Company Name',
  B2B_ADDRESS: 'Address',
  B2B_LANDMARK: 'Landmark',
  B2B_PINCODE: 'Pincode',
  B2B_CITY: 'City',
  B2B_STATE: 'State',
  B2B_TYPE: 'Client Type',
  RATE_LIST: 'Rate List',
  CLEARING_CHG: 'Clearing Charge',
  WEIGHT_CHANGE: 'Weight Change',
  PCT_TOPAY_IF: 'To-Pay Charge (%)',
  PCT_COD_IF: 'COD Charge (%)',
  PCT_FOV_IF: 'FOV Charge (%)',
  EWAY_IF: 'E-Way Charge',
  AWB_CHARGES: 'AWB Charge',
  PACKING_CHARGES: 'Packing Charge',
  FUEL_CHARGES: 'Fuel Surcharge (%)',
  DEV_CHARGES: 'Dev Surcharge (%)',
  BILL_CYCLE: 'Billing Cycle',
  MAX_USERS_ALLOWED: 'Max Users Allowed',
  MAX_LOGINS_PER_USER: 'Max Logins / User',
  SUBSCRIPTION_TYPE: 'Subscription Type',
  HOLIDAY_NAME: 'Holiday Name',
  HOLIDAY_DATE: 'Holiday Date',
  HOLIDAY_TYPE: 'Holiday Type',
  OPEN_BRANCHES: 'Open Branches',
  YEAR: 'Year',
  COMPANY_CODE: 'Company Code',
  COMPANY_NAME: 'Company Name',
  COMPANY_ADDRESS: 'Company Address',
  COMPANY_CITY: 'City',
  COMPANY_STATE: 'State',
  COMPANY_PINCODE: 'Pincode',
  CONTACT_PERSON: 'Contact Person',
  CONTACT_MOBILE: 'Contact Mobile',
  TRANSPORT_ID: 'Transport ID',
  BENEFICIARY_NAME: 'Beneficiary Name',
  IS_RCM: 'Reverse Charge (RCM)',
  TDS_SECTION: 'TDS Section',
  ACCOUNT_CODE: 'A/P Account Code',
  ACCOUNT_ID: 'Account ID',
  ENTITY_ID: 'Accounting Entity ID',
  IN_TIME: 'In Time',
  OUT_TIME: 'Out Time',
  ATTEN_DATE: 'Attendance Date',
  TIME_STAMP: 'Timestamp',
  REMARKS: 'Remarks',
};

const humanizeFieldLabel = (key) => {
  if (KNOWN_LABELS[key]) return KNOWN_LABELS[key];
  return key
    .replace(/_/g, ' ')
    .toLowerCase()
    .replace(/\b\w+/g, txt => txt.charAt(0).toUpperCase() + txt.slice(1));
};

const DATE_FIELDS = [
  'created', 'updated', 'created_at', 'updated_at', 'HOLIDAY_DATE',
  'DATE_BIRTH', 'DATE_JOIN', 'DATE_LEAVE', 'ATTEN_DATE', 'ORDER_DATE',
  'TRANSIT_DATE', 'INVOICE_DATE', 'BOOKING_DATE', 'TIME_STAMP'
];

const formatFieldValue = (key, value) => {
  if (value == null || value === '') return '—';
  if (key === 'IS_TOTP_ENABLED') {
    return value === true || value === 'true' || value === 1 || value === '1' ? 'Enabled (2FA Active)' : 'Disabled';
  }
  if (key === 'CASCADED_BLOCK') {
    return value === true || value === 'true' || value === 1 || value === '1' ? 'Blocked (Cascaded)' : 'No';
  }
  if (DATE_FIELDS.includes(key) || (typeof value === 'string' && /^\d{4}-\d{2}-\d{2}(T|\s)/.test(value))) {
    return fmtDate(value, 'full');
  }
  if (typeof value === 'boolean') {
    return value ? 'Yes' : 'No';
  }
  return String(value);
};

// Minimum role per tile — copied from web admin.html early guard + admin.js
// TILE_MIN_ROLE:
//   users, registrations, services -> ADMIN
//   branches, pincodes, clients, b2b2c, holidays, modes, carriers -> CLIENT
//   staff, attendance, shifts -> STAFF
const TILE_MIN_ROLE = {
  users: 'ADMIN', registrations: 'ADMIN', services: 'ADMIN', branches: 'CLIENT',
  staff: 'STAFF', attendance: 'STAFF', pincodes: 'CLIENT', clients: 'CLIENT',
  b2b2c: 'CLIENT', holidays: 'CLIENT', shifts: 'STAFF', modes: 'CLIENT', carriers: 'CLIENT',
};

// Master tiles — OrdersScreen TILES identity: a bold MaterialCommunityIcons
// glyph painted in the tile's gradient + soft bg tint + hairline border, no
// emoji. Each tile also maps to the icon registry so the Tray header can
// reuse the same glyph.
const TILES = [
  // Colors are the web ct-* tokens (assets/css/style.css: ct-indigo, ct-amber, …)
  // so each tile matches admin.html: --icon-grad → grad, tint tail → bg,
  // --tile-border → border.
  { id: 'users',         label: 'Users',           icon: 'account-group',       grad: ['#4338ca', '#6366f1'], bg: '#eef2ff', border: '#c7d2fe', min: TILE_MIN_ROLE.users, sheet: 'USERS' },            // ct-indigo
  { id: 'registrations', label: 'Registrations',   icon: 'clipboard-check',     grad: ['#d97706', '#ef4444'], bg: '#fffbeb', border: '#fde68a', min: TILE_MIN_ROLE.registrations, sheet: null },  // ct-amber
  { id: 'services',      label: 'Services',        icon: 'cog-outline',         grad: ['#9333ea', '#c084fc'], bg: '#faf5ff', border: '#e9d5ff', min: TILE_MIN_ROLE.services, sheet: null },        // ct-purple
  { id: 'branches',      label: 'Branches',        icon: 'home-variant-outline', grad: ['#059669', '#10b981'], bg: '#ecfdf5', border: '#a7f3d0', min: TILE_MIN_ROLE.branches, sheet: 'BRANCHES' },    // ct-emerald
  { id: 'staff',         label: 'Staff',           icon: 'account-multiple',    grad: ['#3b82f6', '#06b6d4'], bg: '#eff6ff', border: '#bfdbfe', min: TILE_MIN_ROLE.staff, sheet: 'STAFF' },          // ct-blue
  { id: 'attendance',    label: 'Attendance',      icon: 'clock-outline',       grad: ['#16a34a', '#22c55e'], bg: '#f0fdf4', border: '#bbf7d0', min: TILE_MIN_ROLE.attendance, sheet: 'ATTENDANCE' }, // ct-green
  { id: 'pincodes',      label: 'Pincodes',        icon: 'map-marker-radius',   grad: ['#475569', '#64748b'], bg: '#f8fafc', border: '#cbd5e1', min: TILE_MIN_ROLE.pincodes, sheet: null },        // ct-slate
  { id: 'clients',       label: 'Clients',         icon: 'handshake-outline',   grad: ['#9333ea', '#c084fc'], bg: '#faf5ff', border: '#e9d5ff', min: TILE_MIN_ROLE.clients, sheet: 'B2B' },          // ct-purple
  { id: 'b2b2c',         label: 'B2B2C',           icon: 'shopping-outline',    grad: ['#e11d48', '#fb7185'], bg: '#fff1f2', border: '#fecdd3', min: TILE_MIN_ROLE.b2b2c, sheet: 'B2B2C' },          // ct-rose
  { id: 'holidays',      label: 'Holidays',        icon: 'calendar-month',      grad: ['#ca8a04', '#f59e0b'], bg: '#fefce8', border: '#fde047', min: TILE_MIN_ROLE.holidays, sheet: 'HOLIDAYS' },    // ct-yellow
  { id: 'shifts',        label: 'Shifts & Leaves', icon: 'swap-horizontal',     grad: ['#0891b2', '#0ea5e9'], bg: '#ecfeff', border: '#a5f3fc', min: TILE_MIN_ROLE.shifts, sheet: 'ATTENDANCE' }, // ct-cyan
  { id: 'modes',         label: 'Modes',           icon: 'airplane-takeoff',    grad: ['#0284c7', '#38bdf8'], bg: '#f0f9ff', border: '#bae6fd', min: TILE_MIN_ROLE.modes, sheet: 'MODES' },          // ct-sky
  { id: 'carriers',      label: 'Carriers',        icon: 'truck-delivery',      grad: ['#ea580c', '#f97316'], bg: '#fff7ed', border: '#fed7aa', min: TILE_MIN_ROLE.carriers, sheet: 'CARRIERS' },       // ct-orange
];

const tileById = (id) => TILES.find((t) => t.id === id);

const SERVICES = [
  ['app', 'cog-outline', 'App', 'Genie backend (FastAPI)'],
  ['pocketbase', 'database-outline', 'PocketBase', 'Primary database'],
  ['tracking', 'package-variant-closed', 'Tracking', 'Carrier tracking service'],
  ['whatsapp', 'whatsapp', 'WhatsApp', 'WA messaging service'],
  ['captcha', 'shield-lock-outline', 'Captcha', 'Captcha service'],
  ['mailjet', 'email-outline', 'Mailjet', 'Transactional email'],
  ['brevo', 'email-fast-outline', 'Brevo', 'Email / SMS'],
  ['render', 'cloud-outline', 'Render', 'WA service host'],
  ['turso', 'database-export-outline', 'Turso', 'Tracking/WA/mail logs'],
  ['ds-objects', 'folder-multiple-outline', 'HF Objects', 'Media files dataset'],
  ['ds-track-db', 'database-import-outline', 'HF Track DB', 'Tracking SQLite dataset'],
  ['ds-pb', 'database-check-outline', 'HF PocketBase', 'PocketBase dataset'],
  ['ds-todo', 'clipboard-text-outline', 'HF Todo', 'Todo/docs dataset'],
  ['r2', 'bucket-outline', 'R2 Bucket', 'Cloudflare R2 objects'],
  ['hfbucket', 'trash-can-outline', 'HF Bucket', 'HF S3 objects bucket'],
];

// Master panel brand accent (matches the global admin gradient: sky → indigo).
const ADMIN = { from: '#0ea5e9', to: '#6366f1' };

const FORM_FIELDS = {
  users: [
    ['USER', 'Username', 'default'], ['NAME', 'Name', 'text'], ['EMAIL', 'Email', 'email-address'], ['MOBILE', 'Mobile', 'phone-pad'],
    ['BRANCH', 'Branch', 'text'], ['ROLE', 'Role', 'text'], ['STATUS', 'Status', 'text'], ['CODE', 'Client code', 'text'],
    ['COL_FILTER', 'Column filter', 'text'], ['FILTER_VALUE', 'Filter value', 'text'],
  ],
  branches: [
    ['BRANCH_CODE', 'Branch code', 'text'], ['BRANCH_NAME', 'Branch name', 'text'], ['BRANCH_STATUS', 'Status', 'text'],
    ['BRANCH_GSTIN', 'GSTIN', 'text'], ['BRANCH_PAN', 'PAN', 'text'], ['BRANCH_ADDRESS', 'Address', 'text'],
    ['BRANCH_LANDMARK', 'Landmark', 'text'], ['BRANCH_PINCODE', 'Pincode', 'numeric'], ['BRANCH_CITY', 'City', 'text'],
    ['BRANCH_STATE', 'State', 'text'], ['CODE_STATE', 'State code', 'text'], ['GST_CODE', 'GST code', 'text'],
    ['BRANCH_MOBILE', 'Mobile', 'phone-pad'], ['BRANCH_EMAIL', 'Email', 'email-address'], ['BRANCH_MANAGER', 'Manager', 'text'],
    ['BRANCH_MANAGER_PHONE', 'Manager phone', 'phone-pad'], ['BRANCH_OPEN_TIME', 'Open time', 'text'], ['BRANCH_CLOSE_TIME', 'Close time', 'text'],
    ['BRANCH_UPI', 'UPI', 'text'], ['BRANCH_UPI_NAME', 'UPI name', 'text'], ['BRANCH_BANK_AC', 'Bank account', 'numeric'],
    ['BRANCH_IFSC', 'IFSC', 'text'], ['BRANCH_BANK_NAME', 'Bank name', 'text'], ['BRANCH_GEO_TEG', 'Geo tag', 'text'],
    ['CREDIT_LIMIT', 'Credit limit', 'numeric'], ['CROSS_LIMIT', 'Cross limit', 'text'],
  ],
  staff: [
    ['STAFF_CODE', 'Staff code', 'text'], ['STAFF_NAME', 'Staff name', 'text'], ['BRANCH', 'Branch', 'text'],
    ['STATUS', 'Status', 'text'], ['ROLE', 'Role', 'text'], ['DEPARTMENT', 'Department', 'text'], ['GENDER', 'Gender', 'text'],
    ['BLOOD_GROUP', 'Blood group', 'text'], ['MOBILE', 'Mobile', 'phone-pad'], ['EMAIL', 'Email', 'email-address'],
    ['EMERGENCY_CONTACT', 'Emergency contact', 'phone-pad'], ['ADHAR_NUM', 'Aadhaar', 'numeric'], ['PAN_NUM', 'PAN', 'text'],
    ['FATHERS_NAME', "Father's name", 'text'], ['DATE_BIRTH', 'Date of birth (YYYY-MM-DD)', 'default'],
    ['DATE_JOIN', 'Date of joining (YYYY-MM-DD)', 'default'], ['DATE_LEAVE', 'Date of leaving (YYYY-MM-DD)', 'default'],
    ['EPF_UID', 'EPF UID', 'text'], ['ESI_UID', 'ESI UID', 'text'], ['UAN', 'UAN', 'text'], ['BANK_AC', 'Bank account', 'numeric'],
    ['BANK_IFSC', 'Bank IFSC', 'text'], ['BANK_NAME', 'Bank name', 'text'], ['DRIVING_LICENSE', 'Driving license', 'text'],
    ['VEHICLE_NUM', 'Vehicle number', 'text'], ['ADDRESS', 'Address', 'text'], ['PINCODE', 'Pincode', 'numeric'],
    ['CITY', 'City', 'text'], ['STATE', 'State', 'text'], ['CODE_STATE', 'State code', 'text'], ['GST_CODE', 'GST code', 'text'],
  ],
  clients: [
    ['CODE', 'Client code', 'text'], ['B2B_NAME', 'B2B name', 'text'], ['MOBILE_NUMBER', 'Mobile', 'phone-pad'], ['EMAIL', 'Email', 'email-address'],
    ['B2B_ADDRESS', 'Address', 'text'], ['B2B_LANDMARK', 'Landmark', 'text'], ['B2B_PINCODE', 'Pincode', 'numeric'], ['B2B_CITY', 'City', 'text'],
    ['B2B_STATE', 'State', 'text'], ['CODE_STATE', 'State code', 'text'], ['GST_CODE', 'GST code', 'text'], ['GSTIN', 'GSTIN', 'text'],
    ['PAN', 'PAN', 'text'], ['AADHAAR', 'Aadhaar', 'numeric'], ['BRANCH', 'Branch', 'text'], ['B2B_TYPE', 'B2B type', 'text'],
    ['STATUS', 'Status', 'text'], ['RATE_LIST', 'Rate list (SIMPLIFIED/DYNAMIC)', 'text'], ['CLEARING_CHG', 'Clearing charge', 'numeric'],
    ['WEIGHT_CHANGE', 'Weight change', 'numeric'], ['PCT_TOPAY_IF', 'To-pay rate', 'numeric'], ['PCT_COD_IF', 'COD rate', 'numeric'],
    ['PCT_FOV_IF', 'FOV rate', 'numeric'], ['EWAY_IF', 'E-way charge', 'numeric'], ['AWB_CHARGES', 'AWB charge', 'numeric'],
    ['PACKING_CHARGES', 'Packing charge', 'numeric'], ['FUEL_CHARGES', 'Fuel rate', 'numeric'], ['DEV_CHARGES', 'Development rate', 'numeric'],
    ['BILL_CYCLE', 'Bill cycle', 'text'], ['CREDIT_LIMIT', 'Credit limit', 'numeric'], ['MAX_USERS_ALLOWED', 'Max users', 'numeric'],
    ['MAX_LOGINS_PER_USER', 'Max logins/user', 'numeric'], ['SUBSCRIPTION_TYPE', 'Subscription', 'text'],
  ],
  b2b2c: [
    ['UID', 'UID', 'text'], ['NAME', 'Name', 'text'], ['MOBILE', 'Mobile', 'phone-pad'], ['EMAIL', 'Email', 'email-address'],
    ['ADDRESS', 'Address', 'text'], ['CARRIER', 'Carrier', 'text'], ['PINCODE', 'Pincode', 'numeric'], ['CITY', 'City', 'text'],
    ['STATE', 'State', 'text'], ['ZONE', 'Zone', 'text'], ['ODA', 'ODA', 'text'], ['BRANCH', 'Branch', 'text'], ['CODE', 'Parent code', 'text'],
    ['EXPRESS_TAT', 'Express TAT', 'numeric'], ['AIRLINE_TAT', 'Airline TAT', 'numeric'], ['SURFACE_TAT', 'Surface TAT', 'numeric'], ['PREMIUM_TAT', 'Premium TAT', 'numeric'],
  ],
  attendance: [
    ['STATUS', 'Status', 'text'], ['SHIFT', 'Shift', 'text'], ['LEAVE_TYPE', 'Leave type', 'text'], ['IN_TIME', 'In time (HH:MM)', 'default'], ['OUT_TIME', 'Out time (HH:MM)', 'default'], ['GEO_TAG_IN', 'GPS in location', 'text'], ['GEO_TAG_OUT', 'GPS out location', 'text'], ['REMARKS', 'Remarks', 'text'],
  ],
  shifts: [
    ['SHIFT', 'Shift', 'text'], ['STATUS', 'Status', 'text'], ['LEAVE_TYPE', 'Leave type', 'text'], ['START_DATE', 'Start date (YYYY-MM-DD)', 'default'], ['END_DATE', 'End date (YYYY-MM-DD)', 'default'], ['REMARKS', 'Remarks', 'text'],
  ],
  holidays: [
    ['HOLIDAY_NAME', 'Holiday name', 'text'], ['HOLIDAY_DATE', 'Date (YYYY-MM-DD)', 'default'], ['HOLIDAY_TYPE', 'Type', 'text'],
    ['STATE_CODE', 'State codes (comma separated)', 'text'], ['OPEN_BRANCHES', 'Open branches (comma separated)', 'text'], ['YEAR', 'Year', 'numeric'],
  ],
  modes: [
    ['MODE', 'Mode', 'text'], ['SHORT', 'Short name', 'text'], ['VOL_INGR', 'Volumetric divisor', 'numeric'], ['MIN_WT', 'Minimum weight', 'numeric'],
    ['SAC_CODE', 'GST SAC Code (e.g. 996812, 996511)', 'numeric'], ['TAX_RATE', 'GST Tax Rate % (e.g. 18.0)', 'numeric'], ['UOM', 'Billing UOM (KG, AWB, TRIP, SHIPMENT, BOX)', 'text'],
    ['ENTITY_ID', 'Accounting Entity ID (default: 1)', 'numeric'],
    ...Array.from({ length: 14 }, (_, index) => [`Z${index + 1}`, `Zone Z${index + 1} availability (Y/N)`, 'text']),
  ],
  carriers: [
    ['COMPANY_CODE', 'Company code', 'text'], ['COMPANY_NAME', 'Company name', 'text'], ['LOGO_URL_GDRIVE', 'Logo URL (G-Drive)', 'url'],
    ['LOGO_URL_POSTIMG', 'Logo URL (PostIMG)', 'url'], ['GSTIN', 'GSTIN', 'text'], ['PAN', 'PAN number', 'text'], ['TRANSPORT_ID', 'Transport ID', 'text'],
    ['COMPANY_ADDRESS', 'Address', 'text'], ['COMPANY_PINCODE', 'Pincode', 'numeric'], ['COMPANY_CITY', 'City', 'text'], ['COMPANY_STATE', 'State', 'text'],
    ['EMAIL', 'Email', 'email-address'], ['MOBILE', 'Company mobile', 'phone-pad'], ['CONTACT_PERSON', 'Contact person', 'text'],
    ['CONTACT_MOBILE', 'Contact mobile', 'phone-pad'], ['BANK_NAME', 'Bank name', 'text'], ['BANK_AC', 'Bank account', 'numeric'],
    ['IFSC', 'IFSC code', 'text'], ['BENEFICIARY_NAME', 'Beneficiary / A/C name', 'text'], ['UPI', 'UPI ID', 'text'],
    ['IS_RCM', 'Reverse charge (RCM: Y/N)', 'text'], ['TDS_SECTION', 'TDS section (e.g. 194C)', 'text'], ['ENTITY_ID', 'Accounting Entity ID (default: 1)', 'numeric'],
  ],
};

const keyFor = (tile, record) => {
  if (!record) return '';
  const map = {
    users: record.USER || record.NAME,
    branches: record.BRANCH_CODE || record.CODE,
    staff: record.STAFF_CODE || record.STAFF_NAME,
    clients: record.CODE || record.B2B_NAME,
    b2b2c: record.UID || record.CODE || record.NAME,
    holidays: record.HOLIDAY_ID || record.HOLIDAY_NAME,
    modes: record.SHORT || record.MODE,
    carriers: record.COMPANY_CODE || record.CODE || record.COMPANY_NAME,
    attendance: record.STAFF_CODE || record.STAFF_NAME,
    shifts: record.STAFF_CODE || record.STAFF_NAME,
  };
  return map[tile] || record.USER || record.CODE || record.REFERENCE || record.PINCODE || record.NAME || record.id || '';
};

const asRecords = (value) => Array.isArray(value) ? value : Object.values(value || {});
const roleLevel = (role) => ROLE_LEVELS[role] || 0;
const can = (role, required) => roleLevel(role) >= (ROLE_LEVELS[required] || 0);
const displayValue = (value) => value == null || value === '' ? '—' : String(value);

function AdminScreen({
  token = '', apiBase = '', user = {}, onRefresh, onBackHome = null, isActive = true,
}) {
  const role = user?.ROLE || 'CLIENT';
  const otpGate = useOtpGate({ apiBase, token, user });
  const { width: windowWidth } = useWindowDimensions();
  const isMobile = windowWidth < 768;
  const assignableRoles = useMemo(() => {
    const viewerLevel = roleLevel(role);
    return ALL_ROLES.filter(r => (ROLE_LEVELS[r] || 0) <= viewerLevel);
  }, [role]);
  const [localData, setLocalData] = useState({});
  const [remote, setRemote] = useState({ users: [], registrations: [] });
  const [activeTile, setActiveTile] = useState(null);
  const [selected, setSelected] = useState(null);
  const [mobileDetailVisible, setMobileDetailVisible] = useState(false);
  const tilesScrollRef = useRef(null);
  const tilesScrollOffsetRef = useRef(0);
  const listScrollRef = useRef(null);
  const listScrollOffsetRef = useRef(0);

  useEffect(() => {
    listScrollOffsetRef.current = 0;
  }, [activeTile]);

  useEffect(() => {
    if (!activeTile && tilesScrollOffsetRef.current > 0) {
      const timer = setTimeout(() => {
        tilesScrollRef.current?.scrollTo({ y: tilesScrollOffsetRef.current, animated: false });
      }, 30);
      return () => clearTimeout(timer);
    }
    if (activeTile && (!isMobile || !mobileDetailVisible) && listScrollOffsetRef.current > 0) {
      const timer = setTimeout(() => {
        listScrollRef.current?.scrollToOffset({ offset: listScrollOffsetRef.current, animated: false });
      }, 30);
      return () => clearTimeout(timer);
    }
  }, [activeTile, isMobile, mobileDetailVisible]);
  const [tileSearchQuery, setTileSearchQuery] = useState('');
  const [query, setQuery] = useState('');
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [savingZone, setSavingZone] = useState(null);
  const [wpGroups, setWpGroups] = useState([]);
  const [wpGroupsLoading, setWpGroupsLoading] = useState(false);
  const [wpGroupsStatus, setWpGroupsStatus] = useState('');
  const [message, setMessage] = useState('');
  const showToast = useToast();
  useEffect(() => {
    if (!message) return;
    const isErr = /fail|error|invalid|denied|required|unable|rejected|not found/i.test(message);
    showToast({ title: isErr ? 'Admin Error' : 'Admin', msg: message, tone: isErr ? 'error' : 'success' });
  }, [message]);
  const [form, setForm] = useState({});
  const [showForm, setShowForm] = useState(false);
  const [editingRates, setEditingRates] = useState(false);
  const b2b2cAutoNameSuffix = useRef('');
  const [rateMode, setRateMode] = useState('VIEW'); // 'VIEW' or 'EDIT'
  const [savedRateRows, setSavedRateRows] = useState([]);
  const [rateRows, setRateRows] = useState([]);
  const [rateActiveMode, setRateActiveMode] = useState('ALL');
  const [sudoVisible, setSudoVisible] = useState(false);
  const [sudoStep, setSudoStep] = useState('credentials');
  const [sudoUsername, setSudoUsername] = useState(user?.USER || '');
  const [sudoPassword, setSudoPassword] = useState('');
  const [sudoOtp, setSudoOtp] = useState('');
  const [sudoBusy, setSudoBusy] = useState(false);
  const [sudoError, setSudoError] = useState('');
  const [sudoResolver, setSudoResolver] = useState(null);
  const [sudoRejecter, setSudoRejecter] = useState(null);
  const [serviceStatuses, setServiceStatuses] = useState({});
  const [serviceLog, setServiceLog] = useState(null);
  const [serviceLogLoading, setServiceLogLoading] = useState(false);
  const { showOverlay, hideOverlay } = useLoadingOverlay();

  useEffect(() => {
    if (loading || saving || serviceLogLoading || wpGroupsLoading) {
      showOverlay(saving ? 'Saving changes...' : 'Loading Admin...', 15000);
    } else {
      const raf = requestAnimationFrame(() => hideOverlay());
      return () => cancelAnimationFrame(raf);
    }
    return undefined;
  }, [loading, saving, serviceLogLoading, wpGroupsLoading, showOverlay, hideOverlay]);

  useEffect(() => {
    if (loading || saving || serviceLogLoading || wpGroupsLoading) return undefined;
    const raf = requestAnimationFrame(() => hideOverlay());
    return () => cancelAnimationFrame(raf);
  }, [activeTile, mobileDetailVisible, loading, saving, serviceLogLoading, wpGroupsLoading, hideOverlay]);
  const [pinResult, setPinResult] = useState(null);
  const [pinLoading, setPinLoading] = useState(false);
  const [locationLoading, setLocationLoading] = useState(false);
  const [addUserOtpVisible, setAddUserOtpVisible] = useState(false);
  const [addUserOtp, setAddUserOtp] = useState('');
  const [addUserOtpBusy, setAddUserOtpBusy] = useState(false);
  const [addUserOtpError, setAddUserOtpError] = useState('');
  const [pendingUserPayload, setPendingUserPayload] = useState(null);
  const [resolvedGeoAddress, setResolvedGeoAddress] = useState('');

  useEffect(() => {
    if (!isActive) return undefined;
    const handleBack = () => {
      // 1. Modals & Overlays
      if (addUserOtpVisible) {
        setAddUserOtpVisible(false);
        setPendingUserPayload(null);
        return true;
      }
      if (sudoVisible) {
        setSudoVisible(false);
        setSudoStep('credentials');
        return true;
      }
      if (serviceLog) {
        setServiceLog(null);
        return true;
      }
      // 2. Sub-editors & Forms
      if (showForm) {
        setShowForm(false);
        if (!selected) setMobileDetailVisible(false);
        setMessage('');
        return true;
      }
      if (editingRates) {
        if (rateMode === 'EDIT') {
          setRateRows(savedRateRows);
          setRateMode('VIEW');
        } else {
          setEditingRates(false);
          setRateMode('VIEW');
          if (!selected) setMobileDetailVisible(false);
        }
        setMessage('');
        return true;
      }
      // 3. Detail Views & Results
      if (mobileDetailVisible) {
        setMobileDetailVisible(false);
        setSelected(null);
        return true;
      }
      if (pinResult) {
        setPinResult(null);
        return true;
      }
      if (selected) {
        setSelected(null);
        return true;
      }
      // 4. In-tile search & Active master tile
      if (query) {
        setQuery('');
        return true;
      }
      if (activeTile) {
        setActiveTile(null);
        setSelected(null);
        setQuery('');
        setMobileDetailVisible(false);
        return true;
      }
      // 5. Tile grid search
      if (tileSearchQuery) {
        setTileSearchQuery('');
        return true;
      }
      // 6. Return home to dashboard
      if (onBackHome) {
        onBackHome();
        return true;
      }
      return false;
    };
    const sub = BackHandler.addEventListener('hardwareBackPress', handleBack);
    return () => sub.remove();
  }, [
    isActive, addUserOtpVisible, sudoVisible, serviceLog,
    showForm, editingRates, rateMode, savedRateRows, mobileDetailVisible, pinResult, selected, query,
    activeTile, tileSearchQuery, onBackHome
  ]);

  const apiCall = useCallback(async (path, body = {}, method = 'POST') => {
    const response = await fetch(`${apiBase}${path}`, {
      method,
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: method === 'GET' || method === 'HEAD' ? undefined : JSON.stringify(body),
    });
    const json = await response.json().catch(() => ({}));
    if (!response.ok || json.status === 'error') {
      throw new Error(json.message || json.detail || `Request failed (${response.status})`);
    }
    return json;
  }, [apiBase, token]);

  const reload = useCallback(async () => {
    setLoading(true);
    try {
      const [data, users, registrations] = await Promise.all([
        getAppData(),
        can(role, 'ADMIN') ? apiCall('/api/adminListUsers', {}, 'GET').catch(() => ({ data: [] })) : Promise.resolve({ data: [] }),
        can(role, 'ADMIN') ? apiCall('/api/fetchRegistrations', {}, 'GET').catch(() => ({ data: [] })) : Promise.resolve({ data: [] }),
      ]);
      setLocalData(data || {});
      setRemote({ users: users?.data || [], registrations: registrations?.data || [] });
    } catch (error) {
      setMessage(error.message);
    } finally {
      setLoading(false);
    }
  }, [apiCall, role]);

  useEffect(() => { reload(); }, [reload]);

  useEffect(() => {
    let active = true;
    const geoCoords = selected?.BRANCH_GEO_TEG || form?.BRANCH_GEO_TEG;
    if (geoCoords && String(geoCoords).includes(',')) {
      reverseGeocodeCoords(geoCoords).then(res => {
        if (active && res?.formattedAddress) {
          setResolvedGeoAddress(res.formattedAddress);
        }
      }).catch(() => {});
    } else {
      setResolvedGeoAddress('');
    }
    return () => { active = false; };
  }, [selected?.BRANCH_GEO_TEG, selected?.id, form?.BRANCH_GEO_TEG]);

  const tileRecords = useMemo(() => {
    if (!activeTile) return [];
    if (activeTile === 'users') return remote.users;
    if (activeTile === 'registrations') return remote.registrations;
    if (activeTile === 'services') return SERVICES.map(([id, icon, name, desc]) => ({ id, icon, name, desc, ...serviceStatuses[id] }));
    if (activeTile === 'pincodes') return pinResult ? [{ PINCODE: pinResult.pin, CITY: pinResult.CITY, STATE: pinResult.STATE_NAME || pinResult.STATE }] : [];
    if (activeTile === 'attendance' || activeTile === 'shifts') return asRecords(localData.STAFF);
    return asRecords(localData[tileById(activeTile)?.sheet]);
  }, [activeTile, localData, pinResult, remote, serviceStatuses]);

  const filteredRecords = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q || activeTile === 'pincodes') return tileRecords;
    return tileRecords.filter(record => Object.values(record || {}).some(value => String(value ?? '').toLowerCase().includes(q)));
  }, [activeTile, query, tileRecords]);

  const countFor = (tileId) => {
    if (tileId === 'users') return remote.users.length;
    if (tileId === 'registrations') return remote.registrations.length;
    if (tileId === 'services') return Object.keys(serviceStatuses).length ? `${Object.values(serviceStatuses).filter(s => s.status === 'online').length}/${SERVICES.length}` : '…';
    if (tileId === 'pincodes') return getPincodeCount().toLocaleString('en-IN');
    // Web admin.js: shifts count = attendance rows that have a SHIFT value
    // (Object.values(ATTENDANCE).filter(r => r.SHIFT).length).
    if (tileId === 'shifts') return asRecords(localData.ATTENDANCE).filter(r => r && r.SHIFT).length;
    const sheet = tileById(tileId)?.sheet;
    return asRecords(localData[sheet]).length;
  };

  const openTile = async (tile) => {
    if (!can(role, TILE_MIN_ROLE[tile])) return;
    const label = tileById(tile)?.label || 'Admin';
    showOverlay(`Loading ${label}...`, 15000);
    setActiveTile(tile);
    setSelected(null);
    setMobileDetailVisible(false);
    setQuery('');
    setShowForm(false);
    setEditingRates(false);
    setMessage('');
    setPinResult(null);
    if (tile === 'services') {
      try {
        const result = await apiCall('/api/services/status', {}, 'GET');
        setServiceStatuses(result.data || {});
      } catch (error) { setMessage(error.message); }
    } else if (tile === 'users') {
      if (!remote.users || remote.users.length === 0) reload();
    } else if (tile === 'registrations') {
      if (!remote.registrations || remote.registrations.length === 0) reload();
    } else {
      const sheet = tileById(tile)?.sheet;
      if (sheet && (!localData[sheet] || Object.keys(localData[sheet]).length === 0)) {
        getAppData().then(data => { if (data) setLocalData(data); }).catch(() => {});
      }
    }
  };

  const getSudoToken = () => new Promise((resolve, reject) => {
    setSudoUsername(user?.USER || ''); setSudoPassword(''); setSudoOtp(''); setSudoStep('credentials'); setSudoError(''); setSudoResolver(() => resolve); setSudoRejecter(() => reject); setSudoVisible(true);
  });

  const submitSudoCredentials = async () => {
    if (!sudoUsername.trim() || !sudoPassword) { setSudoError('Username and password are required.'); return; }
    setSudoBusy(true); setSudoError('');
    try {
      await apiCall('/api/initiateAdminAccess', { username: sudoUsername.trim(), password: sudoPassword });
      setSudoStep('otp');
    } catch (error) { setSudoError(error.message); }
    finally { setSudoBusy(false); }
  };

  const submitSudoOtp = async () => {
    if (sudoOtp.trim().length !== 6) { setSudoError('Enter the 6-digit OTP.'); return; }
    setSudoBusy(true); setSudoError('');
    try {
      const result = await apiCall('/api/verifyAdminAccess', { username: sudoUsername.trim(), otp: sudoOtp.trim() });
      setSudoVisible(false); setSudoResolver(null); setSudoRejecter(null); sudoResolver?.(result.sudo_token); setSudoStep('credentials');
    } catch (error) { setSudoError(error.message); }
    finally { setSudoBusy(false); }
  };

  const closeSudo = () => { setSudoVisible(false); sudoRejecter?.(new Error('cancelled')); setSudoResolver(null); setSudoRejecter(null); setSudoStep('credentials'); };

  const getStaffWriteToken = async (code, action) => {
    const label = action === 'delete_staff' ? 'Delete Staff' : (action === 'update_staff' ? 'Update Staff' : 'New Staff');
    return otpGate.open('staff_write', `${action}:${code}`, `${label} (${code || 'New'})`, {
      customSend: async (forceOtp = false) => {
        return apiCall('/api/sendStaffOtp', { STAFF_CODE: code, action, force_otp: forceOtp }, 'POST');
      },
      customVerify: async (otpCode) => {
        return apiCall('/api/verifyStaffOtp', { STAFF_CODE: code, action, otp: otpCode }, 'POST');
      },
    });
  };

  const getB2bWriteToken = async (code, action) => {
    const actionLabels = {
      new_client: 'Create Client',
      update_client: 'Update Client',
      save_rates: 'Save Rate List',
      delete_client: 'Delete Client',
    };
    const label = actionLabels[action] || 'Client Action';
    return otpGate.open('b2b_write', `${action}:${code}`, `${label} (${code || 'New'})`, {
      customSend: async (forceOtp = false) => {
        return apiCall('/api/sendB2bOtp', { CODE: code, action, force_otp: forceOtp }, 'POST');
      },
      customVerify: async (otpCode) => {
        return apiCall('/api/verifyB2bOtp', { CODE: code, action, otp: otpCode }, 'POST');
      },
    });
  };

  const mutate = async (tile, record, isUpdate, writeToken = null) => {
    const key = keyFor(tile, record);
    const endpoints = {
      branches: ['/api/writeBranch', '/api/deleteBranch', 'POST'], staff: ['/api/writeStaff', '/api/deleteStaff', 'POST'],
      clients: ['/api/writeB2B', '/api/deleteB2B', 'POST'], b2b2c: ['/api/writeB2B2C', '/api/deleteB2B2C', 'POST'],
      holidays: ['/api/writeHoliday', '/api/deleteHoliday', 'POST'], modes: ['/api/writeMode', '/api/deleteMode', 'POST'],
      carriers: ['/api/writeCarrier', '/api/deleteCarrier', 'POST'],
    }[tile];
    if (!endpoints) throw new Error('This tile has no write action.');
    let payload;
    if (tile === 'b2b2c') {
      payload = isUpdate
        ? { UID: key, MOBILE: record.MOBILE, EMAIL: record.EMAIL, ADDRESS: record.ADDRESS, CARRIER: record.CARRIER, write_token: writeToken || '' }
        : { ...record, EXPRESS_TAT: Number(record.EXPRESS_TAT) || 0, AIRLINE_TAT: Number(record.AIRLINE_TAT) || 0, SURFACE_TAT: Number(record.SURFACE_TAT) || 0, PREMIUM_TAT: Number(record.PREMIUM_TAT) || 0 };
    } else if (tile === 'clients') {
      const { CODE, BRANCH, STATUS, RATE_LIST, ...extra } = record;
      payload = { CODE: CODE || key, BRANCH: BRANCH || '', STATUS: STATUS || 'ACTIVE', RATE_LIST: RATE_LIST || 'SIMPLIFIED', record_id: isUpdate ? key : null, extra, write_token: writeToken || '' };
    } else if (tile === 'holidays') {
      payload = { ...record, ...(isUpdate ? { record_id: record.id || key } : {}) };
    } else {
      payload = { data: record, record_id: record.id || (isUpdate ? key : null), ...(writeToken ? { write_token: writeToken } : {}) };
    }
    const result = isUpdate ? await apiCall(endpoints[0], payload, tile === 'b2b2c' ? 'PATCH' : 'POST') : await apiCall(endpoints[0], payload, 'POST');
    return result.record || result.data || record;
  };

  const OTP_GATE_TYPES = { branches: 'branch_write', modes: 'mode_write', carriers: 'carrier_write', b2b2c: 'b2b2c_write' };
  const getGenericWriteToken = async (tile, identifier, label) => {
    const otpType = OTP_GATE_TYPES[tile];
    if (!otpType) return null;
    return otpGate.open(otpType, identifier, label);
  };

  const normalizeB2bForm = (source) => {
    const b2bRecord = { ...source };
    ['CODE', 'BRANCH', 'GSTIN', 'PAN', 'CODE_STATE'].forEach(f => {
      if (b2bRecord[f]) b2bRecord[f] = String(b2bRecord[f]).trim().toUpperCase();
    });
    ['B2B_NAME', 'B2B_ADDRESS', 'B2B_LANDMARK', 'B2B_CITY', 'B2B_STATE'].forEach(f => {
      if (b2bRecord[f]) b2bRecord[f] = InputValidator.titleCase(String(b2bRecord[f]).trim());
    });
    const cc = (b2bRecord.MOBILE_CC || '91').trim();
    const num = (b2bRecord.MOBILE_NUM || b2bRecord.MOBILE_NUMBER || '').trim();
    b2bRecord.MOBILE_NUMBER = num ? `${cc}${num.replace(/^91/, '')}` : '';
    delete b2bRecord.MOBILE_CC;
    delete b2bRecord.MOBILE_NUM;
    PERCENT_FIELDS.forEach(f => {
      if (b2bRecord[f] !== undefined && b2bRecord[f] !== null && b2bRecord[f] !== '') {
        b2bRecord[f] = parseFloat(b2bRecord[f]) / 100;
      } else {
        b2bRecord[f] = 0.0;
      }
    });
    ['CREDIT_LIMIT', 'CLEARING_CHG', 'AWB_CHARGES', 'PACKING_CHARGES', 'WEIGHT_CHANGE', 'EWAY_IF', 'UNPAID_BILL_LIMIT'].forEach(field => {
      if (b2bRecord[field] !== undefined && b2bRecord[field] !== '') b2bRecord[field] = Number(b2bRecord[field]) || 0;
    });
    ['MAX_USERS_ALLOWED', 'MAX_LOGINS_PER_USER'].forEach(field => {
      if (b2bRecord[field] !== undefined && b2bRecord[field] !== '') b2bRecord[field] = parseInt(b2bRecord[field], 10) || 1;
    });
    b2bRecord.WP_ALERTS = typeof b2bRecord.WP_ALERTS === 'string'
      ? b2bRecord.WP_ALERTS.split(',').map(s => s.trim()).filter(Boolean)
      : (Array.isArray(b2bRecord.WP_ALERTS) ? b2bRecord.WP_ALERTS : []);
    b2bRecord.WP_GROUP = Array.isArray(b2bRecord.WP_GROUP) ? b2bRecord.WP_GROUP : [];
    return b2bRecord;
  };

  const loadWpGroups = async () => {
    setWpGroupsLoading(true);
    setWpGroupsStatus('Loading...');
    try {
      const res = await apiCall('/api/wpGroups', {}, 'GET');
      const list = Array.isArray(res?.groups) ? res.groups : [];
      setWpGroups(list);
      setWpGroupsStatus(list.length ? `${list.length} groups loaded` : 'No groups found');
    } catch (e) {
      setWpGroupsStatus(e.message || 'Failed to load groups');
    } finally {
      setWpGroupsLoading(false);
    }
  };

  const toggleWpGroup = (gid) => {
    setForm(c => {
      const cur = Array.isArray(c.WP_GROUP) ? c.WP_GROUP : [];
      const next = cur.includes(gid) ? cur.filter(x => x !== gid) : [...cur, gid];
      return { ...c, WP_GROUP: next };
    });
  };

  const saveB2bSection = async (zoneNumber, zoneLabel) => {
    if (!selected || activeTile !== 'clients') return;
    const fieldList = B2B_ZONE_FIELDS[zoneNumber] || [];
    if (!fieldList.length) return;
    setSavingZone(zoneNumber); setMessage('');
    try {
      const normalized = normalizeB2bForm(form);
      const sectionRecord = {
        CODE: selected.CODE,
        BRANCH: selected.BRANCH || '',
        STATUS: selected.STATUS || 'ACTIVE',
        RATE_LIST: selected.RATE_LIST || 'STANDARD',
      };
      fieldList.forEach(f => {
        if (f !== 'CODE') sectionRecord[f] = normalized[f];
      });
      if (zoneNumber === 1 && (!String(sectionRecord.BRANCH || '').trim() || !String(sectionRecord.B2B_NAME || '').trim())) {
        setMessage('Branch and B2B Name are required.');
        setSavingZone(null);
        return;
      }
      const validationErrors = FieldValidation.b2b({ ...selected, ...sectionRecord });
      const sectionErrKey = Object.keys(validationErrors).find(k => fieldList.includes(k));
      if (sectionErrKey) {
        setMessage(validationErrors[sectionErrKey]);
        setSavingZone(null);
        return;
      }
      const writeToken = await getB2bWriteToken(selected.CODE, 'update_client');
      const saved = await mutate('clients', sectionRecord, true, writeToken);
      setMessage(`${zoneLabel} updated successfully.`);
      await onRefresh?.();
      await reload();
      setSelected(saved);
    } catch (error) {
      setMessage(error.message);
    } finally {
      setSavingZone(null);
    }
  };

  const saveRecord = async () => {
    if (!activeTile || activeTile === 'registrations') return;
    if (activeTile === 'attendance' || activeTile === 'shifts') {
      if (!selected) { setMessage('Select a staff member first.'); return; }
      setSaving(true); setMessage('');
      try {
        const today = new Date().toISOString().slice(0, 10);
        const toMs = value => value && /^\d{2}:\d{2}$/.test(value) ? new Date(`${today}T${value}:00`).getTime() : 0;
        const attendanceId = `${selected.STAFF_CODE}-${today}`;
        const data = { ...form, IN_TIME: toMs(form.IN_TIME), OUT_TIME: toMs(form.OUT_TIME), ATTEN_DATE: new Date(`${today}T00:00:00Z`).getTime(), STAFF_CODE: selected.STAFF_CODE, STAFF_NAME: selected.STAFF_NAME, BRANCH: selected.BRANCH, ATTENDANCE_ID: attendanceId };
        await apiCall('/api/writeAttendance', { data, record_id: form.id || null }, 'POST');
        setMessage(`${activeTile === 'shifts' ? 'Shift/leave' : 'Attendance'} saved.`); await onRefresh?.(); await reload(); setShowForm(false);
      } catch (error) { setMessage(error.message); } finally { setSaving(false); }
      return;
    }
    if (activeTile === 'users') {
      setSaving(true); setMessage('');
      try {
        let mobile = String(form.MOBILE || '').trim();
        if (mobile && !mobile.startsWith('91') && mobile.length === 10) {
          mobile = `91${mobile}`;
        }
        const userObj = {
          ...form,
          MOBILE: mobile,
          ROLE: form.ROLE || 'CLIENT',
          STATUS: form.STATUS || 'ACTIVE',
        };
        const validationErrors = FieldValidation.users(userObj);
        const errKeys = Object.keys(validationErrors);
        if (errKeys.length > 0) {
          setMessage(validationErrors[errKeys[0]]);
          setSaving(false);
          return;
        }

        if (!selected) {
          const payload = {
            USER: String(form.USER || '').trim(),
            NAME: String(form.NAME || '').trim(),
            EMAIL: String(form.EMAIL || '').trim(),
            MOBILE: mobile,
            BRANCH: String(form.BRANCH || '').trim().toUpperCase(),
            ROLE: form.ROLE || 'CLIENT',
            CODE: String(form.CODE || '').trim().toUpperCase(),
            STATUS: form.STATUS || 'ACTIVE',
            COL_FILTER: String(form.COL_FILTER || '').trim(),
            FILTER_VALUE: String(form.FILTER_VALUE || '').trim(),
            PASS: '',
          };
          if (!payload.USER || !payload.NAME) throw new Error('Username and name are required.');
          await apiCall('/api/initiateAddUser', payload, 'POST');
          setPendingUserPayload(payload); setAddUserOtp(''); setAddUserOtpError(''); setAddUserOtpVisible(true);
          setMessage('OTP sent. Verify it to create the user.');
        } else {
          const sudoToken = await getSudoToken();
          const fields = {
            NAME: String(form.NAME || '').trim(),
            EMAIL: String(form.EMAIL || '').trim(),
            MOBILE: mobile,
            BRANCH: String(form.BRANCH || '').trim().toUpperCase(),
            ROLE: form.ROLE || 'CLIENT',
            CODE: String(form.CODE || '').trim().toUpperCase(),
            STATUS: form.STATUS || 'ACTIVE',
            COL_FILTER: String(form.COL_FILTER || '').trim(),
            FILTER_VALUE: String(form.FILTER_VALUE || '').trim(),
          };
          await apiCall('/api/adminUpdateUser', { username: selected.USER, sudo_token: sudoToken, fields }, 'PATCH');
          setMessage('User updated successfully.'); await reload(); setShowForm(false);
        }
      } catch (error) { setMessage(error.message); } finally { setSaving(false); }
      return;
    }
    const fields = FORM_FIELDS[activeTile] || [];
    const missing = fields.find(([name]) => ['BRANCH_CODE', 'STAFF_CODE', 'STAFF_NAME', 'CODE', 'B2B_NAME', 'NAME', 'HOLIDAY_NAME', 'HOLIDAY_DATE', 'MODE', 'COMPANY_CODE', 'COMPANY_NAME'].includes(name) && !String(form[name] || '').trim());
    if (missing) { setMessage(`${missing[1]} is required.`); return; }
    setSaving(true); setMessage('');
    try {
      let record = { ...form };
      if (activeTile === 'holidays' && /^\d{4}-\d{2}-\d{2}$/.test(record.HOLIDAY_DATE || '')) record.HOLIDAY_DATE = new Date(`${record.HOLIDAY_DATE}T00:00:00Z`).getTime();
      if (activeTile === 'clients') {
        const b2bRecord = normalizeB2bForm(form);

        // Validate with FieldValidation.b2b
        const validationErrors = FieldValidation.b2b(b2bRecord);
        const errKeys = Object.keys(validationErrors);
        if (errKeys.length > 0) {
          setMessage(validationErrors[errKeys[0]]);
          setSaving(false);
          return;
        }

        record = b2bRecord;
      } else if (activeTile === 'branches') {
        let branchRecord = { ...form };
        ['BRANCH_CODE', 'BRANCH_GSTIN', 'BRANCH_PAN', 'BRANCH_IFSC', 'CODE_STATE'].forEach(f => {
          if (branchRecord[f]) branchRecord[f] = String(branchRecord[f]).trim().toUpperCase();
        });
        ['BRANCH_NAME', 'BRANCH_MANAGER', 'BRANCH_CITY', 'BRANCH_STATE'].forEach(f => {
          if (branchRecord[f]) branchRecord[f] = InputValidator.titleCase(String(branchRecord[f]).trim());
        });
        if (branchRecord.BRANCH_EMAIL) branchRecord.BRANCH_EMAIL = branchRecord.BRANCH_EMAIL.trim().toLowerCase();
        if (branchRecord.BRANCH_UPI) branchRecord.BRANCH_UPI = branchRecord.BRANCH_UPI.trim().toLowerCase();
        if (branchRecord.CREDIT_LIMIT !== undefined && branchRecord.CREDIT_LIMIT !== '') {
          branchRecord.CREDIT_LIMIT = Number(branchRecord.CREDIT_LIMIT) || 0;
        }

        const validationErrors = FieldValidation.branches(branchRecord);
        const errKeys = Object.keys(validationErrors);
        if (errKeys.length > 0) {
          setMessage(validationErrors[errKeys[0]]);
          setSaving(false);
          return;
        }
        record = branchRecord;
      } else if (activeTile === 'staff') {
        const validationErrors = FieldValidation.staff(record);
        const errKeys = Object.keys(validationErrors);
        if (errKeys.length > 0) {
          setMessage(validationErrors[errKeys[0]]);
          setSaving(false);
          return;
        }
      } else if (activeTile === 'carriers') {
        const validationErrors = FieldValidation.carriers(record);
        const errKeys = Object.keys(validationErrors);
        if (errKeys.length > 0) {
          setMessage(validationErrors[errKeys[0]]);
          setSaving(false);
          return;
        }
      } else if (activeTile === 'modes') {
        const validationErrors = FieldValidation.modes(record);
        const errKeys = Object.keys(validationErrors);
        if (errKeys.length > 0) {
          setMessage(validationErrors[errKeys[0]]);
          setSaving(false);
          return;
        }
      } else if (activeTile === 'holidays') {
        const validationErrors = FieldValidation.holidays(record);
        const errKeys = Object.keys(validationErrors);
        if (errKeys.length > 0) {
          setMessage(validationErrors[errKeys[0]]);
          setSaving(false);
          return;
        }
      } else if (activeTile === 'b2b2c') {
        const validationErrors = FieldValidation.b2b2c(record);
        const errKeys = Object.keys(validationErrors);
        if (errKeys.length > 0) {
          setMessage(validationErrors[errKeys[0]]);
          setSaving(false);
          return;
        }
      }
      let writeToken = null;
      if (activeTile === 'staff') writeToken = await getStaffWriteToken(record.STAFF_CODE || selected?.STAFF_CODE, selected ? 'update_staff' : 'new_staff');
      if (activeTile === 'clients') writeToken = await getB2bWriteToken(record.CODE || selected?.CODE, selected ? 'update_client' : 'new_client');
      if (OTP_GATE_TYPES[activeTile]) {
        const key = keyFor(activeTile, record);
        const scopeId = selected ? (record.id || key) : 'new';
        const otpRequired = !(activeTile === 'branches' && !selected);
        if (otpRequired) {
          writeToken = await getGenericWriteToken(
            activeTile, scopeId,
            selected ? `Update ${tileById(activeTile)?.label || key} ${scopeId}` : `Create ${tileById(activeTile)?.label || 'record'}`
          );
          if (!writeToken) throw new Error('cancelled');
        }
      }
      const saved = await mutate(activeTile, record, Boolean(selected), writeToken);
      setMessage(`${tileById(activeTile)?.label || 'Record'} saved successfully.`);
      await onRefresh?.(); await reload(); setSelected(saved); setShowForm(false);
    } catch (error) { setMessage(error.message); }
    finally { setSaving(false); }
  };

  const confirmAddUser = async () => {
    if (!pendingUserPayload || addUserOtp.trim().length !== 6) { setAddUserOtpError('Enter the 6-digit OTP.'); return; }
    setAddUserOtpBusy(true); setAddUserOtpError('');
    try {
      await apiCall(`/api/confirmAddUser?username=${encodeURIComponent(pendingUserPayload.USER)}`, { otp: addUserOtp.trim() }, 'POST');
      setAddUserOtpVisible(false); setPendingUserPayload(null); setShowForm(false); setMessage('User added successfully.'); await reload();
    } catch (error) {
      setAddUserOtpError(error.message);
    } finally {
      setAddUserOtpBusy(false);
    }
  };

  const deleteRecord = async (record) => {
    if (!record) return;
    Alert.alert('Confirm delete', `Delete ${displayValue(keyFor(activeTile, record))}?`, [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Delete', style: 'destructive', onPress: async () => {
        setSaving(true); setMessage('');
        try {
          const key = keyFor(activeTile, record);
          let payload; let endpoint; let method = 'POST';
          if (activeTile === 'users') { const sudoToken = await getSudoToken(); endpoint = '/api/adminDeleteUser'; payload = { username: key, sudo_token: sudoToken }; method = 'DELETE'; }
          else if (activeTile === 'b2b2c') { const writeToken = await getGenericWriteToken(activeTile, key, `Delete contact ${key}`); if (!writeToken) throw new Error('cancelled'); endpoint = '/api/deleteB2B2C'; payload = { UID: key, write_token: writeToken }; method = 'DELETE'; }
          else if (activeTile === 'clients') { const writeToken = await getB2bWriteToken(key, 'delete_client'); endpoint = '/api/deleteB2B'; payload = { CODE: key, write_token: writeToken }; }
          else if (activeTile === 'holidays') { endpoint = '/api/deleteHoliday'; payload = { record_id: record.id || key }; method = 'DELETE'; }
          else if (activeTile === 'staff') { const writeToken = await getStaffWriteToken(key, 'delete_staff'); endpoint = '/api/deleteStaff'; payload = { record_id: record.id, STAFF_CODE: key, write_token: writeToken }; }
          else {
            const spec = { branches: '/api/deleteBranch', modes: '/api/deleteMode', carriers: '/api/deleteCarrier' }[activeTile];
            let scopeId;
            if (activeTile === 'modes') scopeId = record.MODE || key;
            else if (activeTile === 'carriers') scopeId = record.COMPANY_CODE || key;
            else scopeId = record.id || key;
            const writeToken = OTP_GATE_TYPES[activeTile] ? await getGenericWriteToken(activeTile, scopeId, `Delete ${scopeId}`) : null;
            if (OTP_GATE_TYPES[activeTile] && !writeToken) throw new Error('cancelled');
            endpoint = spec;
            payload = activeTile === 'modes' ? { MODE: record.MODE || key, ...(writeToken ? { write_token: writeToken } : {}) }
                    : activeTile === 'carriers' ? { COMPANY_CODE: record.COMPANY_CODE || key, ...(writeToken ? { write_token: writeToken } : {}) }
                    : { record_id: record.id || key, ...(writeToken ? { write_token: writeToken } : {}) };
          }
          await apiCall(endpoint, payload, method); setMessage('Deleted successfully.'); await onRefresh?.(); await reload(); setSelected(null); setMobileDetailVisible(false);
        } catch (error) { setMessage(error.message); Alert.alert('Cannot Delete', error.message); } finally { setSaving(false); }
      } },
    ]);
  };

  const startRates = (client) => {
    setSelected(client);
    setMobileDetailVisible(true);
    setEditingRates(true);
    setRateMode('VIEW');
    setShowForm(false);
    setMessage('');
    setRateActiveMode('ALL');

    const existing = asRecords(localData.RATES).filter(rate => rate.CODE === client.CODE);
    setRateRows(existing);
    setSavedRateRows(existing);
  };

  const enterEditMode = (initIfEmpty = false) => {
    setSavedRateRows([...rateRows]);
    if (rateRows.length === 0 || initIfEmpty) {
      const allModes = asRecords(localData.MODES);
      const modeList = allModes.length ? allModes : [
        { MODE: 'PREMIUM', SHORT: 'P' },
        { MODE: 'EXPRESS', SHORT: 'E' },
        { MODE: 'AIRLINE', SHORT: 'A' },
        { MODE: 'SURFACE', SHORT: 'S' },
      ];
      const initial = [];
      modeList.forEach(m => {
        const mLower = String(m.MODE || '').toLowerCase();
        const weights = (mLower === 'express' || mLower === 'premium') ? STATIC_WEIGHTS : ['3', '10', '25', '50'];
        const shortCode = mLower === 'express' ? 'E' : mLower === 'premium' ? 'P' : (m.SHORT || m.MODE?.charAt(0) || 'M');
        weights.forEach(w => {
          initial.push({
            UID: `${selected.CODE}${shortCode}${w}`,
            CODE: selected.CODE,
            MODE: m.MODE,
            WEIGHT: w,
            BRANCH: selected.BRANCH || '',
            TYPE: 'CLIENT',
            ...Object.fromEntries(Array.from({ length: 14 }, (_, i) => [`Z${i + 1}`, ''])),
          });
        });
      });
      if (rateRows.length === 0) {
        setRateRows(initial);
      }
    }
    setRateMode('EDIT');
    setMessage('');
  };

  const cancelEditMode = () => {
    setRateRows(savedRateRows);
    setRateMode('VIEW');
    setMessage('');
  };

  const exitRateCard = () => {
    setEditingRates(false);
    setRateMode('VIEW');
    if (!selected) setMobileDetailVisible(false);
    setMessage('');
  };

  const setDefaultRates = () => {
    if (!selected?.CODE) return;
    const branch = selected.BRANCH || 'RRK';
    const allRates = asRecords(localData.RATES);
    let defaults = allRates.filter(r => r.CODE === 'DFLT' && r.BRANCH === branch && r.TYPE === 'CLIENT');
    if (!defaults.length) {
      defaults = allRates.filter(r => r.CODE === 'DFLT');
    }
    if (!defaults.length) {
      setMessage(`No default rate templates found for branch ${branch}.`);
      return;
    }
    const newRows = defaults.map(def => {
      const mode = def.MODE || 'EXPRESS';
      const weight = def.WEIGHT != null ? String(def.WEIGHT) : '0.5';
      const uid = `${selected.CODE}${def.UID ? def.UID.replace('DFLT', '') : `${mode.charAt(0)}${weight}`}`;
      const row = {
        UID: uid,
        CODE: selected.CODE,
        MODE: mode,
        WEIGHT: weight,
        BRANCH: branch,
        TYPE: 'CLIENT',
      };
      for (let i = 1; i <= 14; i++) {
        row[`Z${i}`] = def[`Z${i}`] != null && def[`Z${i}`] !== '' ? String(def[`Z${i}`]) : '';
      }
      return row;
    });
    setRateRows(newRows);
    setRateMode('EDIT');
    setMessage(`Loaded ${newRows.length} default rates for ${branch}. Click "Save Rate Card" to persist.`);
  };

  const handleRateFieldChange = (uid, field, value) => {
    setRateRows(prev => prev.map(r => {
      if (r.UID !== uid) return r;
      if (field === 'SIMPLIFIED_ZONE') {
        const updated = { ...r };
        value.zones.forEach(z => {
          updated[`Z${z}`] = value.rate;
        });
        return updated;
      }
      return { ...r, [field]: value };
    }));
  };

  const addWeightBracket = (modeName, shortCode, weight) => {
    const uid = `${selected.CODE}${shortCode || modeName.charAt(0)}${weight}`;
    if (rateRows.some(r => r.UID === uid)) {
      setMessage(`Weight ${weight}kg for ${modeName} already exists.`);
      return;
    }
    const newRow = {
      UID: uid,
      CODE: selected.CODE,
      MODE: modeName,
      WEIGHT: weight,
      BRANCH: selected.BRANCH || '',
      TYPE: 'CLIENT',
      ...Object.fromEntries(Array.from({ length: 14 }, (_, i) => [`Z${i + 1}`, ''])),
    };
    setRateRows(prev => [...prev, newRow]);
    setMessage(`Added ${weight}kg tier for ${modeName}.`);
  };

  const removeWeightBracket = (uid) => {
    setRateRows(prev => prev.filter(r => r.UID !== uid));
  };

  const saveRates = async () => {
    if (!selected?.CODE || !rateRows.length) {
      setMessage('Client and at least one rate row are required.');
      return;
    }
    setSaving(true);
    setMessage('');
    try {
      const cleanRates = rateRows.map(r => {
        const row = {
          UID: r.UID || `${selected.CODE}${r.MODE?.charAt(0) || 'M'}${r.WEIGHT}`,
          CODE: selected.CODE,
          MODE: r.MODE,
          WEIGHT: parseFloat(r.WEIGHT) || r.WEIGHT,
          BRANCH: r.BRANCH || selected.BRANCH || '',
          TYPE: 'CLIENT',
        };
        for (let i = 1; i <= 14; i++) {
          const val = r[`Z${i}`];
          row[`Z${i}`] = val != null && val !== '' ? (parseFloat(val) || 0) : null;
        }
        return row;
      });

      const writeToken = await getB2bWriteToken(selected.CODE, 'save_rates');
      await apiCall('/api/writeRateList', {
        CODE: selected.CODE,
        rates: cleanRates,
        write_token: writeToken,
      }, 'POST');

      setMessage('Rate card saved successfully.');
      setSavedRateRows(cleanRates);
      setRateMode('VIEW');
      await onRefresh?.();
      await reload();
    } catch (error) {
      setMessage(error.message);
    } finally {
      setSaving(false);
    }
  };

  const startForm = (record = {}) => {
    const next = { ...record };
    if (activeTile === 'users') {
      if (!next.ROLE) next.ROLE = 'CLIENT';
      if (!next.STATUS) next.STATUS = 'ACTIVE';
    }
    if (activeTile === 'branches') {
      if (!next.BRANCH_STATUS) next.BRANCH_STATUS = next.STATUS || 'Active';
      if (!next.STATUS) next.STATUS = next.BRANCH_STATUS || 'Active';
      if (!next.BRANCH_OPEN_TIME) next.BRANCH_OPEN_TIME = '09:00';
      if (!next.BRANCH_CLOSE_TIME) next.BRANCH_CLOSE_TIME = '20:00';
    }
    if (activeTile === 'carriers') {
      if (!next.IS_RCM) next.IS_RCM = 'N';
      if (!next.ENTITY_ID) next.ENTITY_ID = 1;
    }
    if (activeTile === 'holidays' && next.HOLIDAY_DATE) next.HOLIDAY_DATE = new Date(Number(next.HOLIDAY_DATE)).toISOString().slice(0, 10);
    if (activeTile === 'clients') {
      if (record && record.CODE) {
        PERCENT_FIELDS.forEach(f => {
          if (next[f] !== undefined && next[f] !== null && next[f] !== '') {
            next[f] = String((parseFloat(next[f]) * 100).toFixed(4).replace(/\.?0+$/, ''));
          }
        });
        if (next.MOBILE_NUMBER) {
          const mob = String(next.MOBILE_NUMBER);
          if (mob.startsWith('91') && mob.length === 12) {
            next.MOBILE_CC = '91';
            next.MOBILE_NUM = mob.slice(2);
          } else {
            next.MOBILE_CC = '91';
            next.MOBILE_NUM = mob;
          }
        }
        if (Array.isArray(next.WP_ALERTS)) {
          next.WP_ALERTS = next.WP_ALERTS.join(', ');
        } else {
          next.WP_ALERTS = next.WP_ALERTS || '';
        }
      } else {
        next.FUEL_CHARGES = '10';
        next.DEV_CHARGES = '5';
        next.PCT_TOPAY_IF = '3';
        next.PCT_COD_IF = '0.5';
        next.PCT_FOV_IF = '0.2';
        next.AWB_CHARGES = '0';
        next.PACKING_CHARGES = '0';
        next.CLEARING_CHG = '0';
        next.EWAY_IF = '0';
        next.WEIGHT_CHANGE = '0';
        next.CREDIT_LIMIT = '0';
        next.MAX_USERS_ALLOWED = '1';
        next.MAX_LOGINS_PER_USER = '1';
        next.UNPAID_BILL_LIMIT = '0';
        next.GST_INC = 'E';
        next.RESP_MIN_WT = 'Y';
        next['20_DAYS_LIMIT'] = 'Y';
        next.BILL_CYCLE = 'M';
        next.B2B_TYPE = 'CLIENT';
        next.STATUS = 'ACTIVE';
        next.RATE_LIST = 'STANDARD';
        next.SUBSCRIPTION_TYPE = 'BASIC';
        next.MOBILE_CC = '91';
        next.MOBILE_NUM = '';
        next.WP_ALERTS = '';
      }
    }
    setForm(next); setShowForm(true); setMobileDetailVisible(true); setMessage('');
  };

  const searchPincode = async () => {
    const pin = query.trim();
    if (!/^\d{6}$/.test(pin)) { setMessage('Enter a 6-digit pincode.'); return; }
    setPinLoading(true); setMessage('');
    try {
      const result = await searchPin(pin);
      setPinResult(result.found ? { pin, ...result } : null);
      if (result.found) setMobileDetailVisible(true);
      else setMessage('Pincode not found.');
    } catch (error) { setMessage(error.message); }
    finally { setPinLoading(false); }
  };

  const captureLocation = async (field = 'BRANCH_GEO_TEG') => {
    setLocationLoading(true);
    try {
      let latitude, longitude;
      if (Platform.OS === 'web') {
        if (typeof navigator !== 'undefined' && navigator.geolocation) {
          const pos = await new Promise((resolve, reject) => {
            navigator.geolocation.getCurrentPosition(resolve, reject, { enableHighAccuracy: true, timeout: 10000 });
          });
          latitude = pos.coords.latitude;
          longitude = pos.coords.longitude;
        } else {
          throw new Error('GPS not supported on this browser.');
        }
      } else {
        const permission = await Location.requestForegroundPermissionsAsync();
        if (permission.status !== 'granted') throw new Error('Location permission was denied.');
        const position = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.High });
        latitude = position.coords.latitude;
        longitude = position.coords.longitude;
      }

      const coordsStr = `${latitude.toFixed(6)},${longitude.toFixed(6)}`;
      const geoResult = await reverseGeocodeCoords({ latitude, longitude });

      setForm(current => {
        const updated = { ...current, [field]: coordsStr };
        if (geoResult) {
          if (geoResult.formattedAddress) {
            updated.RESOLVED_ADDRESS = geoResult.formattedAddress;
            setResolvedGeoAddress(geoResult.formattedAddress);
          }
          if (activeTile === 'branches') {
            if (!updated.BRANCH_ADDRESS && geoResult.street) updated.BRANCH_ADDRESS = geoResult.street;
            if (!updated.BRANCH_LANDMARK && geoResult.landmark) updated.BRANCH_LANDMARK = geoResult.landmark;
            if (geoResult.pincode && /^\d{6}$/.test(geoResult.pincode)) {
              updated.BRANCH_PINCODE = geoResult.pincode;
              if (geoResult.city) updated.BRANCH_CITY = geoResult.city;
              if (geoResult.state) updated.BRANCH_STATE = geoResult.state;
              if (geoResult.stateCode) updated.CODE_STATE = geoResult.stateCode;
              if (geoResult.gstCode) updated.GST_CODE = geoResult.gstCode;
            } else {
              if (!updated.BRANCH_CITY && geoResult.city) updated.BRANCH_CITY = geoResult.city;
              if (!updated.BRANCH_STATE && geoResult.state) updated.BRANCH_STATE = geoResult.state;
            }
          }
        }
        return updated;
      });

      setMessage(geoResult?.formattedAddress ? `GPS & Address captured: ${geoResult.formattedAddress}` : 'GPS location captured.');
    } catch (error) {
      setMessage(error.message || 'Could not read the device location.');
    } finally {
      setLocationLoading(false);
    }
  };

  const handleFormChange = async (name, value) => {
    let normalized = value;
    if (['CODE', 'BRANCH', 'GSTIN', 'PAN', 'CODE_STATE'].includes(name)) {
      normalized = value.toUpperCase();
    } else if (['EMAIL'].includes(name)) {
      normalized = value;
    }
    if (activeTile === 'b2b2c' && name === 'NAME') {
      if (b2b2cAutoNameSuffix.current && !String(normalized || '').endsWith(b2b2cAutoNameSuffix.current)) {
        b2b2cAutoNameSuffix.current = '';
      }
    }
    const isB2b2cAdd = activeTile === 'b2b2c' && !selected;
    const stripB2b2cSuffix = (val) => {
      const sfx = b2b2cAutoNameSuffix.current;
      if (!sfx) return String(val || '');
      b2b2cAutoNameSuffix.current = '';
      const str = String(val || '');
      return str.endsWith(sfx) ? str.slice(0, -sfx.length) : str;
    };
    if (isB2b2cAdd && name === 'PINCODE' && value.length < 6 && b2b2cAutoNameSuffix.current) {
      setForm(current => ({ ...current, [name]: normalized, NAME: stripB2b2cSuffix(current.NAME) }));
    } else {
      setForm(current => ({ ...current, [name]: normalized }));
    }
    const pinFields = {
      branches: { pin: 'BRANCH_PINCODE', city: 'BRANCH_CITY', state: 'BRANCH_STATE', stateCode: 'CODE_STATE', gst: 'GST_CODE' },
      staff: { pin: 'PINCODE', city: 'CITY', state: 'STATE', stateCode: 'CODE_STATE', gst: 'GST_CODE' },
      clients: { pin: 'B2B_PINCODE', city: 'B2B_CITY', state: 'B2B_STATE', stateCode: 'CODE_STATE', gst: 'GST_CODE' },
      b2b2c: { pin: 'PINCODE', city: 'CITY', state: 'STATE' },
      carriers: { pin: 'COMPANY_PINCODE', city: 'COMPANY_CITY', state: 'COMPANY_STATE' },
    }[activeTile];
    if (pinFields && name === pinFields.pin && /^\d{6}$/.test(value)) {
      try {
        const result = await searchPin(value);
        if (result?.found) {
          setForm(current => {
            let nextName = current.NAME;
            if (isB2b2cAdd) {
              const base = stripB2b2cSuffix(current.NAME).trim();
              const cleanCity = String(result.CITY || '').trim();
              if (base && cleanCity) {
                const suffix = ` - ${cleanCity}`;
                if (!base.toUpperCase().endsWith(suffix.toUpperCase())) {
                  nextName = `${base}${suffix}`;
                  b2b2cAutoNameSuffix.current = suffix;
                } else {
                  nextName = base;
                }
              } else {
                nextName = base;
              }
            }
            return {
              ...current,
              ...(isB2b2cAdd ? { NAME: nextName } : {}),
              [pinFields.city]: result.CITY || '',
              [pinFields.state]: result.STATE_NAME || result.STATE || '',
              ...(pinFields.stateCode ? { [pinFields.stateCode]: result.STATE_CODE || '' } : {}),
              ...(pinFields.gst ? { [pinFields.gst]: result.GST_CODE || '' } : {}),
              ...(activeTile === 'b2b2c' ? { ZONE: result.ZONE || current.ZONE || '', ODA: result.ODA || current.ODA || '' } : {}),
            };
          });
        } else if (isB2b2cAdd && b2b2cAutoNameSuffix.current) {
          setForm(current => ({ ...current, NAME: stripB2b2cSuffix(current.NAME) }));
        }
      } catch (_) {}
    }
  };

  const loadServiceLogs = async () => {
    if (!selected?.id) return;
    setServiceLogLoading(true);
    try {
      const logPath = {
        app: '/api/services/logs/app', pocketbase: '/api/services/logs/app', tracking: '/api/services/logs/tracking',
        whatsapp: '/api/services/logs/wa', captcha: '/api/services/logs/hf/captcha',
        mailjet: '/api/services/logs/mail', brevo: '/api/services/logs/mail', render: '/api/services/logs/render',
        turso: '/api/services/logs/tracking',
      }[selected.id];
      if (!logPath) {
        setServiceLog({ message: 'This storage service exposes its files through the web dashboard only.' });
        return;
      }
      const result = await apiCall(logPath, {}, 'GET');
      setServiceLog(result.data || result.logs || result);
    } catch (error) {
      setServiceLog({ error: error.message });
    } finally {
      setServiceLogLoading(false);
    }
  };

  const runServiceAction = async (action) => {
    if (!selected?.id) return;
    setSaving(true); setMessage('');
    try {
      let result;
      if (action === 'worker') result = await apiCall('/api/services/tracking/triggerWorker?ignore_interval=true', {}, 'POST');
      if (action === 'restart') result = await apiCall('/api/services/render/restart', {}, 'POST');
      if (action === 'waStatus') result = await apiCall('/api/services/wa/status', {}, 'GET');
      if (action === 'waLogout') result = await apiCall('/api/services/wa/logout', {}, 'POST');
      if (action === 'ping') result = await apiCall(`/api/services/ping/${selected.id}`, {}, 'GET');
      if (action === 'ping') {
        setServiceStatuses(current => ({ ...current, [selected.id]: { ...current[selected.id], ...(result?.data || result) } }));
        setSelected(current => ({ ...current, ...(result?.data || result) }));
      }
      setMessage(action === 'worker' ? `Worker completed: ${result?.tracked_count ?? result?.active_shipments ?? 'done'}.` : `${selected.name} action completed.`);
    } catch (error) {
      setMessage(error.message);
    } finally {
      setSaving(false);
    }
  };

  const selectRecord = (record) => {
    setSelected(record); setMobileDetailVisible(true); setShowForm(false); setMessage(''); setServiceLog(null);
  };

  const visibleTiles = useMemo(() => TILES.filter(item => can(role, item.min)), [role]);

  const filteredVisibleTiles = useMemo(() => {
    const q = tileSearchQuery.trim().toLowerCase();
    if (!q) return visibleTiles;
    return visibleTiles.filter(t => t.label.toLowerCase().includes(q) || t.id.toLowerCase().includes(q));
  }, [visibleTiles, tileSearchQuery]);

  const activeTileObj = useMemo(() => tileById(activeTile) || TILES[0], [activeTile]);

  // Stage 1 Tile rendering matching OrdersScreen tile sizes
  const renderTile = ({ item }) => {
    const allowed = can(role, item.min);
    if (!allowed) return null;
    return (
      <TouchableOpacity
        key={item.id}
        activeOpacity={0.85}
        style={[styles.gridTile, { backgroundColor: item.bg }, accentSparkle(item.grad[0], activeTile === item.id)]}
        onPress={() => openTile(item.id)}
      >
        <GradientGlyph name={item.icon} size={34} colors={item.grad} />
        <GradientText colors={item.grad} style={styles.gridTileCount}>{countFor(item.id)}</GradientText>
        <Text style={styles.gridTileLabel}>{item.label}</Text>
        <View style={[styles.roleChip, { borderColor: item.border }]}>
          <Text style={[styles.roleChipText, { color: item.grad[0] }]}>{item.min}</Text>
        </View>
      </TouchableOpacity>
    );
  };

  const renderListRecord = ({ item }) => {
    const id = keyFor(activeTile, item);
    const isSelected = selected && keyFor(activeTile, selected) === id;
    if (activeTile === 'services') {
      return (
        <ListItem
          title={item.name}
          subtitle={[item.desc, item.latency_ms ? `${item.status || '—'} · ${item.latency_ms}ms` : (item.status || '—')]}
          status={item.status || 'offline'}
          onPress={() => selectRecord(item)}
          style={isSelected ? styles.selectedListItem : undefined}
        />
      );
    }
    if (activeTile === 'users') {
      return (
        <ListItem
          title={item.NAME || item.USER || '—'}
          subtitle={[
            item.USER ? `@${item.USER}` : null,
            [item.ROLE || 'CLIENT', item.BRANCH].filter(Boolean).join(' · '),
          ].filter(Boolean)}
          status={item.STATUS || 'ACTIVE'}
          onPress={() => selectRecord(item)}
          style={isSelected ? styles.selectedListItem : undefined}
        />
      );
    }
    if (activeTile === 'branches') {
      return (
        <ListItem
          title={item.BRANCH_NAME || item.BRANCH_CODE || '—'}
          subtitle={[
            item.BRANCH_CODE ? `Code: ${item.BRANCH_CODE}` : null,
            [item.BRANCH_CITY, item.BRANCH_STATE].filter(Boolean).join(', ') || (item.BRANCH_MANAGER ? `Mgr: ${item.BRANCH_MANAGER}` : null),
          ].filter(Boolean)}
          status={item.STATUS || item.BRANCH_STATUS || 'Active'}
          onPress={() => selectRecord(item)}
          style={isSelected ? styles.selectedListItem : undefined}
        />
      );
    }
    if (activeTile === 'carriers') {
      return (
        <ListItem
          title={item.COMPANY_NAME || item.COMPANY_CODE || '—'}
          subtitle={[
            item.COMPANY_CODE ? `Code: ${item.COMPANY_CODE}` : null,
            [item.COMPANY_CITY, item.COMPANY_STATE].filter(Boolean).join(', ') || (item.ACCOUNT_CODE ? `A/P #${item.ACCOUNT_CODE}` : null),
          ].filter(Boolean)}
          status={item.ACCOUNT_CODE ? 'Active' : (item.GSTIN ? 'Active' : undefined)}
          onPress={() => selectRecord(item)}
          style={isSelected ? styles.selectedListItem : undefined}
        />
      );
    }
    return (
      <ListItem
        title={displayValue(id)}
        subtitle={[
          displayValue(item.NAME || item.B2B_NAME || item.STAFF_NAME || item.BRANCH_NAME || item.COMPANY_NAME || item.MODE || item.EMAIL || item.CITY),
          displayValue(item.STATUS || item.ROLE || item.BRANCH || item.HOLIDAY_TYPE || item.SHORT),
        ]}
        status={item.STATUS || undefined}
        onPress={() => selectRecord(item)}
        style={isSelected ? styles.selectedListItem : undefined}
      />
    );
  };

  const renderClientDetails = () => {
    if (!selected) return <View style={styles.empty}><Text style={styles.emptyText}>Select an item to view details.</Text></View>;
    const c = selected;

    const formatPct = (val) => {
      if (val === undefined || val === null || val === '') return '0%';
      const num = parseFloat(val);
      if (isNaN(num)) return '0%';
      return `${(num * 100).toFixed(4).replace(/\.?0+$/, '')}%`;
    };

    const billCycleLabel = {
      D: 'Daily',
      W: 'Weekly',
      H: 'Half Month',
      M: 'Monthly',
      E: 'Every',
    }[c.BILL_CYCLE] || c.BILL_CYCLE || '—';

    return (
      <View style={styles.clientDetailWrap}>
        {/* Header Card */}
        <View style={styles.clientHeaderCard}>
          <View style={styles.clientHeaderRow}>
            <View style={{ flex: 1, minWidth: 160 }}>
              <Text style={styles.clientTitle} numberOfLines={2}>{displayValue(c.B2B_NAME || c.CODE)}</Text>
              <Text style={styles.clientSubtitle}>Code: <Text style={styles.clientCodeText}>{c.CODE || '—'}</Text> · Branch: {c.BRANCH || '—'}</Text>
            </View>
            <View style={styles.clientBadgeWrap}>
              <Text style={[styles.badge, c.STATUS === 'ACTIVE' ? styles.good : styles.neutral]}>
                {c.STATUS || 'ACTIVE'}
              </Text>
              <Text style={[styles.badge, styles.typeBadge]}>
                {c.B2B_TYPE || 'CLIENT'}
              </Text>
            </View>
          </View>

          {/* Action buttons */}
          <View style={styles.clientActionRow}>
            {can(role, 'ADMIN') && (
              <Button
                variant="primary"
                size="sm"
                icon="pen-to-square"
                onPress={() => startForm(c)}
              >
                Edit Client
              </Button>
            )}
            <Button
              variant="secondary"
              size="sm"
              icon="sliders"
              onPress={() => startRates(c)}
            >
              Rate Card
            </Button>
            {can(role, 'MANAGER') && (
              <Button
                variant="danger"
                size="sm"
                icon="trash-can"
                onPress={() => deleteRecord(c)}
              >
                Delete
              </Button>
            )}
          </View>
        </View>

        {/* ZONE 1: Identity & Entity Routing */}
        <View style={[styles.clientSectionCard, styles.zoneCard1]}>
          <View style={styles.zoneHeaderRow}>
            <View style={styles.zoneTitleWrap}>
              <View style={[styles.zoneNumberBadge, styles.zoneBadge1]}>
                <Text style={styles.zoneNumberText}>1</Text>
              </View>
              <Text style={styles.zoneTitleText} numberOfLines={2}>Zone 1: Identity &amp; Entity Routing</Text>
            </View>
            <View style={styles.zoneSubBadgeWrap}>
              <Text style={[styles.zoneSubtitleBadge, styles.zoneSubBadge1]}>Entity &amp; Receivable</Text>
            </View>
          </View>
          <View style={styles.clientGrid2}>
            <View style={styles.clientGridItem}><Text style={styles.detailKey}>Client Code</Text><Text style={styles.detailValue}>{c.CODE || '—'}</Text></View>
            <View style={styles.clientGridItem}><Text style={styles.detailKey}>B2B Name</Text><Text style={styles.detailValue}>{c.B2B_NAME || '—'}</Text></View>
            <View style={styles.clientGridItem}><Text style={styles.detailKey}>Branch</Text><Text style={styles.detailValue}>{c.BRANCH || '—'}</Text></View>
            <View style={styles.clientGridItem}><Text style={styles.detailKey}>B2B Type</Text><Text style={styles.detailValue}>{c.B2B_TYPE || 'CLIENT'}</Text></View>
            <View style={styles.clientGridItem}><Text style={styles.detailKey}>Status</Text><Text style={styles.detailValue}>{c.STATUS || 'ACTIVE'}</Text></View>
            <View style={styles.clientGridItem}><Text style={styles.detailKey}>Rate List Type</Text><Text style={styles.detailValue}>{c.RATE_LIST || 'STANDARD'}</Text></View>
            <View style={styles.clientGridItem}><Text style={styles.detailKey}>Mode Min Weight</Text><Text style={styles.detailValue}>{c.RESP_MIN_WT === 'N' ? 'No (Disabled)' : 'Yes (Enforced)'}</Text></View>
            <View style={styles.clientGridItem}><Text style={styles.detailKey}>20 Days Limit</Text><Text style={styles.detailValue}>{c['20_DAYS_LIMIT'] === 'N' ? 'No (Disabled)' : 'Yes (Enforced)'}</Text></View>
          </View>
        </View>

        {/* ZONE 2: Address, Contact & Alerts */}
        <View style={[styles.clientSectionCard, styles.zoneCard2]}>
          <View style={styles.zoneHeaderRow}>
            <View style={styles.zoneTitleWrap}>
              <View style={[styles.zoneNumberBadge, styles.zoneBadge2]}>
                <Text style={styles.zoneNumberText}>2</Text>
              </View>
              <Text style={styles.zoneTitleText} numberOfLines={2}>Zone 2: Address, Contact &amp; Alerts</Text>
            </View>
            <View style={styles.zoneSubBadgeWrap}>
              <Text style={[styles.zoneSubtitleBadge, styles.zoneSubBadge2]}>Contact Metadata</Text>
            </View>
          </View>
          <View style={styles.detailPair}><Text style={styles.detailKey}>Mobile</Text><Text style={styles.detailValue}>{c.MOBILE_NUMBER || '—'}</Text></View>
          <View style={styles.detailPair}><Text style={styles.detailKey}>Email</Text><Text style={styles.detailValue}>{c.EMAIL || '—'}</Text></View>
          <View style={styles.detailPair}><Text style={styles.detailKey}>Address</Text><Text style={styles.detailValue}>{c.B2B_ADDRESS || '—'}</Text></View>
          <View style={styles.detailPair}><Text style={styles.detailKey}>Landmark</Text><Text style={styles.detailValue}>{c.B2B_LANDMARK || '—'}</Text></View>
          <View style={styles.clientGrid2}>
            <View style={styles.clientGridItem}><Text style={styles.detailKey}>Pincode</Text><Text style={styles.detailValue}>{c.B2B_PINCODE || '—'}</Text></View>
            <View style={styles.clientGridItem}><Text style={styles.detailKey}>City / State</Text><Text style={styles.detailValue}>{c.B2B_CITY || '—'}, {c.B2B_STATE || '—'} ({c.CODE_STATE || '—'})</Text></View>
          </View>
          <View style={[styles.detailPair, { marginTop: 6 }]}><Text style={styles.detailKey}>WP Alerts</Text><Text style={styles.detailValue}>{Array.isArray(c.WP_ALERTS) && c.WP_ALERTS.length ? c.WP_ALERTS.join(', ') : (c.WP_ALERTS || '—')}</Text></View>
          <View style={[styles.detailPair, { marginTop: 6 }]}>
            <Text style={styles.detailKey}>WP Groups</Text>
            <Text style={styles.detailValue}>
              {Array.isArray(c.WP_GROUP) && c.WP_GROUP.length
                ? c.WP_GROUP.map(id => wpGroups.find(g => g.id === id)?.name || id).join(', ')
                : '—'}
            </Text>
          </View>
        </View>

        {/* ZONE 3: Statutory & GST Compliance */}
        <View style={[styles.clientSectionCard, styles.zoneCard3]}>
          <View style={styles.zoneHeaderRow}>
            <View style={styles.zoneTitleWrap}>
              <View style={[styles.zoneNumberBadge, styles.zoneBadge3]}>
                <Text style={styles.zoneNumberText}>3</Text>
              </View>
              <Text style={styles.zoneTitleText} numberOfLines={2}>Zone 3: Statutory &amp; GST Compliance</Text>
            </View>
            <View style={styles.zoneSubBadgeWrap}>
              <Text style={[styles.zoneSubtitleBadge, styles.zoneSubBadge3]}>Tax Ledger Rules</Text>
            </View>
          </View>
          <View style={styles.clientGrid2}>
            <View style={styles.clientGridItem}><Text style={styles.detailKey}>GST Code</Text><Text style={styles.detailValue}>{c.GST_CODE || '—'}</Text></View>
            <View style={styles.clientGridItem}><Text style={styles.detailKey}>GSTIN</Text><Text style={styles.detailValue}>{c.GSTIN || '—'}</Text></View>
            <View style={styles.clientGridItem}><Text style={styles.detailKey}>PAN</Text><Text style={styles.detailValue}>{c.PAN || '—'}</Text></View>
            <View style={styles.clientGridItem}><Text style={styles.detailKey}>Aadhaar</Text><Text style={styles.detailValue}>{c.AADHAAR || '—'}</Text></View>
            <View style={styles.clientGridItem}><Text style={styles.detailKey}>GST Pricing Rule</Text><Text style={styles.detailValue}>{c.GST_INC === 'I' || c.GST_INC === 'Y' ? 'Inclusive (Rates Include Tax)' : c.GST_INC === 'N' ? 'None (No GST / 0%)' : 'Exclusive (Tax Added)'}</Text></View>
          </View>
        </View>

        {/* ZONE 4: Commercials, Limits & Ledger Binding */}
        <View style={[styles.clientSectionCard, styles.zoneCard4]}>
          <View style={styles.zoneHeaderRow}>
            <View style={styles.zoneTitleWrap}>
              <View style={[styles.zoneNumberBadge, styles.zoneBadge4]}>
                <Text style={styles.zoneNumberText}>4</Text>
              </View>
              <Text style={styles.zoneTitleText} numberOfLines={2}>Zone 4: Commercials &amp; Limits</Text>
            </View>
            <View style={styles.zoneSubBadgeWrap}>
              <Text style={[styles.zoneSubtitleBadge, styles.zoneSubBadge4]}>Double-Entry</Text>
            </View>
          </View>
          <View style={styles.clientGrid2}>
            <View style={styles.clientGridItem}><Text style={styles.detailKey}>Bill Cycle</Text><Text style={styles.detailValue}>{billCycleLabel}</Text></View>
            <View style={styles.clientGridItem}><Text style={styles.detailKey}>Subscription</Text><Text style={styles.detailValue}>{c.SUBSCRIPTION_TYPE || 'BASIC'}</Text></View>
            <View style={styles.clientGridItem}><Text style={styles.detailKey}>Credit Limit</Text><Text style={styles.detailValue}>₹{Number(c.CREDIT_LIMIT || 0).toLocaleString()}</Text></View>
            <View style={styles.clientGridItem}><Text style={styles.detailKey}>Unpaid Bill Limit</Text><Text style={styles.detailValue}>{c.UNPAID_BILL_LIMIT ?? 0}</Text></View>
            <View style={styles.clientGridItem}><Text style={styles.detailKey}>Users / Logins</Text><Text style={styles.detailValue}>{c.MAX_USERS_ALLOWED || 1} users · {c.MAX_LOGINS_PER_USER || 1} logins</Text></View>
          </View>

          <Text style={[styles.sectionSubHeading, { marginTop: 10 }]}>Surcharges &amp; Rates</Text>
          <View style={styles.chargeGrid}>
            <View style={styles.chargePill}><Text style={styles.chargeLabel}>Fuel Surcharge</Text><Text style={styles.chargeValue}>{formatPct(c.FUEL_CHARGES)}</Text></View>
            <View style={styles.chargePill}><Text style={styles.chargeLabel}>Development</Text><Text style={styles.chargeValue}>{formatPct(c.DEV_CHARGES)}</Text></View>
            <View style={styles.chargePill}><Text style={styles.chargeLabel}>To-Pay Rate</Text><Text style={styles.chargeValue}>{formatPct(c.PCT_TOPAY_IF)}</Text></View>
            <View style={styles.chargePill}><Text style={styles.chargeLabel}>COD Rate</Text><Text style={styles.chargeValue}>{formatPct(c.PCT_COD_IF)}</Text></View>
            <View style={styles.chargePill}><Text style={styles.chargeLabel}>FOV Rate</Text><Text style={styles.chargeValue}>{formatPct(c.PCT_FOV_IF)}</Text></View>
            <View style={styles.chargePill}><Text style={styles.chargeLabel}>AWB Charge</Text><Text style={styles.chargeValue}>₹{c.AWB_CHARGES || 0}</Text></View>
            <View style={styles.chargePill}><Text style={styles.chargeLabel}>Packing Charge</Text><Text style={styles.chargeValue}>₹{c.PACKING_CHARGES || 0}</Text></View>
            <View style={styles.chargePill}><Text style={styles.chargeLabel}>Clearing Charge</Text><Text style={styles.chargeValue}>₹{c.CLEARING_CHG || 0}</Text></View>
            <View style={styles.chargePill}><Text style={styles.chargeLabel}>E-Way Charge</Text><Text style={styles.chargeValue}>₹{c.EWAY_IF || 0}</Text></View>
            <View style={styles.chargePill}><Text style={styles.chargeLabel}>Weight Change</Text><Text style={styles.chargeValue}>₹{c.WEIGHT_CHANGE || 0}</Text></View>
          </View>

          {/* Ledger Integration Badge Block */}
          <View style={styles.ledgerBindingBox}>
            <Text style={styles.ledgerBindingTitle}>Double-Entry Ledger Binding</Text>
            <View style={styles.ledgerGrid}>
              <View style={styles.ledgerItem}>
                <Text style={styles.ledgerKey}>Account Code</Text>
                <Text style={styles.ledgerValue} numberOfLines={2}>{c.ACCOUNT_CODE ? `${c.ACCOUNT_CODE} (Receivable)` : 'Auto (on write)'}</Text>
              </View>
              <View style={styles.ledgerItem}>
                <Text style={styles.ledgerKey}>Account ID</Text>
                <Text style={styles.ledgerValue} numberOfLines={1}>{c.ACCOUNT_ID || 'Auto'}</Text>
              </View>
              <View style={styles.ledgerItem}>
                <Text style={styles.ledgerKey}>Branch Entity ID</Text>
                <Text style={styles.ledgerValue} numberOfLines={1}>{c.ENTITY_ID || 'Auto'}</Text>
              </View>
            </View>
          </View>
        </View>
      </View>
    );
  };

  const renderClientForm = () => {
    return (
      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={styles.formWrap}>
        <ScrollView
          keyboardShouldPersistTaps="handled"
          contentContainerStyle={{ paddingBottom: 60 }}
          automaticallyAdjustKeyboardInsets={true}
        >
          {/* ZONE 1: Identity & Entity Routing */}
          <View style={[styles.formSectionCard, styles.zoneCard1]}>
            <View style={styles.zoneHeaderRow}>
              <View style={styles.zoneTitleWrap}>
                <View style={[styles.zoneNumberBadge, styles.zoneBadge1]}>
                  <Text style={styles.zoneNumberText}>1</Text>
                </View>
                <Text style={styles.zoneTitleText} numberOfLines={2}>Zone 1: Identity &amp; Entity Routing</Text>
              </View>
              <View style={styles.zoneSubBadgeWrap}>
                <Text style={[styles.zoneSubtitleBadge, styles.zoneSubBadge1]}>Entity &amp; Receivable</Text>
              </View>
            </View>

            <View style={styles.formRow2}>
              <View style={styles.formCol}>
                <Text style={styles.fieldLabel}>Client Code* (4 Letters)</Text>
                <TextInput
                  style={[styles.input, selected && styles.readOnlyInput]}
                  value={String(form.CODE || '')}
                  onChangeText={val => handleFormChange('CODE', val.toUpperCase())}
                  placeholder="e.g. AGWL"
                  maxLength={4}
                  autoCapitalize="characters"
                  editable={!selected}
                />
              </View>
              <View style={styles.formCol}>
                <Text style={styles.fieldLabel}>Branch* (3 Letters)</Text>
                <TextInput
                  style={styles.input}
                  value={String(form.BRANCH || '')}
                  onChangeText={val => handleFormChange('BRANCH', val.toUpperCase())}
                  placeholder="e.g. DDN"
                  maxLength={3}
                  autoCapitalize="characters"
                />
              </View>
            </View>

            <View style={styles.field}>
              <Text style={styles.fieldLabel}>B2B Name*</Text>
              <TextInput
                style={styles.input}
                value={String(form.B2B_NAME || '')}
                onChangeText={val => setForm(c => ({ ...c, B2B_NAME: val }))}
                onBlur={() => setForm(c => ({ ...c, B2B_NAME: InputValidator.titleCase(c.B2B_NAME || '') }))}
                placeholder="Full Legal / Company Name"
              />
            </View>

            <View style={styles.formRow3}>
              <View style={styles.formCol}>
                <Dropdown
                  label="B2B Type"
                  value={form.B2B_TYPE || 'CLIENT'}
                  options={B2B_TYPE_OPTIONS}
                  onChange={v => setForm(c => ({ ...c, B2B_TYPE: v }))}
                />
              </View>
              <View style={styles.formCol}>
                <Dropdown
                  label="Status"
                  value={form.STATUS || 'ACTIVE'}
                  options={B2B_STATUS_OPTIONS}
                  onChange={v => setForm(c => ({ ...c, STATUS: v }))}
                />
              </View>
              <View style={styles.formCol}>
                <Dropdown
                  label="Rate List"
                  value={form.RATE_LIST || 'STANDARD'}
                  options={B2B_RATE_LIST_OPTIONS}
                  onChange={v => setForm(c => ({ ...c, RATE_LIST: v }))}
                />
              </View>
            </View>

            <View style={styles.field}>
              <Dropdown
                label="Respect Mode Min Weight"
                value={form.RESP_MIN_WT || 'Y'}
                options={RESP_MIN_WT_OPTIONS}
                onChange={v => setForm(c => ({ ...c, RESP_MIN_WT: v }))}
              />
            </View>

            <View style={styles.field}>
              <Dropdown
                label="20 Days Limit"
                value={form['20_DAYS_LIMIT'] || 'Y'}
                options={LIMIT_20_DAYS_OPTIONS}
                onChange={v => setForm(c => ({ ...c, '20_DAYS_LIMIT': v }))}
              />
            </View>
            {selected && (
              <View style={styles.zoneFooterRow}>
                <Button variant="secondary" size="sm" icon="check" loading={savingZone === 1} disabled={saving || savingZone !== null} onPress={() => saveB2bSection(1, 'Zone 1')}>
                  Update Zone 1
                </Button>
              </View>
            )}
          </View>

          {/* ZONE 2: Address, Contact & Alerts */}
          <View style={[styles.formSectionCard, styles.zoneCard2]}>
            <View style={styles.zoneHeaderRow}>
              <View style={styles.zoneTitleWrap}>
                <View style={[styles.zoneNumberBadge, styles.zoneBadge2]}>
                  <Text style={styles.zoneNumberText}>2</Text>
                </View>
                <Text style={styles.zoneTitleText} numberOfLines={2}>Zone 2: Address, Contact &amp; Alerts</Text>
              </View>
              <View style={styles.zoneSubBadgeWrap}>
                <Text style={[styles.zoneSubtitleBadge, styles.zoneSubBadge2]}>Contact Metadata</Text>
              </View>
            </View>

            <View style={styles.formRow2}>
              <View style={[styles.formCol, { flex: 0.3, minWidth: 70 }]}>
                <Text style={styles.fieldLabel}>CC</Text>
                <TextInput
                  style={styles.input}
                  value={String(form.MOBILE_CC || '91')}
                  onChangeText={val => setForm(c => ({ ...c, MOBILE_CC: val }))}
                  placeholder="91"
                  maxLength={3}
                  keyboardType="numeric"
                />
              </View>
              <View style={[styles.formCol, { flex: 0.7, minWidth: 140 }]}>
                <Text style={styles.fieldLabel}>Mobile Number</Text>
                <TextInput
                  style={styles.input}
                  value={String(form.MOBILE_NUM || form.MOBILE_NUMBER || '')}
                  onChangeText={val => setForm(c => ({ ...c, MOBILE_NUM: val }))}
                  placeholder="10-digit number"
                  maxLength={10}
                  keyboardType="phone-pad"
                />
              </View>
            </View>

            <View style={styles.field}>
              <Text style={styles.fieldLabel}>Email Address</Text>
              <TextInput
                style={styles.input}
                value={String(form.EMAIL || '')}
                onChangeText={val => setForm(c => ({ ...c, EMAIL: val }))}
                placeholder="primary@example.com"
                keyboardType="email-address"
                autoCapitalize="none"
              />
            </View>

            <View style={styles.field}>
              <Text style={styles.fieldLabel}>B2B Address</Text>
              <TextInput
                style={styles.input}
                value={String(form.B2B_ADDRESS || '')}
                onChangeText={val => setForm(c => ({ ...c, B2B_ADDRESS: val }))}
                onBlur={() => setForm(c => ({ ...c, B2B_ADDRESS: InputValidator.titleCase(c.B2B_ADDRESS || '') }))}
                placeholder="Building, Street Name"
              />
            </View>

            <View style={styles.field}>
              <Text style={styles.fieldLabel}>Landmark</Text>
              <TextInput
                style={styles.input}
                value={String(form.B2B_LANDMARK || '')}
                onChangeText={val => setForm(c => ({ ...c, B2B_LANDMARK: val }))}
                onBlur={() => setForm(c => ({ ...c, B2B_LANDMARK: InputValidator.titleCase(c.B2B_LANDMARK || '') }))}
                placeholder="Near Landmark"
              />
            </View>

            <View style={styles.formRow2}>
              <View style={styles.formCol}>
                <Text style={styles.fieldLabel}>Pincode* (6 Digits)</Text>
                <TextInput
                  style={styles.input}
                  value={String(form.B2B_PINCODE || '')}
                  onChangeText={val => handleFormChange('B2B_PINCODE', val)}
                  placeholder="e.g. 248001"
                  maxLength={6}
                  keyboardType="numeric"
                />
              </View>
              <View style={styles.formCol}>
                <Text style={styles.fieldLabel}>City</Text>
                <TextInput
                  style={styles.input}
                  value={String(form.B2B_CITY || '')}
                  onChangeText={val => setForm(c => ({ ...c, B2B_CITY: val }))}
                  onBlur={() => setForm(c => ({ ...c, B2B_CITY: InputValidator.titleCase(c.B2B_CITY || '') }))}
                  placeholder="City"
                />
              </View>
            </View>

            <View style={styles.formRow2}>
              <View style={styles.formCol}>
                <Text style={styles.fieldLabel}>State</Text>
                <TextInput
                  style={styles.input}
                  value={String(form.B2B_STATE || '')}
                  onChangeText={val => setForm(c => ({ ...c, B2B_STATE: val }))}
                  onBlur={() => setForm(c => ({ ...c, B2B_STATE: InputValidator.titleCase(c.B2B_STATE || '') }))}
                  placeholder="State"
                />
              </View>
              <View style={styles.formCol}>
                <Text style={styles.fieldLabel}>State Code</Text>
                <TextInput
                  style={styles.input}
                  value={String(form.CODE_STATE || '')}
                  onChangeText={val => setForm(c => ({ ...c, CODE_STATE: val.toUpperCase() }))}
                  placeholder="e.g. UT"
                  maxLength={2}
                  autoCapitalize="characters"
                />
              </View>
            </View>

            <View style={styles.field}>
              <Text style={styles.fieldLabel}>WP Alerts (Comma-separated)</Text>
              <TextInput
                style={styles.input}
                value={String(form.WP_ALERTS || '')}
                onChangeText={val => setForm(c => ({ ...c, WP_ALERTS: val }))}
                placeholder="91-9876543210, 91-9123456789"
              />
            </View>
            <View style={styles.field}>
              <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 6 }}>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                  <Text style={[styles.fieldLabel, { marginBottom: 0 }]}>WP Groups</Text>
                  {!!wpGroupsStatus && <Text style={{ fontSize: 11, color: '#64748b' }}>{wpGroupsStatus}</Text>}
                </View>
                <Button variant="secondary" size="xs" icon="rotate" loading={wpGroupsLoading} onPress={loadWpGroups}>
                  {wpGroups.length ? 'Refresh Groups' : 'Load Groups'}
                </Button>
              </View>
              {(() => {
                const selectedIds = Array.isArray(form.WP_GROUP) ? form.WP_GROUP : [];
                const merged = [
                  ...wpGroups,
                  ...selectedIds.filter(id => !wpGroups.some(g => g.id === id)).map(id => ({ id, name: id })),
                ];
                if (!merged.length) {
                  return <Text style={{ fontSize: 12, color: '#94a3b8' }}>Tap "Load Groups" to fetch WhatsApp groups.</Text>;
                }
                return (
                  <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
                    {merged.map(g => {
                      const active = selectedIds.includes(g.id);
                      return (
                        <Button
                          key={g.id}
                          variant={active ? 'primary' : 'secondary'}
                          size="xs"
                          icon={active ? 'check' : undefined}
                          onPress={() => toggleWpGroup(g.id)}
                        >
                          {g.name}
                        </Button>
                      );
                    })}
                  </View>
                );
              })()}
            </View>
            <Text style={[styles.sectionSubHeading, { marginTop: 10 }]}>Escalation Contacts &amp; Area Groups</Text>
            {[
              ['CRM_NAME', 'CRM Name', 'CRM_MOBILE', 'CRM Mobile'],
              ['CSD_NAME', 'CSD Name', 'CSD_MOBILE', 'CSD Mobile'],
              ['ACCOUNTS_NAME', 'Accounts Name', 'ACCOUNTS_MOBILE', 'Accounts Mobile'],
              ['AREA_MANAGER_NAME', 'Area Manager', 'AREA_MANAGER_MOBILE', 'Area Manager Mobile'],
            ].map(([nk, nl, mk, ml]) => (
              <View key={nk} style={styles.formRow2}>
                <View style={styles.formCol}>
                  <Text style={styles.fieldLabel}>{nl}</Text>
                  <TextInput style={styles.input} value={String(form[nk] || '')} onChangeText={val => setForm(c => ({ ...c, [nk]: val }))} placeholder={nl} />
                </View>
                <View style={styles.formCol}>
                  <Text style={styles.fieldLabel}>{ml}</Text>
                  <TextInput style={styles.input} value={String(form[mk] || '')} onChangeText={val => setForm(c => ({ ...c, [mk]: val }))} placeholder="91XXXXXXXXXX" maxLength={12} keyboardType="phone-pad" />
                </View>
              </View>
            ))}
            <View style={styles.formRow2}>
              <View style={styles.formCol}>
                <Text style={styles.fieldLabel}>Ops / Hub Mobile</Text>
                <TextInput style={styles.input} value={String(form.OPS_MOBILE || '')} onChangeText={val => setForm(c => ({ ...c, OPS_MOBILE: val }))} placeholder="91XXXXXXXXXX" maxLength={12} keyboardType="phone-pad" />
              </View>
              <View style={styles.formCol}>
                <Text style={styles.fieldLabel}>Area Groups (JSON / CSV)</Text>
                <TextInput style={styles.input} value={String(form.AREA_GROUPS || '')} onChangeText={val => setForm(c => ({ ...c, AREA_GROUPS: val }))} placeholder='["UP West Ops"]' />
              </View>
            </View>
            {selected && (
              <View style={styles.zoneFooterRow}>
                <Button variant="secondary" size="sm" icon="check" loading={savingZone === 2} disabled={saving || savingZone !== null} onPress={() => saveB2bSection(2, 'Zone 2')}>
                  Update Zone 2
                </Button>
              </View>
            )}
          </View>

          {/* ZONE 3: Statutory & GST Compliance */}
          <View style={[styles.formSectionCard, styles.zoneCard3]}>
            <View style={styles.zoneHeaderRow}>
              <View style={styles.zoneTitleWrap}>
                <View style={[styles.zoneNumberBadge, styles.zoneBadge3]}>
                  <Text style={styles.zoneNumberText}>3</Text>
                </View>
                <Text style={styles.zoneTitleText} numberOfLines={2}>Zone 3: Statutory &amp; GST Compliance</Text>
              </View>
              <View style={styles.zoneSubBadgeWrap}>
                <Text style={[styles.zoneSubtitleBadge, styles.zoneSubBadge3]}>Tax Ledger Rules</Text>
              </View>
            </View>

            <View style={styles.formRow2}>
              <View style={styles.formCol}>
                <Text style={styles.fieldLabel}>GST Code</Text>
                <TextInput
                  style={styles.input}
                  value={String(form.GST_CODE || '')}
                  onChangeText={val => setForm(c => ({ ...c, GST_CODE: val }))}
                  placeholder="e.g. 05"
                  maxLength={2}
                  keyboardType="numeric"
                />
              </View>
              <View style={styles.formCol}>
                <Text style={styles.fieldLabel}>GSTIN (15 Chars)</Text>
                <TextInput
                  style={styles.input}
                  value={String(form.GSTIN || '')}
                  onChangeText={val => setForm(c => ({ ...c, GSTIN: val.toUpperCase() }))}
                  placeholder="22AAAAA0000A1Z5"
                  maxLength={15}
                  autoCapitalize="characters"
                />
              </View>
            </View>

            <View style={styles.formRow2}>
              <View style={styles.formCol}>
                <Text style={styles.fieldLabel}>PAN (10 Chars)</Text>
                <TextInput
                  style={styles.input}
                  value={String(form.PAN || '')}
                  onChangeText={val => setForm(c => ({ ...c, PAN: val.toUpperCase() }))}
                  placeholder="AAAAA0000A"
                  maxLength={10}
                  autoCapitalize="characters"
                />
              </View>
              <View style={styles.formCol}>
                <Text style={styles.fieldLabel}>Aadhaar (12 Digits)</Text>
                <TextInput
                  style={styles.input}
                  value={String(form.AADHAAR || '')}
                  onChangeText={val => setForm(c => ({ ...c, AADHAAR: val }))}
                  placeholder="12-digit number"
                  maxLength={12}
                  keyboardType="numeric"
                />
              </View>
            </View>

            <View style={styles.field}>
              <Dropdown
                label="GST Pricing Rule"
                value={form.GST_INC || 'E'}
                options={GST_INC_OPTIONS}
                onChange={v => setForm(c => ({ ...c, GST_INC: v }))}
              />
            </View>
            {selected && (
              <View style={styles.zoneFooterRow}>
                <Button variant="secondary" size="sm" icon="check" loading={savingZone === 3} disabled={saving || savingZone !== null} onPress={() => saveB2bSection(3, 'Zone 3')}>
                  Update Zone 3
                </Button>
              </View>
            )}
          </View>

          {/* ZONE 4: Commercials, Limits & Ledger Binding */}
          <View style={[styles.formSectionCard, styles.zoneCard4]}>
            <View style={styles.zoneHeaderRow}>
              <View style={styles.zoneTitleWrap}>
                <View style={[styles.zoneNumberBadge, styles.zoneBadge4]}>
                  <Text style={styles.zoneNumberText}>4</Text>
                </View>
                <Text style={styles.zoneTitleText} numberOfLines={2}>Zone 4: Commercials &amp; Limits</Text>
              </View>
              <View style={styles.zoneSubBadgeWrap}>
                <Text style={[styles.zoneSubtitleBadge, styles.zoneSubBadge4]}>Double-Entry</Text>
              </View>
            </View>

            <View style={styles.formRow2}>
              <View style={styles.formCol}>
                <Dropdown
                  label="Bill Cycle"
                  value={form.BILL_CYCLE || 'M'}
                  options={B2B_BILL_CYCLE_OPTIONS}
                  onChange={v => setForm(c => ({ ...c, BILL_CYCLE: v }))}
                />
              </View>
              <View style={styles.formCol}>
                <Dropdown
                  label="Subscription"
                  value={form.SUBSCRIPTION_TYPE || 'BASIC'}
                  options={B2B_SUBSCRIPTION_OPTIONS}
                  onChange={v => setForm(c => ({ ...c, SUBSCRIPTION_TYPE: v }))}
                />
              </View>
            </View>

            <View style={styles.formRow3}>
              <View style={styles.formCol}>
                <Text style={styles.fieldLabel}>Credit Limit (₹)</Text>
                <TextInput
                  style={styles.input}
                  value={String(form.CREDIT_LIMIT ?? '0')}
                  onChangeText={val => setForm(c => ({ ...c, CREDIT_LIMIT: val }))}
                  placeholder="0"
                  keyboardType="numeric"
                />
              </View>
              <View style={styles.formCol}>
                <Text style={styles.fieldLabel}>Max Users</Text>
                <TextInput
                  style={styles.input}
                  value={String(form.MAX_USERS_ALLOWED ?? '1')}
                  onChangeText={val => setForm(c => ({ ...c, MAX_USERS_ALLOWED: val }))}
                  placeholder="1"
                  keyboardType="numeric"
                />
              </View>
              <View style={styles.formCol}>
                <Text style={styles.fieldLabel}>Max Logins/User</Text>
                <TextInput
                  style={styles.input}
                  value={String(form.MAX_LOGINS_PER_USER ?? '1')}
                  onChangeText={val => setForm(c => ({ ...c, MAX_LOGINS_PER_USER: val }))}
                  placeholder="1"
                  keyboardType="numeric"
                />
              </View>
            </View>

            <View style={styles.formRow2}>
              <View style={styles.formCol}>
                <Text style={styles.fieldLabel}>Unpaid Bill Limit (0, 1, 2...)</Text>
                <TextInput
                  style={styles.input}
                  value={String(form.UNPAID_BILL_LIMIT ?? '0')}
                  onChangeText={val => setForm(c => ({ ...c, UNPAID_BILL_LIMIT: val }))}
                  placeholder="0"
                  keyboardType="numeric"
                />
              </View>
            </View>

            <Text style={[styles.sectionSubHeading, { marginTop: 10 }]}>Percentage Surcharges (Enter % value)</Text>
            <View style={styles.formRow2}>
              <View style={styles.formCol}>
                <Text style={styles.fieldLabel}>Fuel Charge % (e.g. 10)</Text>
                <TextInput
                  style={styles.input}
                  value={String(form.FUEL_CHARGES ?? '10')}
                  onChangeText={val => setForm(c => ({ ...c, FUEL_CHARGES: val }))}
                  placeholder="10"
                  keyboardType="numeric"
                />
              </View>
              <View style={styles.formCol}>
                <Text style={styles.fieldLabel}>Dev Charge % (e.g. 5)</Text>
                <TextInput
                  style={styles.input}
                  value={String(form.DEV_CHARGES ?? '5')}
                  onChangeText={val => setForm(c => ({ ...c, DEV_CHARGES: val }))}
                  placeholder="5"
                  keyboardType="numeric"
                />
              </View>
            </View>

            <View style={styles.formRow3}>
              <View style={styles.formCol}>
                <Text style={styles.fieldLabel}>% TO-PAY</Text>
                <TextInput
                  style={styles.input}
                  value={String(form.PCT_TOPAY_IF ?? '3')}
                  onChangeText={val => setForm(c => ({ ...c, PCT_TOPAY_IF: val }))}
                  placeholder="3"
                  keyboardType="numeric"
                />
              </View>
              <View style={styles.formCol}>
                <Text style={styles.fieldLabel}>% COD</Text>
                <TextInput
                  style={styles.input}
                  value={String(form.PCT_COD_IF ?? '0.5')}
                  onChangeText={val => setForm(c => ({ ...c, PCT_COD_IF: val }))}
                  placeholder="0.5"
                  keyboardType="numeric"
                />
              </View>
              <View style={styles.formCol}>
                <Text style={styles.fieldLabel}>% FOV</Text>
                <TextInput
                  style={styles.input}
                  value={String(form.PCT_FOV_IF ?? '0.2')}
                  onChangeText={val => setForm(c => ({ ...c, PCT_FOV_IF: val }))}
                  placeholder="0.2"
                  keyboardType="numeric"
                />
              </View>
            </View>

            <Text style={[styles.sectionSubHeading, { marginTop: 10 }]}>Flat Charges &amp; Add-ons (₹)</Text>
            <View style={styles.formRow3}>
              <View style={styles.formCol}>
                <Text style={styles.fieldLabel}>AWB Charge (₹)</Text>
                <TextInput
                  style={styles.input}
                  value={String(form.AWB_CHARGES ?? '0')}
                  onChangeText={val => setForm(c => ({ ...c, AWB_CHARGES: val }))}
                  placeholder="0"
                  keyboardType="numeric"
                />
              </View>
              <View style={styles.formCol}>
                <Text style={styles.fieldLabel}>Packing (₹)</Text>
                <TextInput
                  style={styles.input}
                  value={String(form.PACKING_CHARGES ?? '0')}
                  onChangeText={val => setForm(c => ({ ...c, PACKING_CHARGES: val }))}
                  placeholder="0"
                  keyboardType="numeric"
                />
              </View>
              <View style={styles.formCol}>
                <Text style={styles.fieldLabel}>Clearing (₹)</Text>
                <TextInput
                  style={styles.input}
                  value={String(form.CLEARING_CHG ?? '0')}
                  onChangeText={val => setForm(c => ({ ...c, CLEARING_CHG: val }))}
                  placeholder="0"
                  keyboardType="numeric"
                />
              </View>
            </View>

            <View style={styles.formRow2}>
              <View style={styles.formCol}>
                <Text style={styles.fieldLabel}>E-Way Charge (₹)</Text>
                <TextInput
                  style={styles.input}
                  value={String(form.EWAY_IF ?? '0')}
                  onChangeText={val => setForm(c => ({ ...c, EWAY_IF: val }))}
                  placeholder="0"
                  keyboardType="numeric"
                />
              </View>
              <View style={styles.formCol}>
                <Text style={styles.fieldLabel}>Weight Change (₹)</Text>
                <TextInput
                  style={styles.input}
                  value={String(form.WEIGHT_CHANGE ?? '0')}
                  onChangeText={val => setForm(c => ({ ...c, WEIGHT_CHANGE: val }))}
                  placeholder="0"
                  keyboardType="numeric"
                />
              </View>
            </View>
            <Text style={[styles.sectionSubHeading, { marginTop: 10 }]}>CN Charges, Penalties &amp; Policy Rules</Text>
            <View style={styles.formRow3}>
              {[
                ['CREDIT_DAYS', 'Credit Days'],
                ['LATE_INTEREST_PCT', 'Late Int %'],
                ['CHEQUE_BOUNCE_CHARGE', 'Bounce ₹'],
                ['CN_STD', 'CN STD ₹'],
                ['CN_STD_STICKER', 'STD Stk ₹'],
                ['CN_PRAX', 'CN PRAX ₹'],
                ['CN_PRAX_STICKER', 'PRAX Stk ₹'],
                ['CN_VAS', 'CN VAS ₹'],
                ['CN_VAS_STICKER', 'VAS Stk ₹'],
                ['CN_PRO', 'CN PRO ₹'],
                ['CN_PRO_STICKER', 'PRO Stk ₹'],
                ['CN_INTL', 'CN INTL ₹'],
                ['CN_INTL_STICKER', 'INTL Stk ₹'],
                ['COD_MIN_CHARGE', 'COD Min ₹'],
                ['TOPAY_CHARGES', 'To-Pay ₹'],
                ['FOV_MIN_CHARGE', 'FOV Min ₹'],
              ].map(([fk, fl]) => (
                <View key={fk} style={styles.formCol}>
                  <Text style={styles.fieldLabel}>{fl}</Text>
                  <TextInput style={styles.input} value={String(form[fk] ?? '')} onChangeText={val => setForm(c => ({ ...c, [fk]: val }))} placeholder="0" keyboardType="numeric" />
                </View>
              ))}
            </View>
            {[
              ['VOL_DIVISORS', 'Volumetric Divisors (JSON)'],
              ['VOL_DIVISORS_NORTH', 'North Volumetric Divisors (JSON)'],
              ['COD_SLABS', 'COD Slabs (JSON)'],
              ['FOV_OWNER_SLABS', 'FOV Owner Slabs (JSON)'],
              ['FOV_CARRIER_SLABS', 'FOV Carrier Slabs (JSON)'],
              ['HEAVY_PIECE_HANDLING', 'Heavy Piece Handling (JSON)'],
              ['SOFTWARE_SLABS', 'Software Slabs (JSON)'],
              ['ODA_CHARGES', 'ODA Charges (JSON)'],
              ['EXTRA_SURCHARGES', 'Extra Surcharges (JSON)'],
              ['LIABILITY_RULES', 'Liability Rules (JSON)'],
            ].map(([jk, jl]) => (
              <View key={jk} style={styles.field}>
                <Text style={styles.fieldLabel}>{jl}</Text>
                <TextInput style={styles.input} value={String(form[jk] || '')} onChangeText={val => setForm(c => ({ ...c, [jk]: val }))} placeholder="{}" autoCapitalize="none" />
              </View>
            ))}
            {selected && (
              <View style={styles.zoneFooterRow}>
                <Button variant="secondary" size="sm" icon="check" loading={savingZone === 4} disabled={saving || savingZone !== null} onPress={() => saveB2bSection(4, 'Zone 4')}>
                  Update Zone 4
                </Button>
              </View>
            )}
          </View>

          {/* Form Action Buttons */}
          <View style={styles.clientFormActions}>
            <Button
              variant="secondary"
              size="md"
              onPress={() => {
                setShowForm(false);
                if (!selected) setMobileDetailVisible(false);
              }}
            >
              {selected ? 'Close' : 'Cancel'}
            </Button>
            <Button
              variant="primary"
              size="md"
              icon="check"
              loading={saving}
              disabled={saving || savingZone !== null}
              onPress={saveRecord}
            >
              {selected ? 'Update All' : 'Save Customer'}
            </Button>
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    );
  };

  const renderRateCardView = () => {
    if (!selected) return null;
    const isSimplified = selected.RATE_LIST === 'SIMPLIFIED';

    const modesInRates = [...new Set(rateRows.map(r => r.MODE || 'EXPRESS'))];
    const displayedModes = rateActiveMode === 'ALL'
      ? modesInRates
      : modesInRates.filter(m => m === rateActiveMode);

    return (
      <View style={styles.rateCardContainer}>
        {/* Rate Card Header / Hero Card */}
        <View style={styles.rateCardHero}>
          <View style={styles.rateHeroRow}>
            <View style={{ flex: 1, minWidth: 160 }}>
              <Text style={styles.rateHeroTitle}>Rate Matrix: {selected.B2B_NAME || selected.CODE}</Text>
              <Text style={styles.rateHeroSubtitle}>
                Code: <Text style={styles.clientCodeText}>{selected.CODE}</Text> · Branch: {selected.BRANCH || '—'}
              </Text>
            </View>
            <View style={styles.rateHeroBadges}>
              <View style={[styles.rateMatrixBadge, isSimplified ? styles.matrixSimplified : styles.matrixStandard]}>
                <Text style={[styles.rateMatrixBadgeText, isSimplified ? styles.matrixTextSimplified : styles.matrixTextStandard]}>
                  {isSimplified ? 'SIMPLIFIED (6 ZONES)' : 'STANDARD (14 ZONES)'}
                </Text>
              </View>
              <View style={styles.rateViewBadge}>
                <Text style={styles.rateViewBadgeText}>VIEW MODE</Text>
              </View>
              <View style={styles.rateCountBadge}>
                <Text style={styles.rateCountBadgeText}>{rateRows.length} Tiers</Text>
              </View>
            </View>
          </View>

          {/* Quick actions row */}
          <View style={styles.rateHeroActions}>
            <Button
              variant="primary"
              size="sm"
              icon="pen-to-square"
              onPress={() => enterEditMode(false)}
            >
              Edit Rates
            </Button>
            <Button
              variant="secondary"
              size="sm"
              icon="plus"
              onPress={() => enterEditMode(true)}
            >
              + New Tier
            </Button>
            <Button
              variant="secondary"
              size="sm"
              icon="rotate"
              onPress={setDefaultRates}
            >
              Load Defaults
            </Button>
          </View>
        </View>

        {/* Empty State when no rates configured */}
        {rateRows.length === 0 ? (
          <View style={styles.rateEmptyCard}>
            <GradientGlyph name="airplane-takeoff" size={36} colors={['#64748b', '#94a3b8']} />
            <Text style={styles.rateEmptyTitle}>No Rate Card Configured</Text>
            <Text style={styles.rateEmptySub}>
              This client does not have custom rate tiers yet. You can initialize it from branch defaults or create custom tiers.
            </Text>
            <View style={styles.rateEmptyActions}>
              <Button
                variant="primary"
                size="sm"
                icon="rotate"
                onPress={setDefaultRates}
              >
                Load Branch Defaults
              </Button>
              <Button
                variant="secondary"
                size="sm"
                icon="plus"
                onPress={() => enterEditMode(true)}
              >
                Create Custom Rates
              </Button>
            </View>
          </View>
        ) : (
          <>
            {/* Mode Filter Chips */}
            <View style={styles.modeFilterContainer}>
              <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.modeFilterScroll}>
                <TouchableOpacity
                  style={[styles.modeChip, rateActiveMode === 'ALL' && styles.modeChipActive]}
                  onPress={() => setRateActiveMode('ALL')}
                >
                  <Text style={[styles.modeChipText, rateActiveMode === 'ALL' && styles.modeChipTextActive]}>
                    All Modes ({rateRows.length})
                  </Text>
                </TouchableOpacity>
                {modesInRates.map(m => {
                  const count = rateRows.filter(r => r.MODE === m).length;
                  return (
                    <TouchableOpacity
                      key={m}
                      style={[styles.modeChip, rateActiveMode === m && styles.modeChipActive]}
                      onPress={() => setRateActiveMode(m)}
                    >
                      <Text style={[styles.modeChipText, rateActiveMode === m && styles.modeChipTextActive]}>
                        {m} ({count})
                      </Text>
                    </TouchableOpacity>
                  );
                })}
              </ScrollView>
            </View>

            {/* Read-only Mode & Weight Cards */}
            {displayedModes.map(modeName => {
              const modeRows = rateRows.filter(r => r.MODE === modeName);
              const shortCode = modeName.toLowerCase() === 'express' ? 'E' : modeName.toLowerCase() === 'premium' ? 'P' : (modeName.charAt(0) || 'M');

              return (
                <View key={modeName} style={styles.modeCard}>
                  {/* Mode Card Header */}
                  <View style={styles.modeCardHeader}>
                    <View style={styles.modeCardTitleWrap}>
                      <GradientGlyph name="airplane-takeoff" size={18} colors={['#9C2007', '#ef4444']} />
                      <Text style={styles.modeCardTitle}>{modeName} MODE</Text>
                      <View style={styles.modeShortPill}>
                        <Text style={styles.modeShortPillText}>{shortCode}</Text>
                      </View>
                    </View>
                    <View style={styles.modeTierCountBadge}>
                      <Text style={styles.modeTierCountText}>{modeRows.length} brackets</Text>
                    </View>
                  </View>

                  {/* Weight Bracket Cards */}
                  <View style={styles.weightCardList}>
                    {modeRows.map(rate => {
                      const uid = rate.UID || `${selected.CODE}${shortCode}${rate.WEIGHT}`;
                      const isBase = String(rate.WEIGHT) === '0.5';
                      const isAddl = String(rate.WEIGHT) === '0.5A';

                      return (
                        <View key={uid} style={styles.weightCard}>
                          {/* Weight Card Subheader */}
                          <View style={styles.weightCardHeader}>
                            <View style={styles.weightBadgeRow}>
                              <View style={[styles.weightPill, isBase ? styles.weightPillBase : (isAddl ? styles.weightPillAddl : styles.weightPillDyn)]}>
                                <Text style={styles.weightPillText}>
                                  {rate.WEIGHT} kg {isBase ? '(Base)' : isAddl ? '(Addl 0.5kg)' : ''}
                                </Text>
                              </View>
                              <Text style={styles.weightUidText}>UID: {uid}</Text>
                            </View>
                          </View>

                          {/* Zone Rate Display Grid (Read-only) */}
                          {isSimplified ? (
                            <View style={styles.simplifiedGrid}>
                              {SIMPLIFIED_ZONES.map(sz => {
                                const val = rate[`Z${sz.zones[0]}`];
                                const hasVal = val != null && val !== '';
                                return (
                                  <View key={sz.label} style={styles.simplifiedZoneCell}>
                                    <View style={[styles.zoneTag, { backgroundColor: sz.badgeBg }]}>
                                      <Text style={[styles.zoneTagText, { color: sz.badgeColor }]}>{sz.label}</Text>
                                      <Text style={styles.zoneTagSub}>(Z{sz.zones.join(',')})</Text>
                                    </View>
                                    <Text style={[styles.rateViewZoneVal, !hasVal && styles.rateViewZoneValEmpty]}>
                                      {hasVal ? `₹ ${val}` : '—'}
                                    </Text>
                                  </View>
                                );
                              })}
                            </View>
                          ) : (
                            <View style={styles.standardGrid}>
                              {Array.from({ length: 14 }, (_, i) => i + 1).map(zNum => {
                                const val = rate[`Z${zNum}`];
                                const hasVal = val != null && val !== '';
                                return (
                                  <View key={`Z${zNum}`} style={styles.standardZoneCell}>
                                    <Text style={styles.standardZoneLabel}>Z{zNum}</Text>
                                    <Text style={[styles.rateStandardViewVal, !hasVal && styles.rateStandardViewValEmpty]}>
                                      {hasVal ? `₹${val}` : '—'}
                                    </Text>
                                  </View>
                                );
                              })}
                            </View>
                          )}
                        </View>
                      );
                    })}
                  </View>
                </View>
              );
            })}

            {/* Bottom View Bar */}
            <View style={styles.rateCardBottomBar}>
              <Button
                variant="primary"
                size="md"
                icon="pen-to-square"
                onPress={() => enterEditMode(false)}
              >
                Edit Rate Card ({rateRows.length} Tiers)
              </Button>
            </View>
          </>
        )}
      </View>
    );
  };

  const renderRateCardEdit = () => {
    if (!selected) return null;
    const isSimplified = selected.RATE_LIST === 'SIMPLIFIED';

    const modesInRates = [...new Set(rateRows.map(r => r.MODE || 'EXPRESS'))];
    const displayedModes = rateActiveMode === 'ALL'
      ? modesInRates
      : modesInRates.filter(m => m === rateActiveMode);

    return (
      <View style={styles.rateCardContainer}>
        {/* Rate Card Header / Hero Card */}
        <View style={styles.rateCardHero}>
          <View style={styles.rateHeroRow}>
            <View style={{ flex: 1, minWidth: 160 }}>
              <Text style={styles.rateHeroTitle}>Edit Rates: {selected.B2B_NAME || selected.CODE}</Text>
              <Text style={styles.rateHeroSubtitle}>
                Code: <Text style={styles.clientCodeText}>{selected.CODE}</Text> · Branch: {selected.BRANCH || '—'}
              </Text>
            </View>
            <View style={styles.rateHeroBadges}>
              <View style={[styles.rateMatrixBadge, isSimplified ? styles.matrixSimplified : styles.matrixStandard]}>
                <Text style={[styles.rateMatrixBadgeText, isSimplified ? styles.matrixTextSimplified : styles.matrixTextStandard]}>
                  {isSimplified ? 'SIMPLIFIED (6 ZONES)' : 'STANDARD (14 ZONES)'}
                </Text>
              </View>
              <View style={styles.rateEditBadge}>
                <Text style={styles.rateEditBadgeText}>EDITING</Text>
              </View>
              <View style={styles.rateCountBadge}>
                <Text style={styles.rateCountBadgeText}>{rateRows.length} Tiers</Text>
              </View>
            </View>
          </View>

          {/* Quick actions row */}
          <View style={styles.rateHeroActions}>
            <Button
              variant="secondary"
              size="sm"
              icon="xmark"
              onPress={cancelEditMode}
            >
              Discard Changes
            </Button>
            <Button
              variant="secondary"
              size="sm"
              icon="rotate"
              onPress={setDefaultRates}
            >
              Load Defaults
            </Button>
            <Button
              variant="primary"
              size="sm"
              icon="check"
              loading={saving}
              onPress={saveRates}
            >
              Save Rates
            </Button>
          </View>
        </View>

        {/* Mode Filter Chips */}
        <View style={styles.modeFilterContainer}>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.modeFilterScroll}>
            <TouchableOpacity
              style={[styles.modeChip, rateActiveMode === 'ALL' && styles.modeChipActive]}
              onPress={() => setRateActiveMode('ALL')}
            >
              <Text style={[styles.modeChipText, rateActiveMode === 'ALL' && styles.modeChipTextActive]}>
                All Modes ({rateRows.length})
              </Text>
            </TouchableOpacity>
            {modesInRates.map(m => {
              const count = rateRows.filter(r => r.MODE === m).length;
              return (
                <TouchableOpacity
                  key={m}
                  style={[styles.modeChip, rateActiveMode === m && styles.modeChipActive]}
                  onPress={() => setRateActiveMode(m)}
                >
                  <Text style={[styles.modeChipText, rateActiveMode === m && styles.modeChipTextActive]}>
                    {m} ({count})
                  </Text>
                </TouchableOpacity>
              );
            })}
          </ScrollView>
        </View>

        {/* Mode & Weight Cards */}
        {displayedModes.map(modeName => {
          const modeRows = rateRows.filter(r => r.MODE === modeName);
          const isExpressOrPrem = modeName.toLowerCase() === 'express' || modeName.toLowerCase() === 'premium';
          const shortCode = modeName.toLowerCase() === 'express' ? 'E' : modeName.toLowerCase() === 'premium' ? 'P' : (modeName.charAt(0) || 'M');

          return (
            <View key={modeName} style={styles.modeCard}>
              {/* Mode Card Header */}
              <View style={styles.modeCardHeader}>
                <View style={styles.modeCardTitleWrap}>
                  <GradientGlyph name="airplane-takeoff" size={18} colors={['#9C2007', '#ef4444']} />
                  <Text style={styles.modeCardTitle}>{modeName} MODE</Text>
                  <View style={styles.modeShortPill}>
                    <Text style={styles.modeShortPillText}>{shortCode}</Text>
                  </View>
                </View>
                <TouchableOpacity
                  style={styles.addWeightBtn}
                  onPress={() => {
                    const existingWeights = modeRows.map(r => String(r.WEIGHT));
                    const pool = isExpressOrPrem ? STATIC_WEIGHTS : DYNAMIC_WEIGHTS;
                    const nextW = pool.find(w => !existingWeights.includes(w)) || `${parseFloat(pool[pool.length - 1] || '10') + 5}`;
                    addWeightBracket(modeName, shortCode, nextW);
                  }}
                >
                  <Icon name="plus" size={14} color="#059669" />
                  <Text style={styles.addWeightBtnText}>Add Weight</Text>
                </TouchableOpacity>
              </View>

              {/* Weight Bracket Cards */}
              <View style={styles.weightCardList}>
                {modeRows.map(rate => {
                  const uid = rate.UID || `${selected.CODE}${shortCode}${rate.WEIGHT}`;
                  const isBase = String(rate.WEIGHT) === '0.5';
                  const isAddl = String(rate.WEIGHT) === '0.5A';

                  return (
                    <View key={uid} style={styles.weightCard}>
                      {/* Weight Card Subheader */}
                      <View style={styles.weightCardHeader}>
                        <View style={styles.weightBadgeRow}>
                          <View style={[styles.weightPill, isBase ? styles.weightPillBase : (isAddl ? styles.weightPillAddl : styles.weightPillDyn)]}>
                            <Text style={styles.weightPillText}>
                              {rate.WEIGHT} kg {isBase ? '(Base)' : isAddl ? '(Addl 0.5kg)' : ''}
                            </Text>
                          </View>
                          <Text style={styles.weightUidText}>UID: {uid}</Text>
                        </View>
                        <TouchableOpacity
                          style={styles.removeWeightBtn}
                          onPress={() => removeWeightBracket(uid)}
                        >
                          <Icon name="trash-can" size={14} color="#ef4444" />
                        </TouchableOpacity>
                      </View>

                      {/* Zone Rate Input Cards */}
                      {isSimplified ? (
                        <View style={styles.simplifiedGrid}>
                          {SIMPLIFIED_ZONES.map(sz => {
                            const currentVal = rate[`Z${sz.zones[0]}`] != null ? String(rate[`Z${sz.zones[0]}`]) : '';
                            return (
                              <View key={sz.label} style={styles.simplifiedZoneCell}>
                                <View style={[styles.zoneTag, { backgroundColor: sz.badgeBg }]}>
                                  <Text style={[styles.zoneTagText, { color: sz.badgeColor }]}>{sz.label}</Text>
                                  <Text style={styles.zoneTagSub}>(Z{sz.zones.join(', Z')})</Text>
                                </View>
                                <View style={styles.zoneInputWrap}>
                                  <Text style={styles.rupeeSymbol}>₹</Text>
                                  <TextInput
                                    style={styles.rateNumberInput}
                                    value={currentVal}
                                    placeholder="0"
                                    placeholderTextColor="#94a3b8"
                                    keyboardType="numeric"
                                    onChangeText={val => handleRateFieldChange(uid, 'SIMPLIFIED_ZONE', { zones: sz.zones, rate: val })}
                                  />
                                </View>
                              </View>
                            );
                          })}
                        </View>
                      ) : (
                        <View style={styles.standardGrid}>
                          {Array.from({ length: 14 }, (_, i) => i + 1).map(zNum => {
                            const zKey = `Z${zNum}`;
                            const currentVal = rate[zKey] != null ? String(rate[zKey]) : '';
                            return (
                              <View key={zKey} style={styles.standardZoneCell}>
                                <Text style={styles.standardZoneLabel}>Z{zNum}</Text>
                                <View style={styles.standardInputWrap}>
                                  <Text style={styles.rupeeSymbolSmall}>₹</Text>
                                  <TextInput
                                    style={styles.standardRateInput}
                                    value={currentVal}
                                    placeholder="0"
                                    placeholderTextColor="#94a3b8"
                                    keyboardType="numeric"
                                    onChangeText={val => handleRateFieldChange(uid, zKey, val)}
                                  />
                                </View>
                              </View>
                            );
                          })}
                        </View>
                      )}
                    </View>
                  );
                })}
              </View>
            </View>
          );
        })}

        {/* Bottom Save Bar */}
        <View style={styles.rateCardBottomBar}>
          <Button
            variant="secondary"
            size="md"
            onPress={cancelEditMode}
          >
            Discard Changes
          </Button>
          <Button
            variant="primary"
            size="md"
            icon="check"
            loading={saving}
            onPress={saveRates}
          >
            Save All Rates ({rateRows.length} Tiers)
          </Button>
        </View>
      </View>
    );
  };

  const renderRateCard = () => {
    if (!selected) return null;
    return rateMode === 'EDIT' ? renderRateCardEdit() : renderRateCardView();
  };

  const renderDetails = () => {
    if (!selected) return <View style={styles.empty}><Text style={styles.emptyText}>Select an item to view details.</Text></View>;
    if (activeTile === 'clients' && editingRates) {
      return renderRateCard();
    }
    if (activeTile === 'registrations') {
      return (
        <View style={styles.detailCard}>
          <Text style={styles.detailHeading}>{displayValue(selected.USER || selected.EMAIL)}</Text>
          {Object.entries(selected).filter(([key]) => !['PASS', 'RESET_TOKEN', 'id', 'created', 'updated'].includes(key)).map(([key, value]) => (
            <View style={styles.detailPair} key={key}>
              <Text style={styles.detailKey}>{key}</Text>
              <Text style={styles.detailValue}>{displayValue(value)}</Text>
            </View>
          ))}
          {can(role, 'ADMIN') && (
            <View style={styles.formActions}>
              <Button
                variant="danger"
                size="md"
                onPress={async () => {
                  try {
                    await apiCall('/api/declineRegistration', { record_id: selected.id });
                    setMessage('Registration declined.');
                    await reload();
                    setSelected(null);
                  } catch (e) {
                    setMessage(e.message);
                  }
                }}
              >
                Decline
              </Button>
              <Button
                variant="primary"
                size="md"
                icon="check"
                onPress={async () => {
                  try {
                    const sudoToken = await getSudoToken();
                    const fields = { ...selected };
                    delete fields.id; delete fields.created; delete fields.updated; delete fields.PASS; delete fields.RESET_TOKEN;
                    await apiCall('/api/approveRegistration', { record_id: selected.id, sudo_token: sudoToken, fields });
                    setMessage('Registration approved.');
                    await reload();
                    setSelected(null);
                  } catch (e) {
                    setMessage(e.message);
                  }
                }}
              >
                Quick approve
              </Button>
            </View>
          )}
        </View>
      );
    }
    if (activeTile === 'attendance' || activeTile === 'shifts') {
      return (
        <View style={styles.detailCard}>
          <View style={styles.detailHeaderRow}>
            <GradientGlyph name="account-multiple" size={30} colors={['#f59e0b', '#d97706']} />
            <View style={styles.detailHeaderText}>
              <Text style={styles.detailHeading}>{displayValue(selected.STAFF_NAME || selected.STAFF_CODE)}</Text>
              <Text style={styles.detailDescription}>{displayValue(selected.BRANCH)} · {activeTile === 'shifts' ? 'Shifts & leaves' : 'Today attendance'}</Text>
            </View>
          </View>
          <Button
            variant="primary"
            size="md"
            icon="pen-to-square"
            onPress={() => startForm(selected)}
          >
            {activeTile === 'shifts' ? 'Record shift / leave' : 'Record attendance'}
          </Button>
        </View>
      );
    }
    if (activeTile === 'services') {
      return (
        <View style={styles.detailCard}>
          <View style={styles.detailHeaderRow}>
            <GradientGlyph name={selected.icon} size={30} colors={[ADMIN.from, ADMIN.to]} />
            <View style={styles.detailHeaderText}>
              <Text style={styles.detailHeading}>{selected.name}</Text>
              <Text style={styles.detailDescription}>{selected.desc}</Text>
            </View>
          </View>
          <Text style={styles.detailRow}>Status: {displayValue(selected.status)}{selected.latency_ms != null ? ` · ${selected.latency_ms}ms` : ''}</Text>
          <View style={styles.serviceActions}>
            <Button variant="secondary" size="sm" onPress={() => runServiceAction('ping')} disabled={saving}>Ping</Button>
            {selected.id === 'tracking' && <Button variant="secondary" size="sm" onPress={() => runServiceAction('worker')} disabled={saving}>Run worker</Button>}
            {(selected.id === 'render' || selected.id === 'whatsapp') && <Button variant="secondary" size="sm" onPress={() => runServiceAction('restart')} disabled={saving}>Restart</Button>}
            {selected.id === 'whatsapp' && (
              <>
                <Button variant="secondary" size="sm" onPress={() => runServiceAction('waStatus')} disabled={saving}>WA status</Button>
                <Button variant="danger" size="sm" onPress={() => runServiceAction('waLogout')} disabled={saving}>WA logout</Button>
              </>
            )}
            <Button variant="secondary" size="sm" onPress={loadServiceLogs} disabled={serviceLogLoading}>{serviceLogLoading ? 'Loading…' : 'View logs'}</Button>
            <Button variant="secondary" size="sm" onPress={() => openTile('services')}>Refresh statuses</Button>
          </View>
          {serviceLog ? <ScrollView style={styles.serviceLog}><Text style={styles.serviceLogText}>{JSON.stringify(serviceLog, null, 2)}</Text></ScrollView> : null}
        </View>
      );
    }
    if (activeTile === 'clients') return renderClientDetails();
    if (activeTile === 'branches') return renderBranchDetails();
    if (activeTile === 'users') return renderUserDetails();
    if (activeTile === 'carriers') return renderCarrierDetails();
    return (
      <View style={styles.detailCard}>
        <View style={styles.detailHeader}>
          <Text style={styles.detailHeading} numberOfLines={1}>{displayValue(keyFor(activeTile, selected))}</Text>
          <View style={styles.headerButtons}>
            {FORM_FIELDS[activeTile] && can(role, activeTile === 'clients' || activeTile === 'branches' || activeTile === 'staff' || activeTile === 'holidays' || activeTile === 'users' ? 'ADMIN' : 'MASTER') && (
              <Button variant="secondary" size="sm" icon="pen-to-square" onPress={() => startForm(selected)}>
                Edit
              </Button>
            )}
            {FORM_FIELDS[activeTile] && can(role, activeTile === 'users' || activeTile === 'clients' || activeTile === 'staff' || activeTile === 'holidays' ? 'ADMIN' : 'MASTER') && (
              <Button variant="danger" size="sm" icon="trash-can" onPress={() => deleteRecord(selected)}>
                Delete
              </Button>
            )}
          </View>
        </View>
        {Object.entries(selected).filter(([key]) => !SENSITIVE_OR_INTERNAL_KEYS.includes(key)).map(([key, value]) => (
          <View style={styles.detailPair} key={key}>
            <Text style={styles.detailKey}>{humanizeFieldLabel(key)}</Text>
            <Text style={styles.detailValue}>{formatFieldValue(key, value)}</Text>
          </View>
        ))}
      </View>
    );
  };

  const renderUserDetails = () => {
    const u = selected;
    if (!u) return null;
    const is2faActive = u.IS_TOTP_ENABLED === true || u.IS_TOTP_ENABLED === 'true' || u.IS_TOTP_ENABLED === 1 || u.IS_TOTP_ENABLED === '1';
    const isCascadedBlocked = u.CASCADED_BLOCK === true || u.CASCADED_BLOCK === 'true' || u.CASCADED_BLOCK === 1 || u.CASCADED_BLOCK === '1';

    return (
      <View style={styles.detailCard}>
        {/* User Detail Header */}
        <View style={styles.detailHeader}>
          <View style={styles.detailHeaderText}>
            <Text style={styles.detailHeading} numberOfLines={1}>{u.NAME || u.USER}</Text>
            <View style={styles.clientBadgeWrap}>
              <Text style={[styles.badge, u.STATUS === 'ACTIVE' ? styles.good : styles.neutral]}>
                {u.STATUS || 'ACTIVE'}
              </Text>
              <Text style={[styles.badge, styles.roleBadge]}>
                {u.ROLE || 'CLIENT'}
              </Text>
              {u.BRANCH ? (
                <Text style={[styles.badge, styles.branchBadge]}>
                  {u.BRANCH}
                </Text>
              ) : null}
              <Text style={[styles.badge, is2faActive ? styles.good : styles.neutral]}>
                {is2faActive ? '2FA Active' : '2FA Off'}
              </Text>
            </View>
          </View>
          <View style={styles.headerButtons}>
            {can(role, 'ADMIN') && (
              <Button
                variant="secondary"
                size="sm"
                icon="pen-to-square"
                onPress={() => startForm(u)}
              >
                Edit
              </Button>
            )}
            {can(role, 'ADMIN') && (
              <Button
                variant="danger"
                size="sm"
                icon="trash-can"
                onPress={() => deleteRecord(u)}
              >
                Delete
              </Button>
            )}
          </View>
        </View>

        {/* Section 1: Account & Profile */}
        <View style={styles.clientSectionCard}>
          <Text style={styles.sectionHeaderTitle}>Account & Profile</Text>
          <View style={styles.clientGrid2}>
            <View style={styles.clientGridItem}>
              <Text style={styles.detailKey}>Username</Text>
              <Text style={styles.detailValue}>{u.USER || '—'}</Text>
            </View>
            <View style={styles.clientGridItem}>
              <Text style={styles.detailKey}>Full Name</Text>
              <Text style={styles.detailValue}>{u.NAME || '—'}</Text>
            </View>
            <View style={styles.clientGridItem}>
              <Text style={styles.detailKey}>Role</Text>
              <Text style={styles.detailValue}>{u.ROLE || 'CLIENT'}</Text>
            </View>
            <View style={styles.clientGridItem}>
              <Text style={styles.detailKey}>Status</Text>
              <Text style={styles.detailValue}>{u.STATUS || 'ACTIVE'}</Text>
            </View>
          </View>
        </View>

        {/* Section 2: Contact & Access Control */}
        <View style={[styles.clientSectionCard, { marginTop: 12 }]}>
          <Text style={styles.sectionHeaderTitle}>Contact & Access Control</Text>
          <View style={styles.clientGrid2}>
            <View style={styles.clientGridItem}>
              <Text style={styles.detailKey}>Email Address</Text>
              <Text style={styles.detailValue}>{u.EMAIL || '—'}</Text>
            </View>
            <View style={styles.clientGridItem}>
              <Text style={styles.detailKey}>Mobile Number</Text>
              <Text style={styles.detailValue}>{u.MOBILE || '—'}</Text>
            </View>
            <View style={styles.clientGridItem}>
              <Text style={styles.detailKey}>Assigned Branch</Text>
              <Text style={styles.detailValue}>{u.BRANCH || '—'}</Text>
            </View>
            <View style={styles.clientGridItem}>
              <Text style={styles.detailKey}>Client Code</Text>
              <Text style={styles.detailValue}>{u.CODE || '—'}</Text>
            </View>
            <View style={styles.clientGridItem}>
              <Text style={styles.detailKey}>Column Filter</Text>
              <Text style={styles.detailValue}>{u.COL_FILTER || '—'}</Text>
            </View>
            <View style={styles.clientGridItem}>
              <Text style={styles.detailKey}>Filter Value</Text>
              <Text style={styles.detailValue}>{u.FILTER_VALUE || '—'}</Text>
            </View>
          </View>
        </View>

        {/* Section 3: Security & 2FA */}
        <View style={[styles.clientSectionCard, { marginTop: 12 }]}>
          <Text style={styles.sectionHeaderTitle}>Security & Audit</Text>
          <View style={styles.clientGrid2}>
            <View style={styles.clientGridItem}>
              <Text style={styles.detailKey}>Two-Factor Auth (2FA)</Text>
              <Text style={[styles.detailValue, { fontWeight: '700', color: is2faActive ? '#166534' : '#64748b' }]}>
                {is2faActive ? 'Enabled (2FA Active)' : 'Disabled'}
              </Text>
            </View>
            <View style={styles.clientGridItem}>
              <Text style={styles.detailKey}>Cascaded Block</Text>
              <Text style={styles.detailValue}>{isCascadedBlocked ? 'Blocked (Cascaded)' : 'No'}</Text>
            </View>
            {(u.created || u.created_at) ? (
              <View style={styles.clientGridItem}>
                <Text style={styles.detailKey}>Created At</Text>
                <Text style={styles.detailValue}>{fmtDate(u.created || u.created_at, 'full')}</Text>
              </View>
            ) : null}
            {(u.updated || u.updated_at) ? (
              <View style={styles.clientGridItem}>
                <Text style={styles.detailKey}>Updated At</Text>
                <Text style={styles.detailValue}>{fmtDate(u.updated || u.updated_at, 'full')}</Text>
              </View>
            ) : null}
          </View>
        </View>
      </View>
    );
  };

  const renderUserForm = () => {
    return (
      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={styles.formWrap}>
        <ScrollView
          keyboardShouldPersistTaps="handled"
          contentContainerStyle={{ paddingBottom: 60 }}
          automaticallyAdjustKeyboardInsets={true}
        >
          <View style={styles.formSectionCard}>
            <Text style={styles.sectionHeaderTitle}>{selected ? 'Edit User' : 'New User'}</Text>
            <View style={styles.formRow2}>
              <View style={styles.formCol}>
                <Text style={styles.fieldLabel}>Username*</Text>
                <TextInput
                  style={[styles.input, selected && styles.readOnlyInput]}
                  value={String(form.USER || '')}
                  onChangeText={val => setForm(c => ({ ...c, USER: val }))}
                  placeholder="e.g. john_doe"
                  autoCapitalize="none"
                  editable={!selected}
                />
              </View>
              <View style={styles.formCol}>
                <Text style={styles.fieldLabel}>Full Name*</Text>
                <TextInput
                  style={styles.input}
                  value={String(form.NAME || '')}
                  onChangeText={val => setForm(c => ({ ...c, NAME: val }))}
                  placeholder="e.g. John Doe"
                  autoCapitalize="words"
                />
              </View>
            </View>

            <View style={styles.formRow2}>
              <View style={styles.formCol}>
                <Text style={styles.fieldLabel}>Email</Text>
                <TextInput
                  style={styles.input}
                  value={String(form.EMAIL || '')}
                  onChangeText={val => setForm(c => ({ ...c, EMAIL: val.trim().toLowerCase() }))}
                  placeholder="user@example.com"
                  keyboardType="email-address"
                  autoCapitalize="none"
                />
              </View>
              <View style={styles.formCol}>
                <Text style={styles.fieldLabel}>Mobile (10/12 Digits)</Text>
                <TextInput
                  style={styles.input}
                  value={String(form.MOBILE || '')}
                  onChangeText={val => setForm(c => ({ ...c, MOBILE: val.replace(/[^0-9]/g, '') }))}
                  placeholder="91XXXXXXXXXX"
                  keyboardType="phone-pad"
                  maxLength={12}
                />
              </View>
            </View>

            <View style={styles.formRow2}>
              <View style={styles.formCol}>
                <Dropdown
                  label="Role*"
                  value={form.ROLE || 'CLIENT'}
                  options={assignableRoles}
                  onChange={v => setForm(c => ({ ...c, ROLE: v }))}
                />
              </View>
              <View style={styles.formCol}>
                <Dropdown
                  label="Status"
                  value={form.STATUS || 'ACTIVE'}
                  options={USER_STATUS_OPTIONS}
                  onChange={v => setForm(c => ({ ...c, STATUS: v }))}
                />
              </View>
            </View>

            <View style={styles.formRow2}>
              <View style={styles.formCol}>
                <Text style={styles.fieldLabel}>Branch (3 Letters)</Text>
                <TextInput
                  style={styles.input}
                  value={String(form.BRANCH || '')}
                  onChangeText={val => setForm(c => ({ ...c, BRANCH: val.toUpperCase() }))}
                  placeholder="e.g. DDN"
                  maxLength={3}
                  autoCapitalize="characters"
                />
              </View>
              <View style={styles.formCol}>
                <Text style={styles.fieldLabel}>Client Code (4 Letters)</Text>
                <TextInput
                  style={styles.input}
                  value={String(form.CODE || '')}
                  onChangeText={val => setForm(c => ({ ...c, CODE: val.toUpperCase() }))}
                  placeholder="e.g. AGWL"
                  maxLength={4}
                  autoCapitalize="characters"
                />
              </View>
            </View>

            <View style={styles.formRow2}>
              <View style={styles.formCol}>
                <Text style={styles.fieldLabel}>Column Filter</Text>
                <TextInput
                  style={styles.input}
                  value={String(form.COL_FILTER || '')}
                  onChangeText={val => setForm(c => ({ ...c, COL_FILTER: val.toUpperCase() }))}
                  placeholder="e.g. BRANCH or CODE"
                  autoCapitalize="characters"
                />
              </View>
              <View style={styles.formCol}>
                <Text style={styles.fieldLabel}>Filter Value</Text>
                <TextInput
                  style={styles.input}
                  value={String(form.FILTER_VALUE || '')}
                  onChangeText={val => setForm(c => ({ ...c, FILTER_VALUE: val.toUpperCase() }))}
                  placeholder="e.g. DDN or AGWL"
                  autoCapitalize="characters"
                />
              </View>
            </View>
          </View>
          <View style={styles.formActions}>
            <Button
              variant="secondary"
              size="md"
              onPress={() => {
                setShowForm(false);
                if (!selected) setMobileDetailVisible(false);
              }}
            >
              Cancel
            </Button>
            <Button variant="primary" size="md" icon="check" loading={saving} onPress={saveRecord}>
              Save User
            </Button>
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    );
  };

  const renderBranchDetails = () => {
    if (!selected) return <View style={styles.empty}><Text style={styles.emptyText}>Select a branch to view details.</Text></View>;
    const b = selected;
    const isOverLimit = b.STATUS === 'Over Limit' || b.STATUS === 'OVER_LIMIT';
    const isInactiveOrClosed = b.BRANCH_STATUS === 'Inactive' || b.BRANCH_STATUS === 'Closed' || b.STATUS === 'Inactive' || b.STATUS === 'Closed';
    const statusStyle = isInactiveOrClosed ? styles.dangerBadge : (isOverLimit ? styles.warningBadge : styles.good);

    return (
      <View style={styles.clientDetailWrap}>
        {/* Header Card */}
        <View style={styles.clientHeaderCard}>
          <View style={styles.clientHeaderRow}>
            <View style={{ flex: 1 }}>
              <Text style={styles.clientTitle}>{displayValue(b.BRANCH_NAME || b.BRANCH_CODE)}</Text>
              <Text style={styles.clientSubtitle}>Code: <Text style={styles.clientCodeText}>{b.BRANCH_CODE || '—'}</Text> · City: {b.BRANCH_CITY || '—'}</Text>
            </View>
            <View style={styles.clientBadgeWrap}>
              <Text style={[styles.badge, statusStyle]}>
                {b.STATUS || b.BRANCH_STATUS || 'Active'}
              </Text>
              {b.BRANCH_MANAGER ? (
                <Text style={[styles.badge, styles.branchBadge]}>
                  Mgr: {b.BRANCH_MANAGER}
                </Text>
              ) : null}
            </View>
          </View>

          {/* Action buttons */}
          <View style={styles.clientActionRow}>
            {can(role, 'ADMIN') && (
              <Button
                variant="primary"
                size="sm"
                icon="pen-to-square"
                onPress={() => startForm(b)}
              >
                Edit Branch
              </Button>
            )}
            {can(role, 'ADMIN') && (
              <Button
                variant="danger"
                size="sm"
                icon="trash-can"
                onPress={() => deleteRecord(b)}
              >
                Delete
              </Button>
            )}
          </View>
        </View>

        {/* Section 1: Overview & Management */}
        <View style={styles.clientSectionCard}>
          <Text style={styles.sectionHeaderTitle}>Overview & Management</Text>
          <View style={styles.clientGrid2}>
            <View style={styles.clientGridItem}>
              <Text style={styles.detailKey}>Branch Code</Text>
              <Text style={styles.detailValue}>{b.BRANCH_CODE || '—'}</Text>
            </View>
            <View style={styles.clientGridItem}>
              <Text style={styles.detailKey}>Branch Name</Text>
              <Text style={styles.detailValue}>{b.BRANCH_NAME || '—'}</Text>
            </View>
            <View style={styles.clientGridItem}>
              <Text style={styles.detailKey}>Branch Manager</Text>
              <Text style={styles.detailValue}>{b.BRANCH_MANAGER || '—'}</Text>
            </View>
            <View style={styles.clientGridItem}>
              <Text style={styles.detailKey}>Manager Phone</Text>
              <Text style={styles.detailValue}>{b.BRANCH_MANAGER_PHONE || '—'}</Text>
            </View>
            <View style={styles.clientGridItem}>
              <Text style={styles.detailKey}>Branch Mobile</Text>
              <Text style={styles.detailValue}>{b.BRANCH_MOBILE || '—'}</Text>
            </View>
            <View style={styles.clientGridItem}>
              <Text style={styles.detailKey}>Branch Email</Text>
              <Text style={styles.detailValue}>{b.BRANCH_EMAIL || '—'}</Text>
            </View>
            <View style={styles.clientGridItem}>
              <Text style={styles.detailKey}>Operating Hours</Text>
              <Text style={styles.detailValue}>{(b.BRANCH_OPEN_TIME || '09:00') + ' – ' + (b.BRANCH_CLOSE_TIME || '20:00')}</Text>
            </View>
            <View style={styles.clientGridItem}>
              <Text style={styles.detailKey}>Configured Status</Text>
              <Text style={styles.detailValue}>{b.BRANCH_STATUS || 'Active'}</Text>
            </View>
          </View>
        </View>

        {/* Write-Only API & SMTP Credentials (Admin only) */}
        {can(role, 'ADMIN') && b?.id ? (
          <BranchSecretsCard
            branch={b}
            apiBase={apiBase}
            token={token}
            getWriteToken={(scopeId, label) => getGenericWriteToken('branches', scopeId, label)}
          />
        ) : null}

        {/* Section 2: Location & Tax Registration */}
        <View style={styles.clientSectionCard}>
          <Text style={styles.sectionHeaderTitle}>Location & Tax Registration</Text>
          <View style={styles.detailPair}>
            <Text style={styles.detailKey}>Address</Text>
            <Text style={styles.detailValue}>{b.BRANCH_ADDRESS || '—'}</Text>
          </View>
          <View style={styles.detailPair}>
            <Text style={styles.detailKey}>Landmark</Text>
            <Text style={styles.detailValue}>{b.BRANCH_LANDMARK || '—'}</Text>
          </View>
          <View style={styles.clientGrid2}>
            <View style={styles.clientGridItem}>
              <Text style={styles.detailKey}>Pincode</Text>
              <Text style={styles.detailValue}>{b.BRANCH_PINCODE || '—'}</Text>
            </View>
            <View style={styles.clientGridItem}>
              <Text style={styles.detailKey}>City / State</Text>
              <Text style={styles.detailValue}>{[b.BRANCH_CITY, b.BRANCH_STATE].filter(Boolean).join(', ') || '—'} {b.CODE_STATE ? `(${b.CODE_STATE})` : ''}</Text>
            </View>
            <View style={styles.clientGridItem}>
              <Text style={styles.detailKey}>GSTIN</Text>
              <Text style={styles.detailValue}>{b.BRANCH_GSTIN || '—'}</Text>
            </View>
            <View style={styles.clientGridItem}>
              <Text style={styles.detailKey}>GST Code</Text>
              <Text style={styles.detailValue}>{b.GST_CODE || '—'}</Text>
            </View>
            <View style={styles.clientGridItem}>
              <Text style={styles.detailKey}>PAN</Text>
              <Text style={styles.detailValue}>{b.BRANCH_PAN || '—'}</Text>
            </View>
            <View style={styles.clientGridItem}>
              <Text style={styles.detailKey}>GPS Coordinates</Text>
              <Text style={styles.detailValue}>{b.BRANCH_GEO_TEG || '—'}</Text>
            </View>
            {b.BRANCH_GEO_TEG ? (
              <View style={styles.clientGridItemFull}>
                <Text style={styles.detailKey}>Address from Coordinates</Text>
                <Text style={styles.detailValue}>{resolvedGeoAddress || 'Resolving coordinates…'}</Text>
                {resolvedGeoAddress ? (
                  <View style={styles.gpsAddressCard}>
                    <Text style={styles.gpsAddressLabel}>📍 Live Reverse Geocoded Address</Text>
                    <Text style={styles.gpsAddressText}>{resolvedGeoAddress}</Text>
                  </View>
                ) : null}
              </View>
            ) : null}
          </View>
        </View>

        {/* Section 3: Credit Exposure & Limits */}
        <View style={styles.clientSectionCard}>
          <Text style={styles.sectionHeaderTitle}>Credit Exposure & Limits</Text>
          <View style={styles.chargeGrid}>
            <View style={styles.chargePill}>
              <Text style={styles.chargeLabel}>Credit Limit</Text>
              <Text style={styles.chargeValue}>₹{Number(b.CREDIT_LIMIT || 0).toLocaleString()}</Text>
            </View>
            <View style={styles.chargePill}>
              <Text style={styles.chargeLabel}>Cross Limit</Text>
              <Text style={styles.chargeValue}>₹{Number(b.CROSS_LIMIT || 0).toLocaleString()}</Text>
            </View>
            <View style={styles.chargePill}>
              <Text style={styles.chargeLabel}>Used Limit</Text>
              <Text style={styles.chargeValue}>₹{Number(b.USED_LIMIT || 0).toLocaleString()}</Text>
            </View>
            <View style={styles.chargePill}>
              <Text style={styles.chargeLabel}>Unbilled Usage</Text>
              <Text style={styles.chargeValue}>₹{Number(b.UNBILLED_USAGE || 0).toLocaleString()}</Text>
            </View>
            <View style={styles.chargePill}>
              <Text style={styles.chargeLabel}>Crossover Balance</Text>
              <Text style={styles.chargeValue}>₹{Number(b.CROSSOVER || 0).toLocaleString()}</Text>
            </View>
            <View style={styles.chargePill}>
              <Text style={styles.chargeLabel}>Operational Status</Text>
              <Text style={[styles.chargeValue, { color: isInactiveOrClosed ? '#b91c1c' : '#166534' }]}>{b.STATUS || b.BRANCH_STATUS || 'Active'}</Text>
            </View>
          </View>
        </View>

        {/* Section 4: Banking & Treasury Integration */}
        <View style={styles.clientSectionCard}>
          <Text style={styles.sectionHeaderTitle}>Banking &amp; Treasury Integration</Text>
          <View style={styles.clientGrid2}>
            <View style={styles.clientGridItem}>
              <Text style={styles.detailKey}>Bank Name</Text>
              <Text style={styles.detailValue}>{b.BRANCH_BANK_NAME || '—'}</Text>
            </View>
            <View style={styles.clientGridItem}>
              <Text style={styles.detailKey}>Account Number</Text>
              <Text style={styles.detailValue}>{b.BRANCH_BANK_AC || '—'}</Text>
            </View>
            <View style={styles.clientGridItem}>
              <Text style={styles.detailKey}>IFSC Code</Text>
              <Text style={styles.detailValue}>{b.BRANCH_IFSC || '—'}</Text>
            </View>
            <View style={styles.clientGridItem}>
              <Text style={styles.detailKey}>UPI ID</Text>
              <Text style={styles.detailValue}>{b.BRANCH_UPI || '—'}</Text>
            </View>
            <View style={styles.clientGridItem}>
              <Text style={styles.detailKey}>UPI Account Name</Text>
              <Text style={styles.detailValue}>{b.BRANCH_UPI_NAME || '—'}</Text>
            </View>
            <View style={styles.clientGridItem}>
              <Text style={styles.detailKey}>Counter Cash in Hand</Text>
              <Text style={[styles.detailValue, { fontWeight: '800', color: COLORS.primary }]}>₹{Number(b.CASH_IN_HAND || 0).toLocaleString()}</Text>
            </View>
            {b.ENTITY_ID ? (
              <View style={styles.clientGridItem}>
                <Text style={styles.detailKey}>Accounting Entity ID</Text>
                <Text style={styles.detailValue}>#{b.ENTITY_ID}</Text>
              </View>
            ) : null}
            {b.BANK_AC_ID ? (
              <View style={styles.clientGridItem}>
                <Text style={styles.detailKey}>Bank Account ID</Text>
                <Text style={styles.detailValue}>#{b.BANK_AC_ID}</Text>
              </View>
            ) : null}
            {b.CASH_AC_ID ? (
              <View style={styles.clientGridItem}>
                <Text style={styles.detailKey}>Cash Account ID</Text>
                <Text style={styles.detailValue}>#{b.CASH_AC_ID}</Text>
              </View>
            ) : null}
            {(b.created || b.created_at) ? (
              <View style={styles.clientGridItem}>
                <Text style={styles.detailKey}>Created At</Text>
                <Text style={styles.detailValue}>{fmtDate(b.created || b.created_at, 'full')}</Text>
              </View>
            ) : null}
            {(b.updated || b.updated_at) ? (
              <View style={styles.clientGridItem}>
                <Text style={styles.detailKey}>Updated At</Text>
                <Text style={styles.detailValue}>{fmtDate(b.updated || b.updated_at, 'full')}</Text>
              </View>
            ) : null}
          </View>
        </View>
      </View>
    );
  };

  const renderCarrierDetails = () => {
    if (!selected) return <View style={styles.empty}><Text style={styles.emptyText}>Select a carrier to view details.</Text></View>;
    const c = selected;
    const isRcm = c.IS_RCM === 'Y' || c.IS_RCM === true;
    const accountCode = c.ACCOUNT_CODE || '—';

    return (
      <View style={styles.clientDetailWrap}>
        {/* Header Card */}
        <View style={styles.clientHeaderCard}>
          <View style={styles.clientHeaderRow}>
            <View style={{ flex: 1 }}>
              <Text style={styles.clientTitle}>{displayValue(c.COMPANY_NAME || c.COMPANY_CODE)}</Text>
              <Text style={styles.clientSubtitle}>Code: <Text style={styles.clientCodeText}>{c.COMPANY_CODE || '—'}</Text> · City: {c.COMPANY_CITY || '—'}</Text>
            </View>
            <View style={styles.clientBadgeWrap}>
              {c.ACCOUNT_CODE ? (
                <Text style={[styles.badge, { backgroundColor: '#f3e8ff', color: '#7e22ce', borderColor: '#d8b4fe' }]}>
                  A/P #{c.ACCOUNT_CODE}
                </Text>
              ) : null}
              {isRcm ? (
                <Text style={[styles.badge, styles.warningBadge]}>
                  RCM
                </Text>
              ) : null}
              {c.GSTIN ? (
                <Text style={[styles.badge, styles.good]}>
                  GSTIN Reg.
                </Text>
              ) : null}
            </View>
          </View>

          {/* Action buttons */}
          <View style={styles.clientActionRow}>
            {can(role, 'ADMIN') && (
              <Button
                variant="primary"
                size="sm"
                icon="pen-to-square"
                onPress={() => startForm(c)}
              >
                Edit Carrier
              </Button>
            )}
            {can(role, 'MASTER') && (
              <Button
                variant="danger"
                size="sm"
                icon="trash-can"
                onPress={() => deleteRecord(c)}
              >
                Delete
              </Button>
            )}
          </View>
        </View>

        {/* Section 1: Company Profile & Transport */}
        <View style={styles.clientSectionCard}>
          <Text style={styles.sectionHeaderTitle}>Company Profile & Transport</Text>
          <View style={styles.clientGrid2}>
            <View style={styles.clientGridItem}>
              <Text style={styles.detailKey}>Company Code</Text>
              <Text style={styles.detailValue}>{c.COMPANY_CODE || '—'}</Text>
            </View>
            <View style={styles.clientGridItem}>
              <Text style={styles.detailKey}>Company Name</Text>
              <Text style={styles.detailValue}>{c.COMPANY_NAME || '—'}</Text>
            </View>
            <View style={styles.clientGridItem}>
              <Text style={styles.detailKey}>GSTIN</Text>
              <Text style={styles.detailValue}>{c.GSTIN || '—'}</Text>
            </View>
            <View style={styles.clientGridItem}>
              <Text style={styles.detailKey}>PAN Number</Text>
              <Text style={styles.detailValue}>{c.PAN || '—'}</Text>
            </View>
            <View style={styles.clientGridItem}>
              <Text style={styles.detailKey}>Transport ID</Text>
              <Text style={styles.detailValue}>{c.TRANSPORT_ID || '—'}</Text>
            </View>
            <View style={styles.clientGridItem}>
              <Text style={styles.detailKey}>Address</Text>
              <Text style={styles.detailValue}>{c.COMPANY_ADDRESS || '—'}</Text>
            </View>
            <View style={styles.clientGridItem}>
              <Text style={styles.detailKey}>Pincode</Text>
              <Text style={styles.detailValue}>{c.COMPANY_PINCODE || '—'}</Text>
            </View>
            <View style={styles.clientGridItem}>
              <Text style={styles.detailKey}>City / State</Text>
              <Text style={styles.detailValue}>{[c.COMPANY_CITY, c.COMPANY_STATE].filter(Boolean).join(', ') || '—'}</Text>
            </View>
          </View>
        </View>

        {/* Section 2: Contact Details */}
        <View style={styles.clientSectionCard}>
          <Text style={styles.sectionHeaderTitle}>Contact Details</Text>
          <View style={styles.clientGrid2}>
            <View style={styles.clientGridItem}>
              <Text style={styles.detailKey}>Email Address</Text>
              <Text style={styles.detailValue}>{c.EMAIL || '—'}</Text>
            </View>
            <View style={styles.clientGridItem}>
              <Text style={styles.detailKey}>Company Mobile</Text>
              <Text style={styles.detailValue}>{c.MOBILE || '—'}</Text>
            </View>
            <View style={styles.clientGridItem}>
              <Text style={styles.detailKey}>Contact Person</Text>
              <Text style={styles.detailValue}>{c.CONTACT_PERSON || '—'}</Text>
            </View>
            <View style={styles.clientGridItem}>
              <Text style={styles.detailKey}>Contact Mobile</Text>
              <Text style={styles.detailValue}>{c.CONTACT_MOBILE || '—'}</Text>
            </View>
          </View>
        </View>

        {/* Section 3: Banking & Payout */}
        <View style={styles.clientSectionCard}>
          <Text style={styles.sectionHeaderTitle}>Banking & Payout Details</Text>
          <View style={styles.clientGrid2}>
            <View style={styles.clientGridItem}>
              <Text style={styles.detailKey}>Bank Name</Text>
              <Text style={styles.detailValue}>{c.BANK_NAME || '—'}</Text>
            </View>
            <View style={styles.clientGridItem}>
              <Text style={styles.detailKey}>Bank Account Number</Text>
              <Text style={styles.detailValue}>{c.BANK_AC || '—'}</Text>
            </View>
            <View style={styles.clientGridItem}>
              <Text style={styles.detailKey}>IFSC Code</Text>
              <Text style={styles.detailValue}>{c.IFSC || '—'}</Text>
            </View>
            <View style={styles.clientGridItem}>
              <Text style={styles.detailKey}>Beneficiary Name</Text>
              <Text style={styles.detailValue}>{c.BENEFICIARY_NAME || '—'}</Text>
            </View>
            <View style={styles.clientGridItem}>
              <Text style={styles.detailKey}>UPI ID</Text>
              <Text style={styles.detailValue}>{c.UPI || '—'}</Text>
            </View>
          </View>
        </View>

        {/* Section 4: Taxation & Accounting */}
        <View style={styles.clientSectionCard}>
          <Text style={styles.sectionHeaderTitle}>Taxation &amp; Accounting</Text>
          <View style={styles.clientGrid2}>
            <View style={styles.clientGridItem}>
              <Text style={styles.detailKey}>A/P Account Code</Text>
              <Text style={[styles.detailValue, { fontWeight: '800', color: '#7e22ce' }]}>{accountCode}</Text>
            </View>
            <View style={styles.clientGridItem}>
              <Text style={styles.detailKey}>Reverse Charge (RCM)</Text>
              <Text style={styles.detailValue}>{isRcm ? 'Yes (GTA / Carrier)' : 'No (Standard ITC)'}</Text>
            </View>
            <View style={styles.clientGridItem}>
              <Text style={styles.detailKey}>TDS Section</Text>
              <Text style={styles.detailValue}>{c.TDS_SECTION || '—'}</Text>
            </View>
            <View style={styles.clientGridItem}>
              <Text style={styles.detailKey}>Accounting Entity ID</Text>
              <Text style={styles.detailValue}>#{c.ENTITY_ID || 1}</Text>
            </View>
          </View>
        </View>
      </View>
    );
  };

  const renderBranchForm = () => {
    return (
      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={styles.formWrap}>
        <ScrollView
          keyboardShouldPersistTaps="handled"
          contentContainerStyle={{ paddingBottom: 60 }}
          automaticallyAdjustKeyboardInsets={true}
        >
          {/* Section 1: Overview & Management */}
          <View style={styles.formSectionCard}>
            <Text style={styles.sectionHeaderTitle}>{selected ? 'Edit Branch' : 'New Branch'}</Text>
            <View style={styles.formRow2}>
              <View style={styles.formCol}>
                <Text style={styles.fieldLabel}>Branch Code* (3 Letters)</Text>
                <TextInput
                  style={[styles.input, selected && styles.readOnlyInput]}
                  value={String(form.BRANCH_CODE || '')}
                  onChangeText={val => handleFormChange('BRANCH_CODE', val.toUpperCase())}
                  placeholder="e.g. DDN"
                  maxLength={3}
                  autoCapitalize="characters"
                  editable={!selected}
                />
              </View>
              <View style={styles.formCol}>
                <Dropdown
                  label="Status"
                  value={form.BRANCH_STATUS || 'Active'}
                  options={BRANCH_STATUS_OPTIONS}
                  onChange={v => setForm(c => ({ ...c, BRANCH_STATUS: v }))}
                />
              </View>
            </View>

            <View style={styles.field}>
              <Text style={styles.fieldLabel}>Branch Name*</Text>
              <TextInput
                style={styles.input}
                value={String(form.BRANCH_NAME || '')}
                onChangeText={val => setForm(c => ({ ...c, BRANCH_NAME: val }))}
                onBlur={() => setForm(c => ({ ...c, BRANCH_NAME: InputValidator.titleCase(c.BRANCH_NAME || '') }))}
                placeholder="Full Branch Name (e.g. Dehradun Main Hub)"
              />
            </View>

            <View style={styles.formRow2}>
              <View style={styles.formCol}>
                <Text style={styles.fieldLabel}>Branch Manager</Text>
                <TextInput
                  style={styles.input}
                  value={String(form.BRANCH_MANAGER || '')}
                  onChangeText={val => setForm(c => ({ ...c, BRANCH_MANAGER: val }))}
                  onBlur={() => setForm(c => ({ ...c, BRANCH_MANAGER: InputValidator.titleCase(c.BRANCH_MANAGER || '') }))}
                  placeholder="Manager Full Name"
                />
              </View>
              <View style={styles.formCol}>
                <Text style={styles.fieldLabel}>Manager Phone (10 Digits)</Text>
                <TextInput
                  style={styles.input}
                  value={String(form.BRANCH_MANAGER_PHONE || '')}
                  onChangeText={val => setForm(c => ({ ...c, BRANCH_MANAGER_PHONE: val }))}
                  placeholder="9876543210"
                  maxLength={12}
                  keyboardType="phone-pad"
                />
              </View>
            </View>

            <View style={styles.formRow2}>
              <View style={styles.formCol}>
                <Text style={styles.fieldLabel}>Branch Mobile (10 Digits)</Text>
                <TextInput
                  style={styles.input}
                  value={String(form.BRANCH_MOBILE || '')}
                  onChangeText={val => setForm(c => ({ ...c, BRANCH_MOBILE: val }))}
                  placeholder="9876543210"
                  maxLength={12}
                  keyboardType="phone-pad"
                />
              </View>
              <View style={styles.formCol}>
                <Text style={styles.fieldLabel}>Branch Email</Text>
                <TextInput
                  style={styles.input}
                  value={String(form.BRANCH_EMAIL || '')}
                  onChangeText={val => setForm(c => ({ ...c, BRANCH_EMAIL: val }))}
                  placeholder="branch@post4ex.com"
                  keyboardType="email-address"
                  autoCapitalize="none"
                />
              </View>
            </View>

            <View style={styles.formRow2}>
              <View style={styles.formCol}>
                <Text style={styles.fieldLabel}>Open Time</Text>
                <TextInput
                  style={styles.input}
                  value={String(form.BRANCH_OPEN_TIME || '09:00')}
                  onChangeText={val => setForm(c => ({ ...c, BRANCH_OPEN_TIME: val }))}
                  placeholder="09:00"
                />
              </View>
              <View style={styles.formCol}>
                <Text style={styles.fieldLabel}>Close Time</Text>
                <TextInput
                  style={styles.input}
                  value={String(form.BRANCH_CLOSE_TIME || '20:00')}
                  onChangeText={val => setForm(c => ({ ...c, BRANCH_CLOSE_TIME: val }))}
                  placeholder="20:00"
                />
              </View>
            </View>
          </View>

          {/* Section 2: Location & GPS */}
          <View style={styles.formSectionCard}>
            <Text style={styles.sectionHeaderTitle}>Location & GPS</Text>
            <View style={styles.field}>
              <Text style={styles.fieldLabel}>Address</Text>
              <TextInput
                style={styles.input}
                value={String(form.BRANCH_ADDRESS || '')}
                onChangeText={val => setForm(c => ({ ...c, BRANCH_ADDRESS: val }))}
                onBlur={() => setForm(c => ({ ...c, BRANCH_ADDRESS: InputValidator.titleCase(c.BRANCH_ADDRESS || '') }))}
                placeholder="Building, Street Name"
              />
            </View>

            <View style={styles.field}>
              <Text style={styles.fieldLabel}>Landmark</Text>
              <TextInput
                style={styles.input}
                value={String(form.BRANCH_LANDMARK || '')}
                onChangeText={val => setForm(c => ({ ...c, BRANCH_LANDMARK: val }))}
                onBlur={() => setForm(c => ({ ...c, BRANCH_LANDMARK: InputValidator.titleCase(c.BRANCH_LANDMARK || '') }))}
                placeholder="Near Landmark"
              />
            </View>

            <View style={styles.formRow2}>
              <View style={styles.formCol}>
                <Text style={styles.fieldLabel}>Pincode* (6 Digits)</Text>
                <TextInput
                  style={styles.input}
                  value={String(form.BRANCH_PINCODE || '')}
                  onChangeText={val => handleFormChange('BRANCH_PINCODE', val)}
                  placeholder="e.g. 248001"
                  maxLength={6}
                  keyboardType="numeric"
                />
              </View>
              <View style={styles.formCol}>
                <Text style={styles.fieldLabel}>City</Text>
                <TextInput
                  style={styles.input}
                  value={String(form.BRANCH_CITY || '')}
                  onChangeText={val => setForm(c => ({ ...c, BRANCH_CITY: val }))}
                  onBlur={() => setForm(c => ({ ...c, BRANCH_CITY: InputValidator.titleCase(c.BRANCH_CITY || '') }))}
                  placeholder="City"
                />
              </View>
            </View>

            <View style={styles.formRow2}>
              <View style={styles.formCol}>
                <Text style={styles.fieldLabel}>State</Text>
                <TextInput
                  style={styles.input}
                  value={String(form.BRANCH_STATE || '')}
                  onChangeText={val => setForm(c => ({ ...c, BRANCH_STATE: val }))}
                  onBlur={() => setForm(c => ({ ...c, BRANCH_STATE: InputValidator.titleCase(c.BRANCH_STATE || '') }))}
                  placeholder="State"
                />
              </View>
              <View style={styles.formCol}>
                <Text style={styles.fieldLabel}>State Code (2 Letters)</Text>
                <TextInput
                  style={styles.input}
                  value={String(form.CODE_STATE || '')}
                  onChangeText={val => setForm(c => ({ ...c, CODE_STATE: val.toUpperCase() }))}
                  placeholder="e.g. UT"
                  maxLength={2}
                  autoCapitalize="characters"
                />
              </View>
            </View>

            <View style={styles.field}>
              <Text style={styles.fieldLabel}>GPS Coordinates (Lat, Lng)</Text>
              <View style={styles.geoInputRow}>
                <TextInput
                  style={[styles.input, styles.geoInput]}
                  value={String(form.BRANCH_GEO_TEG || '')}
                  onChangeText={val => {
                    setForm(c => ({ ...c, BRANCH_GEO_TEG: val }));
                    if (val && val.includes(',')) {
                      reverseGeocodeCoords(val).then(res => {
                        if (res?.formattedAddress) {
                          setForm(c => ({ ...c, RESOLVED_ADDRESS: res.formattedAddress }));
                          setResolvedGeoAddress(res.formattedAddress);
                        }
                      }).catch(() => {});
                    }
                  }}
                  placeholder="e.g. 30.316496,78.032188"
                />
                <TouchableOpacity style={styles.gpsButton} onPress={() => captureLocation('BRANCH_GEO_TEG')} disabled={locationLoading}>
                  <Text style={styles.gpsText}>{locationLoading ? '…' : 'Fetch GPS'}</Text>
                </TouchableOpacity>
              </View>
              {(form.RESOLVED_ADDRESS || resolvedGeoAddress) ? (
                <View style={styles.gpsAddressCard}>
                  <Text style={styles.gpsAddressLabel}>📍 Fetched Address from Coordinates:</Text>
                  <Text style={styles.gpsAddressText}>{form.RESOLVED_ADDRESS || resolvedGeoAddress}</Text>
                </View>
              ) : null}
            </View>
          </View>

          {/* Section 3: Tax & Limits */}
          <View style={styles.formSectionCard}>
            <Text style={styles.sectionHeaderTitle}>Tax & Limits</Text>
            <View style={styles.formRow2}>
              <View style={styles.formCol}>
                <Text style={styles.fieldLabel}>GST Code</Text>
                <TextInput
                  style={styles.input}
                  value={String(form.GST_CODE || '')}
                  onChangeText={val => setForm(c => ({ ...c, GST_CODE: val }))}
                  placeholder="e.g. 05"
                  maxLength={2}
                  keyboardType="numeric"
                />
              </View>
              <View style={styles.formCol}>
                <Text style={styles.fieldLabel}>GSTIN (15 Chars)</Text>
                <TextInput
                  style={styles.input}
                  value={String(form.BRANCH_GSTIN || '')}
                  onChangeText={val => setForm(c => ({ ...c, BRANCH_GSTIN: val.toUpperCase() }))}
                  placeholder="05AAAAA0000A1Z5"
                  maxLength={15}
                  autoCapitalize="characters"
                />
              </View>
            </View>

            <View style={styles.formRow2}>
              <View style={styles.formCol}>
                <Text style={styles.fieldLabel}>PAN (10 Chars)</Text>
                <TextInput
                  style={styles.input}
                  value={String(form.BRANCH_PAN || '')}
                  onChangeText={val => setForm(c => ({ ...c, BRANCH_PAN: val.toUpperCase() }))}
                  placeholder="AAAAA0000A"
                  maxLength={10}
                  autoCapitalize="characters"
                />
              </View>
              <View style={styles.formCol}>
                <Text style={styles.fieldLabel}>Credit Limit (₹)</Text>
                <TextInput
                  style={styles.input}
                  value={String(form.CREDIT_LIMIT ?? '0')}
                  onChangeText={val => setForm(c => ({ ...c, CREDIT_LIMIT: val }))}
                  placeholder="0"
                  keyboardType="numeric"
                />
              </View>
            </View>

            <View style={styles.field}>
              <Text style={styles.fieldLabel}>Cross Limit</Text>
              <TextInput
                style={styles.input}
                value={String(form.CROSS_LIMIT ?? '0')}
                onChangeText={val => setForm(c => ({ ...c, CROSS_LIMIT: val }))}
                placeholder="0"
                keyboardType="numeric"
              />
            </View>
          </View>

          {/* Section 4: Banking & Treasury Integration */}
          <View style={styles.formSectionCard}>
            <Text style={styles.sectionHeaderTitle}>Banking &amp; Treasury Integration</Text>
            <View style={styles.formRow2}>
              <View style={styles.formCol}>
                <Text style={styles.fieldLabel}>Bank Name</Text>
                <TextInput
                  style={styles.input}
                  value={String(form.BRANCH_BANK_NAME || '')}
                  onChangeText={val => setForm(c => ({ ...c, BRANCH_BANK_NAME: val }))}
                  onBlur={() => setForm(c => ({ ...c, BRANCH_BANK_NAME: InputValidator.titleCase(c.BRANCH_BANK_NAME || '') }))}
                  placeholder="e.g. HDFC Bank"
                />
              </View>
              <View style={styles.formCol}>
                <Text style={styles.fieldLabel}>Bank Account Number</Text>
                <TextInput
                  style={styles.input}
                  value={String(form.BRANCH_BANK_AC || '')}
                  onChangeText={val => setForm(c => ({ ...c, BRANCH_BANK_AC: val }))}
                  placeholder="Account Number"
                  keyboardType="numeric"
                />
              </View>
            </View>

            <View style={styles.formRow2}>
              <View style={styles.formCol}>
                <Text style={styles.fieldLabel}>IFSC Code</Text>
                <TextInput
                  style={styles.input}
                  value={String(form.BRANCH_IFSC || '')}
                  onChangeText={val => setForm(c => ({ ...c, BRANCH_IFSC: val.toUpperCase() }))}
                  placeholder="e.g. HDFC0001234"
                  maxLength={11}
                  autoCapitalize="characters"
                />
              </View>
              <View style={styles.formCol}>
                <Text style={styles.fieldLabel}>UPI ID</Text>
                <TextInput
                  style={styles.input}
                  value={String(form.BRANCH_UPI || '')}
                  onChangeText={val => setForm(c => ({ ...c, BRANCH_UPI: val.toLowerCase() }))}
                  placeholder="branch@upi"
                  autoCapitalize="none"
                />
              </View>
            </View>

            <View style={styles.field}>
              <Text style={styles.fieldLabel}>UPI Account Display Name</Text>
              <TextInput
                style={styles.input}
                value={String(form.BRANCH_UPI_NAME || '')}
                onChangeText={val => setForm(c => ({ ...c, BRANCH_UPI_NAME: val }))}
                onBlur={() => setForm(c => ({ ...c, BRANCH_UPI_NAME: InputValidator.titleCase(c.BRANCH_UPI_NAME || '') }))}
                placeholder="e.g. Post4ex Dehradun Hub"
              />
            </View>
          </View>

          {/* Form Action Buttons */}
          <View style={styles.clientFormActions}>
            <Button
              variant="secondary"
              size="md"
              onPress={() => {
                setShowForm(false);
                if (!selected) setMobileDetailVisible(false);
              }}
            >
              Cancel
            </Button>
            <Button
              variant="primary"
              size="md"
              icon="check"
              loading={saving}
              onPress={saveRecord}
            >
              {selected ? 'Update Branch' : 'Save Branch'}
            </Button>
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    );
  };

  const renderGenericField = (fieldSpec) => {
    const [name, label, keyboardType] = fieldSpec;
    const isGeo = (activeTile === 'branches' && name === 'BRANCH_GEO_TEG') || (activeTile === 'attendance' && ['GEO_TAG_IN', 'GEO_TAG_OUT'].includes(name));
    const isReadOnly = (activeTile === 'branches' && ['BRANCH_CITY', 'BRANCH_STATE', 'CODE_STATE', 'GST_CODE'].includes(name))
      || (activeTile === 'staff' && ['CITY', 'STATE'].includes(name))
      || (activeTile === 'carriers' && ['COMPANY_CITY', 'COMPANY_STATE'].includes(name));
    return (
      <View key={name} style={styles.formCol}>
        <Text style={styles.fieldLabel}>{label}{isReadOnly ? ' (auto)' : ''}</Text>
        <View style={isGeo ? styles.geoInputRow : null}>
          <TextInput
            style={[styles.input, isGeo && styles.geoInput, isReadOnly && styles.readOnlyInput]}
            value={String(form[name] ?? '')}
            onChangeText={value => handleFormChange(name, value)}
            placeholder={label}
            placeholderTextColor="#94a3b8"
            keyboardType={keyboardType}
            autoCapitalize={['EMAIL', 'BRANCH_EMAIL'].includes(name) ? 'none' : 'characters'}
            editable={!isReadOnly}
            returnKeyType="next"
          />
          {isGeo ? (
            <TouchableOpacity style={styles.gpsButton} onPress={() => captureLocation(name)} disabled={locationLoading}>
              <Text style={styles.gpsText}>{locationLoading ? '…' : 'GPS'}</Text>
            </TouchableOpacity>
          ) : null}
        </View>
      </View>
    );
  };

  const renderForm = () => {
    if (activeTile === 'clients') {
      return renderClientForm();
    }
    if (activeTile === 'branches') {
      return renderBranchForm();
    }
    if (activeTile === 'users') {
      return renderUserForm();
    }
    const fields = FORM_FIELDS[activeTile] || [];
    const elements = [];
    let i = 0;
    while (i < fields.length) {
      const current = fields[i];
      if (FULL_WIDTH_FIELDS.includes(current[0])) {
        elements.push(
          <View key={current[0]} style={styles.field}>
            {renderGenericField(current)}
          </View>
        );
        i++;
      } else {
        const next = (i + 1 < fields.length && !FULL_WIDTH_FIELDS.includes(fields[i + 1][0])) ? fields[i + 1] : null;
        if (next) {
          elements.push(
            <View key={`${current[0]}-${next[0]}`} style={styles.formRow2}>
              {renderGenericField(current)}
              {renderGenericField(next)}
            </View>
          );
          i += 2;
        } else {
          elements.push(
            <View key={current[0]} style={styles.formRow2}>
              {renderGenericField(current)}
              <View style={styles.formCol} />
            </View>
          );
          i++;
        }
      }
    }
    return (
      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={styles.formWrap}>
        <ScrollView
          keyboardShouldPersistTaps="handled"
          contentContainerStyle={{ paddingBottom: 60 }}
          automaticallyAdjustKeyboardInsets={true}
        >
          <View style={styles.formSectionCard}>
            <Text style={styles.sectionHeaderTitle}>{selected ? 'Edit' : 'New'} {tileById(activeTile)?.label}</Text>
            {elements}
          </View>
          <View style={styles.formActions}>
            <Button
              variant="secondary"
              size="md"
              onPress={() => {
                setShowForm(false);
                if (!selected) setMobileDetailVisible(false);
              }}
            >
              Cancel
            </Button>
            <Button variant="primary" size="md" icon="check" loading={saving} onPress={saveRecord}>
              Save
            </Button>
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    );
  };

  const renderPincode = () => (
    <View style={styles.detailCard}>
      <View style={styles.detailHeaderRow}>
        <GradientGlyph name="map-marker-radius" size={28} colors={['#3b82f6', '#06b6d4']} />
        <View style={styles.detailHeaderText}>
          <Text style={styles.detailHeading}>Pincode lookup</Text>
          <Text style={styles.detailDescription}>Read-only lookup using the local network map with API fallback.</Text>
        </View>
      </View>
      <View style={styles.pinSearch}>
        <TextInput
          style={[styles.input, { flex: 1, marginBottom: 0 }]}
          value={query}
          onChangeText={setQuery}
          placeholder="6-digit pincode"
          keyboardType="numeric"
          maxLength={6}
          onSubmitEditing={searchPincode}
        />
        <Button variant="primary" size="md" icon="search" loading={pinLoading} onPress={searchPincode}>
          Search
        </Button>
      </View>
      {pinResult && (
        <View style={styles.pinGrid}>
          {[
            ['City', pinResult.CITY], ['State', pinResult.STATE_NAME || pinResult.STATE],
            ['State code', pinResult.STATE_CODE], ['GST code', pinResult.GST_CODE],
            ['Zone', pinResult.ZONE], ['ODA', pinResult.ODA],
            ['Express TAT', pinResult.EXPRESS_TAT], ['Airline TAT', pinResult.AIRLINE_TAT],
            ['Surface TAT', pinResult.SURFACE_TAT], ['Premium TAT', pinResult.PREMIUM_TAT],
          ].map(([key, value]) => (
            <View style={styles.pinCell} key={key}>
              <Text style={styles.detailKey}>{key}</Text>
              <Text style={styles.detailValue}>{displayValue(value)}</Text>
            </View>
          ))}
        </View>
      )}
    </View>
  );

  // ────────────────────────────────────────────────────────────────────────────
  // STAGE 1: MASTER TILES GRID (2-Tile Layout matching OrdersScreen sizing)
  // ────────────────────────────────────────────────────────────────────────────
  if (!activeTile) {
    return (
      <ScrollView
        ref={tilesScrollRef}
        style={styles.container}
        onScroll={(e) => { tilesScrollOffsetRef.current = e.nativeEvent.contentOffset.y; }}
        scrollEventThrottle={16}
        refreshControl={<RefreshControl refreshing={loading} onRefresh={reload} tintColor={COLORS.primary} />}
      >
        <PageHeader
          title="Masters & Admin"
          subtitle="Select a master category to manage records & operational controls"
        />

        <View style={styles.searchFilterRow}>
          <SearchBar
            placeholder="Search master categories…"
            hints={['Try Users…', 'Try Clients…', 'Try Branches…', 'Try Carriers…']}
            value={tileSearchQuery}
            onChangeText={setTileSearchQuery}
            style={styles.searchFilterInput}
          />
        </View>

        <Tray title="Master & Control Tiles" icon="cog-outline" iconColors={[ADMIN.from, ADMIN.to]}>
          <View style={styles.tileGrid}>
            {filteredVisibleTiles.map(item => renderTile({ item }))}
          </View>
        </Tray>

        {loading && (
          <View style={styles.loadingBar}>
            <ActivityIndicator color={COLORS.primary} size="small" />
            <Text style={styles.loadingText}>Loading master data…</Text>
          </View>
        )}
      </ScrollView>
    );
  }

  // ────────────────────────────────────────────────────────────────────────────
  // STAGE 2 & 3: LIST VIEW & DETAIL VIEW / FORMS (Split on desktop, layered on mobile)
  // ────────────────────────────────────────────────────────────────────────────
  const canAddRecord = activeTile !== 'pincodes' && activeTile !== 'attendance' && activeTile !== 'shifts' && FORM_FIELDS[activeTile] && can(role, activeTile === 'clients' ? 'MANAGER' : (activeTile === 'modes' || activeTile === 'carriers' ? 'MASTER' : 'ADMIN'));

  return (
    <View style={styles.page}>
      <View style={[styles.split, isMobile && styles.splitMobile]}>
        {/* STAGE 2: LIST VIEW PANE */}
        {(!isMobile || !mobileDetailVisible) && (
          <View style={[styles.listPane, isMobile && styles.listPaneMobile]}>
            <View style={styles.searchFilterRow}>
              <SearchBar
                placeholder={activeTile === 'pincodes' ? '6-digit pincode...' : `Search ${activeTileObj.label}…`}
                value={query}
                onChangeText={setQuery}
                onSubmitEditing={activeTile === 'pincodes' ? searchPincode : undefined}
                style={styles.searchFilterInput}
              />
              {canAddRecord && (
                <TouchableOpacity
                  style={styles.squareAddBtn}
                  onPress={() => { setSelected(null); startForm(); }}
                  activeOpacity={0.8}
                  accessibilityRole="button"
                  accessibilityLabel={`Add ${activeTileObj.label}`}
                >
                  <LinearGradient
                    colors={['#9C2007', '#ef4444']}
                    start={{ x: 0, y: 0 }}
                    end={{ x: 1, y: 1 }}
                    style={styles.squareAddGradient}
                  >
                    <Icon name="plus" size={20} color="#ffffff" />
                  </LinearGradient>
                </TouchableOpacity>
              )}
            </View>

            {activeTile === 'pincodes' ? (
              <ScrollView style={{ flex: 1 }}>
                <Text style={styles.hint}>Enter a 6-digit pincode above, then press search.</Text>
                {renderPincode()}
              </ScrollView>
            ) : (
              <Tray
                title={`${activeTileObj.label} (${filteredRecords.length})`}
                icon={activeTileObj.icon}
                iconColors={activeTileObj.grad}
                headerStyle={styles.listTrayHeader}
                style={styles.listTrayFill}
              >
                <FlatList
                  ref={listScrollRef}
                  style={{ flex: 1 }}
                  data={filteredRecords}
                  renderItem={renderListRecord}
                  onScroll={(e) => { listScrollOffsetRef.current = e.nativeEvent.contentOffset.y; }}
                  scrollEventThrottle={16}
                  keyExtractor={(item, index) => `${String(keyFor(activeTile, item))}-${index}`}
                  refreshControl={<RefreshControl refreshing={loading} onRefresh={reload} tintColor={COLORS.primary} />}
                  contentContainerStyle={{ paddingTop: 6, paddingBottom: 10, flexGrow: 1 }}
                  initialNumToRender={15}
                  maxToRenderPerBatch={15}
                  windowSize={7}
                  removeClippedSubviews={Platform.OS === 'android'}
                  ListEmptyComponent={
                    <View style={styles.emptyBox}>
                      <GradientGlyph name={activeTileObj.icon} size={36} colors={activeTileObj.grad} />
                      <Text style={styles.emptyTitle}>{loading ? 'Loading records…' : 'No records found.'}</Text>
                      <Text style={styles.emptySub}>{query ? `No matches for "${query}"` : 'No data in this master'}</Text>
                    </View>
                  }
                />
              </Tray>
            )}
          </View>
        )}

        {/* STAGE 3: DETAIL VIEW / FORM PANE */}
        {(!isMobile || mobileDetailVisible) && (
          <ScrollView
            nestedScrollEnabled={isMobile}
            style={[styles.detailPane, isMobile && styles.detailPaneMobile]}
            contentContainerStyle={styles.detailContent}
          >
            {/* Breadcrumb Navigation Header */}
            <View style={styles.navHeader}>
              <View style={styles.navTitleBlock}>
                <Text style={styles.navCrumb}>Masters › {activeTileObj.label}</Text>
                <GradientText colors={activeTileObj.grad} style={styles.navTitleGradient} numberOfLines={1}>
                  {showForm ? `${selected ? 'Edit' : 'New'} ${activeTileObj.label}` : editingRates ? `Rate Card — ${selected?.CODE}` : selected ? displayValue(keyFor(activeTile, selected)) : activeTileObj.label}
                </GradientText>
                <Text style={styles.navSubtitle} numberOfLines={1}>
                  {selected ? displayValue(selected.NAME || selected.B2B_NAME || selected.STAFF_NAME || selected.BRANCH_NAME || selected.desc || activeTileObj.label) : 'Master Record Details'}
                </Text>
              </View>

              {selected?.STATUS && (
                <View style={[styles.navStatusBadge, selected.STATUS === 'ACTIVE' ? styles.statusActive : styles.statusInactive]}>
                  <Text style={[styles.navStatusText, selected.STATUS === 'ACTIVE' ? styles.statusActiveText : styles.statusInactiveText]}>{selected.STATUS}</Text>
                </View>
              )}
            </View>

            {message ? <Text style={styles.message}>{message}</Text> : null}
            {activeTile === 'pincodes' ? renderPincode() : showForm ? renderForm() : renderDetails()}
          </ScrollView>
        )}
      </View>

      {loading && (
        <View style={styles.loadingBar}>
          <ActivityIndicator color={COLORS.primary} size="small" />
          <Text style={styles.loadingText}>Loading master data…</Text>
        </View>
      )}

      {/* Sudo Authentication Modal */}
      <Modal visible={sudoVisible} transparent animationType="none" statusBarTranslucent hardwareAccelerated onRequestClose={closeSudo}>
        <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : 'height'} style={styles.modalOverlay}>
          <View style={styles.modalCard}>
            <Text style={styles.modalTitle}>{sudoStep === 'credentials' ? 'Confirm Identity' : 'Verify Admin OTP'}</Text>
            <Text style={styles.modalHint}>{sudoStep === 'credentials' ? 'Administrative identity verification required before protected changes.' : `OTP sent for ${sudoUsername}`}</Text>
            {sudoError ? <Text style={styles.error}>{sudoError}</Text> : null}
            {sudoStep === 'credentials' ? (
              <>
                <TextInput style={styles.input} value={sudoUsername} onChangeText={setSudoUsername} placeholder="Username" autoCapitalize="none" />
                <TextInput style={styles.input} value={sudoPassword} onChangeText={setSudoPassword} placeholder="Password" secureTextEntry />
                <View style={styles.formActions}>
                  <Button variant="secondary" size="md" onPress={closeSudo}>Cancel</Button>
                  <Button variant="primary" size="md" icon="arrow-right" loading={sudoBusy} onPress={submitSudoCredentials}>Send OTP</Button>
                </View>
              </>
            ) : (
              <>
                <TextInput style={styles.input} value={sudoOtp} onChangeText={setSudoOtp} placeholder="6-digit OTP" keyboardType="numeric" maxLength={6} onSubmitEditing={submitSudoOtp} />
                <View style={styles.formActions}>
                  <Button variant="secondary" size="md" onPress={closeSudo}>Cancel</Button>
                  <Button variant="primary" size="md" icon="check" loading={sudoBusy} onPress={submitSudoOtp}>Verify</Button>
                </View>
              </>
            )}
          </View>
        </KeyboardAvoidingView>
      </Modal>



      {/* Add User OTP Modal */}
      <Modal visible={addUserOtpVisible} transparent animationType="none" statusBarTranslucent hardwareAccelerated onRequestClose={() => setAddUserOtpVisible(false)}>
        <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : 'height'} style={styles.modalOverlay}>
          <View style={styles.modalCard}>
            <Text style={styles.modalTitle}>Verify Add-User OTP</Text>
            <Text style={styles.modalHint}>Enter the 6-digit OTP sent for {pendingUserPayload?.USER || 'this user'}.</Text>
            {addUserOtpError ? <Text style={styles.error}>{addUserOtpError}</Text> : null}
            <TextInput style={styles.input} value={addUserOtp} onChangeText={setAddUserOtp} placeholder="6-digit OTP" keyboardType="numeric" maxLength={6} onSubmitEditing={confirmAddUser} />
            <View style={styles.formActions}>
              <Button variant="secondary" size="md" onPress={() => setAddUserOtpVisible(false)}>Cancel</Button>
              <Button variant="primary" size="md" icon="check" loading={addUserOtpBusy} onPress={confirmAddUser}>Confirm User</Button>
            </View>
          </View>
        </KeyboardAvoidingView>
      </Modal>

      {otpGate.gate}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#f8fafc', padding: 14 },
  page: { flex: 1, backgroundColor: '#f8fafc' },
  screenHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 4,
    paddingTop: 4,
    marginBottom: 4,
  },
  pageTitleBlock: {
    alignItems: 'center',
    marginBottom: 6,
  },
  pageTitle: {
    fontSize: 24,
    fontWeight: '900',
    letterSpacing: 0.5,
    textAlign: 'center',
  },
  pageTitleBar: {
    height: 3,
    width: 46,
    borderRadius: 2,
    marginTop: 8,
    alignSelf: 'center',
  },
  pageSubtitle: {
    fontSize: 12,
    color: '#64748b',
    textAlign: 'center',
    marginBottom: 14,
  },
  backIconButton: {
    width: 36,
    height: 36,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 10,
    backgroundColor: '#f1f5f9',
  },
  searchFilterRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginBottom: 12,
  },
  searchFilterInput: {
    flex: 1,
    minWidth: 0,
  },
  // Exact OrdersScreen 2-Tile Grid dimensions
  tileGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 10,
    paddingBottom: 20,
  },
  gridTile: {
    width: '48%',
    borderRadius: 16,
    borderWidth: 1.5,
    padding: 14,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
  },
  gridTileCount: {
    fontSize: 20,
    fontWeight: '900',
    letterSpacing: -0.5,
  },
  gridTileLabel: {
    fontSize: 10,
    fontWeight: '800',
    textTransform: 'uppercase',
    marginTop: 2,
    color: '#475569',
    textAlign: 'center',
    letterSpacing: 0.5,
  },
  roleChip: {
    borderWidth: 1,
    borderRadius: 999,
    paddingHorizontal: 8,
    paddingVertical: 2,
    backgroundColor: '#fff',
    marginTop: 2,
  },
  roleChipText: {
    fontSize: 8,
    fontWeight: '800',
    letterSpacing: 0.8,
  },
  split: {
    flex: 1,
    flexDirection: 'row',
  },
  splitMobile: {
    flexDirection: 'column',
  },
  listPane: {
    width: '38%',
    minWidth: 280,
    borderRightWidth: 1,
    borderRightColor: '#e2e8f0',
    backgroundColor: '#f8fafc',
    padding: 12,
  },
  listPaneMobile: {
    width: '100%',
    minWidth: 0,
    borderRightWidth: 0,
    padding: 12,
    flex: 1,
  },
  detailPane: {
    flex: 1,
    backgroundColor: '#f8fafc',
  },
  detailPaneMobile: {
    width: '100%',
    flex: 1,
  },
  detailContent: {
    padding: 14,
    paddingBottom: 40,
    maxWidth: '100%',
  },
  listTrayHeader: {
    marginBottom: 8,
  },
  listTrayFill: {
    flex: 1,
    marginBottom: 0,
  },
  selectedListItem: {
    borderColor: COLORS.primary,
    backgroundColor: '#fff7f5',
  },
  navHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
    paddingVertical: 10,
    paddingHorizontal: 12,
    backgroundColor: '#fff',
    borderRadius: 14,
    borderWidth: 1,
    borderColor: '#e2e8f0',
    marginBottom: 14,
    flexWrap: 'wrap',
  },
  navTitleBlock: {
    flex: 1,
    minWidth: 140,
  },
  navCrumb: {
    fontSize: 10,
    fontWeight: '800',
    textTransform: 'uppercase',
    color: '#94a3b8',
    letterSpacing: 0.6,
    flexWrap: 'wrap',
  },
  navTitleGradient: {
    fontSize: 16,
    fontWeight: '900',
    letterSpacing: -0.3,
    flexWrap: 'wrap',
  },
  navSubtitle: {
    fontSize: 11,
    color: '#64748b',
    marginTop: 1,
    flexWrap: 'wrap',
  },
  navStatusBadge: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 999,
  },
  navStatusText: {
    fontSize: 11,
    fontWeight: '800',
    textTransform: 'uppercase',
  },
  statusActive: {
    backgroundColor: '#dcfce7',
  },
  statusActiveText: {
    color: '#15803d',
  },
  statusInactive: {
    backgroundColor: '#f1f5f9',
  },
  statusInactiveText: {
    color: '#64748b',
  },
  input: {
    minHeight: 42,
    borderWidth: 1,
    borderColor: '#cbd5e1',
    borderRadius: 8,
    backgroundColor: '#fff',
    paddingHorizontal: 10,
    color: '#1e293b',
    fontSize: 13,
    marginBottom: 8,
  },
  detailCard: {
    backgroundColor: '#fff',
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#e2e8f0',
    padding: 14,
    maxWidth: '100%',
    overflow: 'hidden',
  },
  detailHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    marginBottom: 10,
    flexWrap: 'wrap',
  },
  detailHeaderText: {
    flex: 1,
    minWidth: 140,
  },
  detailHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    borderBottomWidth: 1,
    borderBottomColor: '#f1f5f9',
    paddingBottom: 10,
    marginBottom: 10,
    flexWrap: 'wrap',
    gap: 8,
  },
  headerButtons: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: 6,
  },
  detailHeading: {
    fontSize: 16,
    fontWeight: '800',
    color: '#1e293b',
    flex: 1,
    minWidth: 120,
    flexWrap: 'wrap',
  },
  detailDescription: {
    color: '#64748b',
    fontSize: 12,
    marginTop: 2,
    flexWrap: 'wrap',
  },
  detailPair: {
    flexDirection: 'row',
    borderBottomWidth: 1,
    borderBottomColor: '#f8fafc',
    paddingVertical: 7,
    alignItems: 'flex-start',
    flexWrap: 'wrap',
  },
  detailKey: {
    width: '38%',
    minWidth: 90,
    color: '#64748b',
    fontSize: 11,
    fontWeight: '700',
    flexShrink: 0,
  },
  detailValue: {
    flex: 1,
    minWidth: 130,
    color: '#1e293b',
    fontSize: 12,
    flexWrap: 'wrap',
  },
  detailRow: {
    color: '#334155',
    fontSize: 13,
    marginVertical: 5,
  },
  empty: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    minHeight: 180,
  },
  emptyText: {
    color: '#94a3b8',
    fontSize: 13,
  },
  emptyBox: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 40,
    paddingHorizontal: 20,
    gap: 6,
  },
  emptyTitle: {
    fontSize: 15,
    fontWeight: '800',
    color: '#1e293b',
  },
  emptySub: {
    fontSize: 12,
    color: '#94a3b8',
    textAlign: 'center',
  },
  formWrap: {
    flex: 1,
  },
  field: {
    marginBottom: 7,
  },
  fieldLabel: {
    color: '#475569',
    fontSize: 11,
    fontWeight: '700',
    marginBottom: 3,
  },
  formActions: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    gap: 8,
    marginTop: 12,
  },
  rateRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    marginBottom: 4,
  },
  rateInput: {
    flex: 1,
    minHeight: 38,
    marginBottom: 0,
    paddingHorizontal: 6,
    fontSize: 11,
  },
  dangerSmall: {
    width: 28,
    height: 36,
    borderRadius: 6,
    backgroundColor: '#fee2e2',
    alignItems: 'center',
    justifyContent: 'center',
  },
  dangerText: {
    color: '#b91c1c',
    fontSize: 14,
    fontWeight: '800',
  },
  pinSearch: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginTop: 10,
  },
  pinGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    marginTop: 14,
  },
  pinCell: {
    width: '48%',
    backgroundColor: '#f8fafc',
    borderRadius: 8,
    padding: 9,
    borderWidth: 1,
    borderColor: '#e2e8f0',
  },
  hint: {
    color: '#94a3b8',
    textAlign: 'center',
    fontSize: 12,
    paddingVertical: 14,
  },
  message: {
    color: '#9a3412',
    backgroundColor: '#ffedd5',
    borderRadius: 8,
    padding: 9,
    fontSize: 12,
    marginBottom: 10,
  },
  loadingBar: {
    position: 'absolute',
    bottom: 8,
    left: 14,
    right: 14,
    padding: 8,
    borderRadius: 8,
    backgroundColor: '#fff',
    borderWidth: 1,
    borderColor: '#e2e8f0',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    elevation: 3,
  },
  loadingText: {
    color: '#64748b',
    fontSize: 11,
    fontWeight: '600',
  },
  serviceActions: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 7,
    marginTop: 8,
  },
  serviceLog: {
    maxHeight: 260,
    marginTop: 12,
    padding: 10,
    borderRadius: 8,
    backgroundColor: '#0f172a',
  },
  serviceLogText: {
    color: '#dbeafe',
    fontSize: 10,
    fontFamily: Platform.OS === 'web' ? 'monospace' : undefined,
  },
  geoInputRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  geoInput: {
    flex: 1,
    marginBottom: 0,
  },
  gpsButton: {
    minHeight: 42,
    borderRadius: 8,
    paddingHorizontal: 12,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#e0f2fe',
    borderWidth: 1,
    borderColor: '#7dd3fc',
  },
  gpsText: {
    color: '#0369a1',
    fontSize: 11,
    fontWeight: '800',
  },
  readOnlyInput: {
    backgroundColor: '#f1f5f9',
    color: '#64748b',
  },
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(15,23,42,.55)',
    justifyContent: 'center',
    padding: 20,
  },
  modalCard: {
    backgroundColor: '#fff',
    borderRadius: 14,
    padding: 18,
  },
  modalTitle: {
    color: '#1e293b',
    fontSize: 18,
    fontWeight: '800',
    marginBottom: 5,
  },
  modalHint: {
    color: '#64748b',
    fontSize: 12,
    marginBottom: 12,
  },
  error: {
    color: '#b91c1c',
    backgroundColor: '#fee2e2',
    padding: 8,
    borderRadius: 7,
    fontSize: 12,
    marginBottom: 8,
  },
  clientDetailWrap: {
    gap: 12,
    maxWidth: '100%',
  },
  clientHeaderCard: {
    backgroundColor: '#fff',
    borderRadius: 14,
    borderWidth: 1,
    borderColor: '#e2e8f0',
    padding: 14,
    shadowColor: '#0f172a',
    shadowOpacity: 0.04,
    shadowRadius: 6,
    elevation: 1,
    overflow: 'hidden',
  },
  clientHeaderRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    flexWrap: 'wrap',
    gap: 10,
    marginBottom: 12,
  },
  clientTitle: {
    fontSize: 17,
    fontWeight: '800',
    color: '#0f172a',
    flexWrap: 'wrap',
  },
  clientSubtitle: {
    fontSize: 12,
    color: '#64748b',
    marginTop: 3,
    flexWrap: 'wrap',
  },
  clientCodeText: {
    fontWeight: '800',
    color: COLORS.primary,
  },
  clientBadgeWrap: {
    flexDirection: 'row',
    gap: 6,
    flexWrap: 'wrap',
    alignItems: 'center',
    alignSelf: 'flex-start',
  },
  badge: {
    alignSelf: 'flex-start',
    borderRadius: 10,
    paddingHorizontal: 7,
    paddingVertical: 2,
    fontSize: 10,
    overflow: 'hidden',
  },
  good: {
    color: '#166534',
    backgroundColor: '#dcfce7',
  },
  neutral: {
    color: '#64748b',
    backgroundColor: '#f1f5f9',
  },
  typeBadge: {
    color: '#0369a1',
    backgroundColor: '#e0f2fe',
  },
  roleBadge: {
    color: '#6b21a8',
    backgroundColor: '#f3e8ff',
  },
  branchBadge: {
    color: '#0f766e',
    backgroundColor: '#ccfbf1',
  },
  dangerBadge: {
    color: '#b91c1c',
    backgroundColor: '#fee2e2',
  },
  warningBadge: {
    color: '#c2410c',
    backgroundColor: '#ffedd5',
  },
  squareAddBtn: {
    width: 47,
    height: 47,
    borderRadius: 16,
    overflow: 'hidden',
    ...(Platform.OS === 'web'
      ? { boxShadow: '0px 1px 3px rgba(15, 23, 42, 0.05), 0px 4px 14px rgba(156, 32, 7, 0.25)' }
      : {
          shadowColor: '#9C2007',
          shadowOpacity: 0.25,
          shadowRadius: 8,
          shadowOffset: { width: 0, height: 3 },
          elevation: 3,
        }),
  },
  squareAddGradient: {
    width: '100%',
    height: '100%',
    alignItems: 'center',
    justifyContent: 'center',
  },
  clientActionRow: {
    flexDirection: 'row',
    gap: 8,
    flexWrap: 'wrap',
    borderTopWidth: 1,
    borderTopColor: '#f1f5f9',
    paddingTop: 12,
  },
  clientSectionCard: {
    backgroundColor: '#fff',
    borderRadius: 14,
    borderWidth: 1,
    borderColor: '#e2e8f0',
    padding: 12,
    shadowColor: '#0f172a',
    shadowOpacity: 0.03,
    shadowRadius: 5,
    elevation: 1,
    overflow: 'hidden',
    maxWidth: '100%',
  },
  sectionHeaderTitle: {
    fontSize: 13,
    fontWeight: '800',
    color: '#1e293b',
    marginBottom: 10,
    letterSpacing: 0.3,
  },
  clientGrid2: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  clientGridItem: {
    flexGrow: 1,
    flexBasis: '47%',
    minWidth: 130,
    backgroundColor: '#f8fafc',
    borderRadius: 8,
    padding: 8,
    borderWidth: 1,
    borderColor: '#f1f5f9',
  },
  clientGridItemFull: {
    width: '100%',
    backgroundColor: '#f8fafc',
    borderRadius: 8,
    padding: 8,
    borderWidth: 1,
    borderColor: '#f1f5f9',
  },
  gpsAddressCard: {
    marginTop: 6,
    padding: 8,
    borderRadius: 6,
    backgroundColor: '#f0fdf4',
    borderWidth: 1,
    borderColor: '#bbf7d0',
  },
  gpsAddressLabel: {
    fontSize: 10,
    fontWeight: '700',
    color: '#166534',
    marginBottom: 2,
  },
  gpsAddressText: {
    fontSize: 12,
    color: '#14532d',
    fontWeight: '500',
    lineHeight: 16,
  },
  chargeGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  chargePill: {
    flexGrow: 1,
    flexBasis: '47%',
    minWidth: 130,
    backgroundColor: '#f8fafc',
    borderRadius: 8,
    padding: 8,
    borderWidth: 1,
    borderColor: '#f1f5f9',
  },
  chargeLabel: {
    fontSize: 10,
    color: '#64748b',
    fontWeight: '700',
    flexWrap: 'wrap',
  },
  chargeValue: {
    fontSize: 13,
    color: '#0f172a',
    fontWeight: '800',
    marginTop: 2,
    flexWrap: 'wrap',
  },
  formSectionCard: {
    backgroundColor: '#fff',
    borderRadius: 14,
    borderWidth: 1,
    borderColor: '#e2e8f0',
    padding: 12,
    marginBottom: 14,
    shadowColor: '#0f172a',
    shadowOpacity: 0.03,
    shadowRadius: 5,
    elevation: 1,
    overflow: 'hidden',
    maxWidth: '100%',
  },
  formRow2: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 10,
    marginBottom: 8,
  },
  formRow3: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    marginBottom: 8,
  },
  formCol: {
    flex: 1,
    minWidth: 95,
  },
  clientFormActions: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    flexWrap: 'wrap',
    gap: 10,
    marginTop: 12,
  },
  zoneCard1: { borderColor: '#c7d2fe', backgroundColor: '#fdfdff' },
  zoneCard2: { borderColor: '#bfdbfe', backgroundColor: '#fcfdff' },
  zoneCard3: { borderColor: '#a7f3d0', backgroundColor: '#fdfffe' },
  zoneCard4: { borderColor: '#e9d5ff', backgroundColor: '#fefdff' },
  zoneHeaderRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 6,
    borderBottomWidth: 1,
    borderBottomColor: '#f1f5f9',
    paddingBottom: 8,
    marginBottom: 10,
  },
  zoneFooterRow: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    marginTop: 10,
    paddingTop: 10,
    borderTopWidth: 1,
    borderTopColor: '#f1f5f9',
  },
  zoneTitleWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    flex: 1,
    minWidth: 170,
  },
  zoneNumberBadge: {
    width: 20,
    height: 20,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  zoneBadge1: { backgroundColor: '#4f46e5' },
  zoneBadge2: { backgroundColor: '#2563eb' },
  zoneBadge3: { backgroundColor: '#059669' },
  zoneBadge4: { backgroundColor: '#7c3aed' },
  zoneNumberText: { color: '#fff', fontSize: 11, fontWeight: '800' },
  zoneTitleText: {
    fontSize: 11,
    fontWeight: '800',
    color: '#1e293b',
    textTransform: 'uppercase',
    letterSpacing: 0.3,
    flexShrink: 1,
    flexWrap: 'wrap',
  },
  zoneSubBadgeWrap: {
    alignSelf: 'flex-start',
    flexShrink: 1,
  },
  zoneSubtitleBadge: {
    fontSize: 9,
    fontWeight: '700',
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 4,
    flexWrap: 'wrap',
  },
  zoneSubBadge1: { backgroundColor: '#eef2ff', color: '#4338ca' },
  zoneSubBadge2: { backgroundColor: '#eff6ff', color: '#1d4ed8' },
  zoneSubBadge3: { backgroundColor: '#ecfdf5', color: '#047857' },
  zoneSubBadge4: { backgroundColor: '#f5f3ff', color: '#6d28d9' },
  sectionSubHeading: {
    fontSize: 11,
    fontWeight: '700',
    color: '#64748b',
    textTransform: 'uppercase',
    letterSpacing: 0.4,
    marginBottom: 6,
    flexWrap: 'wrap',
  },
  ledgerBindingBox: {
    marginTop: 12,
    padding: 10,
    borderRadius: 8,
    backgroundColor: '#faf5ff',
    borderWidth: 1,
    borderColor: '#e9d5ff',
    maxWidth: '100%',
  },
  ledgerBindingTitle: {
    fontSize: 10,
    fontWeight: '800',
    color: '#6b21a8',
    textTransform: 'uppercase',
    marginBottom: 6,
    flexWrap: 'wrap',
  },
  ledgerGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  ledgerItem: {
    flexGrow: 1,
    flexBasis: '30%',
    minWidth: 95,
    backgroundColor: '#fff',
    padding: 6,
    borderRadius: 6,
    borderWidth: 1,
    borderColor: '#f3e8ff',
  },
  ledgerKey: {
    fontSize: 9,
    fontWeight: '700',
    color: '#7e22ce',
    flexWrap: 'wrap',
  },
  ledgerValue: {
    fontSize: 11,
    fontWeight: '800',
    color: '#3b0764',
    marginTop: 1,
    flexWrap: 'wrap',
  },
  // Rate Card Styles
  rateCardContainer: {
    flex: 1,
    paddingBottom: 24,
  },
  rateCardHero: {
    backgroundColor: '#fff',
    borderRadius: 12,
    padding: 14,
    borderWidth: 1,
    borderColor: '#e2e8f0',
    marginBottom: 12,
    shadowColor: '#0f172a',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.05,
    shadowRadius: 3,
    elevation: 2,
  },
  rateHeroRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    flexWrap: 'wrap',
    gap: 8,
  },
  rateHeroTitle: {
    fontSize: 16,
    fontWeight: '800',
    color: '#0f172a',
    marginBottom: 2,
  },
  rateHeroSubtitle: {
    fontSize: 12,
    color: '#64748b',
  },
  rateHeroBadges: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
    alignItems: 'center',
  },
  rateMatrixBadge: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 6,
  },
  matrixSimplified: {
    backgroundColor: '#ecfdf5',
    borderWidth: 1,
    borderColor: '#a7f3d0',
  },
  matrixStandard: {
    backgroundColor: '#eff6ff',
    borderWidth: 1,
    borderColor: '#bfdbfe',
  },
  rateMatrixBadgeText: {
    fontSize: 10,
    fontWeight: '800',
  },
  matrixTextSimplified: {
    color: '#059669',
  },
  matrixTextStandard: {
    color: '#2563eb',
  },
  rateCountBadge: {
    backgroundColor: '#f1f5f9',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 6,
    borderWidth: 1,
    borderColor: '#e2e8f0',
  },
  rateCountBadgeText: {
    fontSize: 10,
    fontWeight: '700',
    color: '#475569',
  },
  rateHeroActions: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    marginTop: 12,
    paddingTop: 10,
    borderTopWidth: 1,
    borderTopColor: '#f1f5f9',
  },
  modeFilterContainer: {
    marginBottom: 12,
  },
  modeFilterScroll: {
    flexDirection: 'row',
    gap: 8,
    paddingVertical: 2,
  },
  modeChip: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 20,
    backgroundColor: '#f1f5f9',
    borderWidth: 1,
    borderColor: '#e2e8f0',
  },
  modeChipActive: {
    backgroundColor: '#9C2007',
    borderColor: '#9C2007',
  },
  modeChipText: {
    fontSize: 12,
    fontWeight: '700',
    color: '#475569',
  },
  modeChipTextActive: {
    color: '#ffffff',
  },
  modeCard: {
    backgroundColor: '#ffffff',
    borderRadius: 12,
    padding: 12,
    borderWidth: 1,
    borderColor: '#e2e8f0',
    marginBottom: 14,
    shadowColor: '#0f172a',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.04,
    shadowRadius: 2,
    elevation: 1,
  },
  modeCardHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 10,
    paddingBottom: 8,
    borderBottomWidth: 1,
    borderBottomColor: '#f1f5f9',
  },
  modeCardTitleWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  modeCardTitle: {
    fontSize: 14,
    fontWeight: '800',
    color: '#0f172a',
    letterSpacing: 0.3,
  },
  modeShortPill: {
    backgroundColor: '#fee2e2',
    paddingHorizontal: 6,
    paddingVertical: 1,
    borderRadius: 4,
  },
  modeShortPillText: {
    fontSize: 11,
    fontWeight: '800',
    color: '#991b1b',
  },
  addWeightBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 6,
    backgroundColor: '#ecfdf5',
    borderWidth: 1,
    borderColor: '#a7f3d0',
  },
  addWeightBtnText: {
    fontSize: 11,
    fontWeight: '700',
    color: '#059669',
  },
  weightCardList: {
    gap: 10,
  },
  weightCard: {
    backgroundColor: '#f8fafc',
    borderRadius: 8,
    padding: 10,
    borderWidth: 1,
    borderColor: '#e2e8f0',
  },
  weightCardHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 8,
  },
  weightBadgeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    flexWrap: 'wrap',
  },
  weightPill: {
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 6,
  },
  weightPillBase: {
    backgroundColor: '#e0e7ff',
    borderWidth: 1,
    borderColor: '#c7d2fe',
  },
  weightPillAddl: {
    backgroundColor: '#fef3c7',
    borderWidth: 1,
    borderColor: '#fde68a',
  },
  weightPillDyn: {
    backgroundColor: '#f3e8ff',
    borderWidth: 1,
    borderColor: '#e9d5ff',
  },
  weightPillText: {
    fontSize: 11,
    fontWeight: '800',
    color: '#1e293b',
  },
  weightUidText: {
    fontSize: 10,
    fontWeight: '600',
    color: '#64748b',
  },
  removeWeightBtn: {
    padding: 4,
    borderRadius: 4,
    backgroundColor: '#fee2e2',
  },
  simplifiedGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  simplifiedZoneCell: {
    flexGrow: 1,
    flexBasis: '30%',
    minWidth: 100,
    backgroundColor: '#ffffff',
    borderRadius: 6,
    padding: 6,
    borderWidth: 1,
    borderColor: '#e2e8f0',
  },
  zoneTag: {
    borderRadius: 4,
    paddingHorizontal: 6,
    paddingVertical: 2,
    marginBottom: 4,
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  zoneTagText: {
    fontSize: 10,
    fontWeight: '800',
  },
  zoneTagSub: {
    fontSize: 8,
    color: '#64748b',
    fontWeight: '600',
  },
  zoneInputWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#f8fafc',
    borderWidth: 1,
    borderColor: '#cbd5e1',
    borderRadius: 4,
    paddingHorizontal: 6,
  },
  rupeeSymbol: {
    fontSize: 12,
    fontWeight: '700',
    color: '#64748b',
    marginRight: 2,
  },
  rateNumberInput: {
    flex: 1,
    height: 28,
    fontSize: 12,
    fontWeight: '700',
    color: '#0f172a',
    paddingVertical: 0,
  },
  standardGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
  },
  standardZoneCell: {
    flexGrow: 1,
    flexBasis: '13%',
    minWidth: 65,
    backgroundColor: '#ffffff',
    borderRadius: 6,
    padding: 4,
    borderWidth: 1,
    borderColor: '#e2e8f0',
    alignItems: 'center',
  },
  standardZoneLabel: {
    fontSize: 9,
    fontWeight: '800',
    color: '#475569',
    marginBottom: 2,
  },
  standardInputWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#f8fafc',
    borderWidth: 1,
    borderColor: '#cbd5e1',
    borderRadius: 4,
    paddingHorizontal: 4,
    width: '100%',
  },
  rupeeSymbolSmall: {
    fontSize: 10,
    fontWeight: '700',
    color: '#94a3b8',
    marginRight: 1,
  },
  standardRateInput: {
    flex: 1,
    height: 26,
    fontSize: 11,
    fontWeight: '700',
    color: '#0f172a',
    paddingVertical: 0,
    textAlign: 'center',
  },
  rateCardBottomBar: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    gap: 10,
    marginTop: 16,
    paddingVertical: 12,
    borderTopWidth: 1,
    borderTopColor: '#e2e8f0',
  },
  rateViewBadge: {
    backgroundColor: '#eff6ff',
    borderWidth: 1,
    borderColor: '#bfdbfe',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 6,
  },
  rateViewBadgeText: {
    fontSize: 10,
    fontWeight: '800',
    color: '#1d4ed8',
  },
  rateEditBadge: {
    backgroundColor: '#fef3c7',
    borderWidth: 1,
    borderColor: '#fde68a',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 6,
  },
  rateEditBadgeText: {
    fontSize: 10,
    fontWeight: '800',
    color: '#b45309',
  },
  rateEmptyCard: {
    backgroundColor: '#ffffff',
    borderRadius: 12,
    padding: 24,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: '#e2e8f0',
    marginVertical: 12,
  },
  rateEmptyTitle: {
    fontSize: 16,
    fontWeight: '800',
    color: '#1e293b',
    marginTop: 10,
    marginBottom: 4,
  },
  rateEmptySub: {
    fontSize: 13,
    color: '#64748b',
    textAlign: 'center',
    marginBottom: 16,
    maxWidth: 340,
    lineHeight: 18,
  },
  rateEmptyActions: {
    flexDirection: 'row',
    gap: 10,
    flexWrap: 'wrap',
    justifyContent: 'center',
  },
  rateViewZoneVal: {
    fontSize: 14,
    fontWeight: '800',
    color: '#0f172a',
    marginTop: 4,
  },
  rateViewZoneValEmpty: {
    color: '#94a3b8',
    fontWeight: '500',
  },
  rateStandardViewVal: {
    fontSize: 11,
    fontWeight: '800',
    color: '#0f172a',
    marginTop: 2,
  },
  rateStandardViewValEmpty: {
    color: '#94a3b8',
    fontWeight: '500',
  },
  modeTierCountBadge: {
    backgroundColor: '#f1f5f9',
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 4,
  },
  modeTierCountText: {
    fontSize: 10,
    fontWeight: '700',
    color: '#64748b',
  },
});

export default React.memo(AdminScreen);
