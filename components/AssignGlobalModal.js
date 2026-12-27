// components/AssignGlobalModal.js — International leg assignment sheet.
// React port of WEBAPP/jawaS/assign-global.js (mountAssignGlobalForm + tile):
//   summary (client/date/weight/value/legs/from/to/products)
//   → "Fetch Global Rates" (/api/intl/get-rates, radio list, cheapest preselected)
//   → notify audience checkboxes (consignor/consignee/client/groups)
//   → Reference ID, Shipment Type, Consignor Doc Type/Number, manual Intl AWB
//   → Preview Payload (dry run) + Post.
// Manual Intl AWB filled = data update only (INTL_AWB PATCH, no external post).
// Blank = /api/intl/book, then PATCH INTL_AWB / INTL_CARRIER / SKART_* — the
// domestic CARRIER / AWB_NUMBER leg is never touched.

import React, { useEffect, useMemo, useState } from 'react';
import {
  Modal, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput,
  TouchableOpacity, View, KeyboardAvoidingView, Keyboard,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Button from './Button';
import Dropdown from './Dropdown';
import GradientText from './GradientText';
import Icon, { GradientGlyph } from './icons';
import { useToast } from './Toast';
import LoadingOverlay from './LoadingOverlay';
import { fmtDate } from '../utils/formatIST';
import { INTL_SHIPMENT_TYPES, INTL_DOC_TYPES, intlShipmentTypeId } from '../utils/intl-order';

const BRAND = ['#9C2007', '#f59e0b'];
const NOTIFY_OPTIONS = [
  { key: 'consignor', label: 'Consignor' },
  { key: 'consignee', label: 'Consignee' },
  { key: 'client', label: 'Client' },
  { key: 'groups', label: 'Groups' },
];
const DEFAULT_NOTIFY = { consignor: false, consignee: false, client: true, groups: true };

const defaultDocType = (cnor = {}) =>
  (cnor.GSTIN ? '4' : cnor.PAN ? '1' : cnor.AADHAAR ? '2' : '1');
const defaultDocNo = (cnor = {}) =>
  (cnor.GSTIN || cnor.PAN || cnor.AADHAAR || '');

export default function AssignGlobalModal({
  visible,
  onClose,
  order,
  token,
  apiBase,
  b2b2cMap = {},
  boxes = [],
  products = [],
  onSuccess,
}) {
  const insets = useSafeAreaInsets();
  const showToast = useToast();
  const reference = order?.REFERENCE || '';
  const cnor = b2b2cMap[order?.CONSIGNOR] || {};
  const cnee = b2b2cMap[order?.CONSIGNEE] || {};

  // PRODUCTS rows for the invoice; EWB rows are excluded (web parity).
  const prods = useMemo(
    () => (products || []).filter((p) => p?.DOC_TYPE !== 'EWB'),
    [products],
  );

  const [shipType, setShipType] = useState('1');
  const [docType, setDocType] = useState('1');
  const [docNo, setDocNo] = useState('');
  const [manualAwb, setManualAwb] = useState('');
  const [notifyOpts, setNotifyOpts] = useState(DEFAULT_NOTIFY);

  const [rates, setRates] = useState([]);
  const [rateIdx, setRateIdx] = useState(0);
  const [ratesLoading, setRatesLoading] = useState(false);
  const [ratesError, setRatesError] = useState('');

  const [loading, setLoading] = useState(false);
  const [response, setResponse] = useState(null); // { tone, message, preview? }
  const selectedRate = rates[rateIdx] || null;

  useEffect(() => {
    if (!visible || !order) return;
    const contact = b2b2cMap[order.CONSIGNOR] || {};
    setShipType(intlShipmentTypeId(order.SHIPMENT_TYPE || '1'));
    setDocType(defaultDocType(contact));
    setDocNo(defaultDocNo(contact));
    setManualAwb(String(order.INTL_AWB || '').trim());
    setNotifyOpts(DEFAULT_NOTIFY);
    setRates([]);
    setRateIdx(0);
    setRatesError('');
    setResponse(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visible, order?.REFERENCE]);

  const authHeaders = {
    'Content-Type': 'application/json',
    Authorization: `Bearer ${token}`,
  };

  const fetchRates = async () => {
    if (!order) return;
    setRatesLoading(true);
    setRatesError('');
    setRates([]);
    try {
      const isImport = String(order.BOOKING_TYPE || '').trim().toUpperCase() === 'IMPORT';
      const foreignParty = isImport ? cnor : cnee;
      const indianParty = isImport ? cnee : cnor;
      const res = await fetch(`${apiBase}/api/intl/get-rates`, {
        method: 'POST',
        headers: authHeaders,
        body: JSON.stringify({
          origin_pincode: indianParty.PINCODE || (isImport ? order.DEST_PINCODE : order.ORIGIN_PINCODE) || '248001',
          destination_pincode: foreignParty.PINCODE || (isImport ? order.ORIGIN_PINCODE : order.DEST_PINCODE) || '0000',
          country_code: foreignParty.ZONE || (isImport ? order.ORIGIN_COUNTRY_CODE : order.DEST_COUNTRY_CODE) || order.ZONE || '',
          country_name: foreignParty.COUNTRY || (isImport ? order.ORIGIN_COUNTRY : order.DEST_COUNTRY) || '',
          city: foreignParty.CITY || (isImport ? order.ORIGIN_CITY : order.DEST_CITY) || '',
          state: foreignParty.CODE_STATE || foreignParty.STATE || '',
          state_name: foreignParty.STATE || '',
          shipment_type: shipType || '1',
          booking_type: isImport ? '2' : '1',
          boxes: (boxes || []).map((b) => ({
            actualWeight: b.WEIGHT, length: b.LENGTH, breadth: b.BREADTH, height: b.HIGHT,
          })),
          products: prods.map((p) => ({
            name: p.PRODUCT, hsnCode: p.HSN_CODE, qty: p.QTY, amount: p.AMOUNT,
          })),
        }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(json.detail || json.message || 'Failed to fetch global rates');
      const list = json?.data || [];
      setRates(list);
      setRateIdx(0);
      if (!list.length) {
        setRatesError('No rates returned for this destination/weight.');
      }
    } catch (err) {
      setRatesError(err.message || 'Network error fetching rates');
    } finally {
      setRatesLoading(false);
    }
  };

  const patchOrder = async (fields) => {
    const res = await fetch(`${apiBase}/api/updateOrder`, {
      method: 'PATCH',
      headers: authHeaders,
      body: JSON.stringify({ reference, ...fields }),
    });
    if (!res.ok) {
      const errData = await res.json().catch(() => ({}));
      throw new Error(errData.detail || errData.message || 'Failed to update order');
    }
  };

  const notify = () => ({ ...notifyOpts });

  const run = async (dryRun) => {
    if (!order) return;
    const manual = manualAwb.trim();
    setLoading(true);
    setResponse(null);
    try {
      if (!dryRun && manual) {
        // User already has the AWB from the airline/agent → data-only save.
        await patchOrder({ INTL_AWB: manual, notify: notify() });
        setResponse({ tone: 'success', message: `Intl AWB saved (no post): ${manual}` });
        if (onSuccess) onSuccess({ reference, awb: manual, booked: false });
        setTimeout(() => onClose(), 900);
      } else {
        const res = await fetch(`${apiBase}/api/intl/book`, {
          method: 'POST',
          headers: authHeaders,
          body: JSON.stringify({
            reference,
            courier_id: selectedRate?.courier_id || null,
            product_code: selectedRate?.product_code || '',
            shipment_type: shipType || '1',
            consignor_doc_type: docType || '1',
            consignor_doc_no: docNo.trim(),
            notify: notify(),
            dry_run: dryRun,
          }),
        });
        const json = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(json.detail || json.message || 'sKart booking failed');

        if (dryRun) {
          setResponse({
            tone: 'preview',
            message: 'Payload Preview (Dry Run)',
            preview: JSON.stringify(json.payload || {}, null, 2),
          });
        } else {
          if (json?.awb) {
            const patch = {
              INTL_AWB: json.awb,
              INTL_CARRIER: selectedRate?.product_name || selectedRate?.courier_name || 'Intl',
              notify: notify(),
            };
            if (json.skart_product_id) patch.SKART_PRODUCT_ID = json.skart_product_id;
            if (json.skart_order_id) patch.SKART_ORDER_ID = json.skart_order_id;
            if (json.skart_pickup_id) patch.SKART_PICKUP_ID = json.skart_pickup_id;
            await patchOrder(patch);
          }
          setResponse({ tone: 'success', message: `Global booking confirmed! AWB: ${json?.awb || 'Generated'}` });
          if (onSuccess) onSuccess({ reference, awb: json?.awb || '', booked: true, rate: selectedRate });
          setTimeout(() => onClose(), 900);
        }
      }
      Keyboard.dismiss();
    } catch (err) {
      setResponse({ tone: 'error', message: `Error: ${err.message || 'Request failed'}` });
      showToast({ title: 'Global Assign Failed', msg: err.message || 'Request failed', tone: 'error' });
    } finally {
      setLoading(false);
    }
  };

  if (!visible) return null;

  const submitLabel = manualAwb.trim() ? 'Save Intl AWB' : 'Post';
  const boxCount = (boxes || []).length || order?.PIECS || 1;

  return (
    <Modal visible={visible} animationType="slide" transparent onRequestClose={onClose}>
      <View style={styles.overlay}>
        <TouchableOpacity
          activeOpacity={1}
          style={styles.backdrop}
          onPress={onClose}
          accessibilityRole="button"
          accessibilityLabel="Dismiss modal backdrop"
        />
        <KeyboardAvoidingView
          behavior={Platform.OS === 'ios' ? 'padding' : undefined}
          style={styles.sheetContainer}
        >
          <View style={[styles.sheet, { paddingBottom: Math.max(insets.bottom, 12) }]}>
            {/* Header */}
            <View style={styles.header}>
              <View style={styles.headerTitleRow}>
                <GradientGlyph name="earth" size={22} colors={BRAND} />
                <View style={{ flex: 1 }}>
                  <GradientText colors={BRAND} style={styles.title} numberOfLines={1}>
                    Assign Global : {reference}
                  </GradientText>
                  <Text style={styles.headerSub} numberOfLines={1}>
                    Fetch international rates & post global booking
                  </Text>
                </View>
                <Button
                  variant="tint"
                  size="sm"
                  iconOnly
                  icon="close"
                  onPress={onClose}
                  accessibilityLabel="Close assign global modal"
                  style={{ marginLeft: 6 }}
                />
              </View>
            </View>

            <View style={{ flex: 1, position: 'relative' }}>
            <ScrollView
              style={styles.body}
              contentContainerStyle={styles.bodyContent}
              keyboardShouldPersistTaps="handled"
              automaticallyAdjustKeyboardInsets={true}
            >
              {/* Order summary (web `ag-order-summary`) */}
              <View style={styles.summaryCard}>
                <View style={styles.summaryGrid}>
                  <View style={styles.summaryCell}>
                    <Text style={styles.summaryKey}>Client:</Text>
                    <Text style={styles.summaryVal}>{order?.CODE || '—'}</Text>
                  </View>
                  <View style={styles.summaryCell}>
                    <Text style={styles.summaryKey}>Date:</Text>
                    <Text style={styles.summaryVal}>{order?.ORDER_DATE ? fmtDate(order.ORDER_DATE) : '—'}</Text>
                  </View>
                  <View style={styles.summaryCell}>
                    <Text style={styles.summaryKey}>Weight:</Text>
                    <Text style={styles.summaryVal}>
                      {(parseFloat(order?.WEIGHT || 0) || 0).toFixed(2)} kg (Chg: {(parseFloat(order?.CHG_WT || 0) || 0).toFixed(2)} kg)
                    </Text>
                  </View>
                  <View style={styles.summaryCell}>
                    <Text style={styles.summaryKey}>Value:</Text>
                    <Text style={styles.summaryVal}>₹{order?.VALUE || 0} ({boxCount} box)</Text>
                  </View>
                  <View style={styles.summaryFull}>
                    <Text style={styles.summaryKey}>Domestic leg:</Text>
                    <Text style={styles.summaryVal}>
                      {order?.CARRIER || '-'} / {order?.AWB_NUMBER || '-'}
                    </Text>
                  </View>
                  <View style={styles.summaryFull}>
                    <Text style={styles.summaryKey}>Intl leg:</Text>
                    <Text style={styles.summaryVal}>
                      {order?.INTL_CARRIER || '-'} / {order?.INTL_AWB || 'Not booked'}
                    </Text>
                  </View>
                  <View style={styles.summaryFull}>
                    <Text style={styles.summaryKey}>From:</Text>
                    <Text style={styles.summaryVal} numberOfLines={1}>
                      {cnor.NAME || order?.CONSIGNOR} ({cnor.CITY || order?.ORIGIN_CITY || ''}, {cnor.PINCODE || order?.ORIGIN_PINCODE || ''})
                    </Text>
                  </View>
                  <View style={styles.summaryFull}>
                    <Text style={styles.summaryKey}>To:</Text>
                    <Text style={styles.summaryVal} numberOfLines={1}>
                      {cnee.NAME || order?.CONSIGNEE} ({cnee.CITY || order?.DEST_CITY || ''}, {cnee.COUNTRY || order?.ZONE || ''})
                    </Text>
                  </View>
                  <View style={styles.summaryFull}>
                    <Text style={styles.summaryKey}>Products:</Text>
                    <Text style={styles.summaryVal} numberOfLines={2}>
                      {prods.map((p) => `${p.PRODUCT} [HSN:${p.HSN_CODE || '-'} x${p.QTY || 1}]`).join(', ') || '—'}
                    </Text>
                  </View>
                </View>
              </View>

              {/* Rates */}
              <View style={styles.ratesHead}>
                <Text style={styles.ratesHeadText}>Global carrier rates</Text>
                <Button
                  variant="primary"
                  size="sm"
                  icon="refresh"
                  label={ratesLoading ? 'Fetching...' : 'Fetch Global Rates'}
                  loading={ratesLoading}
                  disabled={ratesLoading}
                  onPress={fetchRates}
                />
              </View>
              {ratesError ? (
                <View style={styles.ratesError}>
                  <Text style={styles.ratesErrorText}>{ratesError}</Text>
                </View>
              ) : null}
              {rates.length ? (
                <View style={styles.ratesList}>
                  {rates.map((r, i) => {
                    const on = i === rateIdx;
                    return (
                      <Pressable
                        key={`${r.product_code || r.product_name}-${i}`}
                        onPress={() => setRateIdx(i)}
                        style={[styles.rateRow, on && styles.rateRowOn]}
                        accessibilityRole="radio"
                        accessibilityState={{ selected: on }}
                      >
                        <View style={[styles.radio, on && styles.radioOn]}>
                          {on ? <View style={styles.radioDot} /> : null}
                        </View>
                        <View style={{ flex: 1, minWidth: 0 }}>
                          <Text style={styles.rateName} numberOfLines={1}>{r.product_name}</Text>
                          <Text style={styles.rateMeta} numberOfLines={1}>
                            ({r.product_code}) · {r.tat_days}d · {r.chargeable_weight}kg
                          </Text>
                        </View>
                        <Text style={styles.ratePrice}>
                          ₹{Number(r.total_with_gst || r.cost || 0).toFixed(2)}
                        </Text>
                      </Pressable>
                    );
                  })}
                </View>
              ) : null}

              {/* Notify audience */}
              <View style={styles.notifyRow}>
                {NOTIFY_OPTIONS.map((opt) => {
                  const on = !!notifyOpts[opt.key];
                  return (
                    <Pressable
                      key={opt.key}
                      onPress={() => setNotifyOpts((prev) => ({ ...prev, [opt.key]: !prev[opt.key] }))}
                      style={styles.notifyOption}
                      accessibilityRole="checkbox"
                      accessibilityState={{ checked: on }}
                      accessibilityLabel={`Notify ${opt.label}`}
                    >
                      <View style={[styles.checkbox, on && styles.checkboxOn]}>
                        {on ? <Icon name="check" size={11} color="#ffffff" /> : null}
                      </View>
                      <Text style={styles.notifyLabel}>{opt.label}</Text>
                    </Pressable>
                  );
                })}
              </View>

              {/* Reference + shipment type */}
              <View style={styles.sectionCard}>
                <Text style={styles.sectionTitle}>Global booking</Text>
                <Text style={styles.fieldLabel}>REFERENCE ID</Text>
                <View style={styles.readonlyField}>
                  <Text style={styles.readonlyText} numberOfLines={1}>{reference}</Text>
                </View>

                <View style={{ marginTop: 12 }}>
                  <Dropdown
                    label="SHIPMENT TYPE"
                    value={shipType}
                    options={INTL_SHIPMENT_TYPES}
                    onChange={setShipType}
                  />
                </View>

                <View style={styles.fieldRow}>
                  <View style={{ flex: 1, minWidth: 0 }}>
                    <Dropdown
                      label="CONSIGNOR DOC TYPE"
                      value={docType}
                      options={INTL_DOC_TYPES}
                      onChange={setDocType}
                    />
                  </View>
                  <View style={{ flex: 1.2, minWidth: 0 }}>
                    <Text style={styles.fieldLabel}>CONSIGNOR DOC NUMBER</Text>
                    <TextInput
                      value={docNo}
                      onChangeText={setDocNo}
                      placeholder="PAN / Aadhaar / GSTIN"
                      placeholderTextColor="#94a3b8"
                      style={styles.input}
                      autoCapitalize="characters"
                    />
                  </View>
                </View>

                <View style={{ marginTop: 12 }}>
                  <Text style={styles.fieldLabel}>MANUAL INTL AWB (OPTIONAL)</Text>
                  <TextInput
                    value={manualAwb}
                    onChangeText={(t) => setManualAwb(t.toUpperCase())}
                    placeholder="Leave blank for auto international AWB"
                    placeholderTextColor="#94a3b8"
                    style={styles.input}
                    autoCapitalize="characters"
                  />
                  {manualAwb.trim() ? (
                    <Text style={styles.manualHint}>
                      Filled → only the Intl AWB is saved, no external post is made.
                    </Text>
                  ) : null}
                </View>
              </View>

              {response ? (
                <View
                  style={[
                    styles.responseBanner,
                    response.tone === 'success' && styles.responseSuccess,
                    response.tone === 'error' && styles.responseError,
                    response.tone === 'preview' && styles.responsePreview,
                  ]}
                >
                  <Text
                    style={[
                      styles.responseText,
                      response.tone === 'success' && styles.responseTextSuccess,
                      response.tone === 'error' && styles.responseTextError,
                      response.tone === 'preview' && styles.responseTextPreview,
                    ]}
                  >
                    {response.message}
                  </Text>
                  {response.preview ? (
                    <ScrollView horizontal style={styles.previewScroll}>
                      <Text style={styles.previewText}>{response.preview}</Text>
                    </ScrollView>
                  ) : null}
                </View>
              ) : null}
            </ScrollView>
            <LoadingOverlay visible={loading} text="Saving international leg..." />
            </View>

            {/* Footer — Preview Payload + Post/Save Intl AWB */}
            <View style={styles.footer}>
              <Button
                variant="secondary"
                size="md"
                label="Preview Payload"
                onPress={() => run(true)}
                disabled={loading}
                style={styles.footerPreview}
              />
              <Button
                variant="primary"
                size="md"
                icon="check"
                label={submitLabel}
                loading={loading}
                onPress={() => run(false)}
                disabled={loading}
                style={styles.footerSave}
              />
            </View>
          </View>
        </KeyboardAvoidingView>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  overlay: {
    flex: 1,
    backgroundColor: 'rgba(15, 23, 42, 0.55)',
    justifyContent: 'flex-end',
    alignItems: 'center',
    width: '100%',
  },
  backdrop: { ...StyleSheet.absoluteFillObject, backgroundColor: 'transparent' },
  sheetContainer: { width: '100%', height: '94%', alignItems: 'center', justifyContent: 'flex-end' },
  sheet: {
    width: '100%',
    maxWidth: Platform.OS === 'web' ? 720 : '100%',
    height: '100%',
    backgroundColor: '#ffffff',
    borderTopLeftRadius: 22,
    borderTopRightRadius: 22,
    alignSelf: 'center',
    overflow: 'hidden',
    ...(Platform.OS === 'web'
      ? { boxShadow: '0px -4px 24px rgba(0, 0, 0, 0.18)' }
      : { shadowColor: '#000', shadowOffset: { width: 0, height: -4 }, shadowOpacity: 0.18, shadowRadius: 24, elevation: 12 }),
  },
  header: {
    paddingHorizontal: 18,
    paddingVertical: 14,
    borderBottomWidth: 1,
    borderBottomColor: '#f1f5f9',
    backgroundColor: '#f8fafc',
  },
  headerTitleRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  title: { fontSize: 16, fontWeight: '900' },
  headerSub: { fontSize: 11, color: '#64748b', fontWeight: '600', marginTop: 2 },
  body: { flex: 1, minHeight: 0 },
  bodyContent: { padding: 16, paddingBottom: 32 },

  // Summary
  summaryCard: {
    backgroundColor: '#f8fafc',
    borderWidth: 1,
    borderColor: '#e2e8f0',
    borderRadius: 12,
    padding: 12,
    marginBottom: 12,
  },
  summaryGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  summaryCell: { width: '47%' },
  summaryFull: { width: '100%' },
  summaryKey: { fontSize: 11, color: '#94a3b8', fontWeight: '700' },
  summaryVal: { fontSize: 12, color: '#0f172a', fontWeight: '700', marginTop: 1 },

  // Rates
  ratesHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8, marginBottom: 8 },
  ratesHeadText: { flex: 1, fontSize: 12, color: '#475569', fontWeight: '700' },
  ratesError: { backgroundColor: '#fffbeb', borderWidth: 1, borderColor: '#fde68a', borderRadius: 10, padding: 10, marginBottom: 10 },
  ratesErrorText: { color: '#b45309', fontSize: 12, fontWeight: '700' },
  ratesList: { gap: 8, marginBottom: 12 },
  rateRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    borderWidth: 1,
    borderColor: '#e2e8f0',
    borderRadius: 10,
    paddingHorizontal: 10,
    paddingVertical: 9,
    backgroundColor: '#ffffff',
  },
  rateRowOn: { borderColor: '#818cf8', backgroundColor: '#eef2ff' },
  radio: {
    width: 16, height: 16, borderRadius: 8, borderWidth: 1.5, borderColor: '#94a3b8',
    alignItems: 'center', justifyContent: 'center',
  },
  radioOn: { borderColor: '#4f46e5' },
  radioDot: { width: 8, height: 8, borderRadius: 4, backgroundColor: '#4f46e5' },
  rateName: { fontSize: 12.5, color: '#0f172a', fontWeight: '800' },
  rateMeta: { fontSize: 11, color: '#64748b', fontWeight: '600', marginTop: 1 },
  ratePrice: { fontSize: 12.5, color: '#4338ca', fontWeight: '800' },

  // Notify
  notifyRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'space-between',
    borderWidth: 1,
    borderColor: '#cbd5e1',
    borderRadius: 10,
    paddingHorizontal: 8,
    paddingVertical: 8,
    marginBottom: 12,
    gap: 6,
  },
  notifyOption: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 4, paddingVertical: 3 },
  checkbox: {
    width: 18, height: 18, borderRadius: 4, borderWidth: 1.5, borderColor: '#94a3b8',
    backgroundColor: '#ffffff', alignItems: 'center', justifyContent: 'center',
  },
  checkboxOn: { backgroundColor: '#2563eb', borderColor: '#2563eb' },
  notifyLabel: { color: '#334155', fontSize: 12.5, fontWeight: '700' },

  sectionCard: {
    backgroundColor: '#f8fafc',
    borderWidth: 1,
    borderColor: '#e2e8f0',
    borderRadius: 14,
    padding: 12,
    marginBottom: 12,
  },
  sectionTitle: { color: '#334155', fontSize: 12, fontWeight: '800', marginBottom: 10, letterSpacing: 0.2 },
  fieldLabel: { color: '#64748b', fontSize: 10, fontWeight: '800', letterSpacing: 1, marginBottom: 6 },
  readonlyField: {
    backgroundColor: '#f1f5f9',
    borderWidth: 1,
    borderColor: '#e2e8f0',
    borderRadius: 11,
    paddingHorizontal: 12,
    paddingVertical: 11,
  },
  readonlyText: { color: '#0f172a', fontSize: 13, fontWeight: '700' },
  fieldRow: { flexDirection: 'row', gap: 10, marginTop: 12 },
  input: {
    backgroundColor: '#ffffff',
    borderWidth: 1,
    borderColor: '#cbd5e1',
    borderRadius: 11,
    paddingHorizontal: 12,
    paddingVertical: Platform.OS === 'web' ? 10 : 9,
    fontSize: 13,
    color: '#0f172a',
    fontWeight: '700',
  },
  manualHint: { color: '#64748b', fontSize: 11, fontWeight: '600', marginTop: 6 },

  // Response
  responseBanner: { borderWidth: 1, borderRadius: 10, padding: 12, marginBottom: 12 },
  responseSuccess: { backgroundColor: '#f0fdf4', borderColor: '#bbf7d0' },
  responseError: { backgroundColor: '#fef2f2', borderColor: '#fecaca' },
  responsePreview: { backgroundColor: '#eff6ff', borderColor: '#bfdbfe' },
  responseText: { fontSize: 12, fontWeight: '700' },
  responseTextSuccess: { color: '#15803d' },
  responseTextError: { color: '#b91c1c' },
  responseTextPreview: { color: '#1e3a8a' },
  previewScroll: { marginTop: 8, maxHeight: 190 },
  previewText: { fontSize: 10.5, color: '#1e293b', fontFamily: Platform.OS === 'ios' ? 'Menlo' : 'monospace' },

  footer: {
    flexDirection: 'row',
    paddingHorizontal: 16,
    paddingTop: 12,
    borderTopWidth: 1,
    borderTopColor: '#f1f5f9',
    backgroundColor: '#ffffff',
    gap: 10,
  },
  footerPreview: { flex: 1 },
  footerSave: { flex: 1.2 },
});
