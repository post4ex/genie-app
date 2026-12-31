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
import { buildTallyStatementHtml } from '../../utils/tallyPrint';
import { money, moneySigned, formatDate, vaultSharedStyles } from './vaultShared';

const periodDates = (periodKey) => {
  const now = new Date();
  const y = now.getFullYear();
  const sy = now.getMonth() < 3 ? y - 1 : y;
  if (periodKey === 'THIS_MONTH') {
    return {
      start: `${y}-${String(now.getMonth() + 1).padStart(2, '0')}-01`,
      end: now.toISOString().slice(0, 10),
    };
  }
  if (periodKey === 'CFY') return { start: `${sy}-04-01`, end: `${sy + 1}-03-31` };
  if (periodKey === 'PFY') return { start: `${sy - 1}-04-01`, end: `${sy}-03-31` };
  return { start: '', end: '' };
};

export function Row({ item, isSelected, onSelect }) {
  const code = String(item.bank_code || item.account_code || item.code || item.id || '');
  const t = String(item.account_type || '').toUpperCase();
  const isCash = item.is_cash || t.includes('CASH') || code === '3002' || code === '3003';
  const bal = Number(item.balance ?? item.net ?? 0);
  const accNo = item.account_no || item.accountNumber || '';
  const masked = accNo ? `A/c ****${String(accNo).slice(-4)}` : '';
  const isInactive = String(item.status || 'ACTIVE').toUpperCase() === 'INACTIVE';

  return (
    <ListItem
      key={`bc-${code || item.name}`}
      title={`${item.bank_name || item.account_name || item.name}${item.is_primary ? ' ★' : ''}`}
      subtitle={[
        `${code}${item.branch_code ? ` · ${item.branch_code}` : ''}${isInactive ? ' · INACTIVE' : ''}`,
        [masked, item.ifsc ? `IFSC ${item.ifsc}` : ''].filter(Boolean).join(' · ') || (isCash ? 'Liquid Cash Desk' : 'Operating Bank A/C'),
      ].filter(Boolean)}
      status={isInactive ? 'pending' : 'active'}
      trailing={(
        <View style={vaultSharedStyles.trailingRight}>
          <Text style={[vaultSharedStyles.amountText, { color: bal < 0 ? '#b91c1c' : '#16a34a' }]}>
            {moneySigned(bal)}
          </Text>
          <Text style={vaultSharedStyles.amountMuted}>{t || (isCash ? 'CASH' : 'BANK')}</Text>
        </View>
      )}
      onPress={onSelect}
      style={isSelected ? styles.listItemSelected : undefined}
    />
  );
}

