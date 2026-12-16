import React, { useEffect, useMemo, useState } from 'react';
import {
  Alert, StyleSheet, Text, TextInput, TouchableOpacity, View,
} from 'react-native';
import Button from '../../components/Button';
import DatePickerModal from '../../components/DatePickerModal';
import Dropdown from '../../components/Dropdown';
import GradientText from '../../components/GradientText';
import Icon from '../../components/icons';
import ListItem from '../../components/ListItem';
import SheetModal from '../../components/SheetModal';
import TallyPrintBar from '../../components/TallyPrintBar';
import { ROLE_LEVELS } from '../../core/config';
import { buildVoucherHtmlWithFetch } from '../../utils/tallyPrint';
import { money, formatDate, vaultSharedStyles } from './vaultShared';
import { DocEntries, DocStatusBadge, VoidDocument, docStatus } from './VaultLedgerTiles';

const DEFAULT_DN_TAXES = [
  { id: 'GST_18', label: 'GST 18% (Standard Freight)', rate: 18 },
  { id: 'GST_5', label: 'GST 5% (GTA)', rate: 5 },
  { id: 'GST_12', label: 'GST 12%', rate: 12 },
  { id: 'GST_0', label: 'GST 0% / No ITC Reversal', rate: 0 },
  { id: 'EXEMPT', label: 'Exempt (0%)', rate: 0 },
];

const QUICK_REASONS = [
  'Cargo Damage Claim',
  'SLA Delivery Delay Penalty',
  'Freight Rate Discrepancy',
  'Weight / Volumetric Difference',
  'Purchase Return / Freight Rebate',
];

const taxPct = (id, list) => {
  const f = (list || DEFAULT_DN_TAXES).find((t) => String(t.value || t.id) === String(id));
  if (f && Number.isFinite(Number(f.rate))) return Number(f.rate);
  const m = String(id || '').match(/(\d+(?:\.\d+)?)/);
  return m ? Number(m[1]) : 18;
};

export function Row({ item, isSelected, onSelect }) {
  const amount = Number(item.amount || item.total_amount || 0);
  const isVoid = docStatus(item) === 'VOID';

  return (
    <ListItem
      key={`dn-${item.id || item.doc_no || item.transaction_no}`}
      title={item.doc_no || item.transaction_no || `DN #${item.id}`}
      subtitle={[
        `${item.vendor_name || item.carrier_name || item.name || 'Carrier'} · ${formatDate(item.transaction_date || item.doc_date || item.date)}`,
        item.original_bill_no ? `Against: ${item.original_bill_no}${item.branch ? ` · ${item.branch}` : ''}` : (item.narration || ''),
      ].filter(Boolean)}
      status={isVoid ? 'pending' : 'active'}
      trailing={(
        <View style={vaultSharedStyles.trailingRight}>
          <Text style={[vaultSharedStyles.amountText, isVoid ? { textDecorationLine: 'line-through', color: '#94a3b8' } : { color: '#7c3aed' }]}>
            {money(amount)}
          </Text>
          <DocStatusBadge item={item} />
        </View>
      )}
      onPress={onSelect}
      style={isSelected ? styles.listItemSelected : undefined}
    />
  );
}

