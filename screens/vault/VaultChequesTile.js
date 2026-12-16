import React, { useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator, Alert, KeyboardAvoidingView, Modal, Platform, StyleSheet, Text, TextInput, TouchableOpacity, View,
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
import { buildTallyVoucherHtml } from '../../utils/tallyPrint';
import { money, formatDate, vaultSharedStyles } from './vaultShared';
import { DocEntries } from './VaultLedgerTiles';

const COMMON_BANKS = [
  'HDFC Bank',
  'State Bank of India',
  'ICICI Bank',
  'Axis Bank',
  'Punjab National Bank',
  'Bank of Baroda',
  'Kotak Mahindra Bank',
  'Uttarakhand Gramin Bank',
];

const FALLBACK_BANKS = [
  { bank_code: 'PUNB0410', bank_name: 'Punjab National Bank (PUNB0410)', is_primary: true },
  { bank_code: 'UTGB8849', bank_name: 'Uttarakhand Gramin Bank (UTGB8849)' },
];

const STATUS_BADGE = {
  RECEIVED: { bg: '#dbeafe', text: '#1d4ed8' },
  ISSUED: { bg: '#f3e8ff', text: '#7e22ce' },
  DEPOSITED: { bg: '#fef3c7', text: '#b45309' },
  CLEARED: { bg: '#dcfce7', text: '#15803d' },
  BOUNCED: { bg: '#fee2e2', text: '#b91c1c' },
  CANCELLED: { bg: '#f1f5f9', text: '#475569' },
};

export function Row({ item, isSelected, onSelect }) {
  const inward = String(item.cheque_type || '').toUpperCase() === 'INWARD';
  const status = String(item.status || 'RECEIVED').toUpperCase();
  const stStyle = STATUS_BADGE[status] || STATUS_BADGE.RECEIVED;

  return (
    <ListItem
      key={`chq-${item.id || item.cheque_no}`}
      title={`CHQ #${item.cheque_no} · ${item.party_name || item.party_code || 'Party'}`}
      subtitle={[
        `${inward ? 'Inward' : 'Outward'}${item.is_pdc ? ' · PDC' : ''} · ${formatDate(item.cheque_date)}`,
        item.bank_name || '',
      ].filter(Boolean)}
      status={status === 'CLEARED' ? 'active' : status === 'BOUNCED' ? 'blocked' : 'pending'}
      trailing={(
        <View style={vaultSharedStyles.trailingRight}>
          <Text style={[vaultSharedStyles.amountText, { color: inward ? '#16a34a' : '#d97706' }]}>
            {money(item.amount)}
          </Text>
          <View style={[styles.statusBadge, { backgroundColor: stStyle.bg }]}>
            <Text style={[styles.statusBadgeText, { color: stStyle.text }]}>{status}</Text>
          </View>
        </View>
      )}
      onPress={onSelect}
      style={isSelected ? styles.listItemSelected : undefined}
    />
  );
}

export function Detail({ item, apiCall, onRefresh, onNewCheque, role = 'ACCOUNTANT' }) {
  const [acting, setActing] = useState(false);
  const [bounceOpen, setBounceOpen] = useState(false);
  const [bounceReason, setBounceReason] = useState('Insufficient funds / Refer to drawer');
  const canManage = (ROLE_LEVELS[String(role || '').toUpperCase()] || 0) >= ROLE_LEVELS.ACCOUNTANT;

  const status = String(item.status || '').toUpperCase();
  const inward = String(item.cheque_type || '').toUpperCase() === 'INWARD';
  const todayStr = new Date().toISOString().slice(0, 10);
  const chqDateStr = String(item.cheque_date || '').slice(0, 10);
  const isPdcPending = !!item.is_pdc && !['CLEARED', 'BOUNCED', 'CANCELLED'].includes(status);
  const diffDays = chqDateStr
    ? Math.ceil((new Date(`${chqDateStr}T00:00:00Z`).getTime() - new Date(`${todayStr}T00:00:00Z`).getTime()) / 86400000)
    : 0;

  const act = (action, label, body = {}) => {
    Alert.alert(
      `${label} Cheque`,
      `${label} cheque #${item.cheque_no} for ${money(item.amount)}?`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: label,
          style: action === 'bounce' || action === 'cancel' ? 'destructive' : 'default',
          onPress: async () => {
            setActing(true);
            try {
              await apiCall(`/api/accounting/cheques/${item.id}/${action}`, 'POST', body);
              Alert.alert('Updated', `Cheque #${item.cheque_no} marked ${label.toLowerCase()}.`);
              if (onRefresh) onRefresh();
            } catch (err) {
              Alert.alert('Error', err?.message || `Could not ${action} cheque.`);
            } finally {
              setActing(false);
            }
          },
        },
      ]
    );
  };

  const confirmBounce = async () => {
    setBounceOpen(false);
    setActing(true);
    try {
      await apiCall(`/api/accounting/cheques/${item.id}/bounce`, 'POST', {
        reason: bounceReason.trim() || 'Cheque bounced',
      });
      Alert.alert('Bounced', `Cheque #${item.cheque_no} marked bounced${status === 'CLEARED' ? ' and linked GL entry reversed' : ''}.`);
      if (onRefresh) onRefresh();
    } catch (err) {
      Alert.alert('Error', err?.message || 'Failed to mark cheque bounced');
    } finally {
      setActing(false);
    }
  };

  return (
    <View style={vaultSharedStyles.detailBody}>
      <Text style={vaultSharedStyles.detailHeading}>CHQ #{item.cheque_no}</Text>
      <Text style={vaultSharedStyles.detailDescription}>
        {inward ? 'Customer Cheque (Inward)' : 'Vendor Cheque (Outward)'} · {item.is_pdc ? 'Post-Dated (PDC)' : 'Current Dated'} · {status}
      </Text>

      <View style={vaultSharedStyles.metricGrid}>
        <View style={[vaultSharedStyles.metric, { backgroundColor: inward ? '#f0fdf4' : '#fffbeb' }]}>
          <GradientText colors={inward ? ['#16a34a', '#22c55e'] : ['#d97706', '#f59e0b']} style={vaultSharedStyles.metricValue}>
            {money(item.amount)}
          </GradientText>
          <Text style={vaultSharedStyles.metricLabel}>Cheque Amount</Text>
        </View>
        <View style={[vaultSharedStyles.metric, { backgroundColor: '#eef2ff' }]}>
          <GradientText colors={['#4338ca', '#6366f1']} style={vaultSharedStyles.metricValue}>
            {formatDate(item.cheque_date)}
          </GradientText>
          <Text style={vaultSharedStyles.metricLabel}>Cheque Date</Text>
        </View>
      </View>

      {isPdcPending ? (
        <View style={[styles.pdcBanner, diffDays <= 0 ? styles.pdcBannerReady : null]}>
          <Text style={[styles.pdcText, diffDays <= 0 ? { color: '#15803d' } : null]}>
            {diffDays <= 0
              ? `PDC Matured! Ready to deposit/clear (${chqDateStr}).`
              : `Vault Custody · ${diffDays} day(s) until PDC maturity (${chqDateStr}).`}
          </Text>
          {diffDays <= 0 && canManage ? (
            <Button
              variant="primary"
              size="sm"
              label="Clear Now"
              onPress={() => act('clear', 'Clear')}
              disabled={acting}
            />
          ) : null}
        </View>
      ) : null}

      <View style={vaultSharedStyles.pairCard}>
        <View style={vaultSharedStyles.detailPair}>
          <Text style={vaultSharedStyles.detailKey}>{inward ? 'Drawer (Customer)' : 'Payee (Vendor)'}</Text>
          <Text style={vaultSharedStyles.detailValue}>{item.party_name || item.party_code || '—'}</Text>
        </View>
        <View style={vaultSharedStyles.detailPair}>
          <Text style={vaultSharedStyles.detailKey}>Party GL Control</Text>
          <Text style={vaultSharedStyles.detailValue}>{inward ? '#1010 Trade Debtors (AR)' : '#2000 Accounts Payable (AP)'}</Text>
        </View>
        <View style={vaultSharedStyles.detailPair}>
          <Text style={vaultSharedStyles.detailKey}>Drawer Bank</Text>
          <Text style={vaultSharedStyles.detailValue}>{item.bank_name || '—'}</Text>
        </View>
        <View style={vaultSharedStyles.detailPair}>
          <Text style={vaultSharedStyles.detailKey}>Deposit / Disburse A/C</Text>
          <Text style={vaultSharedStyles.detailValue}>{item.deposit_account || '—'}</Text>
        </View>
        <View style={vaultSharedStyles.detailPair}>
          <Text style={vaultSharedStyles.detailKey}>Branch</Text>
          <Text style={vaultSharedStyles.detailValue}>{item.branch_code || 'MAIN'}</Text>
        </View>
        <View style={vaultSharedStyles.detailPair}>
          <Text style={vaultSharedStyles.detailKey}>Linked Voucher</Text>
          <Text style={vaultSharedStyles.detailValue}>{item.linked_doc_no || 'Held in Vault Custody (No GL posting yet)'}</Text>
        </View>
        {item.bounce_reason ? (
          <View style={vaultSharedStyles.detailPair}>
            <Text style={vaultSharedStyles.detailKey}>Bounce Reason</Text>
            <Text style={[vaultSharedStyles.detailValue, { color: '#b91c1c' }]}>{item.bounce_reason}</Text>
          </View>
        ) : null}
        {item.narration ? (
          <View style={vaultSharedStyles.detailPair}>
            <Text style={vaultSharedStyles.detailKey}>Narration</Text>
            <Text style={vaultSharedStyles.detailValue}>{item.narration}</Text>
          </View>
        ) : null}
      </View>

      {item.linked_doc_no ? <DocEntries docNo={item.linked_doc_no} apiCall={apiCall} /> : null}

      <TallyPrintBar
        title={`Cheque Slip - ${item.cheque_no}`}
        fileName={`cheque_${item.cheque_no || item.id}.pdf`}
        buildHtml={() => buildTallyVoucherHtml({
          voucherType: inward ? 'INWARD CHEQUE SLIP' : 'OUTWARD CHEQUE SLIP',
          docNo: `CHQ-${item.cheque_no}`,
          date: item.cheque_date,
          partyLabel: inward ? 'Received From' : 'Issued To',
          partyName: item.party_name || item.party_code || '—',
          partyCode: item.party_code || '',
          referenceLabel: 'Drawer Bank',
          referenceValue: item.bank_name || '—',
          amount: Number(item.amount || 0),
          narration: item.narration || `${inward ? 'Inward' : 'Outward'} cheque (${status})`,
        })}
      />

      {!canManage ? null : acting ? <ActivityIndicator color="#4f46e5" style={{ marginTop: 12 }} /> : (
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 12 }}>
          {onNewCheque ? (
            <Button variant="secondary" size="sm" icon="plus" label="Record Cheque" onPress={onNewCheque} style={{ flex: 1, minWidth: 110 }} />
          ) : null}
          {(status === 'RECEIVED' || status === 'ISSUED') && (
            <Button variant="secondary" size="sm" icon="check" label="Mark Deposited" onPress={() => act('deposit', 'Deposit')} style={{ flex: 1, minWidth: 115 }} />
          )}
          {(status === 'RECEIVED' || status === 'ISSUED' || status === 'DEPOSITED') && (
            <Button variant="primary" size="sm" icon="check" label="Mark Cleared" onPress={() => act('clear', 'Clear')} style={{ flex: 1, minWidth: 115 }} />
          )}
          {(status === 'RECEIVED' || status === 'ISSUED' || status === 'DEPOSITED' || status === 'CLEARED') && (
            <Button
              variant="secondary"
              size="sm"
              icon="close"
              label={status === 'CLEARED' ? 'Bounce & Reverse' : 'Mark Bounced'}
              onPress={() => { setBounceReason('Insufficient funds / Refer to drawer'); setBounceOpen(true); }}
              style={{ flex: 1, minWidth: 115, borderColor: '#fecaca', backgroundColor: '#fef2f2' }}
            />
          )}
          {(status === 'RECEIVED' || status === 'ISSUED' || status === 'DEPOSITED') && (
            <Button
              variant="secondary"
              size="sm"
              label="Cancel Cheque"
              onPress={() => act('cancel', 'Cancel')}
              style={{ flex: 1, minWidth: 110 }}
            />
          )}
        </View>
      )}

      {bounceOpen ? (
        <Modal visible animationType="none" transparent statusBarTranslucent hardwareAccelerated onRequestClose={() => setBounceOpen(false)}>
          <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : 'height'} style={styles.modalOverlay}>
            <View style={styles.modalCard}>
              <Text style={styles.modalTitle}>Mark Cheque Bounced</Text>
              <Text style={styles.modalSub}>Enter bounce / dishonour reason for CHQ #{item.cheque_no}:</Text>
              <TextInput
                value={bounceReason}
                onChangeText={setBounceReason}
                placeholder="Reason for bounce…"
                placeholderTextColor="#94a3b8"
                style={styles.input}
              />
              <View style={{ flexDirection: 'row', gap: 8, marginTop: 10 }}>
                <Button variant="secondary" size="sm" label="Back" onPress={() => setBounceOpen(false)} style={{ flex: 1 }} />
                <Button variant="primary" size="sm" label="Confirm Bounce" onPress={confirmBounce} style={{ flex: 1 }} />
              </View>
            </View>
          </KeyboardAvoidingView>
        </Modal>
      ) : null}
    </View>
  );
}

