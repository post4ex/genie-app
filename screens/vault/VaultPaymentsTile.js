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
import { DocEntries, DocStatusBadge, docStatus } from './VaultLedgerTiles';

const PAYMENT_MODES = [
  { id: 'BANK', label: 'Bank' },
  { id: 'UPI', label: 'UPI' },
  { id: 'CASH', label: 'Cash' },
  { id: 'CHEQUE', label: 'Cheque' },
  { id: 'CARD', label: 'Card' },
];

const MODE_LABELS = {
  BANK: 'Bank Transfer (NEFT / RTGS / IMPS)',
  UPI: 'UPI / QR Code',
  CASH: 'Petty Cash / Cash Desk',
  CHEQUE: 'Cheque / DD',
  CARD: 'Debit / Credit Card',
};

const FALLBACK_ACCOUNTS = [
  { bank_code: 'PUNB0410', bank_name: 'Punjab National Bank (PUNB0410)', account_type: 'CURRENT', is_bank: true },
  { bank_code: 'UTGB8849', bank_name: 'Uttarakhand Gramin Bank (UTGB8849)', account_type: 'CURRENT', is_bank: true },
  { bank_code: '3003', bank_name: 'Cash In Hand (#3003)', account_type: 'CASH', is_cash: true },
  { bank_code: '3002', bank_name: 'Petty Cash (#3002)', account_type: 'PETTY_CASH', is_cash: true },
];

