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
  const amount = Number(item.amount || item.total || item.total_amount || 0);
  const isVoid = docStatus(item) === 'VOID';

  return (
    <ListItem
      key={`inv-${item.id || item.transaction_no || item.doc_no}`}
      title={item.transaction_no || item.doc_no || `Invoice #${item.id}`}
      subtitle={[
        `${item.client_name || item.CLIENT || item.client_code || 'Client'} · ${formatDate(item.transaction_date || item.doc_date || item.date)}`,
        item.branch ? `Branch ${item.branch}` : (item.narration || ''),
      ].filter(Boolean)}
      status={isVoid ? 'pending' : 'active'}
      trailing={(
        <View style={vaultSharedStyles.trailingRight}>
          <Text style={[vaultSharedStyles.amountText, isVoid ? { textDecorationLine: 'line-through', color: '#94a3b8' } : null]}>{money(amount)}</Text>
          <DocStatusBadge item={item} />
        </View>
      )}
      onPress={onSelect}
      style={isSelected ? styles.listItemSelected : undefined}
    />
  );
}

export function Detail({ item, onRefresh, onOpenCreditNote = null, apiCall, role = 'MANAGER' }) {
  const [fullTxn, setFullTxn] = useState(null);
  const [loadingTxn, setLoadingTxn] = useState(false);
  const [acting, setActing] = useState(false);
  const [voidModalOpen, setVoidModalOpen] = useState(false);
  const [voidReason, setVoidReason] = useState('');

  const docNo = item.doc_no || item.transaction_no || item.invoice_number || item.id;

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

  const mergeClean = (a, b) => {
    const out = { ...(a || {}) };
    Object.entries(b || {}).forEach(([k, v]) => {
      if (v !== undefined && v !== null && String(v).trim() !== '') out[k] = v;
    });
    return out;
  };
  const inv = fullTxn || item;
  const meta = mergeClean(item.metadata, inv.metadata);
  const client = mergeClean(item.client, inv.client);
  const branchObj = mergeClean(item.branch_obj, typeof inv.branch === 'object' ? inv.branch : null);

  const statusUpper = String(inv.status || docStatus(item) || 'POSTED').toUpperCase();
  const isVoid = statusUpper === 'VOID' || statusUpper === 'CANCELLED';
  const isPaid = inv.cleared || inv.status === 'cleared' || inv.status === 'paid';
  const amount = Number(inv.total_amount || inv.amount || inv.total || 0);
  const clearedAmount = Number(inv.cleared_amount || item.cleared_amount || 0);
  const remaining = Math.max(0, amount - clearedAmount);

  const clientCode = client.code || meta.client_code || inv.ref_no || item.client_code || '—';
  const clientName = client.name || meta.client_name || item.client_name || clientCode;
  const clientAddress = [
    client.address || meta.client_address,
    client.city || meta.client_city,
    client.state || meta.client_state,
    client.pincode || meta.client_pincode,
  ].filter(Boolean).join(', ');
  const clientGstin = client.gstin || meta.client_gstin || item.client_gstin || 'Unregistered / No GSTIN';
  const clientMobile = client.mobile || meta.client_mobile || '';
  const clientEmail = client.email || meta.client_email || '';

  const branchCode = branchObj.code || inv.branch_code || item.branch || 'MAIN';
  const branchName = branchObj.name || item.branch_name || `Logistics Hub (${branchCode})`;
  const branchAddress = [branchObj.address, branchObj.city, branchObj.state, branchObj.pincode].filter(Boolean).join(', ');
  const branchGstin = branchObj.gstin || '';
  const branchBankName = branchObj.bank_name || '';
  const branchBankAc = branchObj.bank_account || '';
  const branchBankIfsc = branchObj.bank_ifsc || '';
  const branchUpi = branchObj.upi || '';
  const branchUpiName = branchObj.upi_name || '';

  const batchId = meta.batch_id || item.batch_id || '';
  const ordersCount = meta.orders_count || item.orders_count || 0;
  const taxable = Number(inv.taxable_amount || meta.taxable_amount || 0);
  const cgst = Number(inv.cgst || meta.cgst || 0);
  const sgst = Number(inv.sgst || meta.sgst || 0);
  const igst = Number(inv.igst || meta.igst || 0);
  const totalTax = Number(inv.total_tax || meta.total_tax || (cgst + sgst + igst));

  const entries = Array.isArray(inv.entries) ? inv.entries : [];
  const totalDebit = entries.reduce((s, e) => s + Number(e.debit || 0), 0);
  const totalCredit = entries.reduce((s, e) => s + Number(e.credit || 0), 0);

  const canManage = (ROLE_LEVELS[role] || 0) >= ROLE_LEVELS.ACCOUNTANT;

  const buildSalesInvoiceTallyHtml = () => buildTallyVoucherHtml({
    voucherType: String(docNo).toUpperCase().startsWith('BOS-') ? 'BILL OF SUPPLY' : 'TAX INVOICE',
    docNo,
    date: inv.doc_date || inv.transaction_date || inv.date,
    status: statusUpper,
    branchName,
    branchCode,
    branchGstin,
    branchAddress,
    partyLabel: 'Billed To (Client)',
    partyName: clientName,
    partyCode: clientCode,
    partyGstin: clientGstin,
    partyAddress: clientAddress,
    referenceLabel: batchId ? 'Batch ID' : 'Ref No',
    referenceValue: batchId || inv.ref_no || '—',
    amount,
    taxable: taxable || Math.max(0, amount - totalTax),
    cgst,
    sgst,
    igst,
    narration: inv.narration || 'Sales billing docket',
    entries,
  });

  const handleConfirmVoid = async () => {
    if (!voidReason.trim()) {
      Alert.alert('Reason Required', 'A void reason is strictly mandatory for the ledger audit trail.');
      return;
    }
    setActing(true);
    try {
      if (batchId) {
        await apiCall('/api/unbillInvoice', 'POST', {
          inv_number: docNo,
          invoice_id: batchId,
          branch: branchCode || '',
        });
      } else {
        await apiCall(`/api/ledger/transactions/${encodeURIComponent(docNo)}/void?reason=${encodeURIComponent(voidReason.trim())}`, 'POST', {});
      }
      setVoidModalOpen(false);
      Alert.alert('Voided', `Invoice ${docNo} has been voided and reversed in the general ledger.`);
      onRefresh?.();
    } catch (err) {
      Alert.alert('Void Failed', err.message || 'Could not void invoice.');
    } finally {
      setActing(false);
    }
  };

  const handleIssueCreditNote = async () => {
    if (!docNo) return;
    if (onOpenCreditNote) {
      const baseAmt = taxable > 0 ? taxable : Number(((remaining || amount) / (totalTax > 0 ? 1.18 : 1)).toFixed(2));
      onOpenCreditNote({
        client_code: clientCode,
        original_invoice_no: docNo,
        taxable_amount: baseAmt,
        tax_rate_id: totalTax > 0 ? 'GST_18' : 'GST_0',
        reason: `Credit adjustment against invoice ${docNo}`,
        branch_code: branchCode,
      });
      return;
    }
    Alert.alert(
      'Issue Credit Note',
      `Issue a credit note against ${docNo} for ${money(remaining || amount)}?`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Issue Credit Note',
          style: 'destructive',
          onPress: async () => {
            setActing(true);
            try {
              await apiCall('/api/accounting/credit-notes', 'POST', {
                client_code: clientCode,
                original_invoice_no: docNo,
                taxable_amount: Number((amount / 1.18).toFixed(2)),
                tax_rate_id: 'GST_18',
                doc_date: String(inv.doc_date || inv.transaction_date || inv.date || '').slice(0, 10) || undefined,
                branch_code: branchCode,
                reason: `Credit adjustment against invoice ${docNo}`,
              });
              Alert.alert('Success', 'Credit note generated successfully.');
              onRefresh?.();
            } catch (err) {
              Alert.alert('Error', err.message || 'Failed to issue credit note');
            } finally {
              setActing(false);
            }
          },
        },
      ],
    );
  };

  return (
    <View style={vaultSharedStyles.detailBody}>
      <View style={styles.headRow}>
        <View style={{ flex: 1 }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
            <Text style={vaultSharedStyles.detailHeading}>{docNo}</Text>
            <View style={[styles.statusBadge, isVoid ? styles.statusVoid : styles.statusPosted]}>
              <Text style={[styles.statusBadgeText, isVoid ? { color: '#991b1b' } : { color: '#065f46' }]}>{statusUpper}</Text>
            </View>
          </View>
          <Text style={vaultSharedStyles.detailDescription}>
            {branchName} ({branchCode}) · SAC: 996812 · {formatDate(inv.doc_date || inv.transaction_date || inv.date)}
          </Text>
        </View>
      </View>

      <TallyPrintBar
        title={`Sales Invoice - ${docNo}`}
        fileName={`${docNo}.pdf`}
        buildHtml={buildSalesInvoiceTallyHtml}
      />
      {( !isVoid && canManage ) ? (
        <View style={styles.actionsRow}>
          <Button
            variant="danger"
            size="sm"
            icon="lock"
            label="Void / Reverse"
            disabled={acting}
            onPress={() => {
              setVoidReason(batchId ? 'Courier batch billing correction' : 'Invoice error / cancellation');
              setVoidModalOpen(true);
            }}
            style={{ flex: 1 }}
          />
          {!isPaid ? (
            <Button variant="otp" size="sm" label="Credit Note" disabled={acting} onPress={handleIssueCreditNote} style={{ flex: 1 }} />
          ) : null}
        </View>
      ) : null}

      {batchId ? (
        <View style={styles.batchBanner}>
          <Text style={styles.batchText}>
            Generated from Courier Billing Batch: {batchId}{ordersCount ? ` (${ordersCount} shipments)` : ''} · Reversal updates shipment billed status
          </Text>
        </View>
      ) : null}

      <View style={vaultSharedStyles.metricGrid}>
        <View style={[vaultSharedStyles.metric, { backgroundColor: '#eff6ff' }]}>
          <GradientText colors={['#0ea5e9', '#2563eb']} style={vaultSharedStyles.metricValue}>{money(amount)}</GradientText>
          <Text style={vaultSharedStyles.metricLabel}>Invoice Total</Text>
        </View>
        <View style={[vaultSharedStyles.metric, { backgroundColor: '#f0fdf4' }]}>
          <GradientText colors={['#16a34a', '#22c55e']} style={vaultSharedStyles.metricValue}>{money(clearedAmount)}</GradientText>
          <Text style={vaultSharedStyles.metricLabel}>Cleared</Text>
        </View>
        <View style={[vaultSharedStyles.metric, { backgroundColor: remaining > 0 ? '#fffbeb' : '#f8fafc' }]}>
          <GradientText colors={remaining > 0 ? ['#f59e0b', '#d97706'] : ['#64748b', '#94a3b8']} style={vaultSharedStyles.metricValue}>{money(remaining)}</GradientText>
          <Text style={vaultSharedStyles.metricLabel}>Balance Due</Text>
        </View>
      </View>

      <View style={styles.infoBox}>
        <Text style={styles.infoEyebrow}>BILLED FROM (BRANCH)</Text>
        <Text style={styles.infoTitle}>{branchName} ({branchCode})</Text>
        {branchAddress ? <Text style={styles.infoSub}>{branchAddress}</Text> : null}
        <Text style={styles.infoMeta}>GSTIN: <Text style={styles.infoMono}>{branchGstin || 'N/A'}</Text></Text>
      </View>

      <View style={styles.infoBox}>
        <Text style={styles.infoEyebrow}>BILLED TO (CLIENT)</Text>
        <Text style={[styles.infoTitle, { color: '#4338ca' }]}>{clientName}</Text>
        {clientAddress ? <Text style={styles.infoSub}>{clientAddress}</Text> : null}
        <Text style={styles.infoMeta}>Code: <Text style={styles.infoMono}>{clientCode}</Text> · GSTIN: <Text style={styles.infoMono}>{clientGstin}</Text></Text>
        {(clientMobile || clientEmail) ? (
          <Text style={styles.infoMeta}>{[clientMobile, clientEmail].filter(Boolean).join(' · ')}</Text>
        ) : null}
      </View>

      {/* Double-Entry Journal Postings */}
      {loadingTxn ? (
        <View style={{ padding: 14, alignItems: 'center' }}><ActivityIndicator color="#4f46e5" /></View>
      ) : entries.length > 0 ? (
        <View style={styles.infoBox}>
          <Text style={styles.infoEyebrow}>DOUBLE-ENTRY JOURNAL POSTINGS</Text>
          {entries.map((e, i) => (
            <View key={`${e.account_code}-${i}`} style={styles.entryRow}>
              <View style={{ flex: 1 }}>
                <Text style={styles.entryAcc}>{e.account_code} · {e.account_name || e.account_code}</Text>
                <Text style={styles.infoMeta}>{e.memo || inv.narration || '—'}</Text>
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

      {/* Financial Summary & Tax Breakdown */}
      <View style={vaultSharedStyles.pairCard}>
        <View style={vaultSharedStyles.detailPair}>
          <Text style={vaultSharedStyles.detailKey}>Taxable Subtotal</Text>
          <Text style={vaultSharedStyles.detailValue}>{money(taxable || Math.max(0, amount - totalTax))}</Text>
        </View>
        {cgst > 0 ? <View style={vaultSharedStyles.detailPair}><Text style={vaultSharedStyles.detailKey}>CGST (9%)</Text><Text style={vaultSharedStyles.detailValue}>{money(cgst)}</Text></View> : null}
        {sgst > 0 ? <View style={vaultSharedStyles.detailPair}><Text style={vaultSharedStyles.detailKey}>SGST (9%)</Text><Text style={vaultSharedStyles.detailValue}>{money(sgst)}</Text></View> : null}
        {igst > 0 ? <View style={vaultSharedStyles.detailPair}><Text style={vaultSharedStyles.detailKey}>IGST (18%)</Text><Text style={vaultSharedStyles.detailValue}>{money(igst)}</Text></View> : null}
        <View style={vaultSharedStyles.detailPair}>
          <Text style={vaultSharedStyles.detailKey}>Total Tax (GST)</Text>
          <Text style={vaultSharedStyles.detailValue}>{money(totalTax)}</Text>
        </View>
        <View style={vaultSharedStyles.detailPair}>
          <Text style={[vaultSharedStyles.detailKey, { fontWeight: '900', color: '#0f172a' }]}>Invoice Grand Total</Text>
          <Text style={[vaultSharedStyles.detailValue, { fontWeight: '900', color: '#4338ca' }]}>{money(amount)}</Text>
        </View>
      </View>

      {/* Payment Remittance Details (Branch Bank & UPI) */}
      {(branchBankAc || branchUpi) ? (
        <View style={styles.remitBox}>
          <Text style={[styles.infoEyebrow, { color: '#92400e' }]}>PAYMENT REMITTANCE DETAILS (PAY TO BRANCH)</Text>
          {branchBankAc ? (
            <Text style={styles.infoSub}>
              {branchBankName || 'Bank Account'} · A/C: {branchBankAc}{branchBankIfsc ? ` · IFSC: ${branchBankIfsc}` : ''}
            </Text>
          ) : null}
          {branchUpi ? (
            <Text style={styles.infoMeta}>UPI: <Text style={styles.infoMono}>{branchUpi}</Text>{branchUpiName ? ` (${branchUpiName})` : ''}</Text>
          ) : null}
        </View>
      ) : null}

      {/* Void / Reverse Modal */}
      {voidModalOpen ? (
        <Modal visible animationType="fade" transparent onRequestClose={() => setVoidModalOpen(false)}>
          <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : 'height'} style={styles.modalOverlay}>
            <ScrollView contentContainerStyle={{ flexGrow: 1, justifyContent: 'center' }} keyboardShouldPersistTaps="handled">
              <View style={styles.modalCard}>
                <View style={styles.modalHead}>
                  <Text style={styles.modalTitle}>Void / Reverse {docNo}</Text>
                  <Button variant="tint" size="sm" iconOnly icon="close" onPress={() => setVoidModalOpen(false)} accessibilityLabel="Close" />
                </View>
                <Text style={styles.infoSub}>
                  {batchId
                    ? `This invoice came from Courier Billing batch ${batchId}. Voiding reverses the ledger entries and returns shipments to UNBILLED.`
                    : 'This posts an automatic reversing journal entry in the general ledger.'}
                </Text>
                <Text style={styles.fieldLabel}>MANDATORY VOID REASON *</Text>
                <TextInput
                  style={styles.input}
                  value={voidReason}
                  onChangeText={setVoidReason}
                  placeholder="Reason for voiding invoice"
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

// ── New Sales Invoice Modal (Web openNewInvoicePane parity) ──────────────────
const TAX_OPTIONS = [
  { id: 'GST_18', label: '18% GST', rate: 0.18 },
  { id: 'GST_12', label: '12% GST', rate: 0.12 },
  { id: 'GST_5', label: '5% GST', rate: 0.05 },
  { id: 'GST_0', label: '0% Exempt', rate: 0 },
];

export function NewSalesInvoiceModal({
  visible,
  initialClientCode = '',
  customers = [],
  activeBranch = 'MAIN',
  apiCall,
  onClose,
  onSaved,
}) {
  const [clientCode, setClientCode] = useState('');
  const [invoiceDate, setInvoiceDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [datePickerOpen, setDatePickerOpen] = useState(false);
  const [poRef, setPoRef] = useState('');
  const [narration, setNarration] = useState('');
  const [lines, setLines] = useState([
    { description: 'Courier Services', account_code: '3000', sac_code: '996812', quantity: '1', rate: '', tax_rate_id: 'GST_18' },
  ]);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!visible) return;
    setInvoiceDate(new Date().toISOString().slice(0, 10));
    setDatePickerOpen(false);
    setClientCode(initialClientCode ? String(initialClientCode).trim() : '');
    setPoRef('');
    setNarration('');
    setLines([{ description: 'Courier Services', account_code: '3000', sac_code: '996812', quantity: '1', rate: '', tax_rate_id: 'GST_18' }]);
  }, [visible, initialClientCode]);

  const clientOptions = useMemo(() => (
    (customers || [])
      .filter((c) => c && c.CODE)
      .map((c) => ({
        value: String(c.CODE).trim(),
        label: c.NAME ? `${c.CODE} — ${c.NAME}` : String(c.CODE),
      }))
      .sort((a, b) => a.label.localeCompare(b.label))
  ), [customers]);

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

  const selectedClient = useMemo(
    () => customers.find((c) => String(c.CODE).toUpperCase() === String(clientCode).toUpperCase()) || null,
    [customers, clientCode],
  );

  const handleSubmit = async () => {
    if (!clientCode.trim()) { Alert.alert('Validation', 'Select a B2B client.'); return; }
    if (!invoiceDate.trim()) { Alert.alert('Validation', 'Invoice date is required.'); return; }
    const items = [];
    for (const ln of lines) {
      const qty = parseFloat(ln.quantity) || 0;
      const rate = parseFloat(ln.rate) || 0;
      if (!ln.description.trim() || qty <= 0 || rate <= 0) {
        Alert.alert('Validation', 'Each line item needs description, quantity > 0, and rate > 0.');
        return;
      }
      items.push({
        description: ln.description.trim(),
        mode: 'AIR',
        account_code: ln.account_code || '3000',
        sac_code: ln.sac_code || '996812',
        quantity: qty,
        rate,
        tax_rate_id: ln.tax_rate_id || 'GST_18',
      });
    }
    setSaving(true);
    try {
      const cName = selectedClient?.NAME || clientCode;
      const res = await apiCall('/api/ledger/invoices', 'POST', {
        client_code: clientCode.trim().toUpperCase(),
        client_gstin: selectedClient?.raw?.gstin || selectedClient?.raw?.GSTIN || null,
        invoice_date: invoiceDate.trim(),
        branch_code: activeBranch || 'MAIN',
        ref_no: poRef.trim() || null,
        narration: narration.trim() || `Sales Invoice for ${cName} (${clientCode})`,
        items,
        metadata: {
          client_code: clientCode.trim().toUpperCase(),
          client_name: cName,
          branch_code: activeBranch || 'MAIN',
        },
      });
      Alert.alert('Invoice Posted', `Sales Invoice ${res?.doc_no || ''} posted to General Ledger.`);
      onClose?.();
      onSaved?.();
    } catch (err) {
      Alert.alert('Create Failed', err.message || 'Could not create sales invoice.');
    } finally {
      setSaving(false);
    }
  };

  if (!visible) return null;
  return (
    <SheetModal
      visible={visible}
      onClose={onClose}
      title="New Sales Invoice"
      subtitle={`Branch ${activeBranch || 'MAIN'} · Double-Entry Ledger`}
      icon="file-document-outline"
      colors={['#0ea5e9', '#2563eb']}
      footer={(
        <>
          <Button variant="secondary" size="sm" label="Cancel" onPress={onClose} style={{ flex: 1 }} />
          <Button variant="primary" size="sm" icon="check" label={saving ? 'Posting...' : 'Post Invoice'} loading={saving} disabled={saving} onPress={handleSubmit} style={{ flex: 1 }} />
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
          <Text style={styles.fieldLabel}>INVOICE DATE *</Text>
          <TouchableOpacity
            style={[styles.input, { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }]}
            onPress={() => setDatePickerOpen(true)}
            activeOpacity={0.75}
          >
            <Text style={{ fontSize: 12.5, color: invoiceDate ? '#0f172a' : '#94a3b8', fontWeight: '700' }}>
              {invoiceDate || 'Select date'}
            </Text>
            <Icon name="calendar" size={14} color="#2563eb" />
          </TouchableOpacity>
        </View>
        <View style={{ flex: 1 }}>
          <Text style={styles.fieldLabel}>PO / REF NO</Text>
          <TextInput style={styles.input} value={poRef} onChangeText={setPoRef} placeholder="Optional" />
        </View>
      </View>
      <DatePickerModal
        visible={datePickerOpen}
        value={invoiceDate}
        onChange={(ymd) => { setInvoiceDate(ymd); setDatePickerOpen(false); }}
        onClose={() => setDatePickerOpen(false)}
        colors={['#0ea5e9', '#2563eb']}
      />
      <Text style={styles.fieldLabel}>NARRATION</Text>
      <TextInput style={styles.input} value={narration} onChangeText={setNarration} placeholder="Sales invoice description" />

      <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginTop: 4 }}>
        <Text style={styles.fieldLabel}>LINE ITEMS</Text>
        <TouchableOpacity onPress={() => setLines((p) => [...p, { description: 'Courier Services', account_code: '3000', sac_code: '996812', quantity: '1', rate: '', tax_rate_id: 'GST_18' }])}>
          <Text style={{ fontSize: 11.5, fontWeight: '800', color: '#4f46e5' }}>+ Add Line</Text>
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
              placeholder="Rate ₹"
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
        <Text style={styles.infoMeta}>Subtotal: {money(totals.sub)} · GST: {money(totals.tax)}</Text>
        <Text style={{ fontSize: 13.5, fontWeight: '900', color: '#4338ca' }}>Grand Total: {money(totals.grand)}</Text>
      </View>
    </SheetModal>
  );
}

const styles = StyleSheet.create({
  listItemSelected: { borderColor: '#0ea5e9', backgroundColor: '#eff6ff' },
  headRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start' },
  statusBadge: { paddingHorizontal: 8, paddingVertical: 2, borderRadius: 999, borderWidth: 1 },
  statusPosted: { backgroundColor: '#d1fae5', borderColor: '#6ee7b7' },
  statusVoid: { backgroundColor: '#fee2e2', borderColor: '#fca5a5' },
  statusBadgeText: { fontSize: 10, fontWeight: '900' },
  actionsRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 10 },
  batchBanner: { marginTop: 10, padding: 10, borderRadius: 10, backgroundColor: '#faf5ff', borderWidth: 1, borderColor: '#e9d5ff' },
  batchText: { color: '#6b21a8', fontSize: 11, fontWeight: '700' },
  infoBox: { marginTop: 10, backgroundColor: '#f8fafc', borderRadius: 10, borderWidth: 1, borderColor: '#e2e8f0', padding: 10, gap: 3 },
  infoEyebrow: { fontSize: 9.5, fontWeight: '800', color: '#94a3b8', letterSpacing: 0.5 },
  infoTitle: { fontSize: 13.5, fontWeight: '800', color: '#0f172a' },
  infoSub: { fontSize: 11.5, color: '#475569' },
  infoMeta: { fontSize: 11, color: '#64748b' },
  infoMono: { fontWeight: '800', color: '#1e293b' },
  entryRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingVertical: 6, borderBottomWidth: 1, borderBottomColor: '#e2e8f0', gap: 8 },
  entryAcc: { fontSize: 11.5, fontWeight: '800', color: '#1e293b' },
  drText: { fontSize: 11.5, fontWeight: '800', color: '#0f172a' },
  crText: { fontSize: 11.5, fontWeight: '800', color: '#4338ca' },
  entryTotal: { flexDirection: 'row', justifyContent: 'space-between', paddingTop: 6 },
  remitBox: { marginTop: 10, backgroundColor: '#fffbeb', borderRadius: 10, borderWidth: 1, borderColor: '#fde68a', padding: 10, gap: 3 },
  modalOverlay: { flex: 1, backgroundColor: 'rgba(15,23,42,0.55)', justifyContent: 'center', padding: 16 },
  modalCard: { backgroundColor: '#fff', borderRadius: 16, padding: 16, gap: 8 },
  modalHead: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  modalTitle: { fontSize: 14.5, fontWeight: '900', color: '#0f172a', flex: 1, marginRight: 8 },
  fieldLabel: { fontSize: 10, fontWeight: '800', color: '#64748b', letterSpacing: 0.5, marginTop: 4 },
  input: { height: 38, borderWidth: 1, borderColor: '#cbd5e1', borderRadius: 10, paddingHorizontal: 10, fontSize: 12.5, backgroundColor: '#f8fafc', color: '#0f172a' },
  chip: { paddingHorizontal: 10, paddingVertical: 5, borderRadius: 8, borderWidth: 1, borderColor: '#cbd5e1', backgroundColor: '#f8fafc' },
  chipActive: { borderColor: '#4f46e5', backgroundColor: '#eef2ff' },
  chipText: { fontSize: 11, fontWeight: '700', color: '#475569' },
  chipTextActive: { color: '#4338ca' },
  lineBox: { padding: 8, borderRadius: 10, borderWidth: 1, borderColor: '#e2e8f0', backgroundColor: '#f8fafc', gap: 6 },
  totalsBanner: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', padding: 10, borderRadius: 10, backgroundColor: '#eef2ff', marginTop: 4 },
  modalActions: { flexDirection: 'row', gap: 8, marginTop: 10 },
});

export default { Row, Detail };