export function Detail({ item, apiCall, onRefresh, role = 'MANAGER', onNewDebitNote }) {
  const amount = Number(item.amount || item.total_amount || 0);
  const isVoid = docStatus(item) === 'VOID';
  const meta = item.metadata || {};
  const totalTax = Number(item.total_tax || meta.tax_amount || (Number(item.cgst || 0) + Number(item.sgst || 0) + Number(item.igst || 0)));
  const taxable = Number(item.taxable_amount || meta.taxable_amount || Math.max(0, amount - totalTax));
  const gstin = item.vendor_gstin || meta.supplier_gstin || meta.carrier_gstin || item.raw?.GSTIN || '';
  const reason = meta.reason || item.narration || 'Weight discrepancy / rate adjustment deduction';
  const canCreate = (ROLE_LEVELS[String(role || '').toUpperCase()] || 0) >= ROLE_LEVELS.ACCOUNTANT;

  return (
    <View style={vaultSharedStyles.detailBody}>
      <Text style={vaultSharedStyles.detailHeading}>{item.doc_no || item.transaction_no || `Debit Note #${item.id}`}</Text>
      <Text style={vaultSharedStyles.detailDescription}>
        Purchase Debit Note (Vendor Claim) · {item.branch || 'MAIN'}
      </Text>

      <View style={vaultSharedStyles.metricGrid}>
        <View style={[vaultSharedStyles.metric, { backgroundColor: '#f5f3ff' }]}>
          <GradientText colors={['#7c3aed', '#6366f1']} style={vaultSharedStyles.metricValue}>
            {money(amount)}
          </GradientText>
          <Text style={vaultSharedStyles.metricLabel}>Total Deduction</Text>
        </View>
        <View style={[vaultSharedStyles.metric, { backgroundColor: '#eff6ff' }]}>
          <GradientText colors={['#0284c7', '#38bdf8']} style={vaultSharedStyles.metricValue}>
            {formatDate(item.transaction_date || item.doc_date || item.date)}
          </GradientText>
          <Text style={vaultSharedStyles.metricLabel}>Note Date</Text>
        </View>
      </View>

      <View style={vaultSharedStyles.pairCard}>
        <View style={vaultSharedStyles.detailPair}>
          <Text style={vaultSharedStyles.detailKey}>Carrier / Vendor</Text>
          <Text style={vaultSharedStyles.detailValue}>{item.vendor_name || item.carrier_name || item.name || '—'}</Text>
        </View>
        <View style={vaultSharedStyles.detailPair}>
          <Text style={vaultSharedStyles.detailKey}>Vendor Code</Text>
          <Text style={vaultSharedStyles.detailValue}>{item.vendor_code || '—'}</Text>
        </View>
        <View style={vaultSharedStyles.detailPair}>
          <Text style={vaultSharedStyles.detailKey}>Supplier GSTIN</Text>
          <Text style={vaultSharedStyles.detailValue}>{gstin || 'Unregistered / N/A'}</Text>
        </View>
        <View style={vaultSharedStyles.detailPair}>
          <Text style={vaultSharedStyles.detailKey}>Original Purchase Bill</Text>
          <Text style={vaultSharedStyles.detailValue}>{item.original_bill_no || item.reference || item.parent_transaction_no || '—'}</Text>
        </View>
        <View style={vaultSharedStyles.detailPair}>
          <Text style={vaultSharedStyles.detailKey}>Taxable Recovery (Cr 5090)</Text>
          <Text style={vaultSharedStyles.detailValue}>{money(taxable)}</Text>
        </View>
        <View style={vaultSharedStyles.detailPair}>
          <Text style={vaultSharedStyles.detailKey}>ITC Reversal (Cr 1030)</Text>
          <Text style={vaultSharedStyles.detailValue}>{money(totalTax)}</Text>
        </View>
        <View style={vaultSharedStyles.detailPair}>
          <Text style={vaultSharedStyles.detailKey}>Reason / Dispute</Text>
          <Text style={vaultSharedStyles.detailValue}>{reason}</Text>
        </View>
        <View style={vaultSharedStyles.detailPair}>
          <Text style={vaultSharedStyles.detailKey}>GL Impact</Text>
          <Text style={vaultSharedStyles.detailValue}>Dr Vendor AP (2000), Cr Recovery (5090) & ITC (1030)</Text>
        </View>
        <View style={vaultSharedStyles.detailPair}>
          <Text style={vaultSharedStyles.detailKey}>Voucher Status</Text>
          <Text style={[vaultSharedStyles.detailValue, { color: isVoid ? '#b91c1c' : '#15803d' }]}>
            {docStatus(item)}
          </Text>
        </View>
      </View>

      <DocEntries docNo={item.doc_no || item.transaction_no || item.id} apiCall={apiCall} />

      <TallyPrintBar
        title={`Debit Note - ${item.doc_no || item.transaction_no || item.id}`}
        fileName={`${item.doc_no || item.transaction_no || 'debit_note'}.pdf`}
        buildHtml={() => buildVoucherHtmlWithFetch(apiCall, item.doc_no || item.transaction_no || item.id, {
          voucherType: 'DEBIT NOTE',
          partyLabel: 'Supplier / Vendor',
          partyName: item.vendor_name || item.carrier_name || item.name || '—',
          partyCode: item.vendor_code || '',
          referenceLabel: 'Original Bill',
          referenceValue: item.original_bill_no || item.reference || '—',
          date: item.transaction_date || item.doc_date || item.date,
          amount,
          narration: reason,
        })}
      />

      {canCreate && onNewDebitNote ? (
        <Button
          variant="secondary"
          size="sm"
          icon="plus"
          label="New Debit Note"
          onPress={() => onNewDebitNote(item.vendor_code || '')}
          style={{ marginTop: 12 }}
        />
      ) : null}

      <VoidDocument
        item={item}
        role={role}
        apiCall={apiCall}
        onRefresh={onRefresh}
        docNo={item.doc_no || item.transaction_no || item.id}
      />
    </View>
  );
}

