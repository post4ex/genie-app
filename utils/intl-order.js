// utils/intl-order.js — International/Global order helpers.
// ESM port of WEBAPP/jawaS/assign-global.js helpers (resolveIntlShipmentTypeId,
// isGlobalShipmentOrder) so the Assign Global flow can reuse the exact same
// detection rules as the web tile.

// Label (or id) → sKart shipment type id used by /api/intl/get-rates and /book.
const SHIPMENT_TYPE_IDS = {
  '1': '1', 'parcel / sample': '1', parcel: '1', sample: '1',
  '2': '2', 'courier document': '2', dox: '2', document: '2', doc: '2',
  '4': '4', commercial: '4',
  '5': '5', 'cargo commercial': '5',
  '6': '6', 'e-commerce': '6', ecommerce: '6',
  '7': '7', 'csb v': '7',
  '8': '8', 'fair & exhibition': '8',
};

export function intlShipmentTypeId(val) {
  const k = String(val || '').trim().toLowerCase();
  return SHIPMENT_TYPE_IDS[k] || '1';
}

// Shipment types offered on the Assign Global form (web <select> order).
export const INTL_SHIPMENT_TYPES = [
  { value: '1', label: 'Parcel / Sample' },
  { value: '2', label: 'Courier Document' },
  { value: '4', label: 'Commercial' },
  { value: '5', label: 'Cargo Commercial' },
  { value: '6', label: 'E-commerce' },
  { value: '7', label: 'CSB V' },
  { value: '8', label: 'Fair & Exhibition' },
];

// Consignor document types (skart consignor_doc_type).
export const INTL_DOC_TYPES = [
  { value: '1', label: 'PAN' },
  { value: '2', label: 'Aadhaar' },
  { value: '4', label: 'GSTIN' },
  { value: '5', label: 'Passport' },
];

const getContact = (lookup, uid) => {
  if (!uid) return null;
  if (lookup instanceof Map) return lookup.get(uid) || null;
  if (lookup && typeof lookup === 'object') return lookup[uid] || null;
  return null;
};

const isIndianPin = (p) => /^[0-9]{6}$/.test(String(p || '').trim());

const isForeignPincode = (p) => {
  const v = String(p || '').trim();
  return !!v && v !== '0000' && !isIndianPin(v);
};

const normCountry = (v) => String(v || '').trim().toUpperCase();

// Same decision tree as window.isGlobalShipmentOrder on the web: a shipment is
// global when the consignee is flagged GLOBAL, a foreign country/zone is set,
// the booking/shipment type says EXPORT/IMPORT/INTL/GLOBAL, or either leg uses
// a non-Indian pincode.
export function isGlobalShipmentOrder(order, b2b2cLookup) {
  if (!order || !order.REFERENCE) return false;

  const cnee = getContact(b2b2cLookup, order.CONSIGNEE);
  const cnor = getContact(b2b2cLookup, order.CONSIGNOR);
  const zone = normCountry(order.ZONE || cnee?.ZONE);
  const cneeGlobal = normCountry(cnee?.GLOBAL) === 'Y';
  const ctry = normCountry(cnee?.COUNTRY);
  const is2LetterCountry = /^[A-Z]{2}$/.test(zone) && zone !== 'IN';
  const destCountry = normCountry(order.DEST_COUNTRY);
  const destCountryCode = normCountry(order.DEST_COUNTRY_CODE) || normCountry(order.DEST_COUNTRY);
  const destIsForeign = (destCountry && destCountry !== 'INDIA') ||
    (destCountryCode && destCountryCode !== 'IN' && destCountryCode !== 'INDIA');

  const cnorCountry = normCountry(cnor?.COUNTRY);
  const originIsForeign =
    (cnorCountry && cnorCountry !== 'INDIA' && cnorCountry !== 'IN') ||
    isForeignPincode(order.ORIGIN_PINCODE) ||
    isForeignPincode(cnor?.PINCODE);

  const shipTypeText = `${normCountry(order.BOOKING_TYPE)} ${normCountry(order.SHIPMENT_TYPE)}`;
  const typeSaysIntl = /EXPORT|IMPORT|INTL|GLOBAL/.test(shipTypeText);

  return cneeGlobal ||
    (ctry && ctry !== 'INDIA' && ctry !== 'IN') ||
    is2LetterCountry ||
    destIsForeign ||
    typeSaysIntl ||
    isForeignPincode(order.DEST_PINCODE) ||
    isForeignPincode(cnee?.PINCODE) ||
    originIsForeign;
}