export function Detail({
  item,
  apiCall,
  onRefresh,
  branch = 'MAIN',
  role = 'MANAGER',
  onOpenContra,
  onEditBank,
}) {
  const [period, setPeriod] = useState('CFY');
  const [statement, setStatement] = useState(null);
  const [loading, setLoading] = useState(false);
  const [acting, setActing] = useState(false);

  const code = String(item.bank_code || item.account_code || item.code || item.id || '').trim();
  const t = String(item.account_type || '').toUpperCase();
  const isCash = item.is_cash || t.includes('CASH') || code === '3002' || code === '3003' || code === 'CASH_IN_HAND' || code === 'PETTY_CASH';
  const isBank = !isCash;
  const glCode = isBank ? '3001' : (code === '3002' || code === 'PETTY_CASH' ? '3002' : '3003');
  const entityCode = isBank ? code : '';
  const bal = Number(item.balance ?? item.net ?? 0);
  const isInactive = String(item.status || 'ACTIVE').toUpperCase() === 'INACTIVE';
  const canEdit = (ROLE_LEVELS[String(role || '').toUpperCase()] || 0) >= ROLE_LEVELS.ACCOUNTANT;

  useEffect(() => {
    let cancelled = false;
    if (apiCall) {
      setLoading(true);
      const { start, end } = periodDates(period);
      const qs = new URLSearchParams();
      if (branch && branch !== 'ALL') qs.set('branch_code', branch);
      if (entityCode) qs.set('entity_code', entityCode);
      if (start) qs.set('start_date', start);
      if (end) qs.set('end_date', end);
      apiCall(`/api/accounting/accounts/${encodeURIComponent(glCode)}/statement?${qs.toString()}`)
        .then((res) => {
          if (!cancelled) setStatement(res?.statement || res);
        })
        .catch(() => {
          if (!cancelled) setStatement(null);
        })
        .finally(() => {
          if (!cancelled) setLoading(false);
        });
    }
    return () => { cancelled = true; };
  }, [code, glCode, entityCode, branch, period]);

  const transactions = useMemo(() => {
    const raw = statement?.lines || statement?.entries || statement?.transactions || [];
    return Array.isArray(raw) ? raw : [];
  }, [statement]);

  const totalInflows = Number(statement?.total_debit ?? transactions.reduce((s, tx) => s + Number(tx.debit || 0), 0));
  const totalOutflows = Number(statement?.total_credit ?? transactions.reduce((s, tx) => s + Number(tx.credit || 0), 0));
  const closingBal = statement?.closing_balance != null ? Number(statement.closing_balance) : bal;

  const handleToggleStatus = () => {
    if (!code || !isBank) return;
    Alert.alert(
      isInactive ? 'Activate Bank Account' : 'Deactivate / Delete Bank Account',
      isInactive
        ? `Reactivate bank account ${item.bank_name || item.name} (${code})?`
        : `Deactivate ${item.bank_name || item.name} (${code})? Accounts with zero transactions will be deleted; accounts with history will be archived.`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: isInactive ? 'Activate' : 'Confirm',
          style: isInactive ? 'default' : 'destructive',
          onPress: async () => {
            setActing(true);
            try {
              if (isInactive) {
                await apiCall(`/api/accounting/bank-accounts/${encodeURIComponent(code)}/status?status=ACTIVE`, 'PATCH', {});
              } else {
                await apiCall(`/api/accounting/bank-accounts/${encodeURIComponent(code)}`, 'DELETE');
              }
              Alert.alert('Updated', `Bank account ${code} ${isInactive ? 'activated' : 'updated'}.`);
              if (onRefresh) onRefresh();
            } catch (err) {
              Alert.alert('Error', err?.message || 'Failed to update bank account');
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
      <Text style={vaultSharedStyles.detailHeading}>{item.bank_name || item.account_name || item.name}</Text>
      <Text style={vaultSharedStyles.detailDescription}>
        {isBank ? `Bank Account · Code ${code} · GL #3001` : `Liquid Cash Desk · GL #${glCode}`}
        {item.is_primary ? ' · ★ Primary Remittance' : ''}
        {isInactive ? ' · INACTIVE' : ''}
      </Text>

      {canEdit ? (
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 10, marginBottom: 4 }}>
          {onOpenContra ? (
            <Button
              variant="primary"
              size="sm"
              icon="forward"
              label="Contra Transfer"
              onPress={() => onOpenContra(item)}
              style={{ flex: 1, minWidth: 120 }}
            />
          ) : null}
          {isBank && onEditBank ? (
            <Button
              variant="secondary"
              size="sm"
              icon="edit"
              label="Edit"
              onPress={() => onEditBank(item)}
              style={{ flex: 0.7, minWidth: 75 }}
            />
          ) : null}
          {isBank ? (
            <Button
              variant="secondary"
              size="sm"
              label={isInactive ? 'Activate' : 'Deactivate'}
              disabled={acting}
              onPress={handleToggleStatus}
              style={{ flex: 0.9, minWidth: 90 }}
            />
          ) : null}
        </View>
      ) : null}

      <View style={vaultSharedStyles.metricGrid}>
        <View style={[vaultSharedStyles.metric, { backgroundColor: closingBal >= 0 ? '#f0fdf4' : '#fef2f2' }]}>
          <GradientText
            colors={closingBal >= 0 ? ['#16a34a', '#22c55e'] : ['#dc2626', '#ef4444']}
            style={vaultSharedStyles.metricValue}
          >
            {moneySigned(closingBal)}
          </GradientText>
          <Text style={vaultSharedStyles.metricLabel}>Available Balance</Text>
        </View>
        <View style={[vaultSharedStyles.metric, { backgroundColor: '#eff6ff' }]}>
          <GradientText colors={['#1d4ed8', '#3b82f6']} style={vaultSharedStyles.metricValue}>
            {money(totalInflows)}
          </GradientText>
          <Text style={vaultSharedStyles.metricLabel}>Inflows (Dr)</Text>
        </View>
      </View>
      <View style={[vaultSharedStyles.metricGrid, { marginTop: 8 }]}>
        <View style={[vaultSharedStyles.metric, { backgroundColor: '#fffbeb' }]}>
          <GradientText colors={['#d97706', '#f59e0b']} style={vaultSharedStyles.metricValue}>
            {money(totalOutflows)}
          </GradientText>
          <Text style={vaultSharedStyles.metricLabel}>Outflows (Cr)</Text>
        </View>
        <View style={[vaultSharedStyles.metric, { backgroundColor: '#f8fafc' }]}>
          <GradientText colors={['#334155', '#64748b']} style={vaultSharedStyles.metricValue}>
            {glCode}
          </GradientText>
          <Text style={vaultSharedStyles.metricLabel}>GL Control</Text>
        </View>
      </View>

      <View style={vaultSharedStyles.pairCard}>
        <View style={vaultSharedStyles.detailPair}>
          <Text style={vaultSharedStyles.detailKey}>Account Name</Text>
          <Text style={vaultSharedStyles.detailValue}>{item.bank_name || item.account_name || item.name}</Text>
        </View>
        <View style={vaultSharedStyles.detailPair}>
          <Text style={vaultSharedStyles.detailKey}>Sub-Ledger / Code</Text>
          <Text style={vaultSharedStyles.detailValue}>{code}</Text>
        </View>
        {isBank ? (
          <>
            <View style={vaultSharedStyles.detailPair}>
              <Text style={vaultSharedStyles.detailKey}>Account Number</Text>
              <Text style={vaultSharedStyles.detailValue}>{item.account_no || item.accountNumber || '—'}</Text>
            </View>
            <View style={vaultSharedStyles.detailPair}>
              <Text style={vaultSharedStyles.detailKey}>IFSC Code</Text>
              <Text style={vaultSharedStyles.detailValue}>{item.ifsc || '—'}</Text>
            </View>
            <View style={vaultSharedStyles.detailPair}>
              <Text style={vaultSharedStyles.detailKey}>UPI ID</Text>
              <Text style={vaultSharedStyles.detailValue}>{item.upi_id || '—'}</Text>
            </View>
            <View style={vaultSharedStyles.detailPair}>
              <Text style={vaultSharedStyles.detailKey}>Account Type</Text>
              <Text style={vaultSharedStyles.detailValue}>{t || 'CURRENT'}</Text>
            </View>
          </>
        ) : null}
        <View style={vaultSharedStyles.detailPair}>
          <Text style={vaultSharedStyles.detailKey}>Branch Binding</Text>
          <Text style={vaultSharedStyles.detailValue}>{item.branch_code || branch || 'ALL'}</Text>
        </View>
        <View style={vaultSharedStyles.detailPair}>
          <Text style={vaultSharedStyles.detailKey}>Status</Text>
          <Text style={[vaultSharedStyles.detailValue, { color: isInactive ? '#b91c1c' : '#16a34a', fontWeight: '800' }]}>
            {isInactive ? 'INACTIVE (ARCHIVED)' : 'ACTIVE'}
          </Text>
        </View>
      </View>

      {/* Period pills matching web vault-accounts.js */}
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: 12, marginBottom: 8 }}>
        {(() => {
          const now = new Date();
          const fyStartYear = now.getMonth() >= 3 ? now.getFullYear() : now.getFullYear() - 1;
          const cfyLabel = `CFY ${String(fyStartYear).slice(-2)}-${String(fyStartYear + 1).slice(-2)}`;
          const pfyLabel = `PFY ${String(fyStartYear - 1).slice(-2)}-${String(fyStartYear).slice(-2)}`;
          return [
            ['THIS_MONTH', 'This Month'],
            ['CFY', cfyLabel],
            ['PFY', pfyLabel],
            ['ALL', 'All Time'],
          ];
        })().map(([k, lbl]) => {
          const active = period === k;
          return (
            <TouchableOpacity
              key={k}
              style={[styles.periodChip, active && styles.periodChipActive]}
              onPress={() => setPeriod(k)}
            >
              <Text style={[styles.periodChipText, active && styles.periodChipTextActive]}>{lbl}</Text>
            </TouchableOpacity>
          );
        })}
      </View>

      <TallyPrintBar
        title={`Treasury Statement - ${item.bank_name || item.name}`}
        fileName={`account_${code || 'treasury'}.pdf`}
        buildHtml={() => buildTallyStatementHtml({
          title: isBank ? 'BANK BOOK STATEMENT' : 'CASH BOOK STATEMENT',
          subtitle: `${item.bank_name || item.name} (${code})`,
          metaPairs: [
            ['Account', `${item.bank_name || item.name} (${code})`],
            ['Opening Balance', moneySigned(Number(statement?.opening_balance ?? 0))],
            ['Inflows (Dr)', money(totalInflows)],
            ['Outflows (Cr)', money(totalOutflows)],
            ['Closing Balance', moneySigned(closingBal)],
          ],
          columns: [
            { label: 'Date' },
            { label: 'Voucher #' },
            { label: 'Type' },
            { label: 'Narration' },
            { label: 'Debit (In)', align: 'right' },
            { label: 'Credit (Out)', align: 'right' },
            { label: 'Balance', align: 'right' },
          ],
          rows: transactions.map((tx) => [
            formatDate(tx.doc_date || tx.transaction_date || tx.date),
            tx.doc_no || tx.transaction_no || '—',
            tx.doc_type || tx.transaction_type || '—',
            tx.narration || tx.memo || '—',
            Number(tx.debit || 0) > 0 ? money(tx.debit) : '—',
            Number(tx.credit || 0) > 0 ? money(tx.credit) : '—',
            moneySigned(Number(tx.running_balance ?? tx.balance ?? 0)),
          ]),
        })}
      />

      <View style={{ marginTop: 14 }}>
        <Text style={[vaultSharedStyles.detailHeading, { fontSize: 15 }]}>
          Ledger Postings ({transactions.length})
        </Text>
        {loading ? (
          <ActivityIndicator size="small" color="#1d4ed8" style={{ marginTop: 10 }} />
        ) : transactions.length > 0 ? (
          <View style={styles.txContainer}>
            {transactions.map((tx, idx) => {
              const dr = Number(tx.debit || 0);
              const cr = Number(tx.credit || 0);
              return (
                <View key={`tx-${tx.id || tx.doc_no || idx}`} style={styles.txRow}>
                  <View style={{ flex: 1, paddingRight: 8 }}>
                    <Text style={styles.txNo}>{tx.doc_no || tx.transaction_no || `Txn #${tx.id}`}</Text>
                    <Text style={styles.txNarration} numberOfLines={2}>{tx.narration || tx.memo || tx.description || 'Posting'}</Text>
                    <Text style={styles.txDate}>{formatDate(tx.doc_date || tx.transaction_date || tx.date)}</Text>
                  </View>
                  <View style={{ alignItems: 'flex-end' }}>
                    {dr > 0 ? (
                      <Text style={[styles.txAmount, { color: '#16a34a' }]}>+{money(dr)} Dr</Text>
                    ) : cr > 0 ? (
                      <Text style={[styles.txAmount, { color: '#dc2626' }]}>-{money(cr)} Cr</Text>
                    ) : (
                      <Text style={[styles.txAmount, { color: '#0f172a' }]}>{money(tx.amount || 0)}</Text>
                    )}
                    <Text style={styles.txType}>{tx.doc_type || (tx.credited ? 'Credit' : 'Debit')}</Text>
                  </View>
                </View>
              );
            })}
          </View>
        ) : (
          <Text style={styles.emptyTx}>No ledger postings in this period.</Text>
        )}
      </View>
    </View>
  );
}