export function Row({ item, isSelected, onSelect }) {
  const amount = Number(item.amount || item.total_amount || 0);
  const isVoid = docStatus(item) === 'VOID';
  const meta = item.metadata || {};
  const mode = String(item.payment_mode || meta.payment_mode || 'BANK').toUpperCase();
  const ref = item.reference || item.utr || item.ref_no || '';

  return (
    <ListItem
      key={`pay-${item.id || item.doc_no || item.transaction_no}`}
      title={item.doc_no || item.transaction_no || `Payment #${item.id}`}
      subtitle={[
        `${item.vendor_name || item.carrier_name || item.name || 'Vendor'} · ${formatDate(item.transaction_date || item.doc_date || item.date)}`,
        [mode, ref ? `Ref: ${ref}` : ''].filter(Boolean).join(' · ') || item.narration || '',
      ].filter(Boolean)}
      status={isVoid ? 'pending' : 'active'}
      trailing={(
        <View style={vaultSharedStyles.trailingRight}>
          <Text style={[vaultSharedStyles.amountText, isVoid ? { textDecorationLine: 'line-through', color: '#94a3b8' } : { color: '#d97706' }]}>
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

export function Detail({ item, onRefresh, apiCall, role = 'MANAGER', onNewPayment }) {
  const [acting, setActing] = useState(false);
  const amount = Number(item.amount || item.total_amount || 0);
  const isVoid = docStatus(item) === 'VOID';
  const meta = item.metadata || {};
  const mode = String(item.payment_mode || meta.payment_mode || 'BANK').toUpperCase();
  const billDocNo = item.bill_doc_no || meta.bill_doc_no || '';
  const rLevel = ROLE_LEVELS[String(role || '').toUpperCase()] || 0;
  const canVoid = rLevel >= ROLE_LEVELS.ACCOUNTANT && !isVoid;
  const canCreate = rLevel >= ROLE_LEVELS.ACCOUNTANT;
  const docNo = item.doc_no || item.transaction_no || item.id;

  const handleVoidPayment = async () => {
    if (!docNo) return;
    Alert.alert(
      'Void Vendor Payment',
      `Void payment ${docNo}? This restores the vendor payable balance.`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Confirm Void',
          style: 'destructive',
          onPress: async () => {
            setActing(true);
            try {
              const reason = 'Vendor payment cancellation / wrong UTR';
              try {
                await apiCall(`/api/accounting/vendor-payments/${encodeURIComponent(docNo)}/void`, 'POST', { reason, narration: reason });
              } catch {
                await apiCall(`/api/ledger/transactions/${encodeURIComponent(docNo)}/void?reason=${encodeURIComponent(reason)}`, 'POST', {});
              }
              Alert.alert('Voided', 'Payment successfully voided.');
              if (onRefresh) onRefresh();
            } catch (err) {
              Alert.alert('Error', err?.message || 'Failed to void payment');
            } finally {
              setActing(false);
            }
          },
        },
      ]
    );
  };

  return (
    <View style={vaultSharedStyles.detailBody}>
      <Text style={vaultSharedStyles.detailHeading}>{docNo}</Text>
      <Text style={vaultSharedStyles.detailDescription}>
        Vendor Disbursement (Money Out) · Branch {item.branch || 'MAIN'}
      </Text>

      <View style={vaultSharedStyles.metricGrid}>
        <View style={[vaultSharedStyles.metric, { backgroundColor: '#fffbeb' }]}>
          <GradientText colors={['#f59e0b', '#d97706']} style={vaultSharedStyles.metricValue}>
            {money(amount)}
          </GradientText>
          <Text style={vaultSharedStyles.metricLabel}>Disbursed Amount</Text>
        </View>
        <View style={[vaultSharedStyles.metric, { backgroundColor: '#eff6ff' }]}>
          <GradientText colors={['#2563eb', '#3b82f6']} style={vaultSharedStyles.metricValue}>
            {formatDate(item.transaction_date || item.doc_date || item.date)}
          </GradientText>
          <Text style={vaultSharedStyles.metricLabel}>Payout Date</Text>
        </View>
      </View>

      <View style={vaultSharedStyles.pairCard}>
        <View style={vaultSharedStyles.detailPair}>
          <Text style={vaultSharedStyles.detailKey}>Paid To (Carrier / Vendor)</Text>
          <Text style={vaultSharedStyles.detailValue}>{item.vendor_name || item.carrier_name || item.name || '—'}</Text>
        </View>
        <View style={vaultSharedStyles.detailPair}>
          <Text style={vaultSharedStyles.detailKey}>Vendor GL Control</Text>
          <Text style={vaultSharedStyles.detailValue}>#2000 Accounts Payable</Text>
        </View>
        <View style={vaultSharedStyles.detailPair}>
          <Text style={vaultSharedStyles.detailKey}>Payment Mode</Text>
          <Text style={vaultSharedStyles.detailValue}>{MODE_LABELS[mode] || mode}</Text>
        </View>
        <View style={vaultSharedStyles.detailPair}>
          <Text style={vaultSharedStyles.detailKey}>Disbursing Account</Text>
          <Text style={vaultSharedStyles.detailValue}>{item.account_name || meta.bank_account_code || item.bank_account_code || 'Bank Account'}</Text>
        </View>
        <View style={vaultSharedStyles.detailPair}>
          <Text style={vaultSharedStyles.detailKey}>Bank UTR / Reference</Text>
          <Text style={vaultSharedStyles.detailValue}>{item.reference || item.utr || item.ref_no || '—'}</Text>
        </View>
        {billDocNo ? (
          <View style={vaultSharedStyles.detailPair}>
            <Text style={vaultSharedStyles.detailKey}>Allocated Vendor Bill</Text>
            <Text style={vaultSharedStyles.detailValue}>{billDocNo}</Text>
          </View>
        ) : null}
        <View style={vaultSharedStyles.detailPair}>
          <Text style={vaultSharedStyles.detailKey}>Narration</Text>
          <Text style={vaultSharedStyles.detailValue}>{item.narration || 'Vendor line-haul payout'}</Text>
        </View>
        <View style={vaultSharedStyles.detailPair}>
          <Text style={vaultSharedStyles.detailKey}>Voucher Status</Text>
          <Text style={[vaultSharedStyles.detailValue, { color: isVoid ? '#b91c1c' : '#15803d' }]}>{docStatus(item)}</Text>
        </View>
      </View>

      <DocEntries docNo={docNo} apiCall={apiCall} />

      <TallyPrintBar
        title={`Payment - ${docNo}`}
        fileName={`${docNo || 'payment'}.pdf`}
        buildHtml={() => buildVoucherHtmlWithFetch(apiCall, docNo, {
          voucherType: 'PAYMENT VOUCHER',
          partyLabel: 'Paid To (Carrier / Vendor)',
          partyName: item.vendor_name || item.carrier_name || item.name || '—',
          partyCode: item.vendor_code || '',
          referenceLabel: 'UTR / Ref',
          referenceValue: item.reference || item.utr || item.ref_no || '—',
          date: item.transaction_date || item.doc_date || item.date,
          amount,
          narration: item.narration || 'Vendor line-haul payout',
        })}
      />

      {canCreate && onNewPayment ? (
        <Button
          variant="secondary"
          size="sm"
          icon="plus"
          label="Record Payment"
          onPress={() => onNewPayment(item.vendor_code || '')}
          style={{ marginTop: 12 }}
        />
      ) : null}

      {canVoid && (
        <TouchableOpacity
          style={[vaultSharedStyles.actionBtn, { backgroundColor: '#dc2626' }]}
          onPress={handleVoidPayment}
          disabled={acting}
        >
          {acting ? (
            <ActivityIndicator size="small" color="#fff" />
          ) : (
            <Text style={vaultSharedStyles.actionBtnText}>Void Vendor Payment Entry</Text>
          )}
        </TouchableOpacity>
      )}
    </View>
  );
}

export function PaymentCreateModal({
  visible = false,
  onClose,
  apiCall,
  onCreated,
  vendors = [],
  bankAccounts = [],
  bills = [],
  activeBranch = 'MAIN',
  prefillSupplier = '',
}) {
  const todayIso = useMemo(() => new Date().toISOString().slice(0, 10), []);
  const [supplierCode, setSupplierCode] = useState('');
  const [paymentMode, setPaymentMode] = useState('BANK');
  const [bankAccountCode, setBankAccountCode] = useState('');
  const [paymentDate, setPaymentDate] = useState(todayIso);
  const [amount, setAmount] = useState('');
  const [refNo, setRefNo] = useState('');
  const [billDocNo, setBillDocNo] = useState('');
  const [narration, setNarration] = useState('');
  const [datePickerOpen, setDatePickerOpen] = useState(false);
  const [saving, setSaving] = useState(false);

  const accountList = useMemo(() => {
    const raw = (bankAccounts && bankAccounts.length > 0) ? bankAccounts : FALLBACK_ACCOUNTS;
    const isCashMode = paymentMode === 'CASH';
    const mapped = raw.map((a) => {
      const code = String(a.bank_code || a.account_code || a.code || a.id || '').trim();
      const name = String(a.bank_name || a.account_name || a.name || code).trim();
      const t = String(a.account_type || '').toUpperCase();
      const isCash = a.is_cash || t.includes('CASH') || code === '3002' || code === '3003';
      return {
        value: code,
        label: `${name}${code && !name.includes(code) ? ` (${code})` : ''}`,
        isCash,
        isPrimary: !!a.is_primary,
      };
    }).filter((a) => a.value);
    return mapped.sort((a, b) => (isCashMode ? (b.isCash ? 1 : 0) - (a.isCash ? 1 : 0) : (a.isCash ? 1 : 0) - (b.isCash ? 1 : 0)));
  }, [bankAccounts, paymentMode]);

  useEffect(() => {
    if (!visible) return;
    setSupplierCode(prefillSupplier ? String(prefillSupplier).trim() : '');
    setPaymentMode('BANK');
    setPaymentDate(new Date().toISOString().slice(0, 10));
    setAmount('');
    setRefNo('');
    setBillDocNo('');
    setNarration('');
  }, [visible, prefillSupplier]);

  useEffect(() => {
    if (!visible || accountList.length === 0) return;
    if (paymentMode === 'CASH') {
      const cashAcc = accountList.find((a) => a.value === '3003') || accountList.find((a) => a.isCash) || accountList[0];
      setBankAccountCode(cashAcc?.value || '3003');
    } else {
      const primBank = accountList.find((a) => !a.isCash && a.isPrimary) || accountList.find((a) => !a.isCash) || accountList[0];
      setBankAccountCode(primBank?.value || '');
    }
  }, [visible, paymentMode, accountList]);

  const vendorOptions = useMemo(() => {
    const seen = new Set();
    const out = [];
    (vendors || []).forEach((v) => {
      const code = String(v.code || v.vendor_code || v.id || '').trim();
      if (!code || seen.has(code.toUpperCase())) return;
      seen.add(code.toUpperCase());
      const name = String(v.name || v.COMPANY_NAME || code).trim();
      out.push({
        value: code,
        label: name && name !== code ? `${name} (${code})` : code,
        vendor: v,
      });
    });
    return out;
  }, [vendors]);

  const selectedVendor = useMemo(() => (
    vendorOptions.find((o) => String(o.value).toUpperCase() === String(supplierCode).toUpperCase())?.vendor || null
  ), [vendorOptions, supplierCode]);

  const openBillOptions = useMemo(() => {
    if (!supplierCode) return [];
    const upper = String(supplierCode).trim().toUpperCase();
    return (bills || [])
      .filter((b) => {
        const st = String(b.status || '').toUpperCase();
        const sCode = String(b.vendor_code || b.supplier_code || b.metadata?.supplier_code || '').trim().toUpperCase();
        return st !== 'VOID' && sCode === upper;
      })
      .map((b) => {
        const doc = String(b.doc_no || b.transaction_no || '').trim();
        const amt = Number(b.amount || b.total_amount || 0);
        return { value: doc, label: `${doc} · ${money(amt)}`, amount: amt };
      })
      .filter((o) => o.value);
  }, [bills, supplierCode]);

  const handleSelectVendor = (code) => {
    setSupplierCode(code);
    setBillDocNo('');
    const found = vendorOptions.find((o) => String(o.value).toUpperCase() === String(code).toUpperCase())?.vendor;
    if (!narration.trim() && found) {
      setNarration(`Payment to ${found.name || code} via ${paymentMode}`);
    }
  };

  const handleSelectBill = (doc) => {
    setBillDocNo(doc);
    const b = openBillOptions.find((o) => o.value === doc);
    if (b && (!amount || Number(amount) <= 0)) {
      setAmount(String(b.amount));
    }
  };

  const selectedAccountLabel = useMemo(() => (
    accountList.find((a) => a.value === bankAccountCode)?.label || bankAccountCode || 'Bank / Cash'
  ), [accountList, bankAccountCode]);

  const handleSubmit = async () => {
    if (!supplierCode) {
      Alert.alert('Validation', 'Please select a Carrier / Vendor.');
      return;
    }
    const amt = Number(amount || 0);
    if (!(amt > 0)) {
      Alert.alert('Validation', 'Disbursement Amount must be greater than 0.');
      return;
    }
    setSaving(true);
    try {
      const res = await apiCall('/api/accounting/vendor-payments', 'POST', {
        supplier_code: supplierCode,
        supplier_type: 'CARRIER',
        amount: Number(amt.toFixed(2)),
        payment_mode: paymentMode,
        bank_account_code: bankAccountCode || undefined,
        payment_date: paymentDate || todayIso,
        branch_code: activeBranch || 'MAIN',
        ref_no: refNo.trim() || undefined,
        narration: narration.trim() || undefined,
        bill_doc_no: billDocNo || undefined,
      });
      Alert.alert('Recorded', `Payment ${res?.doc_no || ''} disbursed successfully.`);
      if (onCreated) onCreated(res);
      if (onClose) onClose();
    } catch (err) {
      Alert.alert('Error', err?.message || 'Failed to record payment');
    } finally {
      setSaving(false);
    }
  };

  if (!visible) return null;

  return (
    <SheetModal
      visible={visible}
      onClose={onClose}
      title="Record Vendor Payment"
      subtitle={`Branch: ${activeBranch || 'MAIN'} · Outward Disbursement`}
      icon="receipt"
      colors={['#d97706', '#f59e0b']}
      footer={(
        <>
          <Button variant="secondary" label="Cancel" onPress={onClose} style={{ flex: 1 }} />
          <Button
            variant="primary"
            icon="check"
            label={saving ? 'Posting…' : 'Post Payment'}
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
          options={vendorOptions}
          onChange={handleSelectVendor}
          placeholder="Select Carrier / Supplier…"
          searchable
          searchPlaceholder="Search carrier name or code…"
        />
        {selectedVendor ? (
          <Text style={styles.hintBanner}>
            {selectedVendor.gstin ? `GSTIN: ${selectedVendor.gstin}` : 'Unregistered'}
            {selectedVendor.state ? ` · ${selectedVendor.state}` : ''}
            {' · GL #2000 Accounts Payable'}
          </Text>
        ) : null}
      </View>

      <View style={styles.fieldGroup}>
        <Text style={styles.fieldLabel}>Payment Mode *</Text>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
          {PAYMENT_MODES.map((m) => {
            const active = paymentMode === m.id;
            return (
              <TouchableOpacity
                key={m.id}
                style={[styles.modeChip, active && styles.modeChipActive]}
                onPress={() => setPaymentMode(m.id)}
              >
                <Text style={[styles.modeChipText, active && styles.modeChipTextActive]}>{m.label}</Text>
              </TouchableOpacity>
            );
          })}
        </View>
      </View>

      <View style={styles.fieldGroup}>
        <Text style={styles.fieldLabel}>Disbursing Account *</Text>
        <Dropdown
          value={bankAccountCode}
          options={accountList}
          onChange={setBankAccountCode}
          placeholder="Select Bank / Cash Account…"
        />
      </View>

      <View style={{ flexDirection: 'row', gap: 10 }}>
        <View style={[styles.fieldGroup, { flex: 1 }]}>
          <Text style={styles.fieldLabel}>Amount (₹) *</Text>
          <TextInput
            value={amount}
            onChangeText={setAmount}
            keyboardType="decimal-pad"
            placeholder="0.00"
            placeholderTextColor="#94a3b8"
            style={styles.input}
          />
        </View>
        <View style={[styles.fieldGroup, { flex: 1 }]}>
          <Text style={styles.fieldLabel}>Payment Date *</Text>
          <TouchableOpacity
            style={[styles.input, { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }]}
            onPress={() => setDatePickerOpen(true)}
            activeOpacity={0.75}
          >
            <Text style={{ fontSize: 13, fontWeight: '700', color: '#0f172a' }}>{paymentDate}</Text>
            <Icon name="calendar" size={14} color="#d97706" />
          </TouchableOpacity>
        </View>
      </View>

      <View style={styles.fieldGroup}>
        <Text style={styles.fieldLabel}>Bank UTR / Ref / Cheque #</Text>
        <TextInput
          value={refNo}
          onChangeText={setRefNo}
          placeholder="Optional UTR, NEFT or cheque ref"
          placeholderTextColor="#94a3b8"
          style={styles.input}
        />
      </View>

      {openBillOptions.length > 0 ? (
        <View style={styles.fieldGroup}>
          <Text style={styles.fieldLabel}>Allocate to Vendor Bill (Optional)</Text>
          <Dropdown
            value={billDocNo}
            options={[{ value: '', label: 'On-Account (No specific bill)' }, ...openBillOptions]}
            onChange={handleSelectBill}
          />
        </View>
      ) : null}

      <View style={styles.fieldGroup}>
        <Text style={styles.fieldLabel}>Narration / Memo</Text>
        <TextInput
          value={narration}
          onChangeText={setNarration}
          placeholder="Vendor line-haul payout…"
          placeholderTextColor="#94a3b8"
          style={styles.input}
        />
      </View>

      <View style={styles.previewBox}>
        <Text style={styles.previewTitle}>Double-Entry Preview</Text>
        <View style={styles.previewRow}>
          <Text style={styles.previewDr}>Dr #2000 {selectedVendor?.name || supplierCode || 'Vendor'}</Text>
          <Text style={styles.previewVal}>{money(Number(amount || 0))}</Text>
        </View>
        <View style={styles.previewRow}>
          <Text style={styles.previewCr}>Cr {selectedAccountLabel}</Text>
          <Text style={styles.previewVal}>{money(Number(amount || 0))}</Text>
        </View>
      </View>

      <DatePickerModal
        visible={datePickerOpen}
        value={paymentDate}
        onChange={(d) => { setPaymentDate(d); setDatePickerOpen(false); }}
        onClose={() => setDatePickerOpen(false)}
        colors={['#d97706', '#f59e0b']}
      />
    </SheetModal>
  );
}

const styles = StyleSheet.create({
  listItemSelected: {
    borderColor: '#f59e0b',
    backgroundColor: '#fffbeb',
  },
  fieldGroup: { marginBottom: 10 },
  fieldLabel: { fontSize: 11.5, fontWeight: '800', color: '#334155', marginBottom: 4 },
  hintBanner: { fontSize: 11, color: '#b45309', fontWeight: '700', marginTop: 4 },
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
  modeChip: {
    paddingHorizontal: 11,
    paddingVertical: 6,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: '#cbd5e1',
    backgroundColor: '#f8fafc',
  },
  modeChipActive: { borderColor: '#d97706', backgroundColor: '#fffbeb' },
  modeChipText: { fontSize: 11.5, fontWeight: '700', color: '#475569' },
  modeChipTextActive: { color: '#b45309', fontWeight: '900' },
  previewBox: {
    backgroundColor: '#fffbeb',
    borderWidth: 1,
    borderColor: '#fde68a',
    borderRadius: 12,
    padding: 10,
    gap: 4,
    marginBottom: 6,
  },
  previewTitle: { fontSize: 10.5, fontWeight: '900', color: '#92400e', textTransform: 'uppercase' },
  previewRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  previewDr: { fontSize: 11.5, fontWeight: '800', color: '#b45309', flex: 1, paddingRight: 8 },
  previewCr: { fontSize: 11.5, fontWeight: '800', color: '#0369a1', flex: 1, paddingRight: 8 },
  previewVal: { fontSize: 12, fontWeight: '900', color: '#0f172a' },
});

export default { Row, Detail, PaymentCreateModal };