export function DebitNoteCreateModal({
  visible = false,
  onClose,
  apiCall,
  onCreated,
  vendors = [],
  taxes = [],
  activeBranch = 'MAIN',
  prefill = null,
}) {
  const todayIso = useMemo(() => new Date().toISOString().slice(0, 10), []);
  const [supplierCode, setSupplierCode] = useState('');
  const [originalBillNo, setOriginalBillNo] = useState('');
  const [docDate, setDocDate] = useState(todayIso);
  const [reason, setReason] = useState('');
  const [taxableAmount, setTaxableAmount] = useState('');
  const [taxRateId, setTaxRateId] = useState('GST_18');
  const [datePickerOpen, setDatePickerOpen] = useState(false);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!visible) return;
    setSupplierCode(prefill?.supplier_code ? String(prefill.supplier_code).trim() : '');
    setOriginalBillNo(prefill?.original_bill_no ? String(prefill.original_bill_no).trim() : '');
    setDocDate(prefill?.doc_date ? String(prefill.doc_date).slice(0, 10) : new Date().toISOString().slice(0, 10));
    setReason(prefill?.reason ? String(prefill.reason) : '');
    setTaxableAmount(prefill?.taxable_amount != null && Number(prefill.taxable_amount) > 0 ? String(prefill.taxable_amount) : '');
    setTaxRateId(prefill?.tax_rate_id || 'GST_18');
  }, [visible, prefill]);

  const supplierOptions = useMemo(() => (
    (vendors || []).map((v) => {
      const code = String(v.code || v.vendor_code || v.id || '').trim();
      const name = String(v.name || v.COMPANY_NAME || code).trim();
      const city = v.city || v.raw?.CITY || '';
      return {
        value: code,
        label: name && name !== code ? `${name} (${code})${city ? ` · ${city}` : ''}` : code,
        vendor: v,
      };
    }).filter((o) => o.value)
  ), [vendors]);

  const selectedVendor = useMemo(() => (
    supplierOptions.find((o) => String(o.value).toUpperCase() === String(supplierCode).toUpperCase())?.vendor || null
  ), [supplierOptions, supplierCode]);

  const taxOptions = useMemo(() => {
    const base = new Map(DEFAULT_DN_TAXES.map((t) => [t.id, { value: t.id, label: t.label, rate: t.rate }]));
    (taxes || []).forEach((t) => {
      const id = String(t.id || t.code || '').trim();
      if (!id) return;
      const rate = Number(t.rate ?? t.gst_rate ?? t.percent ?? 0);
      base.set(id, { value: id, label: t.name || t.label || `${id} (${rate}%)`, rate });
    });
    return Array.from(base.values());
  }, [taxes]);

  const calc = useMemo(() => {
    const taxable = Math.max(0, Number(taxableAmount || 0));
    const pct = taxPct(taxRateId, taxOptions);
    const gst = Math.round(taxable * pct) / 100;
    const total = taxable + gst;
    return { taxable, gst, total };
  }, [taxableAmount, taxRateId, taxOptions]);

  const handleSubmit = async () => {
    if (!supplierCode) {
      Alert.alert('Validation', 'Please select a Carrier / Vendor.');
      return;
    }
    if (!reason.trim()) {
      Alert.alert('Validation', 'Please enter a Reason for the Debit Note.');
      return;
    }
    if (!(calc.taxable > 0)) {
      Alert.alert('Validation', 'Taxable Cost Recovery Amount must be greater than 0.');
      return;
    }

    setSaving(true);
    try {
      const vName = selectedVendor?.name || supplierCode;
      const vGstin = selectedVendor?.gstin || selectedVendor?.raw?.GSTIN || '';
      const res = await apiCall('/api/accounting/debit-notes', 'POST', {
        supplier_code: supplierCode,
        supplier_type: 'CARRIER',
        original_bill_no: originalBillNo.trim() || null,
        taxable_amount: Number(calc.taxable.toFixed(2)),
        tax_rate_id: taxRateId || 'GST_18',
        doc_date: docDate || todayIso,
        branch_code: prefill?.branch_code || activeBranch || 'MAIN',
        reason: reason.trim(),
        metadata: {
          carrier_name: vName,
          supplier_name: vName,
          carrier_gstin: vGstin,
          supplier_gstin: vGstin,
          original_bill_no: originalBillNo.trim() || null,
          tax_amount: Number(calc.gst.toFixed(2)),
          grand_total: Number(calc.total.toFixed(2)),
          source: 'react_vault_debit_notes_ui',
        },
      });
      Alert.alert('Issued', `Debit Note ${res?.doc_no || ''} issued successfully.`);
      if (onCreated) onCreated(res);
      if (onClose) onClose();
    } catch (err) {
      Alert.alert('Error', err?.message || 'Failed to issue debit note');
    } finally {
      setSaving(false);
    }
  };

  if (!visible) return null;

  return (
    <SheetModal
      visible={visible}
      onClose={onClose}
      title="New Debit Note"
      subtitle={`Branch: ${prefill?.branch_code || activeBranch || 'MAIN'} · Vendor Claim & ITC Reversal`}
      icon="note-outline"
      colors={['#dc2626', '#ef4444']}
      footer={(
        <>
          <Button variant="secondary" label="Cancel" onPress={onClose} style={{ flex: 1 }} />
          <Button
            variant="primary"
            icon="check"
            label={saving ? 'Issuing…' : 'Issue Debit Note'}
            disabled={saving}
            onPress={handleSubmit}
            style={{ flex: 1.4 }}
          />
        </>
      )}
    >
      <View style={styles.fieldGroup}>
        <Text style={styles.fieldLabel}>Carrier / Vendor *</Text>
        <Dropdown
          value={supplierCode}
          options={supplierOptions}
          onChange={setSupplierCode}
          placeholder="Select Carrier / Supplier…"
          searchable
          searchPlaceholder="Search carrier name or code…"
        />
        {selectedVendor ? (
          <Text style={styles.vendorHint}>
            {selectedVendor.gstin ? `GSTIN: ${selectedVendor.gstin}` : 'GSTIN: Unregistered'}
            {selectedVendor.pan ? ` · PAN: ${selectedVendor.pan}` : ''}
          </Text>
        ) : null}
      </View>

      <View style={{ flexDirection: 'row', gap: 10 }}>
        <View style={[styles.fieldGroup, { flex: 1 }]}>
          <Text style={styles.fieldLabel}>Original Bill #</Text>
          <TextInput
            value={originalBillNo}
            onChangeText={setOriginalBillNo}
            placeholder="e.g. BIL-2026-001"
            placeholderTextColor="#94a3b8"
            style={styles.input}
          />
        </View>
        <View style={[styles.fieldGroup, { flex: 1 }]}>
          <Text style={styles.fieldLabel}>Debit Note Date *</Text>
          <TouchableOpacity
            style={[styles.input, { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }]}
            onPress={() => setDatePickerOpen(true)}
            activeOpacity={0.75}
          >
            <Text style={{ fontSize: 13, fontWeight: '700', color: '#0f172a' }}>{docDate}</Text>
            <Icon name="calendar" size={14} color="#dc2626" />
          </TouchableOpacity>
        </View>
      </View>

      <View style={styles.fieldGroup}>
        <Text style={styles.fieldLabel}>Reason for Debit Note / Claim *</Text>
        <TextInput
          value={reason}
          onChangeText={setReason}
          placeholder="Describe claim, damage, rate or weight discrepancy…"
          placeholderTextColor="#94a3b8"
          style={styles.input}
        />
        <View style={styles.chipWrap}>
          {QUICK_REASONS.map((qr) => (
            <TouchableOpacity key={qr} style={styles.reasonChip} onPress={() => setReason(qr)}>
              <Text style={styles.reasonChipText}>{qr}</Text>
            </TouchableOpacity>
          ))}
        </View>
      </View>

      <View style={{ flexDirection: 'row', gap: 10 }}>
        <View style={[styles.fieldGroup, { flex: 1 }]}>
          <Text style={styles.fieldLabel}>Taxable Recovery (₹) *</Text>
          <TextInput
            value={taxableAmount}
            onChangeText={setTaxableAmount}
            keyboardType="decimal-pad"
            placeholder="0.00"
            placeholderTextColor="#94a3b8"
            style={styles.input}
          />
        </View>
        <View style={[styles.fieldGroup, { flex: 1.1 }]}>
          <Text style={styles.fieldLabel}>GST Slab (ITC Reversal)</Text>
          <Dropdown
            value={taxRateId}
            options={taxOptions}
            onChange={setTaxRateId}
          />
        </View>
      </View>

      <View style={styles.summaryBox}>
        <View style={styles.summaryRow}>
          <Text style={styles.summaryKey}>Taxable Recovery (Cr 5090)</Text>
          <Text style={styles.summaryVal}>{money(calc.taxable)}</Text>
        </View>
        <View style={styles.summaryRow}>
          <Text style={styles.summaryKey}>ITC Reversal (Cr 1030)</Text>
          <Text style={styles.summaryVal}>{money(calc.gst)}</Text>
        </View>
        <View style={[styles.summaryRow, { borderTopWidth: 1, borderTopColor: '#e9d5ff', paddingTop: 6, marginTop: 4 }]}>
          <Text style={[styles.summaryKey, { fontWeight: '900', color: '#5b21b6' }]}>Total Vendor Deduction (Dr 2000)</Text>
          <Text style={[styles.summaryVal, { fontWeight: '900', color: '#7c3aed', fontSize: 15 }]}>{money(calc.total)}</Text>
        </View>
      </View>

      <DatePickerModal
        visible={datePickerOpen}
        value={docDate}
        onChange={(d) => { setDocDate(d); setDatePickerOpen(false); }}
        onClose={() => setDatePickerOpen(false)}
        colors={['#dc2626', '#ef4444']}
      />
    </SheetModal>
  );
}