export function BankAccountModal({
  visible = false,
  mode = 'add',
  initial = null,
  onClose,
  apiCall,
  onSaved,
  activeBranch = 'ALL',
}) {
  const isEdit = mode === 'edit';
  const [bankName, setBankName] = useState('');
  const [accountNo, setAccountNo] = useState('');
  const [bankCode, setBankCode] = useState('');
  const [codeTouched, setCodeTouched] = useState(false);
  const [ifsc, setIfsc] = useState('');
  const [accountType, setAccountType] = useState('CURRENT');
  const [branchCode, setBranchCode] = useState(activeBranch || 'ALL');
  const [upiId, setUpiId] = useState('');
  const [isPrimary, setIsPrimary] = useState(false);
  const [status, setStatus] = useState('ACTIVE');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!visible) return;
    if (isEdit && initial) {
      setBankName(initial.bank_name || initial.name || '');
      setAccountNo(initial.account_no || initial.accountNumber || '');
      setBankCode(initial.bank_code || initial.code || '');
      setCodeTouched(true);
      setIfsc(initial.ifsc || '');
      setAccountType(String(initial.account_type || 'CURRENT').toUpperCase());
      setBranchCode(initial.branch_code || 'ALL');
      setUpiId(initial.upi_id || '');
      setIsPrimary(!!initial.is_primary);
      setStatus(String(initial.status || 'ACTIVE').toUpperCase());
    } else {
      setBankName('');
      setAccountNo('');
      setBankCode('');
      setCodeTouched(false);
      setIfsc('');
      setAccountType('CURRENT');
      setBranchCode(activeBranch || 'ALL');
      setUpiId('');
      setIsPrimary(false);
      setStatus('ACTIVE');
    }
  }, [visible, isEdit, initial, activeBranch]);

  useEffect(() => {
    if (isEdit || codeTouched) return;
    const initials = String(bankName || '').trim().split(/\s+/).map((w) => w[0] || '').join('').toUpperCase().slice(0, 4);
    const tail = String(accountNo || '').replace(/\D/g, '').slice(-4);
    if (initials || tail) setBankCode(`${initials || 'BNK'}${tail}`);
  }, [bankName, accountNo, isEdit, codeTouched]);

  const handleSubmit = async () => {
    if (!bankName.trim() || !accountNo.trim() || !bankCode.trim() || !ifsc.trim()) {
      Alert.alert('Validation', 'Bank Name, Account Number, Bank Code, and IFSC Code are required.');
      return;
    }
    setSaving(true);
    try {
      if (isEdit) {
        await apiCall(`/api/accounting/bank-accounts/${encodeURIComponent(bankCode.trim())}`, 'PUT', {
          bank_name: bankName.trim(),
          account_no: accountNo.trim(),
          ifsc: ifsc.trim().toUpperCase(),
          branch_code: branchCode.trim().toUpperCase() || 'ALL',
          account_type: accountType,
          upi_id: upiId.trim(),
          status,
          is_primary: isPrimary,
        });
      } else {
        await apiCall('/api/accounting/bank-accounts', 'POST', {
          bank_code: bankCode.trim().toUpperCase(),
          bank_name: bankName.trim(),
          account_no: accountNo.trim(),
          ifsc: ifsc.trim().toUpperCase(),
          branch_code: branchCode.trim().toUpperCase() || 'ALL',
          account_type: accountType,
          upi_id: upiId.trim(),
          is_primary: isPrimary,
        });
      }
      Alert.alert('Saved', `Bank account ${bankCode.trim().toUpperCase()} ${isEdit ? 'updated' : 'created'}.`);
      if (onSaved) onSaved();
      if (onClose) onClose();
    } catch (err) {
      Alert.alert('Error', err?.message || 'Failed to save bank account');
    } finally {
      setSaving(false);
    }
  };

  if (!visible) return null;

  return (
    <SheetModal
      visible={visible}
      onClose={onClose}
      title={isEdit ? 'Edit Bank Account' : 'New Bank Account'}
      subtitle="GL #3001 Sub-Ledger · Remittance Ready"
      icon="bank-outline"
      colors={['#1d4ed8', '#3b82f6']}
      footer={(
        <>
          <Button variant="secondary" label="Cancel" onPress={onClose} style={{ flex: 1 }} />
          <Button
            variant="primary"
            icon="check"
            label={saving ? 'Saving…' : (isEdit ? 'Save Changes' : 'Create Bank')}
            disabled={saving}
            onPress={handleSubmit}
            style={{ flex: 1.4 }}
          />
        </>
      )}
    >
      <View style={styles.fieldGroup}>
        <Text style={styles.fieldLabel}>Bank Name *</Text>
        <TextInput value={bankName} onChangeText={setBankName} placeholder="e.g. HDFC Bank Ltd" placeholderTextColor="#94a3b8" style={styles.input} />
      </View>

      <View style={{ flexDirection: 'row', gap: 10 }}>
        <View style={[styles.fieldGroup, { flex: 1.2 }]}>
          <Text style={styles.fieldLabel}>Account Number *</Text>
          <TextInput value={accountNo} onChangeText={setAccountNo} keyboardType="number-pad" placeholder="Account #" placeholderTextColor="#94a3b8" style={styles.input} />
        </View>
        <View style={[styles.fieldGroup, { flex: 1 }]}>
          <Text style={styles.fieldLabel}>Bank Code *</Text>
          <TextInput
            value={bankCode}
            onChangeText={(v) => { setCodeTouched(true); setBankCode(v.toUpperCase()); }}
            editable={!isEdit}
            placeholder="HDFC1234"
            placeholderTextColor="#94a3b8"
            style={[styles.input, isEdit && { backgroundColor: '#e2e8f0', color: '#475569' }]}
          />
        </View>
      </View>

      <View style={{ flexDirection: 'row', gap: 10 }}>
        <View style={[styles.fieldGroup, { flex: 1 }]}>
          <Text style={styles.fieldLabel}>IFSC Code *</Text>
          <TextInput value={ifsc} onChangeText={(v) => setIfsc(v.toUpperCase())} autoCapitalize="characters" placeholder="HDFC0000123" placeholderTextColor="#94a3b8" style={styles.input} />
        </View>
        <View style={[styles.fieldGroup, { flex: 0.9 }]}>
          <Text style={styles.fieldLabel}>Branch</Text>
          <TextInput value={branchCode} onChangeText={(v) => setBranchCode(v.toUpperCase())} autoCapitalize="characters" placeholder="ALL" placeholderTextColor="#94a3b8" style={styles.input} />
        </View>
      </View>

      <View style={styles.fieldGroup}>
        <Text style={styles.fieldLabel}>Account Type</Text>
        <View style={{ flexDirection: 'row', gap: 8 }}>
          {['CURRENT', 'SAVINGS', 'OVERDRAFT'].map((at) => {
            const active = accountType === at;
            return (
              <TouchableOpacity
                key={at}
                style={[styles.periodChip, { flex: 1, alignItems: 'center' }, active && styles.periodChipActive]}
                onPress={() => setAccountType(at)}
              >
                <Text style={[styles.periodChipText, active && styles.periodChipTextActive]}>{at}</Text>
              </TouchableOpacity>
            );
          })}
        </View>
      </View>

      <View style={styles.fieldGroup}>
        <Text style={styles.fieldLabel}>UPI ID (Optional)</Text>
        <TextInput value={upiId} onChangeText={setUpiId} placeholder="post4ex@hdfcbank" placeholderTextColor="#94a3b8" style={styles.input} />
      </View>

      <TouchableOpacity
        style={{ flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 10 }}
        onPress={() => setIsPrimary((v) => !v)}
        activeOpacity={0.75}
      >
        <View style={[styles.checkbox, isPrimary && styles.checkboxActive]}>
          {isPrimary ? <Icon name="check" size={12} color="#fff" /> : null}
        </View>
        <Text style={{ fontSize: 12, fontWeight: '800', color: '#334155' }}>Set as Primary Remittance Bank Account</Text>
      </TouchableOpacity>
    </SheetModal>
  );
}

