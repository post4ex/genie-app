import React, { useEffect, useState, useCallback } from 'react';
import {
  View,
  Text,
  TouchableOpacity,
  ActivityIndicator,
  StyleSheet,
} from 'react-native';

const AGGREGATOR_OPTIONS = [
  { id: 'bigship', label: 'Bigship Direct' },
  { id: 'shiprocket', label: 'Shiprocket' },
  { id: 'nimbuspost', label: 'NimbusPost v2' },
];

const SEGMENT_OPTIONS = [
  { value: '', label: 'Auto' },
  { value: 'domestic_b2b', label: 'B2B' },
  { value: 'domestic_b2c', label: 'B2C' },
];

const RISK_OPTIONS = [
  { value: 2, label: 'Owner Risk' },
  { value: 1, label: 'Third Party' },
  { value: 3, label: 'Carrier Risk' },
];

export default function AggregatorCalcPanel({
  reference,
  apiBase,
  token,
  isManagerPlus = false,
}) {
  const [loadingInit, setLoadingInit] = useState(true);
  const [preview, setPreview] = useState(null);
  const [warehouses, setWarehouses] = useState([]);
  const [aggregator, setAggregator] = useState('bigship');
  const [warehouseId, setWarehouseId] = useState('');
  const [segmentOverride, setSegmentOverride] = useState('');
  const [riskTypeId, setRiskTypeId] = useState(2);
  const [walletDisplay, setWalletDisplay] = useState('—');
  const [walletCurrency, setWalletCurrency] = useState('₹');
  const [calculating, setCalculating] = useState(false);
  const [rates, setRates] = useState(null);
  const [msg, setMsg] = useState(null);

  const apiFetch = useCallback(
    async (path, method = 'GET', body = null) => {
      const headers = { 'Content-Type': 'application/json' };
      if (token) headers.Authorization = `Bearer ${token}`;
      const opts = { method, headers };
      if (body !== null && method !== 'GET') opts.body = JSON.stringify(body);
      const res = await fetch(`${apiBase}${path}`, opts);
      const json = await res.json().catch(() => ({}));
      if (!res.ok || json.status === 'error') {
        throw new Error(json.detail || json.message || `Request failed (${res.status})`);
      }
      return json;
    },
    [apiBase, token]
  );

  const loadAggMeta = useCallback(
    async (agg) => {
      setWalletDisplay('...');
      setWarehouses([]);
      setWarehouseId('');
      const [whRes, balRes] = await Promise.all([
        apiFetch(`/api/aggregators/warehouses?aggregator=${encodeURIComponent(agg)}`).catch(() => ({ data: [] })),
        apiFetch(`/api/aggregators/balance?aggregator=${encodeURIComponent(agg)}`).catch(() => ({ data: {} })),
      ]);
      const whs = whRes.data || [];
      setWarehouses(whs);
      if (whs.length > 0) setWarehouseId(String(whs[0].warehouseId));
      const b = balRes.data || {};
      setWalletCurrency(b.currency || '₹');
      setWalletDisplay(b.balance_display ?? '—');
    },
    [apiFetch]
  );

  const handleAggregatorChange = (aggId) => {
    setAggregator(aggId);
    setRates(null);
    setMsg(null);
    loadAggMeta(aggId);
  };

  useEffect(() => {
    let active = true;
    async function init() {
      if (!isManagerPlus || !reference) return;
      setLoadingInit(true);
      setMsg(null);
      setRates(null);
      try {
        const [prevRes] = await Promise.all([
          apiFetch(`/api/aggregators/order-preview?reference=${encodeURIComponent(reference)}`),
          loadAggMeta('bigship'),
        ]);
        if (!active) return;
        setPreview(prevRes.data || {});
      } catch (err) {
        if (active) setMsg({ tone: 'error', text: `Init error: ${err.message}` });
      } finally {
        if (active) setLoadingInit(false);
      }
    }
    init();
    return () => { active = false; };
  }, [reference, isManagerPlus, apiFetch, loadAggMeta]);

  if (!isManagerPlus) {
    return (
      <View style={styles.warnBox}>
        <Text style={styles.warnText}>Manager+ role required to use Rate Calculator.</Text>
      </View>
    );
  }

  const handleCalculate = async () => {
    setMsg(null);
    setCalculating(true);
    try {
      const whRaw = String(warehouseId || '').trim();
      const res = await apiFetch('/api/aggregators/calculate', 'POST', {
        aggregator,
        reference,
        warehouse_id: whRaw ? (/^\d+$/.test(whRaw) ? parseInt(whRaw, 10) : whRaw) : null,
        segment_type: segmentOverride || null,
        risk_type_id: riskTypeId,
      });
      const d = res.data || {};
      const list = Array.isArray(d.rates) ? d.rates : [];
      setRates(list);
      setMsg({
        tone: 'info',
        text: `${list.length} courier rate(s) for ${d.source_pincode} → ${d.dest_pincode} (${d.segment_type}).`,
      });
    } catch (err) {
      setMsg({ tone: 'error', text: `Calculate failed: ${err.message}` });
    } finally {
      setCalculating(false);
    }
  };

  return (
    <View style={styles.root}>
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
                <Text style={styles.segBadgeText}>
                  {preview.segment_type === 'domestic_b2b' ? 'B2B' : 'B2C'}
                </Text>
              </View>
            </View>
            <Text style={styles.previewSub}>
              {preview.consignor?.pincode} → {preview.consignee?.city} ({preview.consignee?.pincode})
            </Text>
          </>
        ) : null}
      </View>

      <View style={styles.card}>
        <View style={styles.rowBetween}>
          <Text style={styles.cardHeading}>RATE CALCULATOR (NO DRAFT)</Text>
          <View style={styles.walletBadge}>
            <Text style={styles.walletText}>Wallet: {walletCurrency}{walletDisplay}</Text>
          </View>
        </View>

        <Text style={styles.label}>Aggregator</Text>
        <View style={styles.chipRow}>
          {AGGREGATOR_OPTIONS.map((opt) => (
            <TouchableOpacity
              key={opt.id}
              style={[styles.chip, aggregator === opt.id && styles.chipActive]}
              onPress={() => handleAggregatorChange(opt.id)}
            >
              <Text style={[styles.chipText, aggregator === opt.id && styles.chipTextActive]}>{opt.label}</Text>
            </TouchableOpacity>
          ))}
        </View>

        <Text style={styles.label}>Pickup Warehouse</Text>
        <View style={styles.chipRow}>
          {warehouses.length ? warehouses.map((w) => {
            const wid = String(w.warehouseId);
            return (
              <TouchableOpacity
                key={wid}
                style={[styles.chip, warehouseId === wid && styles.chipActive]}
                onPress={() => setWarehouseId(wid)}
              >
                <Text style={[styles.chipText, warehouseId === wid && styles.chipTextActive]}>
                  {w.warehouseName} ({w.pincode})
                </Text>
              </TouchableOpacity>
            );
          }) : <Text style={styles.muted}>Order Origin Pincode</Text>}
        </View>

        <Text style={styles.label}>Segment Rule</Text>
        <View style={styles.chipRow}>
          {SEGMENT_OPTIONS.map((opt) => (
            <TouchableOpacity
              key={opt.value || 'auto'}
              style={[styles.chip, segmentOverride === opt.value && styles.chipActive]}
              onPress={() => setSegmentOverride(opt.value)}
            >
              <Text style={[styles.chipText, segmentOverride === opt.value && styles.chipTextActive]}>{opt.label}</Text>
            </TouchableOpacity>
          ))}
        </View>

        <Text style={styles.label}>Risk Type</Text>
        <View style={styles.chipRow}>
          {RISK_OPTIONS.map((opt) => (
            <TouchableOpacity
              key={String(opt.value)}
              style={[styles.chip, riskTypeId === opt.value && styles.chipActive]}
              onPress={() => setRiskTypeId(opt.value)}
            >
              <Text style={[styles.chipText, riskTypeId === opt.value && styles.chipTextActive]}>{opt.label}</Text>
            </TouchableOpacity>
          ))}
        </View>

        <TouchableOpacity
          style={[styles.primaryBtn, calculating && styles.btnDisabled]}
          disabled={calculating}
          onPress={handleCalculate}
        >
          {calculating ? (
            <ActivityIndicator color="#fff" size="small" />
          ) : (
            <Text style={styles.primaryBtnText}>Calculate Live Rates</Text>
          )}
        </TouchableOpacity>
      </View>

      {Array.isArray(rates) ? (
        <View style={{ gap: 8 }}>
          {rates.length ? rates.map((r, idx) => {
            const cname = r.courierName || 'Courier';
            const total = r.totalCharge ?? r.total ?? 0;
            const base = r.courierCharge ?? r.base_freight ?? 0;
            const lr = parseFloat(r.lrCost || 0);
            const oda = parseFloat(r.oda || 0);
            const pickup = parseFloat(r.pickup_Charge || 0);
            return (
              <View key={`${r.courier_partner_id ?? idx}-${idx}`} style={styles.rateCard}>
                <View style={{ flex: 1, marginRight: 8 }}>
                  <Text style={styles.rateName} numberOfLines={1}>{cname}</Text>
                  <Text style={styles.rateMeta}>
                    {r.courierType || 'Surface'} · TAT: {r.tat ? `${r.tat}d` : '—'} {r.zone ? `· ${r.zone}` : ''} · Wt: {r.weight ?? '—'}kg
                  </Text>
                  <Text style={styles.rateSub}>
                    Base: ₹{base}{lr > 0 ? ` · LR: ₹${lr}` : ''}{oda > 0 ? ` · ODA: ₹${oda}` : ''}{pickup > 0 ? ` · Pickup: ₹${pickup}` : ''}
                  </Text>
                </View>
                <View style={{ alignItems: 'flex-end' }}>
                  <Text style={styles.ratePrice}>₹{total}</Text>
                  <Text style={styles.rateId}>ID: {r.courier_partner_id ?? r.courierId ?? ''}</Text>
                </View>
              </View>
            );
          }) : <Text style={styles.muted}>No serviceable couriers found.</Text>}
        </View>
      ) : null}

      {msg ? (
        <View style={[styles.msgBox, msg.tone === 'error' ? styles.msgError : styles.msgInfo]}>
          <Text style={[styles.msgText, msg.tone === 'error' ? styles.msgTextError : styles.msgTextInfo]}>
            {msg.text}
          </Text>
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  root: { gap: 12 },
  rowBetween: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 6 },
  rowCenter: { flexDirection: 'row', alignItems: 'center' },
  previewBox: { borderWidth: 1, borderColor: '#fed7aa', backgroundColor: '#fff7ed', borderRadius: 12, padding: 12 },
  previewTitle: { fontSize: 12, fontWeight: '800', color: '#7c2d12', flexShrink: 1 },
  previewSub: { fontSize: 11, color: '#9a3412', marginTop: 4 },
  segBadge: { backgroundColor: '#9C2007', borderRadius: 6, paddingHorizontal: 8, paddingVertical: 2 },
  segBadgeText: { color: '#fff', fontSize: 10, fontWeight: '800' },
  card: { borderWidth: 1, borderColor: '#e2e8f0', backgroundColor: '#f8fafc', borderRadius: 14, padding: 12, gap: 8 },
  cardHeading: { fontSize: 10.5, fontWeight: '800', color: '#475569', letterSpacing: 0.6 },
  walletBadge: { backgroundColor: '#ecfdf5', borderWidth: 1, borderColor: '#a7f3d0', borderRadius: 6, paddingHorizontal: 8, paddingVertical: 2 },
  walletText: { fontSize: 11, fontWeight: '800', color: '#047857' },
  label: { fontSize: 10, fontWeight: '800', color: '#64748b', letterSpacing: 0.8, marginTop: 4 },
  chipRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  chip: { paddingHorizontal: 10, paddingVertical: 6, borderRadius: 8, borderWidth: 1, borderColor: '#cbd5e1', backgroundColor: '#ffffff' },
  chipActive: { backgroundColor: '#9C2007', borderColor: '#9C2007' },
  chipText: { fontSize: 12, fontWeight: '700', color: '#334155' },
  chipTextActive: { color: '#fff' },
  muted: { fontSize: 12, color: '#64748b' },
  primaryBtn: { backgroundColor: '#9C2007', borderRadius: 10, paddingVertical: 11, alignItems: 'center', justifyContent: 'center' },
  primaryBtnText: { color: '#fff', fontSize: 13, fontWeight: '800' },
  btnDisabled: { opacity: 0.45 },
  rateCard: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', padding: 10, borderRadius: 10, borderWidth: 1, borderColor: '#e2e8f0', backgroundColor: '#fff' },
  rateName: { fontSize: 13, fontWeight: '800', color: '#0f172a' },
  rateMeta: { fontSize: 11, color: '#64748b', marginTop: 2 },
  rateSub: { fontSize: 10, color: '#94a3b8', marginTop: 2 },
  ratePrice: { fontSize: 14, fontWeight: '900', color: '#9C2007' },
  rateId: { fontSize: 10, color: '#94a3b8' },
  msgBox: { borderRadius: 10, padding: 10, borderWidth: 1 },
  msgError: { backgroundColor: '#fef2f2', borderColor: '#fecaca' },
  msgInfo: { backgroundColor: '#fff7ed', borderColor: '#fed7aa' },
  msgText: { fontSize: 12, fontWeight: '700' },
  msgTextError: { color: '#991b1b' },
  msgTextInfo: { color: '#9a3412' },
  warnBox: { backgroundColor: '#fffbeb', borderWidth: 1, borderColor: '#fde68a', borderRadius: 8, padding: 12 },
  warnText: { fontSize: 12, color: '#92400e', fontWeight: '600' },
});
