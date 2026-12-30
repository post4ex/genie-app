import React, { useEffect, useState, useCallback } from 'react';
import {
  View,
  Text,
  TouchableOpacity,
  ActivityIndicator,
  StyleSheet,
  Linking,
  Alert,
} from 'react-native';
import { COLORS } from '../styles/theme';
import Button from './Button';
import Dropdown from './Dropdown';
import { useOtpGate } from './OtpGate';

export const AUTO_SYNC_CARRIERS = ['DELHIVERY', 'DTDC', 'BLUEDART', 'XPRESSBEES'];

export function isAutoSyncCarrier(carrierCode) {
  const up = String(carrierCode || '').trim().toUpperCase();
  return AUTO_SYNC_CARRIERS.some((k) => up.includes(k));
}

const AGGREGATOR_OPTIONS = [
  { value: 'bigship', label: 'Bigship Direct' },
  { value: 'shiprocket', label: 'Shiprocket' },
  { value: 'nimbuspost', label: 'NimbusPost v2' },
  { value: 'delhivery', label: 'Delhivery Direct (Soon)' },
];

const SEGMENT_OPTIONS = [
  { value: '', label: 'Auto (>30kg or >1pc = B2B)' },
  { value: 'domestic_b2b', label: 'Domestic B2B (LRN)' },
  { value: 'domestic_b2c', label: 'Domestic B2C (AWB)' },
];

const RISK_OPTIONS = [
  { value: 2, label: 'Owner Risk' },
  { value: 1, label: 'Third Party Insurance' },
  { value: 3, label: 'Carrier Risk' },
];

function adjustedRateTotal(r, riskTypeId) {
  const rawTotal = parseFloat(r.total ?? r.total_freight ?? r.totalCharge ?? 0) || 0;
  const defaultRisk = parseFloat(r.riskCharge ?? r.riskType ?? 0) || 0;
  const riskCharges = Array.isArray(r.riskCharges) ? r.riskCharges : [];
  if (!riskCharges.length) return { total: rawTotal, risk: defaultRisk, hasRiskOptions: false };
  const matched = riskCharges.find((rc) => parseInt(rc.typeId || 0, 10) === parseInt(riskTypeId || 2, 10));
  if (!matched) return { total: rawTotal, risk: defaultRisk, hasRiskOptions: true };
  const selectedRisk = parseFloat(matched.chargeValue || 0) || 0;
  return {
    total: Math.round((rawTotal - defaultRisk + selectedRisk) * 100) / 100,
    risk: selectedRisk,
    hasRiskOptions: true,
  };
}

