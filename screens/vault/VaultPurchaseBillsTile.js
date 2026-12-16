import React, { useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator, Alert, StyleSheet, Text, TextInput, TouchableOpacity, View,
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

const DEFAULT_TAX_RATES = [
  { id: 'GST_18', label: 'GST 18% (IGST/CGST+SGST)', rate: 18 },
  { id: 'GST_5', label: 'GST 5% (GTA Forward Charge)', rate: 5 },
  { id: 'RCM_5', label: 'RCM 5% (Reverse Charge GTA)', rate: 5 },
  { id: 'GST_12', label: 'GST 12%', rate: 12 },
  { id: 'GST_28', label: 'GST 28%', rate: 28 },
  { id: 'GST_0', label: 'GST 0% / Exempt', rate: 0 },
];

const taxRatePct = (taxRateId, taxOptions) => {
  const found = (taxOptions || DEFAULT_TAX_RATES).find((t) => String(t.value || t.id) === String(taxRateId));
  if (found && Number.isFinite(Number(found.rate))) return Number(found.rate);
  const m = String(taxRateId || '').match(/(\d+(?:\.\d+)?)/);
  return m ? Number(m[1]) : 18;
};

export function Row({ item, isSelected, onSelect }) {
  const amount = Number(item.amount || item.total_amount || item.total || 0);
  const isVoid = docStatus(item) === 'VOID';
  const meta = item.metadata || {};

  return (
    <ListItem
      key={`bill-${item.id || item.doc_no || item.transaction_no}`}
      title={item.doc_no || item.transaction_no || `Bill #${item.id}`}
      subtitle={[
        `${item.vendor_name || item.carrier_name || item.name || 'Carrier'} · ${formatDate(item.transaction_date || item.doc_date || item.date)}`,
        meta.vendor_bill_no || item.reference
          ? `Inv #${meta.vendor_bill_no || item.reference}${item.branch ? ` · ${item.branch}` : ''}`
          : (item.branch ? `Branch ${item.branch}` : (item.narration || '')),
      ].filter(Boolean)}
      status={isVoid ? 'pending' : 'active'}
      trailing={(
        <View style={vaultSharedStyles.trailingRight}>
          <Text style={[vaultSharedStyles.amountText, isVoid ? { textDecorationLine: 'line-through', color: '#94a3b8' } : { color: '#ea580c' }]}>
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

export function Detail({ item, onRefresh, apiCall, role = 'MANAGER', onNewBill, onIssueDebitNote }) {
  const isVoid = docStatus(item) === 'VOID';
  const isPaid = item.cleared || String(item.status || '').toUpperCase() === 'PAID' || item.status === 'cleared';
  const amount = Number(item.amount || item.total_amount || item.total || 0);
  const clearedAmount = Number(item.cleared_amount || 0);
  const remaining = Math.max(0, amount - clearedAmount);
  const meta = item.metadata || {};
  const taxable = Number(item.taxable_amount || meta.taxable_amount || 0);
  const cgst = Number(item.cgst || meta.cgst || 0);
  const sgst = Number(item.sgst || meta.sgst || 0);
  const igst = Number(item.igst || meta.igst || 0);
  const totalTax = Number(item.total_tax || meta.gst_amount || meta.total_tax || (cgst + sgst + igst));
  const tdsAmt = Number(meta.tds_amount || item.tds_amount || 0);
  const gstin = item.vendor_gstin || meta.supplier_gstin || item.vendor?.gstin || item.raw?.GSTIN || '';
  const location = [item.vendor?.city || item.raw?.CITY, item.vendor?.state || item.raw?.STATE].filter(Boolean).join(', ');
  const canCreate = (ROLE_LEVELS[String(role || '').toUpperCase()] || 0) >= ROLE_LEVELS.ACCOUNTANT;

  return (
    <View style={vaultSharedStyles.detailBody}>
      <Text style={vaultSharedStyles.detailHeading}>{item.doc_no || item.transaction_no || `Bill #${item.id}`}</Text>
      <Text style={vaultSharedStyles.detailDescription}>
        Carrier & Supplier Purchase Bill (Freight AP) · {item.branch || 'MAIN'}
      </Text>

      <View style={vaultSharedStyles.metricGrid}>
        <View style={[vaultSharedStyles.metric, { backgroundColor: '#fff7ed' }]}>
          <GradientText colors={['#ea580c', '#f97316']} style={vaultSharedStyles.metricValue}>
            {money(amount)}
          </GradientText>
          <Text style={vaultSharedStyles.metricLabel}>Net Payable</Text>
        </View>
        <View style={[vaultSharedStyles.metric, { backgroundColor: '#f0fdf4' }]}>
          <GradientText colors={['#16a34a', '#22c55e']} style={vaultSharedStyles.metricValue}>
            {money(clearedAmount)}
          </GradientText>
          <Text style={vaultSharedStyles.metricLabel}>Paid to Date</Text>
        </View>
        <View style={[vaultSharedStyles.metric, { backgroundColor: remaining > 0 ? '#fef2f2' : '#f8fafc' }]}>
          <GradientText colors={remaining > 0 ? ['#dc2626', '#ef4444'] : ['#64748b', '#94a3b8']} style={vaultSharedStyles.metricValue}>
            {money(remaining)}
          </GradientText>
          <Text style={vaultSharedStyles.metricLabel}>Outstanding</Text>
        </View>
      </View>

      <View style={vaultSharedStyles.pairCard}>
        <View style={vaultSharedStyles.detailPair}>
          <Text style={vaultSharedStyles.detailKey}>Carrier / Supplier</Text>
          <Text style={vaultSharedStyles.detailValue}>{item.vendor_name || item.carrier_name || item.name || '—'}</Text>
        </View>
        <View style={vaultSharedStyles.detailPair}>
          <Text style={vaultSharedStyles.detailKey}>Vendor Code</Text>
          <Text style={vaultSharedStyles.detailValue}>{item.vendor_code || item.ref_no || '—'}</Text>
        </View>
        <View style={vaultSharedStyles.detailPair}>
          <Text style={vaultSharedStyles.detailKey}>Supplier GSTIN</Text>
          <Text style={vaultSharedStyles.detailValue}>{gstin || 'Unregistered / N/A'}</Text>
        </View>
        {location ? (
          <View style={vaultSharedStyles.detailPair}>
            <Text style={vaultSharedStyles.detailKey}>Location</Text>
            <Text style={vaultSharedStyles.detailValue}>{location}</Text>
          </View>
        ) : null}
        <View style={vaultSharedStyles.detailPair}>
          <Text style={vaultSharedStyles.detailKey}>Vendor Bill / Inv #</Text>
          <Text style={vaultSharedStyles.detailValue}>{meta.vendor_bill_no || item.reference || '—'}</Text>
        </View>
        <View style={vaultSharedStyles.detailPair}>
          <Text style={vaultSharedStyles.detailKey}>Bill Date</Text>
          <Text style={vaultSharedStyles.detailValue}>{formatDate(item.transaction_date || item.doc_date || item.date)}</Text>
        </View>
        <View style={vaultSharedStyles.detailPair}>
          <Text style={vaultSharedStyles.detailKey}>Due Date</Text>
          <Text style={vaultSharedStyles.detailValue}>{formatDate(item.due_date || item.transaction_date || item.doc_date)}</Text>
        </View>
        <View style={vaultSharedStyles.detailPair}>
          <Text style={vaultSharedStyles.detailKey}>Taxable Freight / Cost</Text>
          <Text style={vaultSharedStyles.detailValue}>{money(taxable || Math.max(0, amount - totalTax + tdsAmt))}</Text>
        </View>
        <View style={vaultSharedStyles.detailPair}>
          <Text style={vaultSharedStyles.detailKey}>Input Tax Credit (ITC 1030)</Text>
          <Text style={vaultSharedStyles.detailValue}>{money(totalTax)}</Text>
        </View>
        <View style={vaultSharedStyles.detailPair}>
          <Text style={vaultSharedStyles.detailKey}>TDS 194C Deducted</Text>
          <Text style={vaultSharedStyles.detailValue}>{tdsAmt > 0 ? `-${money(tdsAmt)}` : 'Nil'}</Text>
        </View>
        <View style={vaultSharedStyles.detailPair}>
          <Text style={vaultSharedStyles.detailKey}>Branch</Text>
          <Text style={vaultSharedStyles.detailValue}>{item.branch_name || item.branch || 'MAIN'}</Text>
        </View>
        <View style={vaultSharedStyles.detailPair}>
          <Text style={vaultSharedStyles.detailKey}>Narration</Text>
          <Text style={vaultSharedStyles.detailValue}>{item.narration || 'Carrier freight & handling payables'}</Text>
        </View>
        <View style={vaultSharedStyles.detailPair}>
          <Text style={vaultSharedStyles.detailKey}>Voucher Status</Text>
          <Text style={[vaultSharedStyles.detailValue, { color: isVoid ? '#b91c1c' : '#15803d' }]}>
            {docStatus(item)}
          </Text>
        </View>
        <View style={vaultSharedStyles.detailPair}>
          <Text style={vaultSharedStyles.detailKey}>Created By</Text>
          <Text style={vaultSharedStyles.detailValue}>{item.created_by || '—'}</Text>
        </View>
      </View>

      <DocEntries docNo={item.doc_no || item.transaction_no || item.id} apiCall={apiCall} />

      <TallyPrintBar
        title={`Purchase Bill - ${item.doc_no || item.transaction_no || item.id}`}
        fileName={`${item.doc_no || item.transaction_no || 'purchase_bill'}.pdf`}
        buildHtml={() => buildVoucherHtmlWithFetch(apiCall, item.doc_no || item.transaction_no || item.id, {
          voucherType: 'PURCHASE BILL',
          partyLabel: 'Carrier / Supplier',
          partyName: item.vendor_name || item.carrier_name || item.name || '—',
          partyCode: item.vendor_code || '',
          referenceLabel: 'Supplier Inv #',
          referenceValue: meta.vendor_bill_no || item.reference || '—',
          date: item.transaction_date || item.doc_date || item.date,
          amount,
          narration: item.narration || 'Supplier purchase bill',
        })}
      />

      {canCreate && (onNewBill || (!isPaid && !isVoid && onIssueDebitNote)) ? (
        <View style={{ flexDirection: 'row', gap: 8, marginTop: 12 }}>
          {onNewBill ? (
            <Button
              variant="secondary"
              size="sm"
              icon="plus"
              label="New Bill"
              onPress={() => onNewBill(item.vendor_code || '')}
              style={{ flex: 1 }}
            />
          ) : null}
          {!isPaid && !isVoid && onIssueDebitNote ? (
            <Button
              variant="primary"
              size="sm"
              icon="memos"
              label="Issue Debit Note"
              onPress={() => onIssueDebitNote(item)}
              style={{ flex: 1 }}
            />
          ) : null}
        </View>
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

const makeDefaultLine = (isFirst = false) => ({
  expense_account_code: '5000',
  description: isFirst ? 'Linehaul / Transport Freight Charges' : 'Freight / Handling Charges',
  sac_code: '996511',
  amount: isFirst ? '5000' : '1000',
  tax_rate_id: 'GST_18',
});

export function PurchaseBillCreateModal({
  visible = false,
  onClose,
  apiCall,
  onCreated,
  vendors = [],
  coaRows = [],
  taxes = [],
  activeBranch = 'MAIN',
  prefillSupplier = '',
}) {
  const todayIso = useMemo(() => new Date().toISOString().slice(0, 10), []);
  const [supplierCode, setSupplierCode] = useState('');
  const [billNo, setBillNo] = useState('');
  const [billDate, setBillDate] = useState(todayIso);
  const [narration, setNarration] = useState('');
  const [items, setItems] = useState([makeDefaultLine(true)]);
  const [applyTds, setApplyTds] = useState(false);
  const [tdsRate, setTdsRate] = useState('1.0');
  const [datePickerOpen, setDatePickerOpen] = useState(false);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!visible) return;
    setSupplierCode(prefillSupplier ? String(prefillSupplier).trim() : '');
    setBillNo('');
    setBillDate(new Date().toISOString().slice(0, 10));
    setNarration('');
    setItems([makeDefaultLine(true)]);
    setApplyTds(false);
    setTdsRate('1.0');
  }, [visible, prefillSupplier]);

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

  const expenseAccountOptions = useMemo(() => {
    const exp = (coaRows || []).filter((a) => {
      const cat = String(a.category || a.account_type || '').toUpperCase();
      const code = String(a.code || a.account_code || '');
      return cat === 'EXPENSE' || code.startsWith('5');
    });
    const list = exp.length > 0 ? exp : [{ code: '5000', name: 'Freight & Linehaul Expense' }];
    return list.map((a) => {
      const code = String(a.code || a.account_code || '5000');
      const name = a.name || a.account_name || 'Expense';
      return { value: code, label: `${code} · ${name}` };
    });
  }, [coaRows]);

  const taxOptions = useMemo(() => {
    const base = new Map(DEFAULT_TAX_RATES.map((t) => [t.id, { value: t.id, label: t.label, rate: t.rate }]));
    (taxes || []).forEach((t) => {
      const id = String(t.id || t.code || '').trim();
      if (!id) return;
      const rate = Number(t.rate ?? t.gst_rate ?? t.percent ?? 0);
      base.set(id, { value: id, label: t.name || t.label || `${id} (${rate}%)`, rate });
    });
    return Array.from(base.values());
  }, [taxes]);

  const totals = useMemo(() => {
    let totalTaxable = 0;
    let totalGst = 0;
    items.forEach((it) => {
      const amt = Math.max(0, Number(it.amount || 0));
      const pct = taxRatePct(it.tax_rate_id, taxOptions);
      const tax = Math.round(amt * pct) / 100;
      totalTaxable += amt;
      totalGst += tax;
    });
    const tdsPct = applyTds ? Number(tdsRate || 0) : 0;
    const totalTds = applyTds ? Math.round(totalTaxable * tdsPct) / 100 : 0;
    const netPayable = Math.max(0, totalTaxable + totalGst - totalTds);
    return { totalTaxable, totalGst, totalTds, netPayable };
  }, [items, applyTds, tdsRate, taxOptions]);

  const updateLine = (idx, patch) => {
    setItems((prev) => prev.map((row, i) => (i === idx ? { ...row, ...patch } : row)));
  };

  const handleSubmit = async () => {
    if (!supplierCode) {
      Alert.alert('Validation', 'Please select a Carrier / Vendor.');
      return;
    }
    if (!billNo.trim()) {
      Alert.alert('Validation', 'Please enter the Vendor Bill / Invoice #.');
      return;
    }
    const cleanItems = items
      .map((it) => ({
        expense_account_code: String(it.expense_account_code || '5000').trim(),
        description: String(it.description || '').trim() || 'Freight Charges',
        amount: Number(it.amount || 0),
        sac_code: String(it.sac_code || '996511').trim() || '996511',
        tax_rate_id: String(it.tax_rate_id || 'GST_18'),
      }))
      .filter((it) => it.amount > 0);
    if (cleanItems.length === 0) {
      Alert.alert('Validation', 'Enter at least one line item with Taxable Amount > 0.');
      return;
    }

    setSaving(true);
    try {
      const res = await apiCall('/api/accounting/vendor-bills', 'POST', {
        supplier_code: supplierCode,
        supplier_type: 'CARRIER',
        supplier_gstin: selectedVendor?.gstin || selectedVendor?.raw?.GSTIN || null,
        supplier_pan: selectedVendor?.pan || selectedVendor?.raw?.PAN || null,
        bill_no: billNo.trim(),
        bill_date: billDate || todayIso,
        branch_code: activeBranch || 'MAIN',
        narration: narration.trim() || `Vendor Bill ${billNo.trim()} — ${selectedVendor?.name || supplierCode}`,
        apply_tds: !!applyTds,
        tds_rate_pct: applyTds ? Number(tdsRate || 1) : null,
        items: cleanItems,
        metadata: {
          carrier_name: selectedVendor?.name || supplierCode,
          supplier_name: selectedVendor?.name || supplierCode,
          supplier_gstin: selectedVendor?.gstin || selectedVendor?.raw?.GSTIN || '',
          vendor_bill_no: billNo.trim(),
          source: 'react_vault_purchases_ui',
        },
      });
      Alert.alert('Posted', `Purchase Bill ${res?.doc_no || ''} posted successfully.`);
      if (onCreated) onCreated(res);
      if (onClose) onClose();
    } catch (err) {
      Alert.alert('Error', err?.message || 'Failed to post purchase bill');
    } finally {
      setSaving(false);
    }
  };

  if (!visible) return null;

  return (
    <SheetModal
      visible={visible}
      onClose={onClose}
      title="New Purchase Bill"
      subtitle={`Branch: ${activeBranch || 'MAIN'} · Freight AP & ITC`}
      icon="file-document-outline"
      colors={['#ea580c', '#f97316']}
      footer={(
        <>
          <Button variant="secondary" label="Cancel" onPress={onClose} style={{ flex: 1 }} />
          <Button
            variant="primary"
            icon="check"
            label={saving ? 'Posting…' : 'Post Bill'}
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
            {selectedVendor.state ? ` · ${selectedVendor.state}` : ''}
          </Text>
        ) : null}
      </View>

      <View style={{ flexDirection: 'row', gap: 10 }}>
        <View style={[styles.fieldGroup, { flex: 1 }]}>
          <Text style={styles.fieldLabel}>Vendor Bill / Inv # *</Text>
          <TextInput
            value={billNo}
            onChangeText={setBillNo}
            placeholder="e.g. INV-2026-041"
            placeholderTextColor="#94a3b8"
            style={styles.input}
          />
        </View>
        <View style={[styles.fieldGroup, { flex: 1 }]}>
          <Text style={styles.fieldLabel}>Bill Date *</Text>
          <TouchableOpacity
            style={[styles.input, { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }]}
            onPress={() => setDatePickerOpen(true)}
            activeOpacity={0.75}
          >
            <Text style={{ fontSize: 13, fontWeight: '700', color: '#0f172a' }}>{billDate}</Text>
            <Icon name="calendar" size={14} color="#ea580c" />
          </TouchableOpacity>
        </View>
      </View>

      <View style={styles.fieldGroup}>
        <Text style={styles.fieldLabel}>Narration / General Description</Text>
        <TextInput
          value={narration}
          onChangeText={setNarration}
          placeholder="Linehaul / freight charges note…"
          placeholderTextColor="#94a3b8"
          style={styles.input}
        />
      </View>

      <View style={styles.sectionHeader}>
        <Text style={styles.sectionTitle}>Line Items ({items.length})</Text>
        <TouchableOpacity
          style={styles.addLineBtn}
          onPress={() => setItems((prev) => [...prev, makeDefaultLine(false)])}
        >
          <Icon name="plus" size={13} color="#ea580c" />
          <Text style={styles.addLineText}>Add Line</Text>
        </TouchableOpacity>
      </View>

      {items.map((row, idx) => {
        const amt = Math.max(0, Number(row.amount || 0));
        const pct = taxRatePct(row.tax_rate_id, taxOptions);
        const lineTotal = amt + Math.round(amt * pct) / 100;
        return (
          <View key={`pb-line-${idx}`} style={styles.lineCard}>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 }}>
              <Text style={styles.lineBadge}>Line #{idx + 1}</Text>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
                <Text style={styles.lineTotalText}>{money(lineTotal)}</Text>
                {items.length > 1 ? (
                  <TouchableOpacity onPress={() => setItems((prev) => prev.filter((_, i) => i !== idx))}>
                    <Icon name="close" size={15} color="#dc2626" />
                  </TouchableOpacity>
                ) : null}
              </View>
            </View>
            <View style={styles.fieldGroup}>
              <Text style={styles.miniLabel}>Expense Account</Text>
              <Dropdown
                value={row.expense_account_code}
                options={expenseAccountOptions}
                onChange={(v) => updateLine(idx, { expense_account_code: v })}
                searchable
              />
            </View>
            <View style={styles.fieldGroup}>
              <Text style={styles.miniLabel}>Description</Text>
              <TextInput
                value={row.description}
                onChangeText={(v) => updateLine(idx, { description: v })}
                placeholder="Description"
                placeholderTextColor="#94a3b8"
                style={styles.inputSm}
              />
            </View>
            <View style={{ flexDirection: 'row', gap: 8, marginBottom: 8 }}>
              <View style={{ flex: 1 }}>
                <Text style={styles.miniLabel}>SAC / HSN</Text>
                <TextInput
                  value={row.sac_code}
                  onChangeText={(v) => updateLine(idx, { sac_code: v })}
                  placeholder="996511"
                  placeholderTextColor="#94a3b8"
                  style={styles.inputSm}
                />
              </View>
              <View style={{ flex: 1.2 }}>
                <Text style={styles.miniLabel}>Taxable Amount (₹)</Text>
                <TextInput
                  value={String(row.amount)}
                  onChangeText={(v) => updateLine(idx, { amount: v })}
                  keyboardType="decimal-pad"
                  placeholder="0.00"
                  placeholderTextColor="#94a3b8"
                  style={styles.inputSm}
                />
              </View>
            </View>
            <View>
              <Text style={styles.miniLabel}>GST Slab</Text>
              <Dropdown
                value={row.tax_rate_id}
                options={taxOptions}
                onChange={(v) => updateLine(idx, { tax_rate_id: v })}
              />
            </View>
          </View>
        );
      })}

      <View style={styles.tdsBox}>
        <TouchableOpacity
          style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}
          onPress={() => setApplyTds((v) => !v)}
          activeOpacity={0.75}
        >
          <View style={[styles.checkbox, applyTds && styles.checkboxActive]}>
            {applyTds ? <Icon name="check" size={12} color="#fff" /> : null}
          </View>
          <Text style={styles.tdsLabel}>Apply TDS Deduction u/s 194C (Transport Contractor)</Text>
        </TouchableOpacity>
        {applyTds ? (
          <View style={{ flexDirection: 'row', gap: 8, marginTop: 8 }}>
            {[
              ['1.0', '1.0% · Individual / HUF'],
              ['2.0', '2.0% · Company / Firm'],
            ].map(([val, lbl]) => {
              const active = tdsRate === val;
              return (
                <TouchableOpacity
                  key={val}
                  style={[styles.tdsChip, active && styles.tdsChipActive]}
                  onPress={() => setTdsRate(val)}
                >
                  <Text style={[styles.tdsChipText, active && styles.tdsChipTextActive]}>{lbl}</Text>
                </TouchableOpacity>
              );
            })}
          </View>
        ) : null}
      </View>

      <View style={styles.summaryBox}>
        <View style={styles.summaryRow}>
          <Text style={styles.summaryKey}>Total Taxable Value</Text>
          <Text style={styles.summaryVal}>{money(totals.totalTaxable)}</Text>
        </View>
        <View style={styles.summaryRow}>
          <Text style={styles.summaryKey}>Input GST ITC (Dr 1030)</Text>
          <Text style={styles.summaryVal}>{money(totals.totalGst)}</Text>
        </View>
        {applyTds ? (
          <View style={styles.summaryRow}>
            <Text style={styles.summaryKey}>TDS Deducted (Cr 2040)</Text>
            <Text style={[styles.summaryVal, { color: '#dc2626' }]}>-{money(totals.totalTds)}</Text>
          </View>
        ) : null}
        <View style={[styles.summaryRow, { borderTopWidth: 1, borderTopColor: '#fed7aa', paddingTop: 6, marginTop: 4 }]}>
          <Text style={[styles.summaryKey, { fontWeight: '900', color: '#9a3412' }]}>Net Payable to Vendor (Cr 2000)</Text>
          <Text style={[styles.summaryVal, { fontWeight: '900', color: '#ea580c', fontSize: 15 }]}>{money(totals.netPayable)}</Text>
        </View>
      </View>

      <DatePickerModal
        visible={datePickerOpen}
        value={billDate}
        onChange={(d) => { setBillDate(d); setDatePickerOpen(false); }}
        onClose={() => setDatePickerOpen(false)}
        colors={['#ea580c', '#f97316']}
      />
    </SheetModal>
  );
}

const styles = StyleSheet.create({
  listItemSelected: {
    borderColor: '#ea580c',
    backgroundColor: '#fff7ed',
  },
  fieldGroup: { marginBottom: 10 },
  fieldLabel: { fontSize: 11.5, fontWeight: '800', color: '#334155', marginBottom: 4 },
  miniLabel: { fontSize: 10.5, fontWeight: '700', color: '#64748b', marginBottom: 3 },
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
  inputSm: {
    backgroundColor: '#ffffff',
    borderWidth: 1,
    borderColor: '#cbd5e1',
    borderRadius: 8,
    paddingHorizontal: 9,
    paddingVertical: 7,
    fontSize: 12.5,
    fontWeight: '600',
    color: '#0f172a',
  },
  sectionHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginTop: 4,
    marginBottom: 8,
  },
  sectionTitle: { fontSize: 12.5, fontWeight: '900', color: '#0f172a' },
  addLineBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: '#fff7ed',
    borderWidth: 1,
    borderColor: '#fed7aa',
    borderRadius: 8,
    paddingHorizontal: 10,
    paddingVertical: 5,
  },
  addLineText: { fontSize: 11.5, fontWeight: '800', color: '#ea580c' },
  lineCard: {
    backgroundColor: '#f8fafc',
    borderWidth: 1,
    borderColor: '#e2e8f0',
    borderRadius: 12,
    padding: 10,
    marginBottom: 10,
  },
  lineBadge: { fontSize: 11, fontWeight: '900', color: '#475569', textTransform: 'uppercase' },
  lineTotalText: { fontSize: 12.5, fontWeight: '900', color: '#ea580c' },
  tdsBox: {
    backgroundColor: '#f8fafc',
    borderWidth: 1,
    borderColor: '#e2e8f0',
    borderRadius: 10,
    padding: 10,
    marginBottom: 10,
  },
  checkbox: {
    width: 18,
    height: 18,
    borderRadius: 5,
    borderWidth: 1.5,
    borderColor: '#94a3b8',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#fff',
  },
  checkboxActive: { borderColor: '#ea580c', backgroundColor: '#ea580c' },
  tdsLabel: { fontSize: 11.5, fontWeight: '800', color: '#334155', flex: 1 },
  tdsChip: {
    flex: 1,
    paddingVertical: 7,
    paddingHorizontal: 8,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: '#cbd5e1',
    backgroundColor: '#fff',
    alignItems: 'center',
  },
  tdsChipActive: { borderColor: '#ea580c', backgroundColor: '#fff7ed' },
  tdsChipText: { fontSize: 11, fontWeight: '700', color: '#475569' },
  tdsChipTextActive: { color: '#c2410c', fontWeight: '900' },
  summaryBox: {
    backgroundColor: '#fff7ed',
    borderWidth: 1,
    borderColor: '#fed7aa',
    borderRadius: 12,
    padding: 12,
    gap: 4,
    marginBottom: 6,
  },
  summaryRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  summaryKey: { fontSize: 12, fontWeight: '700', color: '#7c2d12' },
  summaryVal: { fontSize: 12.5, fontWeight: '800', color: '#0f172a' },
});

export default { Row, Detail, PurchaseBillCreateModal };
