import React, { useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator, Alert, KeyboardAvoidingView, Modal, Platform, ScrollView,
  StyleSheet, Text, TextInput, TouchableOpacity, View,
} from 'react-native';
import GradientText from '../../components/GradientText';
import ListItem from '../../components/ListItem';
import Button from '../../components/Button';
import Dropdown from '../../components/Dropdown';
import DatePickerModal from '../../components/DatePickerModal';
import Icon from '../../components/icons';
import SheetModal from '../../components/SheetModal';
import TallyPrintBar from '../../components/TallyPrintBar';
import { ROLE_LEVELS } from '../../core/config';
import { buildTallyVoucherHtml } from '../../utils/tallyPrint';
import { money, formatDate, vaultSharedStyles } from './vaultShared';
import { DocEntries, DocStatusBadge, docStatus } from './VaultLedgerTiles';

export function Row({ item, isSelected, onSelect }) {
  const amount = Number(item.amount || item.total_amount || 0);
  const isVoid = docStatus(item) === 'VOID';

  return (
    <ListItem
      key={`cn-${item.id || item.transaction_no || item.doc_no}`}
      title={item.transaction_no || item.doc_no || `CN #${item.id}`}
      subtitle={[
        `${item.client_name || item.CLIENT || item.client_code || 'Client'} · ${formatDate(item.transaction_date || item.doc_date || item.date)}`,
        item.original_invoice_no ? `Against: ${item.original_invoice_no}` : (item.narration || ''),
      ].filter(Boolean)}
      status={isVoid ? 'pending' : 'active'}
      trailing={(
        <View style={vaultSharedStyles.trailingRight}>
          <Text style={[vaultSharedStyles.amountText, { color: isVoid ? '#94a3b8' : '#ea580c' }, isVoid ? { textDecorationLine: 'line-through' } : null]}>{money(amount)}</Text>
          <DocStatusBadge item={item} />
        </View>
      )}
      onPress={onSelect}
      style={isSelected ? styles.listItemSelected : undefined}
    />
  );
}

const mergeClean = (a, b) => {
  const out = { ...(a || {}) };
  Object.entries(b || {}).forEach(([k, v]) => {
    if (v !== undefined && v !== null && String(v).trim() !== '') out[k] = v;
  });
  return out;
};