export function ChequeCreateModal({
  visible = false,
  onClose,
  apiCall,
  onCreated,
  customers = [],
  vendors = [],
  bankAccounts = [],
  activeBranch = 'MAIN',
}) {
  const todayIso = useMemo(() => new Date().toISOString().slice(0, 10), []);
  const [chequeType, setChequeType] = useState('INWARD');
  const [partyCode, setPartyCode] = useState('');
  const [chequeNo, setChequeNo] = useState('');
  const [chequeDate, setChequeDate] = useState(todayIso);
  const [bankName, setBankName] = useState('HDFC Bank');
  const [amount, setAmount] = useState('');
  const [depositAccount, setDepositAccount] = useState('');
  const [narration, setNarration] = useState('');
  const [datePickerOpen, setDatePickerOpen] = useState(false);
  const [saving, setSaving] = useState(false);

  const bankOptions = useMemo(() => {
    const raw = (bankAccounts || []).filter((a) => {
      const code = String(a.bank_code || a.account_code || a.code || '');
      const t = String(a.account_type || '').toUpperCase();
      return !t.includes('CASH') && code !== '3002' && code !== '3003';
    });
    const list = raw.length > 0 ? raw : FALLBACK_BANKS;
    return list.map((a) => {
      const code = String(a.bank_code || a.account_code || a.code || '').trim();
      const name = String(a.bank_name || a.name || code).trim();
      return { value: code, label: `${name}${code && !name.includes(code) ? ` (${code})` : ''}`, isPrimary: !!a.is_primary };
    }).filter((o) => o.value);
  }, [bankAccounts]);

  useEffect(() => {
    if (!visible) return;
    setChequeType('INWARD');
    setPartyCode('');
    setChequeNo('');
    setChequeDate(new Date().toISOString().slice(0, 10));
    setBankName('HDFC Bank');
    setAmount('');
    setNarration('');
    const prim = bankOptions.find((b) => b.isPrimary) || bankOptions[0];
    setDepositAccount(prim?.value || 'PUNB0410');
  }, [visible, bankOptions]);

  const partyOptions = useMemo(() => {
    const seen = new Set();
    const out = [];
    const src = chequeType === 'INWARD' ? (customers || []) : (vendors || []);
    src.forEach((p) => {
      const code = String(p.CODE || p.code || p.vendor_code || p.client_code || '').trim();
      if (!code || seen.has(code.toUpperCase())) return;
      seen.add(code.toUpperCase());
      const name = String(p.NAME || p.name || p.COMPANY_NAME || code).trim();
      out.push({ value: code, label: name && name !== code ? `${name} (${code})` : code, name });
    });
    return out;
  }, [chequeType, customers, vendors]);

  const selectedPartyName = useMemo(() => (
    partyOptions.find((o) => String(o.value).toUpperCase() === String(partyCode).toUpperCase())?.name || partyCode
  ), [partyOptions, partyCode]);

  const isPdc = chequeDate > todayIso;

  const handleSubmit = async () => {
    if (!partyCode) {
      Alert.alert('Validation', `Please select a ${chequeType === 'INWARD' ? 'Customer' : 'Vendor'}.`);
      return;
    }
    if (!chequeNo.trim()) {
      Alert.alert('Validation', 'Please enter the Cheque Number.');
      return;
    }
    if (!bankName.trim()) {
      Alert.alert('Validation', 'Please enter Drawer Bank Name.');
      return;
    }
    const amt = Number(amount || 0);
    if (!(amt > 0)) {
      Alert.alert('Validation', 'Cheque Amount must be greater than 0.');
      return;
    }
    setSaving(true);
    try {
      const res = await apiCall('/api/accounting/cheques', 'POST', {
        cheque_no: chequeNo.trim(),
        cheque_type: chequeType,
        cheque_date: chequeDate || todayIso,
        party_type: chequeType === 'INWARD' ? 'CLIENT' : 'VENDOR',
        party_code: partyCode,
        party_name: selectedPartyName,
        amount: Number(amt.toFixed(2)),
        bank_name: bankName.trim(),
        branch_code: activeBranch || 'MAIN',
        deposit_account: depositAccount || undefined,
        narration: narration.trim() || undefined,
      });
      Alert.alert('Registered', `Cheque #${chequeNo.trim()} registered${isPdc ? ' as PDC' : ''}.`);
      if (onCreated) onCreated(res);
      if (onClose) onClose();
    } catch (err) {
      Alert.alert('Error', err?.message || 'Failed to register cheque');
    } finally {
      setSaving(false);
    }
  };

  if (!visible) return null;

  return (
    <SheetModal
      visible={visible}
      onClose={onClose}
      title="Register Cheque / PDC"
      subtitle={`Branch: ${activeBranch || 'MAIN'} · Vault Custody`}
      icon="checkbook"
      colors={['#4338ca', '#6366f1']}
      footer={(
        <>
          <Button variant="secondary" label="Cancel" onPress={onClose} style={{ flex: 1 }} />
          <Button
            variant="primary"
            icon="check"
            label={saving ? 'Saving…' : 'Register Cheque'}
            disabled={saving}
            onPress={handleSubmit}
            style={{ flex: 1.4 }}
          />
        </>
      )}
    >
      <View style={styles.fieldGroup}>
        <Text style={styles.fieldLabel}>Cheque Direction *</Text>
        <View style={{ flexDirection: 'row', gap: 8 }}>
          {[
            ['INWARD', 'Inward (Customer)'],
            ['OUTWARD', 'Outward (Vendor)'],
          ].map(([val, lbl]) => {
            const active = chequeType === val;
            return (
              <TouchableOpacity
                key={val}
                style={[styles.dirChip, active && styles.dirChipActive]}
                onPress={() => { setChequeType(val); setPartyCode(''); }}
              >
                <Text style={[styles.dirChipText, active && styles.dirChipTextActive]}>{lbl}</Text>
              </TouchableOpacity>
            );
          })}
        </View>
      </View>

      <View style={styles.fieldGroup}>
        <Text style={styles.fieldLabel}>{chequeType === 'INWARD' ? 'Customer (Drawer) *' : 'Vendor (Payee) *'}</Text>
        <Dropdown
          value={partyCode}
          options={partyOptions}
          onChange={setPartyCode}
          placeholder={`Select ${chequeType === 'INWARD' ? 'Customer' : 'Vendor'}…`}
          searchable
          searchPlaceholder="Search name or code…"
        />
      </View>

      <View style={{ flexDirection: 'row', gap: 10 }}>
        <View style={[styles.fieldGroup, { flex: 1 }]}>
          <Text style={styles.fieldLabel}>Cheque Number *</Text>
          <TextInput
            value={chequeNo}
            onChangeText={setChequeNo}
            placeholder="e.g. 482910"
            placeholderTextColor="#94a3b8"
            style={styles.input}
          />
        </View>
        <View style={[styles.fieldGroup, { flex: 1 }]}>
          <Text style={styles.fieldLabel}>Cheque Date *</Text>
          <TouchableOpacity
            style={[styles.input, { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }]}
            onPress={() => setDatePickerOpen(true)}
            activeOpacity={0.75}
          >
            <Text style={{ fontSize: 13, fontWeight: '700', color: '#0f172a' }}>{chequeDate}</Text>
            <Icon name="calendar" size={14} color="#4f46e5" />
          </TouchableOpacity>
        </View>
      </View>

      <View style={[styles.pdcNotice, isPdc ? styles.pdcNoticeAmber : styles.pdcNoticeBlue]}>
        <Text style={[styles.pdcNoticeText, { color: isPdc ? '#92400e' : '#1e40af' }]}>
          {isPdc
            ? '⏳ Post-Dated Cheque (PDC) — held in vault custody until maturity date.'
            : '✓ Current-Dated Cheque (CDC) — eligible for immediate deposit & clearing.'}
        </Text>
      </View>

      <View style={styles.fieldGroup}>
        <Text style={styles.fieldLabel}>Drawer Bank Name *</Text>
        <TextInput
          value={bankName}
          onChangeText={setBankName}
          placeholder="Bank name on cheque"
          placeholderTextColor="#94a3b8"
          style={styles.input}
        />
        <View style={styles.chipWrap}>
          {COMMON_BANKS.map((b) => (
            <TouchableOpacity key={b} style={styles.bankChip} onPress={() => setBankName(b)}>
              <Text style={styles.bankChipText}>{b}</Text>
            </TouchableOpacity>
          ))}
        </View>
      </View>

      <View style={{ flexDirection: 'row', gap: 10 }}>
        <View style={[styles.fieldGroup, { flex: 1 }]}>
          <Text style={styles.fieldLabel}>Cheque Amount (₹) *</Text>
          <TextInput
            value={amount}
            onChangeText={setAmount}
            keyboardType="decimal-pad"
            placeholder="0.00"
            placeholderTextColor="#94a3b8"
            style={styles.input}
          />
        </View>
        <View style={[styles.fieldGroup, { flex: 1.2 }]}>
          <Text style={styles.fieldLabel}>{chequeType === 'INWARD' ? 'Deposit Into A/C' : 'Disburse From A/C'}</Text>
          <Dropdown
            value={depositAccount}
            options={bankOptions}
            onChange={setDepositAccount}
          />
        </View>
      </View>

      <View style={styles.fieldGroup}>
        <Text style={styles.fieldLabel}>Narration / Remarks</Text>
        <TextInput
          value={narration}
          onChangeText={setNarration}
          placeholder="Optional cheque remarks…"
          placeholderTextColor="#94a3b8"
          style={styles.input}
        />
      </View>

      <DatePickerModal
        visible={datePickerOpen}
        value={chequeDate}
        onChange={(d) => { setChequeDate(d); setDatePickerOpen(false); }}
        onClose={() => setDatePickerOpen(false)}
        colors={['#4338ca', '#6366f1']}
      />
    </SheetModal>
  );
}