export function BankContraModal({
  visible = false,
  initialAccount = null,
  bankAccounts = [],
  onClose,
  apiCall,
  onSaved,
  activeBranch = 'MAIN',
}) {
  const todayIso = useMemo(() => new Date().toISOString().slice(0, 10), []);
  const [workflow, setWorkflow] = useState('CASH_TO_BANK');
  const [fromAccount, setFromAccount] = useState('CASH_IN_HAND');
  const [toAccount, setToAccount] = useState('');
  const [amount, setAmount] = useState('');
  const [docDate, setDocDate] = useState(todayIso);
  const [refNo, setRefNo] = useState('');
  const [narration, setNarration] = useState('');
  const [datePickerOpen, setDatePickerOpen] = useState(false);
  const [saving, setSaving] = useState(false);

  const bankOpts = useMemo(() => (
    (bankAccounts || [])
      .filter((a) => {
        const code = String(a.bank_code || a.account_code || a.code || '');
        const t = String(a.account_type || '').toUpperCase();
        return !t.includes('CASH') && code !== '3002' && code !== '3003';
      })
      .map((a) => {
        const code = String(a.bank_code || a.account_code || a.code || '').trim();
        const name = String(a.bank_name || a.name || code).trim();
        return { value: code, label: `${name} (${code})` };
      })
  ), [bankAccounts]);

  useEffect(() => {
    if (!visible) return;
    const initCode = String(initialAccount?.bank_code || initialAccount?.account_code || initialAccount?.code || '');
    const firstBank = bankOpts[0]?.value || 'PUNB0410';
    const isInitBank = initCode && initCode !== '3002' && initCode !== '3003';
    if (initCode === '3002' || initCode === 'PETTY_CASH') {
      setWorkflow('BANK_TO_PETTY');
      setFromAccount(firstBank);
      setToAccount('PETTY_CASH');
    } else if (isInitBank) {
      setWorkflow('CASH_TO_BANK');
      setFromAccount('CASH_IN_HAND');
      setToAccount(initCode);
    } else {
      setWorkflow('CASH_TO_BANK');
      setFromAccount('CASH_IN_HAND');
      setToAccount(firstBank);
    }
    setAmount('');
    setDocDate(new Date().toISOString().slice(0, 10));
    setRefNo('');
    setNarration('');
  }, [visible, initialAccount, bankOpts]);

  const switchWorkflow = (wf) => {
    setWorkflow(wf);
    const firstBank = bankOpts[0]?.value || 'PUNB0410';
    const secondBank = bankOpts[1]?.value || firstBank;
    if (wf === 'CASH_TO_BANK') {
      setFromAccount('CASH_IN_HAND');
      setToAccount(firstBank);
    } else if (wf === 'BANK_TO_PETTY') {
      setFromAccount(firstBank);
      setToAccount('PETTY_CASH');
    } else {
      setFromAccount(firstBank);
      setToAccount(secondBank);
    }
  };

  const fromOptions = useMemo(() => (
    workflow === 'CASH_TO_BANK'
      ? [{ value: 'CASH_IN_HAND', label: 'Cash In Hand (#3003)' }]
      : bankOpts
  ), [workflow, bankOpts]);

  const toOptions = useMemo(() => (
    workflow === 'BANK_TO_PETTY'
      ? [{ value: 'PETTY_CASH', label: 'Petty Cash (#3002)' }]
      : bankOpts
  ), [workflow, bankOpts]);

  const handleSubmit = async () => {
    const amt = Number(amount || 0);
    if (!(amt > 0)) {
      Alert.alert('Validation', 'Amount must be greater than 0.');
      return;
    }
    if (!fromAccount || !toAccount || fromAccount === toAccount) {
      Alert.alert('Validation', 'From and To accounts must be different.');
      return;
    }
    setSaving(true);
    try {
      const res = await apiCall('/api/accounting/contra', 'POST', {
        from_account: fromAccount,
        to_account: toAccount,
        amount: Number(amt.toFixed(2)),
        doc_date: docDate || todayIso,
        branch_code: activeBranch || 'MAIN',
        ref_no: refNo.trim() || undefined,
        narration: narration.trim() || `Contra transfer ${fromAccount} -> ${toAccount}`,
        metadata: { workflow },
      });
      Alert.alert('Transferred', `Contra voucher ${res?.doc_no || ''} posted successfully.`);
      if (onSaved) onSaved(res);
      if (onClose) onClose();
    } catch (err) {
      Alert.alert('Error', err?.message || 'Failed to post contra transfer');
    } finally {
      setSaving(false);
    }
  };

  if (!visible) return null;

  return (
    <SheetModal
      visible={visible}
      onClose={onClose}
      title="Contra Transfer"
      subtitle={`Branch: ${activeBranch || 'MAIN'} · Cash / Bank Transfer`}
      icon="forward"
      colors={['#0284c7', '#38bdf8']}
      footer={(
        <>
          <Button variant="secondary" label="Cancel" onPress={onClose} style={{ flex: 1 }} />
          <Button
            variant="primary"
            icon="check"
            label={saving ? 'Posting…' : 'Post Contra'}
            disabled={saving}
            onPress={handleSubmit}
            style={{ flex: 1.4 }}
          />
        </>
      )}
    >
      <View style={styles.fieldGroup}>
        <Text style={styles.fieldLabel}>Transfer Type</Text>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
          {[
            ['CASH_TO_BANK', 'Cash → Bank'],
            ['BANK_TO_PETTY', 'Bank → Petty Cash'],
            ['BANK_TO_BANK', 'Bank → Bank'],
          ].map(([wf, lbl]) => {
            const active = workflow === wf;
            return (
              <TouchableOpacity
                key={wf}
                style={[styles.periodChip, active && styles.periodChipActive]}
                onPress={() => switchWorkflow(wf)}
              >
                <Text style={[styles.periodChipText, active && styles.periodChipTextActive]}>{lbl}</Text>
              </TouchableOpacity>
            );
          })}
        </View>
      </View>

      <View style={styles.fieldGroup}>
        <Text style={styles.fieldLabel}>From Account (Credit) *</Text>
        <Dropdown value={fromAccount} options={fromOptions} onChange={setFromAccount} />
      </View>

      <View style={styles.fieldGroup}>
        <Text style={styles.fieldLabel}>To Account (Debit) *</Text>
        <Dropdown value={toAccount} options={toOptions} onChange={setToAccount} />
      </View>

      <View style={{ flexDirection: 'row', gap: 10 }}>
        <View style={[styles.fieldGroup, { flex: 1 }]}>
          <Text style={styles.fieldLabel}>Amount (₹) *</Text>
          <TextInput value={amount} onChangeText={setAmount} keyboardType="decimal-pad" placeholder="0.00" placeholderTextColor="#94a3b8" style={styles.input} />
        </View>
        <View style={[styles.fieldGroup, { flex: 1 }]}>
          <Text style={styles.fieldLabel}>Transfer Date *</Text>
          <TouchableOpacity
            style={[styles.input, { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }]}
            onPress={() => setDatePickerOpen(true)}
            activeOpacity={0.75}
          >
            <Text style={{ fontSize: 13, fontWeight: '700', color: '#0f172a' }}>{docDate}</Text>
            <Icon name="calendar" size={14} color="#0284c7" />
          </TouchableOpacity>
        </View>
      </View>

      <View style={styles.fieldGroup}>
        <Text style={styles.fieldLabel}>Ref / Deposit Slip / UTR #</Text>
        <TextInput value={refNo} onChangeText={setRefNo} placeholder="Optional slip or UTR #" placeholderTextColor="#94a3b8" style={styles.input} />
      </View>

      <View style={styles.fieldGroup}>
        <Text style={styles.fieldLabel}>Narration</Text>
        <TextInput value={narration} onChangeText={setNarration} placeholder="Cash deposit / bank transfer…" placeholderTextColor="#94a3b8" style={styles.input} />
      </View>

      <DatePickerModal
        visible={datePickerOpen}
        value={docDate}
        onChange={(d) => { setDocDate(d); setDatePickerOpen(false); }}
        onClose={() => setDatePickerOpen(false)}
        colors={['#0284c7', '#38bdf8']}
      />
    </SheetModal>
  );
}

const styles = StyleSheet.create({
  listItemSelected: {
    borderColor: '#1d4ed8',
    backgroundColor: '#eff6ff',
  },
  periodChip: {
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: '#cbd5e1',
    backgroundColor: '#f8fafc',
  },
  periodChipActive: { borderColor: '#1d4ed8', backgroundColor: '#eff6ff' },
  periodChipText: { fontSize: 11, fontWeight: '700', color: '#475569' },
  periodChipTextActive: { color: '#1d4ed8', fontWeight: '900' },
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
  txNo: { fontSize: 12, fontWeight: '800', color: '#1e293b' },
  txNarration: { fontSize: 11, color: '#64748b', marginTop: 2 },
  txDate: { fontSize: 10, color: '#94a3b8', marginTop: 2 },
  txAmount: { fontSize: 12, fontWeight: '800' },
  txType: { fontSize: 10, fontWeight: '700', color: '#94a3b8', textTransform: 'uppercase' },
  emptyTx: { color: '#64748b', fontSize: 11.5, marginTop: 6 },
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
  checkboxActive: { borderColor: '#1d4ed8', backgroundColor: '#1d4ed8' },
});

export default { Row, Detail, BankAccountModal, BankContraModal };