export function Detail({ item, apiCall, onRefresh, role = 'MANAGER' }) {
  const [fullTxn, setFullTxn] = useState(null);
  const [loadingTxn, setLoadingTxn] = useState(false);
  const [acting, setActing] = useState(false);
  const [voidModalOpen, setVoidModalOpen] = useState(false);
  const [voidReason, setVoidReason] = useState('');

  const docNo = item.doc_no || item.transaction_no || item.id;

  useEffect(() => {
    let cancelled = false;
    setFullTxn(null);
    if (!docNo || !apiCall) return undefined;
    setLoadingTxn(true);
    apiCall(`/api/ledger/transactions/${encodeURIComponent(docNo)}`)
      .then((res) => { if (!cancelled && res) setFullTxn(res); })
      .catch(() => {})
      .finally(() => { if (!cancelled) setLoadingTxn(false); });
    return () => { cancelled = true; };
  }, [docNo, apiCall]);

  const cn = fullTxn || item;
  const meta = mergeClean(item.metadata, cn.metadata);
  const client = mergeClean(item.client, cn.client);
  const branchObj = mergeClean(item.branch_obj, typeof cn.branch === 'object' ? cn.branch : null);

  const statusUpper = String(cn.status || docStatus(item) || 'POSTED').toUpperCase();
  const isVoid = statusUpper === 'VOID' || statusUpper === 'CANCELLED';
  const amount = Number(cn.total_amount || cn.amount || item.amount || 0);

  const clientCode = client.code || meta.client_code || cn.ref_no || item.client_code || '—';
  const clientName = client.name || meta.client_name || item.client_name || clientCode;
  const clientAddress = [client.address, client.city, client.state, client.pincode].filter(Boolean).join(', ');
  const clientGstin = client.gstin || meta.client_gstin || item.client_gstin || 'Unregistered / No GSTIN';

  const branchCode = branchObj.code || cn.branch_code || item.branch || 'MAIN';
  const branchName = branchObj.name || item.branch_name || `Logistics Hub (${branchCode})`;
  const branchAddress = [branchObj.address, branchObj.city, branchObj.state, branchObj.pincode].filter(Boolean).join(', ');
  const branchGstin = branchObj.gstin || '';

  const origInv = meta.original_invoice_no || meta.invoice_doc_no || item.original_invoice_no || '';
  const taxable = Number(cn.taxable_amount || meta.taxable_amount || 0);
  const cgst = Number(cn.cgst || meta.cgst || 0);
  const sgst = Number(cn.sgst || meta.sgst || 0);
  const igst = Number(cn.igst || meta.igst || 0);
  const totalTax = Number(cn.total_tax || meta.total_tax || (cgst + sgst + igst));

  const entries = Array.isArray(cn.entries) ? cn.entries : [];
  const totalDebit = entries.reduce((s, e) => s + Number(e.debit || 0), 0);
  const totalCredit = entries.reduce((s, e) => s + Number(e.credit || 0), 0);
  const canManage = (ROLE_LEVELS[role] || 0) >= ROLE_LEVELS.ACCOUNTANT;

  const handleConfirmVoid = async () => {
    if (!voidReason.trim()) {
      Alert.alert('Reason Required', 'A void reason is mandatory for the ledger audit trail.');
      return;
    }
    setActing(true);
    try {
      await apiCall(`/api/ledger/transactions/${encodeURIComponent(docNo)}/void?reason=${encodeURIComponent(voidReason.trim())}`, 'POST', {
        reason: voidReason.trim(),
      });
      setVoidModalOpen(false);
      Alert.alert('Voided', `Credit Note ${docNo} voided and reversed in General Ledger.`);
      onRefresh?.();
    } catch (err) {
      Alert.alert('Void Failed', err.message || 'Could not void credit note.');
    } finally {
      setActing(false);
    }
  };

  return (
    <View style={vaultSharedStyles.detailBody}>
      <View style={styles.headRow}>
        <View style={{ flex: 1 }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
            <Text style={vaultSharedStyles.detailHeading}>{docNo}</Text>
            <View style={[styles.statusBadge, isVoid ? styles.statusVoid : styles.statusPosted]}>
              <Text style={[styles.statusBadgeText, isVoid ? { color: '#991b1b' } : { color: '#9a3412' }]}>{statusUpper}</Text>
            </View>
          </View>
          <Text style={vaultSharedStyles.detailDescription}>
            Sales Credit Note · {branchName} ({branchCode}) · {formatDate(cn.doc_date || cn.transaction_date || cn.date)}
          </Text>
        </View>
      </View>

      <TallyPrintBar
        title={`Credit Note - ${docNo}`}
        fileName={`${docNo}.pdf`}
        buildHtml={() => buildTallyVoucherHtml({
          voucherType: 'CREDIT NOTE',
          docNo,
          date: cn.doc_date || cn.transaction_date || cn.date,
          status: statusUpper,
          branchName,
          branchCode,
          branchGstin,
          branchAddress,
          partyLabel: 'Party / Customer',
          partyName: clientName,
          partyCode: clientCode,
          partyGstin: clientGstin,
          partyAddress: clientAddress,
          referenceLabel: 'Original Inv',
          referenceValue: origInv || cn.ref_no || '—',
          amount,
          taxable: taxable || Math.max(0, amount - totalTax),
          cgst,
          sgst,
          igst,
          narration: cn.narration || 'Sales credit adjustment',
          entries,
        })}
      />

      {!isVoid && canManage ? (
        <View style={styles.actionsRow}>
          <Button
            variant="danger"
            size="sm"
            icon="lock"
            label="Void / Reverse"
            disabled={acting}
            onPress={() => {
              setVoidReason('Credit note cancellation / correction');
              setVoidModalOpen(true);
            }}
            style={{ flex: 1 }}
          />
        </View>
      ) : null}

      {origInv ? (
        <View style={styles.origBanner}>
          <Text style={styles.origText}>Issued against Original Invoice: {origInv}</Text>
        </View>
      ) : null}

      <View style={vaultSharedStyles.metricGrid}>
        <View style={[vaultSharedStyles.metric, { backgroundColor: '#fff7ed' }]}>
          <GradientText colors={['#ea580c', '#f97316']} style={vaultSharedStyles.metricValue}>{money(amount)}</GradientText>
          <Text style={vaultSharedStyles.metricLabel}>Credit Value</Text>
        </View>
        <View style={[vaultSharedStyles.metric, { backgroundColor: '#f8fafc' }]}>
          <GradientText colors={['#475569', '#64748b']} style={vaultSharedStyles.metricValue}>{money(taxable || Math.max(0, amount - totalTax))}</GradientText>
          <Text style={vaultSharedStyles.metricLabel}>Taxable</Text>
        </View>
        <View style={[vaultSharedStyles.metric, { backgroundColor: '#eff6ff' }]}>
          <GradientText colors={['#0284c7', '#2563eb']} style={vaultSharedStyles.metricValue}>{money(totalTax)}</GradientText>
          <Text style={vaultSharedStyles.metricLabel}>Total GST</Text>
        </View>
      </View>

      <View style={styles.infoBox}>
        <Text style={styles.infoEyebrow}>ISSUED BY (BRANCH)</Text>
        <Text style={styles.infoTitle}>{branchName} ({branchCode})</Text>
        {branchAddress ? <Text style={styles.infoSub}>{branchAddress}</Text> : null}
        <Text style={styles.infoMeta}>GSTIN: <Text style={styles.infoMono}>{branchGstin || 'N/A'}</Text></Text>
      </View>

      <View style={styles.infoBox}>
        <Text style={styles.infoEyebrow}>PARTY / CUSTOMER</Text>
        <Text style={[styles.infoTitle, { color: '#4338ca' }]}>{clientName}</Text>
        {clientAddress ? <Text style={styles.infoSub}>{clientAddress}</Text> : null}
        <Text style={styles.infoMeta}>Code: <Text style={styles.infoMono}>{clientCode}</Text> · GSTIN: <Text style={styles.infoMono}>{clientGstin}</Text></Text>
      </View>

      {loadingTxn ? (
        <View style={{ padding: 14, alignItems: 'center' }}><ActivityIndicator color="#ea580c" /></View>
      ) : entries.length > 0 ? (
        <View style={styles.infoBox}>
          <Text style={styles.infoEyebrow}>DOUBLE-ENTRY JOURNAL POSTINGS</Text>
          {entries.map((e, i) => (
            <View key={`${e.account_code}-${i}`} style={styles.entryRow}>
              <View style={{ flex: 1 }}>
                <Text style={styles.entryAcc}>{e.account_code} · {e.account_name || e.account_code}</Text>
                <Text style={styles.infoMeta}>{e.memo || cn.narration || '—'}</Text>
              </View>
              <View style={{ alignItems: 'flex-end' }}>
                {Number(e.debit || 0) > 0 ? <Text style={styles.drText}>Dr {money(e.debit)}</Text> : null}
                {Number(e.credit || 0) > 0 ? <Text style={styles.crText}>Cr {money(e.credit)}</Text> : null}
              </View>
            </View>
          ))}
          <View style={styles.entryTotal}>
            <Text style={styles.infoMono}>Total Balanced</Text>
            <Text style={styles.infoMono}>Dr {money(totalDebit)} / Cr {money(totalCredit)}</Text>
          </View>
        </View>
      ) : (
        <DocEntries docNo={docNo} apiCall={apiCall} />
      )}

      {voidModalOpen ? (
        <Modal visible animationType="fade" transparent onRequestClose={() => setVoidModalOpen(false)}>
          <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : 'height'} style={styles.modalOverlay}>
            <ScrollView contentContainerStyle={{ flexGrow: 1, justifyContent: 'center' }} keyboardShouldPersistTaps="handled">
              <View style={styles.modalCard}>
                <View style={styles.modalHead}>
                  <Text style={styles.modalTitle}>Void / Reverse {docNo}</Text>
                  <Button variant="tint" size="sm" iconOnly icon="close" onPress={() => setVoidModalOpen(false)} accessibilityLabel="Close" />
                </View>
                <Text style={styles.infoSub}>This posts a reversing journal entry in the general ledger.</Text>
                <Text style={styles.fieldLabel}>MANDATORY VOID REASON *</Text>
                <TextInput
                  style={styles.input}
                  value={voidReason}
                  onChangeText={setVoidReason}
                  placeholder="Reason for voiding credit note"
                  placeholderTextColor="#94a3b8"
                />
                <View style={styles.modalActions}>
                  <Button variant="secondary" size="sm" label="Cancel" onPress={() => setVoidModalOpen(false)} style={{ flex: 1 }} />
                  <Button
                    variant="danger"
                    size="sm"
                    icon="check"
                    label={acting ? 'Voiding...' : 'Confirm Void'}
                    loading={acting}
                    disabled={acting}
                    onPress={handleConfirmVoid}
                    style={{ flex: 1 }}
                  />
                </View>
              </View>
            </ScrollView>
          </KeyboardAvoidingView>
        </Modal>
      ) : null}
    </View>
  );
}