const styles = StyleSheet.create({
  listItemSelected: {
    borderColor: '#4f46e5',
    backgroundColor: '#eef2ff',
  },
  statusBadge: {
    borderRadius: 6,
    paddingHorizontal: 6,
    paddingVertical: 2,
    marginTop: 2,
  },
  statusBadgeText: { fontSize: 9.5, fontWeight: '900' },
  pdcBanner: {
    backgroundColor: '#fffbeb',
    borderWidth: 1,
    borderColor: '#fde68a',
    borderRadius: 10,
    padding: 10,
    marginTop: 10,
    gap: 8,
  },
  pdcBannerReady: {
    backgroundColor: '#f0fdf4',
    borderColor: '#bbf7d0',
  },
  pdcText: { fontSize: 12, fontWeight: '800', color: '#92400e' },
  modalOverlay: { flex: 1, backgroundColor: 'rgba(15,23,42,0.5)', justifyContent: 'center', padding: 18 },
  modalCard: { backgroundColor: '#fff', borderRadius: 14, padding: 16 },
  modalTitle: { fontSize: 15, fontWeight: '900', color: '#0f172a' },
  modalSub: { fontSize: 12, color: '#64748b', marginTop: 4, marginBottom: 8 },
  fieldGroup: { marginBottom: 10 },
  fieldLabel: { fontSize: 11.5, fontWeight: '800', color: '#334155', marginBottom: 4 },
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
  dirChip: {
    flex: 1,
    paddingVertical: 8,
    paddingHorizontal: 10,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: '#cbd5e1',
    backgroundColor: '#f8fafc',
    alignItems: 'center',
  },
  dirChipActive: { borderColor: '#4f46e5', backgroundColor: '#eef2ff' },
  dirChipText: { fontSize: 12, fontWeight: '700', color: '#475569' },
  dirChipTextActive: { color: '#3730a3', fontWeight: '900' },
  pdcNotice: { borderRadius: 8, borderWidth: 1, paddingHorizontal: 10, paddingVertical: 6, marginBottom: 10 },
  pdcNoticeAmber: { backgroundColor: '#fffbeb', borderColor: '#fde68a' },
  pdcNoticeBlue: { backgroundColor: '#eff6ff', borderColor: '#bfdbfe' },
  pdcNoticeText: { fontSize: 11, fontWeight: '700' },
  chipWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 5, marginTop: 6 },
  bankChip: {
    backgroundColor: '#f8fafc',
    borderWidth: 1,
    borderColor: '#e2e8f0',
    borderRadius: 999,
    paddingHorizontal: 8,
    paddingVertical: 4,
  },
  bankChipText: { fontSize: 10.5, fontWeight: '700', color: '#475569' },
});

export default { Row, Detail, ChequeCreateModal };
