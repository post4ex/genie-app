import React, { useEffect, useState } from 'react';
import { View, Text, StyleSheet, ActivityIndicator, Alert, KeyboardAvoidingView, Modal, Platform, ScrollView, TextInput, TouchableOpacity } from 'react-native';
import * as Print from 'expo-print';
import GradientText from '../../components/GradientText';
import ListItem from '../../components/ListItem';
import Button from '../../components/Button';
import Dropdown from '../../components/Dropdown';
import SheetModal from '../../components/SheetModal';
import { buildTallyStatementHtml, exportTallyPdf, printTallyHtml } from '../../utils/tallyPrint';
import { ROLE_LEVELS } from '../../core/config';
import { money, moneySigned, formatDate, ACC_TYPE_LABEL, vaultSharedStyles } from './vaultShared';

const COA_CATEGORIES = ['ASSET', 'LIABILITY', 'EQUITY', 'REVENUE', 'EXPENSE'].map((c) => ({ value: c, label: c }));
const COA_TYPES = [
  'CURRENT_ASSET', 'BANK', 'RECEIVABLE', 'NON_CURRENT_ASSET', 'INVENTORY',
  'CURRENT_LIABILITY', 'PAYABLE', 'NON_CURRENT_LIABILITY', 'EQUITY',
  'OPERATING_REVENUE', 'NON_OPERATING_REVENUE',
  'DIRECT_EXPENSE', 'OPERATING_EXPENSE', 'OVERHEAD_EXPENSE', 'OTHER_EXPENSE',
].map((t) => ({ value: t, label: t.replace(/_/g, ' ') }));

export function CoaAccountModal({ visible, mode = 'add', initial = null, apiCall, onClose, onSaved }) {
  const [category, setCategory] = useState('ASSET');
  const [code, setCode] = useState('');
  const [name, setName] = useState('');
  const [accountType, setAccountType] = useState('CURRENT_ASSET');
  const [normalBalance, setNormalBalance] = useState('DEBIT');
  const [description, setDescription] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!visible) return;
    if (mode === 'edit' && initial) {
      setCategory(String(initial.category || 'ASSET').toUpperCase());
      setCode(String(initial.account_code || initial.code || initial.id || ''));
      setName(String(initial.name || ''));
      setAccountType(String(initial.account_type || 'CURRENT_ASSET').toUpperCase());
      setNormalBalance(String(initial.normal_balance || 'DEBIT').toUpperCase());
      setDescription(String(initial.description || ''));
    } else {
      setCategory('ASSET');
      setCode('');
      setName('');
      setAccountType('CURRENT_ASSET');
      setNormalBalance('DEBIT');
      setDescription('');
    }
  }, [visible, mode, initial]);

  const handleSave = async () => {
    if (!name.trim()) { Alert.alert('Validation', 'Please enter an account name.'); return; }
    setSaving(true);
    try {
      if (mode === 'edit') {
        await apiCall(`/api/ledger/accounts/${encodeURIComponent(code)}`, 'PUT', {
          name: name.trim(),
          account_type: accountType,
          description: description.trim(),
        });
      } else {
        await apiCall('/api/ledger/accounts', 'POST', {
          code: code.trim() || undefined,
          name: name.trim(),
          category,
          account_type: accountType,
          normal_balance: normalBalance,
          description: description.trim(),
        });
      }
      onSaved?.();
      onClose?.();
    } catch (err) {
      Alert.alert('Save failed', err.message || 'Unable to save account.');
    } finally {
      setSaving(false);
    }
  };

  if (!visible) return null;

  return (
    <SheetModal
      visible={visible}
      onClose={onClose}
      title={mode === 'edit' ? `Edit Account #${code}` : 'New Chart of Accounts Record'}
      subtitle="Double-Entry Ledger Account"
      icon="book-open-variant"
      colors={['#4f46e5', '#6366f1']}
      footer={(
        <>
          <Button variant="secondary" size="sm" label="Cancel" onPress={onClose} style={{ flex: 1 }} />
          <Button variant="primary" size="sm" icon="check" label={saving ? 'Saving...' : 'Save Account'} loading={saving} disabled={saving} onPress={handleSave} style={{ flex: 1 }} />
        </>
      )}
    >
      {mode === 'add' ? (
        <Dropdown
          label="CATEGORY *"
          value={category}
          options={COA_CATEGORIES}
          onChange={(val) => {
            setCategory(val);
            setNormalBalance(val === 'ASSET' || val === 'EXPENSE' ? 'DEBIT' : 'CREDIT');
          }}
        />
      ) : null}
      {mode === 'add' ? (
        <View>
          <Text style={styles.fieldLabel}>ACCOUNT CODE (OPTIONAL)</Text>
          <TextInput style={styles.fieldInput} value={code} onChangeText={setCode} placeholder="Auto-assigned if blank (e.g. 1500)" placeholderTextColor="#94a3b8" />
        </View>
      ) : null}
      <View>
        <Text style={styles.fieldLabel}>OFFICIAL NAME *</Text>
        <TextInput style={styles.fieldInput} value={name} onChangeText={setName} placeholder="e.g. Hub Local Drayage Expense" placeholderTextColor="#94a3b8" />
      </View>
      <Dropdown label="CLASSIFICATION TYPE *" value={accountType} options={COA_TYPES} onChange={setAccountType} searchable />
      {mode === 'add' ? (
        <Dropdown
          label="NORMAL BALANCE *"
          value={normalBalance}
          options={[{ value: 'DEBIT', label: 'DEBIT (Dr)' }, { value: 'CREDIT', label: 'CREDIT (Cr)' }]}
          onChange={setNormalBalance}
        />
      ) : null}
      <View>
        <Text style={styles.fieldLabel}>DESCRIPTION</Text>
        <TextInput style={styles.fieldInput} value={description} onChangeText={setDescription} placeholder="Double-entry purpose" placeholderTextColor="#94a3b8" />
      </View>
    </SheetModal>
  );
}