const styles = StyleSheet.create({
  listItemSelected: {
    borderColor: '#7c3aed',
    backgroundColor: '#f5f3ff',
  },
  fieldGroup: { marginBottom: 10 },
  fieldLabel: { fontSize: 11.5, fontWeight: '800', color: '#334155', marginBottom: 4 },
  vendorHint: { fontSize: 11, color: '#0369a1', fontWeight: '700', marginTop: 4 },
  input: {
    backgroundColor: '#f8fafc',
    borderWidth: 1,
    borderColor: '#cbd5e1',
    borderRadius: 10,
    paddingHorizontal: 11,
    paddingVertical: 9,
    fontSize: 13,
    fontWeight: '600',
    color: '#0f172a',
  },
  chipWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: 6 },
  reasonChip: {
    backgroundColor: '#f8fafc',
    borderWidth: 1,
    borderColor: '#e2e8f0',
    borderRadius: 999,
    paddingHorizontal: 9,
    paddingVertical: 4,
  },
  reasonChipText: { fontSize: 10.5, fontWeight: '700', color: '#475569' },
  summaryBox: {
    backgroundColor: '#f5f3ff',
    borderWidth: 1,
    borderColor: '#ddd6fe',
    borderRadius: 12,
    padding: 12,
    gap: 4,
    marginBottom: 6,
  },
  summaryRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  summaryKey: { fontSize: 12, fontWeight: '700', color: '#4c1d95' },
  summaryVal: { fontSize: 12.5, fontWeight: '800', color: '#0f172a' },
});

export default { Row, Detail, DebitNoteCreateModal };