export default function AggregatorSyncPanel({
  reference,
  apiBase,
  token,
  user,
  isManagerPlus = false,
  onSuccess,
}) {
  const otpGate = useOtpGate({ apiBase, token, user });
  const [loadingInit, setLoadingInit] = useState(true);
  const [preview, setPreview] = useState(null);
  const [warehouses, setWarehouses] = useState([]);
  const [aggregator, setAggregator] = useState('bigship');
  const [warehouseId, setWarehouseId] = useState('');
  const [segmentOverride, setSegmentOverride] = useState('');
  const [riskTypeId, setRiskTypeId] = useState(2);

  const [walletBalance, setWalletBalance] = useState(null);
  const [walletDisplay, setWalletDisplay] = useState('—');
  const [walletCurrency, setWalletCurrency] = useState('₹');

  const [customOrderId, setCustomOrderId] = useState('');
  const [draftSegment, setDraftSegment] = useState('');
  const [rates, setRates] = useState([]);
  const [selectedCourier, setSelectedCourier] = useState(null);

  const [savingDraft, setSavingDraft] = useState(false);
  const [executing, setExecuting] = useState(false);
  const [deletingDraft, setDeletingDraft] = useState(false);
  const [isManifested, setIsManifested] = useState(false);
  const [msg, setMsg] = useState(null); // { text, tone: 'info'|'success'|'error', labelUrl? }

  const apiFetch = useCallback(
    async (path, method = 'GET', body = null, timeoutMs = 15000) => {
      const headers = { 'Content-Type': 'application/json' };
      if (token) headers.Authorization = `Bearer ${token}`;
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), timeoutMs);
      try {
        const opts = { method, headers, signal: controller.signal };
        if (body !== null && method !== 'GET') opts.body = JSON.stringify(body);
        const res = await fetch(`${apiBase}${path}`, opts);
        const json = await res.json().catch(() => ({}));
        if (!res.ok || json.status === 'error') {
          throw new Error(json.detail || json.message || `Request failed (${res.status})`);
        }
        return json;
      } catch (err) {
        if (err?.name === 'AbortError') {
          throw new Error(`Request timed out (${Math.round(timeoutMs / 1000)}s): ${path}`);
        }
        throw err;
      } finally {
        clearTimeout(timer);
      }
    },
    [apiBase, token]
  );

  const loadBalance = useCallback(
    async (agg) => {
      setWalletDisplay('...');
      try {
        const res = await apiFetch(`/api/aggregators/balance?aggregator=${encodeURIComponent(agg)}`);
        const b = res.data || {};
        setWalletBalance(typeof b.balance === 'number' ? b.balance : null);
        setWalletCurrency(b.currency || '₹');
        setWalletDisplay(b.balance_display ?? '—');
      } catch (_) {
        setWalletBalance(null);
        setWalletDisplay('—');
      }
    },
    [apiFetch]
  );

  const loadWarehouses = useCallback(
    async (agg) => {
      try {
        const whRes = await apiFetch(`/api/aggregators/warehouses?aggregator=${encodeURIComponent(agg)}`);
        const whs = whRes.data || [];
        setWarehouses(whs);
        setWarehouseId(whs.length > 0 ? String(whs[0].warehouseId) : '');
      } catch (_) {
        setWarehouses([]);
        setWarehouseId('');
      }
    },
    [apiFetch]
  );

  const handleAggregatorChange = (aggId) => {
    setAggregator(aggId);
    setCustomOrderId('');
    setDraftSegment('');
    setRates([]);
    setSelectedCourier(null);
    setMsg(null);
    loadBalance(aggId);
    loadWarehouses(aggId);
  };

  useEffect(() => {
    let active = true;
    async function init() {
      if (!isManagerPlus || !reference) {
        setLoadingInit(false);
        return;
      }
      setLoadingInit(true);
      setMsg(null);
      setCustomOrderId('');
      setRates([]);
      setSelectedCourier(null);
      try {
        const [prevSettled, whSettled] = await Promise.allSettled([
          apiFetch(`/api/aggregators/order-preview?reference=${encodeURIComponent(reference)}`),
          apiFetch('/api/aggregators/warehouses?aggregator=bigship'),
          loadBalance('bigship'),
        ]);
        if (!active) return;

        const errs = [];
        if (prevSettled.status === 'fulfilled') {
          const p = prevSettled.value?.data || {};
          setPreview(p);
          if (p.existing_draft && p.existing_draft.custom_order_id) {
            const d = p.existing_draft;
            if (d.warehouse_id) setWarehouseId(String(d.warehouse_id));
            if (d.segment_type) setSegmentOverride(d.segment_type);
            setCustomOrderId(String(d.custom_order_id));
            setDraftSegment(d.segment_type || p.segment_type || '');
            setRates(Array.isArray(d.rates) ? d.rates : []);
            setMsg({
              tone: 'info',
              text: `Existing draft loaded (${d.custom_order_id}). Select a courier to manifest, or Save to refresh rates.`,
            });
          }
        } else {
          errs.push(`Preview: ${prevSettled.reason?.message || 'Failed'}`);
        }

        if (whSettled.status === 'fulfilled') {
          const whs = whSettled.value?.data || [];
          setWarehouses(whs);
          if (whs.length > 0) {
            setWarehouseId((cur) => cur || String(whs[0].warehouseId));
          }
        } else {
          setWarehouses([]);
          errs.push(`Warehouses: ${whSettled.reason?.message || 'Failed'}`);
        }

        if (errs.length) {
          setMsg({ tone: 'error', text: errs.join(' | ') });
        }
      } catch (err) {
        if (active) setMsg({ tone: 'error', text: `Init error: ${err.message}` });
      } finally {
        if (active) setLoadingInit(false);
      }
    }
    init();
    return () => {
      active = false;
    };
  }, [reference, isManagerPlus, apiFetch, loadBalance]);

  if (!isManagerPlus) {
    return (
      <View style={styles.warnBox}>
        <Text style={styles.warnText}>Manager+ role required to use Aggregator Sync.</Text>
      </View>
    );
  }

  const handleSaveDraft = async () => {
    const whRaw = String(warehouseId || '').trim();
    const whId = /^\d+$/.test(whRaw) ? parseInt(whRaw, 10) : whRaw;
    if ((aggregator === 'bigship' || aggregator === 'nimbuspost') && !whId) {
      setMsg({ tone: 'error', text: 'Please select a Pickup Warehouse first.' });
      return;
    }
    setMsg(null);
    setSavingDraft(true);
    try {
      const res = await apiFetch('/api/aggregators/save-order', 'POST', {
        aggregator,
        reference,
        warehouse_id: whId || 0,
        segment_type: segmentOverride || null,
      });
      const d = res.data || {};
      setCustomOrderId(String(d.custom_order_id || ''));
      setDraftSegment(d.segment_type || '');
      setRates(Array.isArray(d.rates) ? d.rates : []);
      setSelectedCourier(null);
      setIsManifested(false);
      setMsg({
        tone: 'info',
        text: `${d.reused_draft ? 'Existing draft reused' : 'Draft order saved'} (${d.custom_order_id}). Select a courier to manifest.`,
      });
    } catch (err) {
      setMsg({ tone: 'error', text: `Save Order failed: ${err.message}` });
    } finally {
      setSavingDraft(false);
    }
  };

  const handleExecute = async () => {
    if (!customOrderId || !selectedCourier) return;
    setMsg(null);
    setExecuting(true);
    try {
      const doExec = async (writeToken = '') => {
        return apiFetch('/api/aggregators/execute-carrier', 'POST', {
          aggregator,
          reference,
          custom_order_id: customOrderId,
          courier_id: selectedCourier.courierId,
          courier_name: selectedCourier.courierName,
          segment_type: draftSegment || null,
          risk_type_id: riskTypeId,
          write_token: writeToken,
        });
      };

      let res;
      if (preview?.is_reassign) {
        const writeToken = await otpGate.open(
          'order_write',
          String(reference),
          'Re-assign Carrier (2FA / OTP)'
        );
        if (!writeToken) {
          setExecuting(false);
          return;
        }
        res = await doExec(writeToken);
      } else {
        try {
          res = await doExec('');
        } catch (innerErr) {
          const msgTxt = String(innerErr?.message || '');
          if (msgTxt.toUpperCase().includes('2FA') || msgTxt.toUpperCase().includes('OTP')) {
            const writeToken = await otpGate.open(
              'order_write',
              String(reference),
              'Re-assign Carrier (2FA / OTP)'
            );
            if (!writeToken) {
              setExecuting(false);
              return;
            }
            res = await doExec(writeToken);
          } else {
            throw innerErr;
          }
        }
      }

      const d = res.data || {};
      setIsManifested(true);
      setMsg({
        tone: 'success',
        text: `Manifested! Carrier: ${d.carrier_code} | AWB/LRN: ${d.final_awb}`,
        labelUrl: d.label_url || '',
      });
      onSuccess?.(d);
    } catch (err) {
      if (String(err?.message || '').toLowerCase() !== 'cancelled') {
        setMsg({ tone: 'error', text: `Execute failed: ${err.message}` });
      }
    } finally {
      setExecuting(false);
    }
  };

  const handleDeleteDraft = async () => {
    if (!customOrderId) return;
    setMsg(null);

    const doDelete = async (confirmCancel = false, writeToken = '') => {
      const delRes = await apiFetch('/api/aggregators/delete-draft', 'POST', {
        aggregator,
        reference,
        custom_order_id: customOrderId,
        confirm_cancel: !!confirmCancel,
        write_token: writeToken || '',
      });
      const dd = delRes.data || {};
      setCustomOrderId('');
      setDraftSegment('');
      setRates([]);
      setSelectedCourier(null);
      setIsManifested(false);
      setMsg(
        dd.remote_cancelled
          ? { tone: 'success', text: `Order cancelled on ${aggregator} and local cache cleared. (${dd.remote_message || 'OK'})` }
          : { tone: 'info', text: `Local draft cleared. ${dd.remote_message || 'Draft was not manifested.'}` }
      );
    };

    const confirmAndCancel = (reasonText) => {
      Alert.alert(
        'Warning: Manifested Order',
        `${reasonText || 'This order is already MANIFESTED.'}\n\nContinuing will CANCEL the live shipment on ${aggregator}. Are you sure?`,
        [
          { text: 'Keep Order', style: 'cancel' },
          {
            text: 'Cancel Shipment',
            style: 'destructive',
            onPress: async () => {
              setDeletingDraft(true);
              try {
                const writeToken = await otpGate.open(
                  'order_write',
                  String(reference),
                  'Cancel Manifested Order (2FA / OTP)'
                );
                if (!writeToken) return;
                await doDelete(true, writeToken);
              } catch (err) {
                if (String(err?.message || '').toLowerCase() !== 'cancelled') {
                  setMsg({ tone: 'error', text: `Cancel failed: ${err.message}` });
                }
              } finally {
                setDeletingDraft(false);
              }
            },
          },
        ]
      );
    };

    if (isManifested) {
      confirmAndCancel('This order is already MANIFESTED.');
      return;
    }

    setDeletingDraft(true);
    try {
      await doDelete(false, '');
    } catch (err) {
      const errText = String(err.message || '');
      if (errText.toUpperCase().includes('MANIFESTED')) {
        setIsManifested(true);
        confirmAndCancel(errText);
      } else {
        setMsg({ tone: 'error', text: `Delete Draft failed: ${errText}` });
      }
    } finally {
      setDeletingDraft(false);
    }
  };

  const segLabel = preview?.segment_type === 'domestic_b2b' ? 'B2B (LRN)' : 'B2C (AWB)';

  return (
    <View style={styles.root}>
      {/* Order Preview */}
      <View style={styles.previewBox}>
        {loadingInit ? (
          <View style={styles.rowCenter}>
            <ActivityIndicator size="small" color="#9C2007" />
            <Text style={[styles.previewTitle, { marginLeft: 8 }]}>Loading order preview...</Text>
          </View>
        ) : preview ? (
          <>
            <View style={styles.rowBetween}>
              <Text style={styles.previewTitle}>
                Ref: {preview.reference} | {preview.weight} kg | {preview.pcs} pcs | ₹{preview.value} ({preview.payment_mode})
              </Text>
              <View style={styles.segBadge}>
                <Text style={styles.segBadgeText}>{segLabel}</Text>
              </View>
            </View>
            <Text style={styles.previewSub}>
              {preview.consignor?.name} ({preview.consignor?.pincode}) → {preview.consignee?.name} ({preview.consignee?.city} - {preview.consignee?.pincode})
              {preview.segment_type === 'domestic_b2b' && !preview.has_invoice_upload ? ' · (Auto PDF invoice fallback)' : ''}
            </Text>
          </>
        ) : null}
      </View>

      {/* Section 1: Aggregator & Pickup Setup */}
      <View style={styles.card}>
        <View style={styles.rowBetween}>
          <Text style={styles.cardHeading}>1. AGGREGATOR & PICKUP SETUP</Text>
          <View style={styles.walletBadge}>
            <Text style={styles.walletText}>
              Wallet: {walletCurrency}{walletDisplay}
            </Text>
          </View>
        </View>

        <Dropdown
          label="AGGREGATOR"
          value={aggregator}
          options={AGGREGATOR_OPTIONS}
          onChange={handleAggregatorChange}
          placeholder="Select aggregator"
        />

        <Dropdown
          label="PICKUP WAREHOUSE"
          value={warehouseId}
          options={warehouses.map((w) => ({
            value: String(w.warehouseId),
            label: `${w.warehouseName} (${w.pincode})`,
            sublabel: w.city ? `${w.city}${w.state ? `, ${w.state}` : ''}` : undefined,
          }))}
          onChange={(v) => setWarehouseId(String(v || ''))}
          searchable={warehouses.length > 5}
          disabled={!warehouses.length}
          placeholder={warehouses.length ? 'Select warehouse' : 'No warehouse found'}
        />

        <View style={{ flexDirection: 'row', gap: 10 }}>
          <Dropdown
            label="SEGMENT RULE"
            value={segmentOverride}
            options={SEGMENT_OPTIONS}
            onChange={(v) => setSegmentOverride(v ?? '')}
            style={{ flex: 1 }}
          />
          <Dropdown
            label="RISK TYPE"
            value={riskTypeId}
            options={RISK_OPTIONS}
            onChange={(v) => {
              setRiskTypeId(v);
              setSelectedCourier(null);
            }}
            style={{ flex: 1 }}
          />
        </View>

        <Button
          variant="primary"
          size="md"
          loading={savingDraft}
          disabled={savingDraft}
          label="Save Draft Order & Fetch Couriers"
          onPress={handleSaveDraft}
        />
      </View>

      {/* Section 2: Select Courier & Execute */}
      {customOrderId ? (
        <View style={styles.card}>
          <View style={styles.rowBetween}>
            <Text style={styles.cardHeading}>2. SELECT COURIER & EXECUTE</Text>
            <Text style={styles.draftId}>Draft: {customOrderId} ({draftSegment})</Text>
          </View>

          {rates.length ? (
            <View style={{ gap: 8, marginVertical: 8 }}>
              {rates.map((r, idx) => {
                const cid = String(r.courierId ?? r.courier_partner_id ?? idx);
                const cname = String(r.courierName || 'Courier');
                const adj = adjustedRateTotal(r, riskTypeId);
                const totalVal = adj.total;
                const baseVal = parseFloat(r.base_freight ?? r.courierCharge ?? 0) || 0;
                const active = selectedCourier?.courierId === cid;
                return (
                  <TouchableOpacity
                    key={`${cid}-${idx}`}
                    style={[styles.rateCard, active && styles.rateCardActive]}
                    onPress={() => {
                      setSelectedCourier({ courierId: cid, courierName: cname, total: totalVal });
                      if (walletBalance !== null && totalVal > walletBalance) {
                        setMsg({
                          tone: 'error',
                          text: `Warning: Courier charge (₹${totalVal.toFixed(2)}) exceeds wallet balance (₹${walletBalance.toFixed(2)}).`,
                        });
                      } else if (msg?.tone === 'error') {
                        setMsg(null);
                      }
                    }}
                  >
                    <View style={{ flex: 1, marginRight: 8 }}>
                      <Text style={styles.rateName} numberOfLines={1}>{cname}</Text>
                      <Text style={styles.rateMeta}>
                        {r.courierType || 'Surface'} · TAT: {r.tat ? `${r.tat}d` : '—'} {r.zone ? `· ${r.zone}` : ''}
                        {adj.hasRiskOptions ? ` · Base: ₹${baseVal.toFixed(2)} · Risk: ₹${adj.risk.toFixed(2)}` : ''}
                      </Text>
                    </View>
                    <View style={{ alignItems: 'flex-end' }}>
                      <Text style={styles.ratePrice}>₹{totalVal.toFixed(2)}</Text>
                      <Text style={styles.rateId}>ID: {cid}</Text>
                    </View>
                  </TouchableOpacity>
                );
              })}
            </View>
          ) : (
            <Text style={styles.muted}>No serviceable couriers returned.</Text>
          )}

          <View style={styles.actionRow}>
            <Button
              variant="primary"
              size="md"
              loading={executing}
              disabled={!selectedCourier || executing}
              label="Execute & Manifest"
              onPress={handleExecute}
              style={{ flex: 1 }}
            />
            <Button
              variant="secondary"
              size="md"
              loading={deletingDraft}
              disabled={deletingDraft}
              label={isManifested ? 'Cancel Order' : 'Delete Draft'}
              onPress={handleDeleteDraft}
            />
          </View>
        </View>
      ) : null}

      {/* Status Message */}
      {msg ? (
        <View
          style={[
            styles.msgBox,
            msg.tone === 'error'
              ? styles.msgError
              : msg.tone === 'success'
                ? styles.msgSuccess
                : styles.msgInfo,
          ]}
        >
          <Text
            style={[
              styles.msgText,
              msg.tone === 'error'
                ? styles.msgTextError
                : msg.tone === 'success'
                  ? styles.msgTextSuccess
                  : styles.msgTextInfo,
            ]}
          >
            {msg.text}
          </Text>
          {msg.labelUrl ? (
            <TouchableOpacity
              style={styles.labelBtn}
              onPress={() => Linking.openURL(msg.labelUrl)}
            >
              <Text style={styles.labelBtnText}>Open Label PDF</Text>
            </TouchableOpacity>
          ) : null}
        </View>
      ) : null}
      {otpGate.gate}
    </View>
  );
}