// ── New Credit Note Modal (Web openNewCreditNotePane + Partial CN parity) ───
const TAX_OPTIONS = [
  { id: 'GST_18', label: '18% GST', rate: 0.18 },
  { id: 'GST_12', label: '12% GST', rate: 0.12 },
  { id: 'GST_5', label: '5% GST', rate: 0.05 },
  { id: 'GST_0', label: '0% Exempt', rate: 0 },
];

const REASON_CATS = [
  'Commercial Adjustment',
  'Rate Difference',
  'Damaged / Lost Goods',
  'Billing Error',
  'Service Discount',
];

export function NewCreditNoteModal({
  visible,
  initial = null,
  customers = [],
  activeBranch = 'MAIN',
  apiCall,
  onClose,
  onSaved,
}) {
  const [clientCode, setClientCode] = useState('');
  const [docDate, setDocDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [datePickerOpen, setDatePickerOpen] = useState(false);
  const [origInv, setOrigInv] = useState('');
  const [reasonCat, setReasonCat] = useState('Commercial Adjustment');
  const [reasonDetails, setReasonDetails] = useState('');
  const [lines, setLines] = useState([
    { description: 'Credit Adjustment', account_code: '3080', sac_code: '996812', quantity: '1', rate: '', tax_rate_id: 'GST_18' },
  ]);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!visible) return;
    setDocDate(new Date().toISOString().slice(0, 10));
    setDatePickerOpen(false);
    setClientCode(initial?.client_code ? String(initial.client_code).trim() : '');
    setOrigInv(initial?.original_invoice_no ? String(initial.original_invoice_no).trim() : '');
    setReasonCat('Commercial Adjustment');
    setReasonDetails(initial?.reason ? String(initial.reason) : '');
    setLines([{
      description: initial?.original_invoice_no ? `Credit against ${initial.original_invoice_no}` : 'Credit Adjustment',
      account_code: '3080',
      sac_code: '996812',
      quantity: '1',
      rate: initial?.taxable_amount != null ? String(initial.taxable_amount) : '',
      tax_rate_id: initial?.tax_rate_id || 'GST_18',
    }]);
  }, [visible, initial]);

  const clientOptions = useMemo(() => (
    (customers || [])
      .filter((c) => c && c.CODE)
      .map((c) => ({
        value: String(c.CODE).trim(),
        label: c.NAME ? `${c.CODE} — ${c.NAME}` : String(c.CODE),
      }))
      .sort((a, b) => a.label.localeCompare(b.label))
  ), [customers]);

  const selectedClient = useMemo(
    () => customers.find((c) => String(c.CODE).toUpperCase() === String(clientCode).toUpperCase()) || null,
    [customers, clientCode],
  );

  const totals = useMemo(() => {
    let sub = 0;
    let tax = 0;
    lines.forEach((ln) => {
      const q = parseFloat(ln.quantity) || 0;
      const r = parseFloat(ln.rate) || 0;
      const lineSub = q * r;
      const tr = TAX_OPTIONS.find((t) => t.id === ln.tax_rate_id)?.rate || 0;
      sub += lineSub;
      tax += lineSub * tr;
    });
    return { sub, tax, grand: sub + tax };
  }, [lines]);

  const handleSubmit = async () => {
    if (!clientCode.trim()) { Alert.alert('Validation', 'Select a B2B client.'); return; }
    if (!docDate.trim()) { Alert.alert('Validation', 'Credit Note date is required.'); return; }
    let totalTaxable = 0;
    let primaryTaxRateId = 'GST_18';
    const items = [];
    for (const ln of lines) {
      const qty = parseFloat(ln.quantity) || 0;
      const rate = parseFloat(ln.rate) || 0;
      if (!ln.description.trim() || qty <= 0 || rate <= 0) {
        Alert.alert('Validation', 'Each line item needs description, quantity > 0, and rate > 0.');
        return;
      }
      const lineTaxable = Math.round(qty * rate * 100) / 100;
      totalTaxable += lineTaxable;
      primaryTaxRateId = ln.tax_rate_id || 'GST_18';
      items.push({
        description: ln.description.trim(),
        account_code: ln.account_code || '3080',
        sac_code: ln.sac_code || '996812',
        quantity: qty,
        rate,
        taxable: lineTaxable,
        tax_rate_id: primaryTaxRateId,
      });
    }
    if (totalTaxable <= 0) {
      Alert.alert('Validation', 'Taxable amount must be greater than 0.');
      return;
    }

    const brCode = (initial?.branch_code || activeBranch || 'MAIN').toUpperCase();
    const cName = selectedClient?.NAME || clientCode;
    const fullReason = reasonDetails.trim() ? `${reasonCat} — ${reasonDetails.trim()}` : reasonCat;

    setSaving(true);
    try {
      const res = await apiCall('/api/ledger/credit-notes', 'POST', {
        client_code: clientCode.trim().toUpperCase(),
        original_invoice_no: origInv.trim() || null,
        taxable_amount: totalTaxable,
        tax_rate_id: primaryTaxRateId,
        doc_date: docDate.trim(),
        branch_code: brCode,
        reason: fullReason,
        metadata: {
          client_code: clientCode.trim().toUpperCase(),
          client_name: cName,
          client_gstin: selectedClient?.raw?.gstin || selectedClient?.raw?.GSTIN || '',
          branch_code: brCode,
          original_invoice_no: origInv.trim(),
          items,
        },
      });
      Alert.alert('Credit Note Posted', `Credit Note ${res?.doc_no || ''} posted to General Ledger.`);
      onSaved?.();
    } catch (err) {
      Alert.alert('Create Failed', err.message || 'Could not create credit note.');
    } finally {
      setSaving(false);
    }
  };

  if (!visible) return null;
  return (
    <SheetModal
      visible={visible}
      onClose={onClose}
      title="New Credit Note"
      subtitle={origInv ? `Against Invoice ${origInv} · Partial or Full` : `Branch ${activeBranch || 'MAIN'} · Double-Entry Ledger`}
      icon="file-document-outline"
      colors={['#ea580c', '#f97316']}
      footer={(
        <>
          <Button variant="secondary" size="sm" label="Cancel" onPress={onClose} style={{ flex: 1 }} />
          <Button variant="primary" size="sm" icon="check" label={saving ? 'Posting...' : 'Post Credit Note'} loading={saving} disabled={saving} onPress={handleSubmit} style={{ flex: 1 }} />
        </>
      )}
    >
      <Dropdown
        label="CLIENT (CODE / NAME) *"
        value={clientCode}
        options={clientOptions}
        onChange={setClientCode}
        placeholder="Select B2B client..."
        searchable
      />
      <View style={{ flexDirection: 'row', gap: 8 }}>
        <View style={{ flex: 1 }}>
          <Text style={styles.fieldLabel}>CREDIT NOTE DATE *</Text>
          <TouchableOpacity
            style={[styles.input, { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }]}
            onPress={() => setDatePickerOpen(true)}
            activeOpacity={0.75}
          >
            <Text style={{ fontSize: 12.5, color: docDate ? '#0f172a' : '#94a3b8', fontWeight: '700' }}>
              {docDate || 'Select date'}
            </Text>
            <Icon name="calendar" size={14} color="#ea580c" />
          </TouchableOpacity>
        </View>
        <View style={{ flex: 1 }}>
          <Text style={styles.fieldLabel}>ORIGINAL INVOICE NO</Text>
          <TextInput style={styles.input} value={origInv} onChangeText={setOrigInv} placeholder="Optional INV#" placeholderTextColor="#94a3b8" />
        </View>
      </View>

      <Text style={styles.fieldLabel}>REASON CATEGORY</Text>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6 }}>
        {REASON_CATS.map((cat) => {
          const active = reasonCat === cat;
          return (
            <TouchableOpacity key={cat} onPress={() => setReasonCat(cat)} style={[styles.chip, active && styles.chipActive]}>
              <Text style={[styles.chipText, active && styles.chipTextActive]}>{cat}</Text>
            </TouchableOpacity>
          );
        })}
      </ScrollView>

      <Text style={styles.fieldLabel}>REASON DETAILS</Text>
      <TextInput style={styles.input} value={reasonDetails} onChangeText={setReasonDetails} placeholder="Partial adjustment / remarks" placeholderTextColor="#94a3b8" />

      <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginTop: 4 }}>
        <Text style={styles.fieldLabel}>LINE ITEMS (EDIT RATE FOR PARTIAL CN)</Text>
        <TouchableOpacity onPress={() => setLines((p) => [...p, { description: 'Credit Adjustment', account_code: '3080', sac_code: '996812', quantity: '1', rate: '', tax_rate_id: 'GST_18' }])}>
          <Text style={{ fontSize: 11.5, fontWeight: '800', color: '#ea580c' }}>+ Add Line</Text>
        </TouchableOpacity>
      </View>
      {lines.map((ln, idx) => (
        <View key={idx} style={styles.lineBox}>
          <TextInput
            style={styles.input}
            value={ln.description}
            onChangeText={(v) => setLines((p) => p.map((x, i) => (i === idx ? { ...x, description: v } : x)))}
            placeholder="Description"
          />
          <View style={{ flexDirection: 'row', gap: 6 }}>
            <TextInput
              style={[styles.input, { flex: 1 }]}
              value={ln.quantity}
              onChangeText={(v) => setLines((p) => p.map((x, i) => (i === idx ? { ...x, quantity: v } : x)))}
              placeholder="Qty"
              keyboardType="numeric"
            />
            <TextInput
              style={[styles.input, { flex: 1.5 }]}
              value={ln.rate}
              onChangeText={(v) => setLines((p) => p.map((x, i) => (i === idx ? { ...x, rate: v } : x)))}
              placeholder="Taxable Rate ₹"
              keyboardType="numeric"
            />
            {lines.length > 1 ? (
              <Button variant="danger" size="sm" iconOnly icon="trash" onPress={() => setLines((p) => p.filter((_, i) => i !== idx))} />
            ) : null}
          </View>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6 }}>
            {TAX_OPTIONS.map((t) => {
              const active = ln.tax_rate_id === t.id;
              return (
                <TouchableOpacity
                  key={t.id}
                  onPress={() => setLines((p) => p.map((x, i) => (i === idx ? { ...x, tax_rate_id: t.id } : x)))}
                  style={[styles.chip, active && styles.chipActive]}
                >
                  <Text style={[styles.chipText, active && styles.chipTextActive]}>{t.label}</Text>
                </TouchableOpacity>
              );
            })}
          </ScrollView>
        </View>
      ))}

      <View style={styles.totalsBanner}>
        <Text style={styles.infoMeta}>Taxable: {money(totals.sub)} · GST: {money(totals.tax)}</Text>
        <Text style={{ fontSize: 13.5, fontWeight: '900', color: '#c2410c' }}>Credit Total: {money(totals.grand)}</Text>
      </View>

      <DatePickerModal
        visible={datePickerOpen}
        value={docDate}
        onChange={(ymd) => { setDocDate(ymd); setDatePickerOpen(false); }}
        onClose={() => setDatePickerOpen(false)}
        colors={['#ea580c', '#f97316']}
      />
    </SheetModal>
  );
}