export function Row({ item, tbBalances = {}, isSelected, onSelect }) {
  const tb = (tbBalances || {})[item.id] || (tbBalances || {})[item.account_code] || {};
  const debit = Number(tb?.debit ?? (typeof tb === 'number' ? tb : 0)) || 0;
  const credit = Number(tb?.credit ?? 0) || 0;
  const net = item.balance != null ? Number(item.balance) : (debit - credit);

  const type = ACC_TYPE_LABEL[String(item.account_type || '').toLowerCase()] || item.account_type || 'General';

  return (
    <ListItem
      key={`coa-${item.id || item.account_code}`}
      title={String(item.name || item.account || '—')}
      subtitle={[type, item.description || (item.account_code ? `Code #${item.account_code}` : '')].filter(Boolean)}
      trailing={(
        <View style={vaultSharedStyles.trailingRight}>
          <Text style={[vaultSharedStyles.amountText, { color: Number(net) < 0 ? '#b91c1c' : '#0f172a' }]}>
            {moneySigned(net)}
          </Text>
          <Text style={vaultSharedStyles.amountMuted}>balance</Text>
        </View>
      )}
      onPress={onSelect}
      style={isSelected ? styles.listItemSelected : undefined}
    />
  );
}

export function Detail({ item, apiCall, tbBalances = {}, onRefresh, role = 'STAFF' }) {
  const [statement, setStatement] = useState(null);
  const [loading, setLoading] = useState(false);
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [editOpen, setEditOpen] = useState(false);

  const tb = (tbBalances || {})[item.id] || (tbBalances || {})[item.account_code] || {};
  const debit = Number(tb?.debit ?? 0) || 0;
  const credit = Number(tb?.credit ?? 0) || 0;
  const net = item.balance != null ? Number(item.balance) : (debit - credit);
  const formattedType = ACC_TYPE_LABEL[String(item.account_type || '').toLowerCase()] || item.account_type || 'General';
  const canManage = (ROLE_LEVELS[role] || 0) >= ROLE_LEVELS.ACCOUNTANT;

  const fetchStatement = async (sDate = startDate, eDate = endDate) => {
    const code = item?.account_code || item?.id;
    if (!code || !apiCall) return;
    const params = [];
    if (sDate.trim()) params.push(`start_date=${encodeURIComponent(sDate.trim())}`);
    if (eDate.trim()) params.push(`end_date=${encodeURIComponent(eDate.trim())}`);
    const qs = params.length ? `?${params.join('&')}` : '';
    setLoading(true);
    try {
      let res = null;
      try {
        res = await apiCall(`/api/ledger/accounts/${encodeURIComponent(code)}/statement${qs}`);
      } catch (_) {
        res = await apiCall(`/api/accounting/accounts/${encodeURIComponent(item?.id || code)}/statement${qs}`);
      }
      setStatement(res?.statement || res || null);
    } catch (_) {
      setStatement(null);
    } finally {
      setLoading(false);
    }
  };

  const buildCoaStatementHtml = () => {
    const txs = statement?.transactions || [];
    return buildTallyStatementHtml({
      title: `${item.name} (#${item.account_code || item.id})`,
      subtitle: `${formattedType} · Ledger Account Statement`,
      metaPairs: [
        ['Account', `${item.name} (#${item.account_code || item.id})`],
        ['Debits', money(debit)],
        ['Credits', money(credit)],
        ['Net Balance', moneySigned(net)],
      ],
      columns: [
        { label: 'Date' },
        { label: 'Voucher / Ref' },
        { label: 'Narration' },
        { label: 'Debit', align: 'right' },
        { label: 'Credit', align: 'right' },
      ],
      rows: txs.map((tx) => [
        formatDate(tx.transaction_date),
        tx.transaction_no || `Txn #${tx.id}`,
        tx.narration || tx.description || '—',
        tx.credited ? '' : money(tx.amount),
        tx.credited ? money(tx.amount) : '',
      ]),
      totalsRow: ['TOTAL', '', `${txs.length} postings`, money(debit), money(credit)],
    });
  };

  const printStatement = async () => {
    try { await printTallyHtml(`${item.name} Statement`, buildCoaStatementHtml()); } catch (_) {}
  };

  const exportStatementPdf = async () => {
    try { await exportTallyPdf(`${item.name} Statement`, buildCoaStatementHtml(), `coa_${item.account_code || item.id}.pdf`); } catch (_) {}
  };

  useEffect(() => {
    setStartDate('');
    setEndDate('');
    fetchStatement('', '');
  }, [item?.id]);

  const handleDelete = () => {
    const code = item?.account_code || item?.id;
    if (!code || !apiCall) return;
    Alert.alert(
      'Delete Account?',
      `Delete ${item.name} (#${code})? Accounts with existing postings cannot be deleted.`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Delete',
          style: 'destructive',
          onPress: async () => {
            try {
              await apiCall(`/api/ledger/accounts/${encodeURIComponent(code)}`, 'DELETE');
              onRefresh?.();
            } catch (err) {
              Alert.alert('Delete failed', err.message || 'Could not delete account.');
            }
          },
        },
      ],
    );
  };

  const transactions = statement?.transactions || [];

  return (
    <View style={vaultSharedStyles.detailBody}>
      <Text style={vaultSharedStyles.detailHeading}>{item.name}</Text>
      <Text style={vaultSharedStyles.detailDescription}>
        Code #{item.account_code || '—'} · {formattedType}
        {item.id ? ` · System ID #${item.id}` : ''}
      </Text>
      {item.description ? (
        <View style={styles.hintCard}>
          <Text style={styles.hintText}>{item.description}</Text>
        </View>
      ) : null}

      <View style={vaultSharedStyles.metricGrid}>
        <View style={[vaultSharedStyles.metric, { backgroundColor: '#f1f5f9' }]}>
          <GradientText colors={['#64748b', '#334155']} style={vaultSharedStyles.metricValue}>
            {money(debit)}
          </GradientText>
          <Text style={vaultSharedStyles.metricLabel}>Debits</Text>
        </View>
        <View style={[vaultSharedStyles.metric, { backgroundColor: '#f1f5f9' }]}>
          <GradientText colors={['#64748b', '#334155']} style={vaultSharedStyles.metricValue}>
            {money(credit)}
          </GradientText>
          <Text style={vaultSharedStyles.metricLabel}>Credits</Text>
        </View>
        <View style={[vaultSharedStyles.metric, { backgroundColor: '#eef2ff' }]}>
          <GradientText colors={['#6366f1', '#8b5cf6']} style={vaultSharedStyles.metricValue}>
            {moneySigned(net)}
          </GradientText>
          <Text style={vaultSharedStyles.metricLabel}>Net Balance</Text>
        </View>
      </View>

      <View style={vaultSharedStyles.pairCard}>
        <View style={vaultSharedStyles.detailPair}>
          <Text style={vaultSharedStyles.detailKey}>Account Name</Text>
          <Text style={vaultSharedStyles.detailValue}>{item.name}</Text>
        </View>
        <View style={vaultSharedStyles.detailPair}>
          <Text style={vaultSharedStyles.detailKey}>Account Code</Text>
          <Text style={vaultSharedStyles.detailValue}>{item.account_code || '—'}</Text>
        </View>
        <View style={vaultSharedStyles.detailPair}>
          <Text style={vaultSharedStyles.detailKey}>Account Category</Text>
          <Text style={vaultSharedStyles.detailValue}>{formattedType}</Text>
        </View>
        <View style={vaultSharedStyles.detailPair}>
          <Text style={vaultSharedStyles.detailKey}>Currency</Text>
          <Text style={vaultSharedStyles.detailValue}>{item.currency || 'INR (₹)'}</Text>
        </View>
      </View>

      {/* Ledger statement transactions + date filter */}
      <View style={{ marginTop: 16 }}>
        <View style={styles.stmtHead}>
          <Text style={[vaultSharedStyles.detailHeading, { fontSize: 15 }]}>Recent Ledger Postings</Text>
          <View style={{ flexDirection: 'row', gap: 6 }}>
            <Button variant="secondary" size="xs" icon="print" label="Print" onPress={printStatement} />
            <Button variant="primary" size="xs" icon="download" label="PDF" onPress={exportStatementPdf} />
            {canManage ? (
              <>
                <Button variant="secondary" size="xs" icon="edit" label="Edit" onPress={() => setEditOpen(true)} />
                <Button variant="danger" size="xs" icon="trash" label="Delete" onPress={handleDelete} />
              </>
            ) : null}
          </View>
        </View>
        <View style={styles.dateRow}>
          <TextInput style={styles.dateInput} value={startDate} onChangeText={setStartDate} placeholder="From YYYY-MM-DD" placeholderTextColor="#94a3b8" />
          <TextInput style={styles.dateInput} value={endDate} onChangeText={setEndDate} placeholder="To YYYY-MM-DD" placeholderTextColor="#94a3b8" />
          <Button variant="secondary" size="xs" label="Filter" onPress={() => fetchStatement(startDate, endDate)} />
          {(startDate || endDate) ? (
            <Button variant="tint" size="xs" iconOnly icon="close" onPress={() => { setStartDate(''); setEndDate(''); fetchStatement('', ''); }} accessibilityLabel="Clear dates" />
          ) : null}
        </View>
        {loading ? (
          <ActivityIndicator size="small" color="#6366f1" style={{ marginTop: 10 }} />
        ) : transactions.length > 0 ? (
          <View style={styles.txContainer}>
            {transactions.slice(0, 10).map((tx, idx) => (
              <View key={`tx-${tx.id || idx}`} style={styles.txRow}>
                <View style={{ flex: 1 }}>
                  <Text style={styles.txNo}>{tx.transaction_no || `Txn #${tx.id}`}</Text>
                  <Text style={styles.txNarration} numberOfLines={1}>{tx.narration || tx.description || 'Posting'}</Text>
                  <Text style={styles.txDate}>{formatDate(tx.transaction_date)}</Text>
                </View>
                <View style={{ alignItems: 'flex-end' }}>
                  <Text style={[styles.txAmount, { color: tx.credited ? '#16a34a' : '#0f172a' }]}>
                    {money(tx.amount)}
                  </Text>
                  <Text style={styles.txType}>{tx.credited ? 'Credit' : 'Debit'}</Text>
                </View>
              </View>
            ))}
          </View>
        ) : (
          <Text style={[styles.hintText, { marginTop: 6 }]}>No recent ledger entries found for this period.</Text>
        )}
      </View>
      <CoaAccountModal visible={editOpen} mode="edit" initial={item} apiCall={apiCall} onClose={() => setEditOpen(false)} onSaved={onRefresh} />
    </View>
  );
}