const styles = StyleSheet.create({
  root: { gap: 12 },
  rowBetween: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 6 },
  rowCenter: { flexDirection: 'row', alignItems: 'center' },
  previewBox: {
    borderWidth: 1,
    borderColor: '#fed7aa',
    backgroundColor: '#fff7ed',
    borderRadius: 12,
    padding: 12,
  },
  previewTitle: { fontSize: 12, fontWeight: '800', color: '#7c2d12', flexShrink: 1 },
  previewSub: { fontSize: 11, color: '#9a3412', marginTop: 4 },
  segBadge: { backgroundColor: COLORS.primary, borderRadius: 6, paddingHorizontal: 8, paddingVertical: 2 },
  segBadgeText: { color: '#fff', fontSize: 10, fontWeight: '800' },
  card: {
    borderWidth: 1,
    borderColor: '#e2e8f0',
    backgroundColor: COLORS.background,
    borderRadius: 14,
    padding: 12,
    gap: 8,
  },
  cardHeading: { fontSize: 10.5, fontWeight: '800', color: '#475569', letterSpacing: 0.6 },
  walletBadge: {
    backgroundColor: '#ecfdf5',
    borderWidth: 1,
    borderColor: '#a7f3d0',
    borderRadius: 6,
    paddingHorizontal: 8,
    paddingVertical: 2,
  },
  walletText: { fontSize: 11, fontWeight: '800', color: '#047857' },
  label: { fontSize: 10, fontWeight: '800', color: '#64748b', letterSpacing: 0.8, marginTop: 4 },
  chipRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  chip: {
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: '#cbd5e1',
    backgroundColor: '#ffffff',
  },
  chipActive: { backgroundColor: '#9C2007', borderColor: '#9C2007' },
  chipText: { fontSize: 12, fontWeight: '700', color: '#334155' },
  chipTextActive: { color: '#fff' },
  muted: { fontSize: 12, color: '#64748b' },
  draftId: { fontSize: 11, color: '#475569', fontWeight: '700' },
  rateCard: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    padding: 10,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: '#e2e8f0',
    backgroundColor: '#ffffff',
  },
  rateCardActive: { borderColor: COLORS.primary, backgroundColor: '#fff7ed' },
  rateName: { fontSize: 13, fontWeight: '800', color: '#0f172a' },
  rateMeta: { fontSize: 11, color: '#64748b', marginTop: 2 },
  ratePrice: { fontSize: 13, fontWeight: '900', color: COLORS.primary },
  rateId: { fontSize: 10, color: '#94a3b8' },
  actionRow: { flexDirection: 'row', gap: 8, marginTop: 4 },
  primaryBtn: {
    backgroundColor: '#9C2007',
    borderRadius: 10,
    paddingVertical: 11,
    paddingHorizontal: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  primaryBtnText: { color: '#fff', fontSize: 13, fontWeight: '800' },
  deleteBtn: {
    backgroundColor: '#fef2f2',
    borderWidth: 1,
    borderColor: '#fca5a5',
    borderRadius: 10,
    paddingVertical: 11,
    paddingHorizontal: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  deleteBtnText: { color: '#b91c1c', fontSize: 13, fontWeight: '800' },
  btnDisabled: { opacity: 0.45 },
  msgBox: { borderRadius: 10, padding: 10, borderWidth: 1 },
  msgError: { backgroundColor: '#fef2f2', borderColor: '#fecaca' },
  msgSuccess: { backgroundColor: '#ecfdf5', borderColor: '#a7f3d0' },
  msgInfo: { backgroundColor: '#fff7ed', borderColor: '#fed7aa' },
  msgText: { fontSize: 12, fontWeight: '700' },
  msgTextError: { color: '#991b1b' },
  msgTextSuccess: { color: '#065f46' },
  msgTextInfo: { color: '#9a3412' },
  labelBtn: { marginTop: 6, alignSelf: 'flex-start' },
  labelBtnText: { fontSize: 12, fontWeight: '800', color: COLORS.primary, textDecorationLine: 'underline' },
  warnBox: { backgroundColor: '#fffbeb', borderWidth: 1, borderColor: '#fde68a', borderRadius: 8, padding: 12 },
  warnText: { fontSize: 12, color: '#92400e', fontWeight: '600' },
});