const styles = StyleSheet.create({
  listItemSelected: { borderColor: '#ea580c', backgroundColor: '#fff7ed' },
  headRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start' },
  statusBadge: { paddingHorizontal: 8, paddingVertical: 2, borderRadius: 999, borderWidth: 1 },
  statusPosted: { backgroundColor: '#ffedd5', borderColor: '#fdba74' },
  statusVoid: { backgroundColor: '#fee2e2', borderColor: '#fca5a5' },
  statusBadgeText: { fontSize: 10, fontWeight: '900' },
  actionsRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 8 },
  origBanner: { marginTop: 10, padding: 10, borderRadius: 10, backgroundColor: '#fff7ed', borderWidth: 1, borderColor: '#fed7aa' },
  origText: { color: '#9a3412', fontSize: 11.5, fontWeight: '800' },
  infoBox: { marginTop: 10, backgroundColor: '#f8fafc', borderRadius: 10, borderWidth: 1, borderColor: '#e2e8f0', padding: 10, gap: 3 },
  infoEyebrow: { fontSize: 9.5, fontWeight: '800', color: '#94a3b8', letterSpacing: 0.5 },
  infoTitle: { fontSize: 13.5, fontWeight: '800', color: '#0f172a' },
  infoSub: { fontSize: 11.5, color: '#475569' },
  infoMeta: { fontSize: 11, color: '#64748b' },
  infoMono: { fontWeight: '800', color: '#1e293b' },
  entryRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingVertical: 6, borderBottomWidth: 1, borderBottomColor: '#e2e8f0', gap: 8 },
  entryAcc: { fontSize: 11.5, fontWeight: '800', color: '#1e293b' },
  drText: { fontSize: 11.5, fontWeight: '800', color: '#0f172a' },
  crText: { fontSize: 11.5, fontWeight: '800', color: '#ea580c' },
  entryTotal: { flexDirection: 'row', justifyContent: 'space-between', paddingTop: 6 },
  modalOverlay: { flex: 1, backgroundColor: 'rgba(15,23,42,0.55)', justifyContent: 'center', padding: 16 },
  modalCard: { backgroundColor: '#fff', borderRadius: 16, padding: 16, gap: 8 },
  modalHead: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  modalTitle: { fontSize: 14.5, fontWeight: '900', color: '#0f172a', flex: 1, marginRight: 8 },
  fieldLabel: { fontSize: 10, fontWeight: '800', color: '#64748b', letterSpacing: 0.5, marginTop: 4 },
  input: { height: 38, borderWidth: 1, borderColor: '#cbd5e1', borderRadius: 10, paddingHorizontal: 10, fontSize: 12.5, backgroundColor: '#f8fafc', color: '#0f172a' },
  chip: { paddingHorizontal: 10, paddingVertical: 5, borderRadius: 8, borderWidth: 1, borderColor: '#cbd5e1', backgroundColor: '#f8fafc' },
  chipActive: { borderColor: '#ea580c', backgroundColor: '#fff7ed' },
  chipText: { fontSize: 11, fontWeight: '700', color: '#475569' },
  chipTextActive: { color: '#c2410c' },
  lineBox: { padding: 8, borderRadius: 10, borderWidth: 1, borderColor: '#e2e8f0', backgroundColor: '#f8fafc', gap: 6 },
  totalsBanner: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', padding: 10, borderRadius: 10, backgroundColor: '#fff7ed', marginTop: 4 },
  modalActions: { flexDirection: 'row', gap: 8, marginTop: 10 },
});

export default { Row, Detail };