const styles = StyleSheet.create({
  listItemSelected: {
    borderColor: '#6366f1',
    backgroundColor: '#f5f3ff',
  },
  hintCard: {
    marginTop: 6,
    marginBottom: 8,
    padding: 10,
    backgroundColor: '#f8fafc',
    borderRadius: 8,
    borderWidth: 1,
    borderColor: '#e2e8f0',
  },
  hintText: {
    color: '#64748b',
    fontSize: 11,
    lineHeight: 16,
  },
  txContainer: {
    backgroundColor: '#ffffff',
    borderRadius: 10,
    borderWidth: 1,
    borderColor: '#e2e8f0',
    marginTop: 8,
    overflow: 'hidden',
  },
  txRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    padding: 10,
    borderBottomWidth: 1,
    borderBottomColor: '#f1f5f9',
  },
  txNo: {
    fontSize: 12,
    fontWeight: '800',
    color: '#1e293b',
  },
  txNarration: {
    fontSize: 11,
    color: '#64748b',
    marginTop: 2,
  },
  txDate: {
    fontSize: 10,
    color: '#94a3b8',
    marginTop: 2,
  },
  txAmount: {
    fontSize: 12,
    fontWeight: '800',
  },
  txType: {
    fontSize: 10,
    fontWeight: '700',
    color: '#94a3b8',
    textTransform: 'uppercase',
  },
  stmtHead: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 },
  dateRow: { flexDirection: 'row', alignItems: 'center', gap: 6, marginBottom: 6 },
  dateInput: { flex: 1, height: 32, borderWidth: 1, borderColor: '#cbd5e1', borderRadius: 8, paddingHorizontal: 8, fontSize: 11, backgroundColor: '#fff', color: '#0f172a' },
  modalOverlay: { flex: 1, backgroundColor: 'rgba(15,23,42,0.55)', justifyContent: 'center', padding: 16 },
  modalCard: { backgroundColor: '#fff', borderRadius: 16, padding: 16, maxHeight: '85%' },
  modalHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 },
  modalTitle: { fontSize: 15, fontWeight: '900', color: '#0f172a' },
  fieldLabel: { fontSize: 10, fontWeight: '800', color: '#64748b', marginBottom: 4, letterSpacing: 0.5 },
  fieldInput: { height: 38, borderWidth: 1, borderColor: '#cbd5e1', borderRadius: 10, paddingHorizontal: 10, fontSize: 12.5, backgroundColor: '#f8fafc', color: '#0f172a' },
  modalActions: { flexDirection: 'row', gap: 8, marginTop: 12 },
});

export default { Row, Detail };
