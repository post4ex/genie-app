// components/AssignCarrierModal.js — Dedicated Assign Carrier & AWB bottom sheet modal,
// matching BookOrderScreen SearchBar AWB box, centralized Dropdown for Carriers,
// DatePickerModal for dates, and removing legacy Dynamic AWB field.

import React, { useState, useEffect, useMemo, useRef } from 'react';
import {
  StyleSheet, View, Text, Modal, ScrollView, Pressable, TouchableOpacity,
  TextInput, Platform, Keyboard, KeyboardAvoidingView
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Button from './Button';
import Dropdown from './Dropdown';
import DatePickerModal from './DatePickerModal';
import SearchBar from './SearchBar';
import GradientText from './GradientText';
import Icon, { GradientGlyph } from './icons';
import { useToast } from './Toast';
import LoadingOverlay from './LoadingOverlay';
import AggregatorSyncPanel, { isAutoSyncCarrier } from './AggregatorSyncPanel';
import AggregatorCalcPanel from './AggregatorCalcPanel';
import { fmtDate } from '../utils/formatIST';

const BRAND = ['#9C2007', '#f59e0b'];
// Notification audience — same labels/defaults as the web Assign Carrier form
// (defaults match config.py WA_*_CARRIER: client + groups on).
const NOTIFY_OPTIONS = [
  { key: 'consignor', label: 'Consignor' },
  { key: 'consignee', label: 'Consignee' },
  { key: 'client', label: 'Client' },
  { key: 'groups', label: 'Groups' },
];
const DEFAULT_NOTIFY = { consignor: false, consignee: false, client: true, groups: true };
const DEFAULT_CARRIERS = [
  'DELHIVERY', 'BLUEDART', 'DTDC', 'TRACKON', 'PROFESSIONAL',
  'SAFEEXPRESS', 'SPOTON', 'V-XPRESS', 'TCI EXPRESS', 'FEDEX', 'DHL', 'OTHER'
];

const formatDateDisplay = (dateStr) => {
  if (!dateStr) return 'Select Date';
  if (/^\d{2}-\d{2}-\d{4}$/.test(dateStr)) return dateStr;
  const parts = String(dateStr).split('-');
  if (parts.length === 3 && parts[0].length === 4) {
    return `${parts[2]}-${parts[1]}-${parts[0]}`;
  }
  const formatted = fmtDate(dateStr, 'date');
  return formatted !== 'N/A' ? formatted : String(dateStr);
};

export default function AssignCarrierModal({
  visible,
  onClose,
  order,
  token,
  apiBase,
  b2b2cMap = {},
  carriersMap = {},
  isManagerPlus = false,
  onSuccess
}) {
  const insets = useSafeAreaInsets();
  const showToast = useToast();
  const [carrier, setCarrier] = useState('');
  const [awb, setAwb] = useState('');
  const [orderDate, setOrderDate] = useState('');
  const [transitDate, setTransitDate] = useState('');
  const [loading, setLoading] = useState(false);
  const [response, setResponse] = useState(null); // { tone: 'success' | 'error', message }
  useEffect(() => {
    if (!response?.message) return;
    if (response.tone === 'error') {
      showToast({ title: 'Assign Carrier Failed', msg: response.message, tone: 'error' });
    }
  }, [response]);
  const [fieldErrors, setFieldErrors] = useState({ carrier: '', awb: '' });
  const [notifyOpts, setNotifyOpts] = useState(DEFAULT_NOTIFY);
  const [activeTab, setActiveTab] = useState('manual');

  const carrierOptions = useMemo(() => {
    if (carriersMap && Object.keys(carriersMap).length > 0) {
      return Object.entries(carriersMap).map(([k, v]) => {
        const code = (typeof v === 'object' && v?.COMPANY_CODE) ? String(v.COMPANY_CODE).trim() : String(k).trim();
        const name = (typeof v === 'object' && v?.COMPANY_NAME) ? String(v.COMPANY_NAME).trim() : (typeof v === 'string' ? v : code);
        return {
          value: code,
          label: name && name !== code ? `${code} — ${name}` : code,
          sublabel: name && name !== code ? `Company: ${name}` : undefined,
          badge: code,
        };
      });
    }
    return DEFAULT_CARRIERS.map(c => ({ value: c, label: c, badge: c }));
  }, [carriersMap]);

  // Date picker modal controls
  const [datePickerTarget, setDatePickerTarget] = useState(null); // 'order' | 'transit' | null

  const reference = order?.REFERENCE || order?.AWB_NUMBER || 'No Ref';
  const consigneeName = b2b2cMap[order?.CONSIGNEE]?.NAME || order?.CONSIGNEE || '—';
  const nos = order?.PIECS || '—';
  const weight = order?.WEIGHT ? `${order.WEIGHT}kg` : '—';

  useEffect(() => {
    if (visible && order) {
      setCarrier(order.CARRIER || '');
      setAwb(order.AWB_NUMBER || '');
      setOrderDate(order.ORDER_DATE ? formatDateStr(order.ORDER_DATE) : '');
      setTransitDate(order.TRANSIT_DATE ? formatDateStr(order.TRANSIT_DATE) : '');
      setResponse(null);
      setFieldErrors({ carrier: '', awb: '' });
      setNotifyOpts(DEFAULT_NOTIFY);
      setDatePickerTarget(null);
      setActiveTab('manual');
    }
  }, [visible, order]);

  const formatDateStr = (val) => {
    if (!val) return '';
    const date = new Date(typeof val === 'number' ? (val > 1e10 ? val : val * 1000) : val);
    if (isNaN(date.getTime())) return String(val);
    const y = date.getFullYear();
    const m = String(date.getMonth() + 1).padStart(2, '0');
    const d = String(date.getDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
  };

  const handleSubmit = async () => {
    if (isManagerPlus && !awb.trim() && isAutoSyncCarrier(carrier)) {
      setActiveTab('sync');
      return;
    }
    // Field-level validation — web parity (carrier + AWB are the only required
    // fields; dates stay optional).
    const errs = {
      carrier: carrier.trim() ? '' : 'Please select a carrier.',
      awb: awb.trim() ? '' : 'AWB number is required.',
    };
    setFieldErrors(errs);
    if (errs.carrier || errs.awb) {
      setResponse({ tone: 'error', message: 'Please fix the highlighted fields before submitting.' });
      return;
    }

    setLoading(true);
    setResponse(null);

    try {
      const payload = {
        reference: reference,
        CARRIER: carrier.trim().toUpperCase(),
        AWB_NUMBER: awb.trim().toUpperCase(),
        notify: notifyOpts,
      };
      if (orderDate.trim()) payload.ORDER_DATE = new Date(orderDate.trim()).getTime();
      if (transitDate.trim()) payload.TRANSIT_DATE = new Date(transitDate.trim()).getTime();

      const res = await fetch(`${apiBase}/api/updateOrder`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${token}`
        },
        body: JSON.stringify(payload)
      });

      if (!res.ok) {
        const errData = await res.json().catch(() => ({}));
        throw new Error(errData.detail || errData.message || 'Failed to assign carrier & AWB');
      }

      if (onSuccess) onSuccess(reference, carrier.trim().toUpperCase(), awb.trim().toUpperCase());
      setLoading(false);
      Keyboard.dismiss();
      // Popup behaviour: green confirmation, then close (web acPopupModal).
      setResponse({ tone: 'success', message: 'Order updated successfully.' });
      setTimeout(() => onClose(), 700);
    } catch (err) {
      setLoading(false);
      setResponse({ tone: 'error', message: `Error: ${err.message || 'Network error assigning carrier'}` });
    }
  };

  if (!visible) return null;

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
                <GradientGlyph name="truck-check" size={22} colors={BRAND} />
                <View style={{ flex: 1 }}>
                  <GradientText colors={BRAND} style={styles.title} numberOfLines={1}>Assign Carrier : {reference}</GradientText>
                  {/* Consignee / Nos / Weight strip */}
                  <View style={styles.metaRow}>
                    <Text style={[styles.metaValue, styles.metaConsignee]} numberOfLines={1}>{consigneeName}</Text>
                    <View style={styles.metaDivider} />
                    <Text style={styles.metaValue}>Nos: {nos}</Text>
                    <View style={styles.metaDivider} />
                    <Text style={styles.metaValue}>Wt: {weight}</Text>
                  </View>
                </View>
                <Button
                  variant="tint"
                  size="sm"
                  iconOnly
                  icon="close"
                  onPress={onClose}
                  accessibilityLabel="Close assign carrier modal"
                  style={{ marginLeft: 6 }}
                />
              </View>
            </View>

            {/* Form Scroll Area */}
            <View style={{ flex: 1, position: 'relative' }}>
            <ScrollView
              style={styles.body}
              contentContainerStyle={styles.bodyContent}
              keyboardShouldPersistTaps="handled"
              automaticallyAdjustKeyboardInsets={true}
            >
              {/* Manual | Calculate | Sync (API) tabs (Calculate & Sync visible for Manager+) */}
              {isManagerPlus ? (
                <View style={{ flexDirection: 'row', gap: 6, marginBottom: 12 }}>
                  <TouchableOpacity
                    style={[
                      { flex: 1, paddingVertical: 8, borderRadius: 8, borderWidth: 1, borderColor: '#cbd5e1', backgroundColor: '#f8fafc', alignItems: 'center' },
                      activeTab === 'manual' && { backgroundColor: '#0284c7', borderColor: '#0284c7' },
                    ]}
                    onPress={() => setActiveTab('manual')}
                  >
                    <Text style={[{ fontSize: 12, fontWeight: '700', color: '#334155' }, activeTab === 'manual' && { color: '#fff' }]}>Manual</Text>
                  </TouchableOpacity>
                  <TouchableOpacity
                    style={[
                      { flex: 1, paddingVertical: 8, borderRadius: 8, borderWidth: 1, borderColor: '#cbd5e1', backgroundColor: '#f8fafc', alignItems: 'center' },
                      activeTab === 'calc' && { backgroundColor: '#0284c7', borderColor: '#0284c7' },
                    ]}
                    onPress={() => setActiveTab('calc')}
                  >
                    <Text style={[{ fontSize: 12, fontWeight: '700', color: '#334155' }, activeTab === 'calc' && { color: '#fff' }]}>Calculate</Text>
                  </TouchableOpacity>
                  <TouchableOpacity
                    style={[
                      { flex: 1, paddingVertical: 8, borderRadius: 8, borderWidth: 1, borderColor: '#cbd5e1', backgroundColor: '#f8fafc', alignItems: 'center' },
                      activeTab === 'sync' && { backgroundColor: '#0284c7', borderColor: '#0284c7' },
                    ]}
                    onPress={() => setActiveTab('sync')}
                  >
                    <Text style={[{ fontSize: 12, fontWeight: '700', color: '#334155' }, activeTab === 'sync' && { color: '#fff' }]}>Sync (API)</Text>
                  </TouchableOpacity>
                </View>
              ) : null}

              {activeTab === 'calc' && isManagerPlus ? (
                <AggregatorCalcPanel
                  reference={String(reference)}
                  apiBase={apiBase}
                  token={token}
                  isManagerPlus={isManagerPlus}
                />
              ) : activeTab === 'sync' && isManagerPlus ? (
                <AggregatorSyncPanel
                  reference={String(reference)}
                  apiBase={apiBase}
                  token={token}
                  isManagerPlus={isManagerPlus}
                  onSuccess={(res) => {
                    if (res.carrier_code) setCarrier(res.carrier_code);
                    if (res.final_awb) setAwb(res.final_awb);
                    onSuccess?.(reference, res.carrier_code || '', res.final_awb || '');
                  }}
                />
              ) : (
                <>
              {/* Notification audience — web Assign Carrier checkboxes */}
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

              {/* Order — readonly reference (web fieldset) */}
              <View style={styles.sectionCard}>
                <Text style={styles.sectionTitle}>Order</Text>
                <Text style={styles.fieldLabel}>REFERENCE ID</Text>
                <View style={styles.readonlyField}>
                  <Text style={styles.readonlyText} numberOfLines={1}>{reference}</Text>
                </View>
              </View>

              {/* Fields to Update — web fieldset */}
              <View style={styles.sectionCard}>
                <Text style={styles.sectionTitle}>Fields to Update</Text>

                <Dropdown
                  label="CARRIER *"
                  value={carrier}
                  options={carrierOptions}
                  onChange={(v) => {
                    setCarrier(v);
                    if (v) setFieldErrors((prev) => ({ ...prev, carrier: '' }));
                  }}
                  searchable
                  placeholder="Select a carrier"
                />
                {fieldErrors.carrier ? <Text style={styles.fieldError}>{fieldErrors.carrier}</Text> : null}

                <View style={{ marginTop: 12 }}>
                  <Text style={styles.fieldLabel}>AWB NUMBER</Text>
                  <SearchBar
                    value={awb}
                    onChangeText={(t) => {
                      setAwb(t.toUpperCase());
                      if (t.trim()) setFieldErrors((prev) => ({ ...prev, awb: '' }));
                    }}
                    placeholder="AWB number (blank for API sync)"
                    hints={['Scan barcode…', 'Type AWB number…']}
                    onSubmitEditing={handleSubmit}
                    style={{ marginBottom: 0 }}
                  />
                  {fieldErrors.awb ? <Text style={styles.fieldError}>{fieldErrors.awb}</Text> : null}
                </View>

                <View style={styles.fieldRow}>
                  <View style={styles.dateField}>
                    <Text style={styles.fieldLabel}>ORDER DATE</Text>
                    <TouchableOpacity
                      style={styles.datePickerBtn}
                      onPress={() => setDatePickerTarget('order')}
                    >
                      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
                        <Text style={styles.dateText}>{formatDateDisplay(orderDate)}</Text>
                        <Icon name="calendar" size={16} color="#64748b" />
                      </View>
                    </TouchableOpacity>
                  </View>

                  <View style={styles.dateField}>
                    <Text style={styles.fieldLabel}>TRANSIT DATE</Text>
                    <TouchableOpacity
                      style={styles.datePickerBtn}
                      onPress={() => setDatePickerTarget('transit')}
                    >
                      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
                        <Text style={styles.dateText}>{formatDateDisplay(transitDate)}</Text>
                        <Icon name="calendar" size={16} color="#64748b" />
                      </View>
                    </TouchableOpacity>
                  </View>
                </View>
              </View>

              {/* Response banner — web #ac-response (green success / red error) */}
              {response ? (
                <View style={[styles.responseBanner, response.tone === 'success' ? styles.responseSuccess : styles.responseError]}>
                  <Text style={[styles.responseText, response.tone === 'success' ? styles.responseTextSuccess : styles.responseTextError]}>
                    {response.message}
                  </Text>
                </View>
              ) : null}
                </>
              )}
            </ScrollView>
            <LoadingOverlay visible={loading} text="Assigning carrier..." />
            </View>

            {/* DatePickerModal Integration */}
            <DatePickerModal
              visible={Boolean(datePickerTarget)}
              value={datePickerTarget === 'order' ? orderDate : datePickerTarget === 'transit' ? transitDate : ''}
              onChange={(newDate) => {
                if (datePickerTarget === 'order') setOrderDate(newDate);
                if (datePickerTarget === 'transit') setTransitDate(newDate);
                setDatePickerTarget(null);
              }}
              onClose={() => setDatePickerTarget(null)}
            />

            {/* Footer Actions */}
            <View style={styles.footer}>
              <Button
                variant="secondary"
                size="md"
                label={activeTab === 'manual' ? 'Cancel' : 'Close'}
                onPress={onClose}
                disabled={loading}
                style={styles.footerCancel}
              />
              {activeTab === 'manual' ? (
                <Button
                  variant="primary"
                  size="md"
                  icon="check"
                  loading={loading}
                  label="Update Order"
                  onPress={handleSubmit}
                  style={styles.footerSave}
                />
              ) : null}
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
  backdrop: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: 'transparent',
  },
  sheetContainer: {
    width: '100%',
    height: '92%',
    alignItems: 'center',
    justifyContent: 'flex-end',
  },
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
  metaRow: { flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 3 },
  metaConsignee: { flexShrink: 1 },
  metaValue: { fontSize: 11, color: '#475569', fontWeight: '700' },
  metaDivider: { width: 1, height: 12, backgroundColor: '#e2e8f0' },
  body: { flex: 1, minHeight: 0 },
  bodyContent: { padding: 16, paddingBottom: 40 },
  fieldLabel: { color: '#64748b', fontSize: 10, fontWeight: '800', letterSpacing: 1, marginBottom: 6 },
  sectionTitle: { color: '#334155', fontSize: 12, fontWeight: '800', marginBottom: 10, letterSpacing: 0.2 },

  // Notification audience checkboxes (web `.flex ... border ...` strip)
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
    width: 18,
    height: 18,
    borderRadius: 4,
    borderWidth: 1.5,
    borderColor: '#94a3b8',
    backgroundColor: '#ffffff',
    alignItems: 'center',
    justifyContent: 'center',
  },
  checkboxOn: { backgroundColor: '#2563eb', borderColor: '#2563eb' },
  notifyLabel: { color: '#334155', fontSize: 12.5, fontWeight: '700' },

  readonlyField: {
    backgroundColor: '#f1f5f9',
    borderWidth: 1,
    borderColor: '#e2e8f0',
    borderRadius: 11,
    paddingHorizontal: 12,
    paddingVertical: 11,
  },
  readonlyText: { color: '#0f172a', fontSize: 13, fontWeight: '700' },
  fieldError: { color: '#dc2626', fontSize: 11, fontWeight: '700', marginTop: 4 },
  sectionCard: {
    backgroundColor: '#f8fafc',
    borderWidth: 1,
    borderColor: '#e2e8f0',
    borderRadius: 14,
    padding: 12,
    marginBottom: 12,
  },
  fieldRow: { flexDirection: 'row', gap: 10, marginTop: 14 },
  dateField: { flex: 1, minWidth: 0 },
  datePickerBtn: {
    backgroundColor: '#ffffff',
    borderWidth: 1,
    borderColor: '#cbd5e1',
    borderRadius: 11,
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
  dateText: { fontSize: 13, color: '#0f172a', fontWeight: '700' },

  // Response banner (web #ac-response)
  responseBanner: { borderWidth: 1, borderRadius: 10, padding: 12, marginBottom: 12 },
  responseSuccess: { backgroundColor: '#f0fdf4', borderColor: '#bbf7d0' },
  responseError: { backgroundColor: '#fef2f2', borderColor: '#fecaca' },
  responseText: { fontSize: 12, fontWeight: '700' },
  responseTextSuccess: { color: '#15803d' },
  responseTextError: { color: '#b91c1c' },
  footer: {
    flexDirection: 'row',
    paddingHorizontal: 16,
    paddingTop: 12,
    paddingBottom: 12,
    borderTopWidth: 1,
    borderTopColor: '#f1f5f9',
    backgroundColor: '#ffffff',
    gap: 10,
  },
  footerCancel: { flex: 1 },
  footerSave: { flex: 2 },
});
