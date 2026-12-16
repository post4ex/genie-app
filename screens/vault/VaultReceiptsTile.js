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
      key={`rcpt-${item.id || item.doc_no || item.transaction_no}`}
      title={item.doc_no || item.transaction_no || `Receipt #${item.id}`}
      subtitle={[
        `${item.client_name || item.CLIENT || item.client_code || 'Client'} · ${formatDate(item.transaction_date || item.doc_date || item.date)}`,
        [mode, ref ? `Ref: ${ref}` : ''].filter(Boolean).join(' · ') || item.narration || '',
      ].filter(Boolean)}
      status={isVoid ? 'pending' : 'active'}
      trailing={(
        <View style={vaultSharedStyles.trailingRight}>
          <Text style={[vaultSharedStyles.amountText, isVoid ? { textDecorationLine: 'line-through', color: '#94a3b8' } : { color: '#16a34a' }]}>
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

export function Detail({ item, onRefresh, apiCall, role = 'MANAGER', onNewReceipt }) {
  const [acting, setActing] = useState(false);
  const amount = Number(item.amount || item.total_amount || 0);
  const isVoid = docStatus(item) === 'VOID';
  const meta = item.metadata || {};
  const mode = String(item.payment_mode || meta.payment_mode || 'BANK').toUpperCase();
  const invoiceDocNo = item.invoice_doc_no || meta.invoice_doc_no || '';
  const rLevel = ROLE_LEVELS[String(role || '').toUpperCase()] || 0;
  const canVoid = rLevel >= ROLE_LEVELS.ACCOUNTANT && !isVoid;
  const canCreate = rLevel >= ROLE_LEVELS.ACCOUNTANT;
  const docNo = item.doc_no || item.transaction_no || item.id;

  const handleVoidReceipt = async () => {
    if (!docNo) return;
    Alert.alert(
      'Void Receipt',
      `Void receipt ${docNo}? This reverses the client clearance and bank posting.`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Confirm Void',
          style: 'destructive',
          onPress: async () => {
            setActing(true);
            try {
              const reason = 'Customer payment reversal / cheque bounce';
              try {
                await apiCall(`/api/accounting/receipts/${encodeURIComponent(docNo)}/void`, 'POST', { reason, narration: reason });
              } catch {
                await apiCall(`/api/ledger/transactions/${encodeURIComponent(docNo)}/void?reason=${encodeURIComponent(reason)}`, 'POST', {});
              }
              Alert.alert('Voided', 'Receipt successfully voided.');
              if (onRefresh) onRefresh();
            } catch (err) {
              Alert.alert('Error', err?.message || 'Failed to void receipt');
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
        Customer Receipt (Money In) · Branch {item.branch || 'MAIN'}
      </Text>

      <View style={vaultSharedStyles.metricGrid}>
        <View style={[vaultSharedStyles.metric, { backgroundColor: '#f0fdf4' }]}>
          <GradientText colors={['#16a34a', '#22c55e']} style={vaultSharedStyles.metricValue}>
            {money(amount)}
          </GradientText>
          <Text style={vaultSharedStyles.metricLabel}>Amount Received</Text>
        </View>
        <View style={[vaultSharedStyles.metric, { backgroundColor: '#eef2ff' }]}>
          <GradientText colors={['#4f46e5', '#6366f1']} style={vaultSharedStyles.metricValue}>
            {formatDate(item.transaction_date || item.doc_date || item.date)}
          </GradientText>
          <Text style={vaultSharedStyles.metricLabel}>Receipt Date</Text>
        </View>
      </View>

      <View style={vaultSharedStyles.pairCard}>
        <View style={vaultSharedStyles.detailPair}>
          <Text style={vaultSharedStyles.detailKey}>Party / Customer</Text>
          <Text style={vaultSharedStyles.detailValue}>{item.client_name || item.CLIENT || item.client_code || '—'}</Text>
        </View>
        <View style={vaultSharedStyles.detailPair}>
          <Text style={vaultSharedStyles.detailKey}>Customer GL Control</Text>
          <Text style={vaultSharedStyles.detailValue}>#1010 Trade Debtors</Text>
        </View>
        <View style={vaultSharedStyles.detailPair}>
          <Text style={vaultSharedStyles.detailKey}>Payment Mode</Text>
          <Text style={vaultSharedStyles.detailValue}>{MODE_LABELS[mode] || mode}</Text>
        </View>
        <View style={vaultSharedStyles.detailPair}>
          <Text style={vaultSharedStyles.detailKey}>Deposit Account</Text>
          <Text style={vaultSharedStyles.detailValue}>{item.account_name || meta.bank_account_code || item.bank_account_code || 'Bank Account'}</Text>
        </View>
        <View style={vaultSharedStyles.detailPair}>
          <Text style={vaultSharedStyles.detailKey}>Reference / UTR</Text>
          <Text style={vaultSharedStyles.detailValue}>{item.reference || item.utr || item.ref_no || '—'}</Text>
        </View>
        {invoiceDocNo ? (
          <View style={vaultSharedStyles.detailPair}>
            <Text style={vaultSharedStyles.detailKey}>Allocated Invoice</Text>
            <Text style={vaultSharedStyles.detailValue}>{invoiceDocNo}</Text>
          </View>
        ) : null}
        <View style={vaultSharedStyles.detailPair}>
          <Text style={vaultSharedStyles.detailKey}>Narration</Text>
          <Text style={vaultSharedStyles.detailValue}>{item.narration || 'Payment received'}</Text>
        </View>
        <View style={vaultSharedStyles.detailPair}>
          <Text style={vaultSharedStyles.detailKey}>Voucher Status</Text>
          <Text style={[vaultSharedStyles.detailValue, { color: isVoid ? '#b91c1c' : '#15803d' }]}>{docStatus(item)}</Text>
        </View>
      </View>

      <DocEntries docNo={docNo} apiCall={apiCall} />

      <TallyPrintBar
        title={`Receipt - ${docNo}`}
        fileName={`${docNo || 'receipt'}.pdf`}
        buildHtml={() => buildVoucherHtmlWithFetch(apiCall, docNo, {
          voucherType: 'RECEIPT VOUCHER',
          partyLabel: 'Received From (Customer)',
          partyName: item.client_name || item.CLIENT || item.client_code || '—',
          partyCode: item.client_code || '',
          referenceLabel: 'Ref / UTR',
          referenceValue: item.reference || item.utr || item.ref_no || '—',
          date: item.transaction_date || item.doc_date || item.date,
          amount,
          narration: item.narration || 'Payment received',
        })}
      />

      {canCreate && onNewReceipt ? (
        <Button
          variant="secondary"
          size="sm"
          icon="plus"
          label="Record Receipt"
          onPress={() => onNewReceipt(item.client_code || '')}
          style={{ marginTop: 12 }}
        />
      ) : null}

      {canVoid && (
        <TouchableOpacity
          style={[vaultSharedStyles.actionBtn, { backgroundColor: '#dc2626' }]}
          onPress={handleVoidReceipt}
          disabled={acting}
        >
          {acting ? (
            <ActivityIndicator size="small" color="#fff" />
          ) : (
            <Text style={vaultSharedStyles.actionBtnText}>Void Receipt Entry</Text>
          )}
        </TouchableOpacity>
      )}
    </View>
  );
}

export function ReceiptCreateModal({
  visible = false,
  onClose,
  apiCall,
  onCreated,
  customers = [],
  bankAccounts = [],
  invoices = [],
  activeBranch = 'MAIN',
  prefillClient = '',
}) {
  const todayIso = useMemo(() => new Date().toISOString().slice(0, 10), []);
  const [clientCode, setClientCode] = useState('');
  const [paymentMode, setPaymentMode] = useState('BANK');
  const [bankAccountCode, setBankAccountCode] = useState('');
  const [receiptDate, setReceiptDate] = useState(todayIso);
  const [amount, setAmount] = useState('');
  const [refNo, setRefNo] = useState('');
  const [invoiceDocNo, setInvoiceDocNo] = useState('');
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
    setClientCode(prefillClient ? String(prefillClient).trim() : '');
    setPaymentMode('BANK');
    setReceiptDate(new Date().toISOString().slice(0, 10));
    setAmount('');
    setRefNo('');
    setInvoiceDocNo('');
    setNarration('');
  }, [visible, prefillClient]);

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

  const clientOptions = useMemo(() => {
    const seen = new Set();
    const out = [];
    (customers || []).forEach((c) => {
      const code = String(c.CODE || c.code || c.client_code || '').trim();
      if (!code || seen.has(code.toUpperCase())) return;
      seen.add(code.toUpperCase());
      const name = String(c.NAME || c.name || code).trim();
      out.push({
        value: code,
        label: name && name !== code ? `${name} (${code})` : code,
        customer: c,
      });
    });
    return out;
  }, [customers]);

  const selectedClient = useMemo(() => (
    clientOptions.find((o) => String(o.value).toUpperCase() === String(clientCode).toUpperCase())?.customer || null
  ), [clientOptions, clientCode]);

  const openInvoiceOptions = useMemo(() => {
    if (!clientCode) return [];
    const upper = String(clientCode).trim().toUpperCase();
    return (invoices || [])
      .filter((inv) => {
        const st = String(inv.status || '').toUpperCase();
        const cCode = String(inv.client_code || inv.CLIENT || inv.metadata?.client_code || '').trim().toUpperCase();
        return st !== 'VOID' && cCode === upper;
      })
      .map((inv) => {
        const doc = String(inv.doc_no || inv.transaction_no || '').trim();
        const amt = Number(inv.amount || inv.total_amount || 0);
        return { value: doc, label: `${doc} · ${money(amt)}`, amount: amt };
      })
      .filter((o) => o.value);
  }, [invoices, clientCode]);

  const handleSelectClient = (code) => {
    setClientCode(code);
    setInvoiceDocNo('');
    const found = clientOptions.find((o) => String(o.value).toUpperCase() === String(code).toUpperCase())?.customer;
    if (!narration.trim() && found) {
      setNarration(`Payment received from ${found.NAME || found.name || code} via ${paymentMode}`);
    }
  };

  const handleSelectInvoice = (doc) => {
    setInvoiceDocNo(doc);
    const inv = openInvoiceOptions.find((o) => o.value === doc);
    if (inv && (!amount || Number(amount) <= 0)) {
      setAmount(String(inv.amount));
    }
  };

  const selectedAccountLabel = useMemo(() => (
    accountList.find((a) => a.value === bankAccountCode)?.label || bankAccountCode || 'Bank / Cash'
  ), [accountList, bankAccountCode]);

  const handleSubmit = async () => {
    if (!clientCode) {
      Alert.alert('Validation', 'Please select a Customer / B2B Client.');
      return;
    }
    const amt = Number(amount || 0);
    if (!(amt > 0)) {
      Alert.alert('Validation', 'Settlement Amount must be greater than 0.');
      return;
    }
    setSaving(true);
    try {
      const res = await apiCall('/api/accounting/receipts', 'POST', {
        client_code: clientCode,
        amount: Number(amt.toFixed(2)),
        payment_mode: paymentMode,
        bank_account_code: bankAccountCode || undefined,
        receipt_date: receiptDate || todayIso,
        branch_code: activeBranch || 'MAIN',
        ref_no: refNo.trim() || undefined,
        narration: narration.trim() || undefined,
        invoice_doc_no: invoiceDocNo || undefined,
      });
      Alert.alert('Recorded', `Receipt ${res?.doc_no || ''} posted successfully.`);
      if (onCreated) onCreated(res);
      if (onClose) onClose();
    } catch (err) {
      Alert.alert('Error', err?.message || 'Failed to record receipt');
    } finally {
      setSaving(false);
    }
  };

  if (!visible) return null;

  return (
    <SheetModal
      visible={visible}
      onClose={onClose}
      title="Record Receipt"
      subtitle={`Branch: ${activeBranch || 'MAIN'} · Inward Collection`}
      icon="cash-multiple"
      colors={['#059669', '#10b981']}
      footer={(
        <>
          <Button variant="secondary" label="Cancel" onPress={onClose} style={{ flex: 1 }} />
          <Button
            variant="primary"
            icon="check"
            label={saving ? 'Posting…' : 'Post Receipt'}
            disabled={saving}
            onPress={handleSubmit}
            style={{ flex: 1.4 }}
          />
        </>
      )}
    >
      <View style={styles.fieldGroup}>
        <Text style={styles.fieldLabel}>Customer / B2B Client *</Text>
        <Dropdown
          value={clientCode}
          options={clientOptions}
          onChange={handleSelectClient}
          placeholder="Select Customer…"
          searchable
          searchPlaceholder="Search customer name or code…"
        />
        {selectedClient ? (
          <Text style={styles.hintBanner}>
            {selectedClient.GSTIN ? `GSTIN: ${selectedClient.GSTIN}` : 'Unregistered'}
            {selectedClient.city ? ` · ${selectedClient.city}` : ''}
            {' · GL #1010 Trade Debtors'}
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
        <Text style={styles.fieldLabel}>Deposit Account *</Text>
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
          <Text style={styles.fieldLabel}>Receipt Date *</Text>
          <TouchableOpacity
            style={[styles.input, { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }]}
            onPress={() => setDatePickerOpen(true)}
            activeOpacity={0.75}
          >
            <Text style={{ fontSize: 13, fontWeight: '700', color: '#0f172a' }}>{receiptDate}</Text>
            <Icon name="calendar" size={14} color="#059669" />
          </TouchableOpacity>
        </View>
      </View>

      <View style={styles.fieldGroup}>
        <Text style={styles.fieldLabel}>Transaction Ref / UTR / Cheque #</Text>
        <TextInput
          value={refNo}
          onChangeText={setRefNo}
          placeholder="Optional UTR, NEFT or cheque ref"
          placeholderTextColor="#94a3b8"
          style={styles.input}
        />
      </View>

      {openInvoiceOptions.length > 0 ? (
        <View style={styles.fieldGroup}>
          <Text style={styles.fieldLabel}>Allocate to Sales Invoice (Optional)</Text>
          <Dropdown
            value={invoiceDocNo}
            options={[{ value: '', label: 'On-Account (No specific invoice)' }, ...openInvoiceOptions]}
            onChange={handleSelectInvoice}
          />
        </View>
      ) : null}

      <View style={styles.fieldGroup}>
        <Text style={styles.fieldLabel}>Narration / Memo</Text>
        <TextInput
          value={narration}
          onChangeText={setNarration}
          placeholder="Payment received…"
          placeholderTextColor="#94a3b8"
          style={styles.input}
        />
      </View>

      <View style={styles.previewBox}>
        <Text style={styles.previewTitle}>Double-Entry Preview</Text>
        <View style={styles.previewRow}>
          <Text style={styles.previewDr}>Dr {selectedAccountLabel}</Text>
          <Text style={styles.previewVal}>{money(Number(amount || 0))}</Text>
        </View>
        <View style={styles.previewRow}>
          <Text style={styles.previewCr}>Cr #1010 {selectedClient?.NAME || selectedClient?.name || clientCode || 'Customer'}</Text>
          <Text style={styles.previewVal}>{money(Number(amount || 0))}</Text>
        </View>
      </View>

      <DatePickerModal
        visible={datePickerOpen}
        value={receiptDate}
        onChange={(d) => { setReceiptDate(d); setDatePickerOpen(false); }}
        onClose={() => setDatePickerOpen(false)}
        colors={['#059669', '#10b981']}
      />
    </SheetModal>
  );
}

const styles = StyleSheet.create({
  listItemSelected: {
    borderColor: '#16a34a',
    backgroundColor: '#f0fdf4',
  },
  fieldGroup: { marginBottom: 10 },
  fieldLabel: { fontSize: 11.5, fontWeight: '800', color: '#334155', marginBottom: 4 },
  hintBanner: { fontSize: 11, color: '#047857', fontWeight: '700', marginTop: 4 },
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
  modeChipActive: { borderColor: '#059669', backgroundColor: '#ecfdf5' },
  modeChipText: { fontSize: 11.5, fontWeight: '700', color: '#475569' },
  modeChipTextActive: { color: '#047857', fontWeight: '900' },
  previewBox: {
    backgroundColor: '#f0fdf4',
    borderWidth: 1,
    borderColor: '#bbf7d0',
    borderRadius: 12,
    padding: 10,
    gap: 4,
    marginBottom: 6,
  },
  previewTitle: { fontSize: 10.5, fontWeight: '900', color: '#166534', textTransform: 'uppercase' },
  previewRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  previewDr: { fontSize: 11.5, fontWeight: '800', color: '#15803d', flex: 1, paddingRight: 8 },
  previewCr: { fontSize: 11.5, fontWeight: '800', color: '#0369a1', flex: 1, paddingRight: 8 },
  previewVal: { fontSize: 12, fontWeight: '900', color: '#0f172a' },
});

export default { Row, Detail, ReceiptCreateModal };
