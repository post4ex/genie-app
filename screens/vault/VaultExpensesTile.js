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
import { buildTallyStatementHtml, buildVoucherHtmlWithFetch } from '../../utils/tallyPrint';
import { money, moneySigned, formatDate, vaultSharedStyles } from './vaultShared';
import { DocEntries, DocStatusBadge, VoidDocument, docStatus } from './VaultLedgerTiles';

const formatDrCr = (val) => {
  const n = Number(val || 0);
  if (Math.abs(n) < 0.005) return '₹0.00';
  return `${money(Math.abs(n))} ${n >= 0 ? 'Dr' : 'Cr'}`;
};

// ── 1. PETTY CASH & WALLET ───────────────────────────────────────────────────
export function PettyCashRow({ item, isSelected, onSelect }) {
  const bal = Number(item.balance ?? item.current_balance ?? 0);
  const code = item.gl_account_code || item.account_code || item.code || '3002';

  return (
    <ListItem
      key={`pc-${code}-${item.id || item.name}`}
      title={item.bank_name || item.account_name || item.name || 'Petty Cash'}
      subtitle={`GL #${code}${item.branch_code ? ` · Branch ${item.branch_code}` : ''}`}
      status="active"
      trailing={(
        <View style={vaultSharedStyles.trailingRight}>
          <Text style={[vaultSharedStyles.amountText, { color: bal >= 0 ? '#16a34a' : '#dc2626' }]}>
            {moneySigned(bal)}
          </Text>
          <Text style={vaultSharedStyles.amountMuted}>cash balance</Text>
        </View>
      )}
      onPress={onSelect}
      style={isSelected ? styles.listItemSelected : undefined}
    />
  );
}

export function PettyCashDetail({ item, apiCall, branch = 'MAIN', onOpenContra, role = 'STAFF' }) {
  const [statement, setStatement] = useState(null);
  const [loading, setLoading] = useState(false);
  const canContra = (ROLE_LEVELS[String(role || '').toUpperCase()] || 0) >= ROLE_LEVELS.ACCOUNTANT;

  const glCode = String(item.gl_account_code || item.account_code || (String(item.code || '').includes('3003') ? '3003' : '3002'));
  const title = item.bank_name || item.account_name || item.name || (glCode === '3002' ? 'Petty Cash' : 'Cash In Hand');

  useEffect(() => {
    let cancelled = false;
    if (apiCall) {
      setLoading(true);
      const qs = new URLSearchParams();
      if (branch && branch !== 'ALL') qs.set('branch_code', branch);
      apiCall(`/api/accounting/accounts/${encodeURIComponent(glCode)}/statement?${qs.toString()}`)
        .then((res) => { if (!cancelled) setStatement(res?.statement || res); })
        .catch(() => { if (!cancelled) setStatement(null); })
        .finally(() => { if (!cancelled) setLoading(false); });
    }
    return () => { cancelled = true; };
  }, [glCode, branch]);

  const txns = useMemo(() => {
    const raw = statement?.lines || statement?.entries || statement?.transactions || [];
    return Array.isArray(raw) ? raw : [];
  }, [statement]);

  const totalIn = Number(statement?.total_debit ?? txns.reduce((s, t) => s + Number(t.debit || 0), 0));
  const totalOut = Number(statement?.total_credit ?? txns.reduce((s, t) => s + Number(t.credit || 0), 0));
  const netBal = statement?.closing_balance != null
    ? Number(statement.closing_balance)
    : Number(item.balance ?? item.current_balance ?? 0);

  return (
    <View style={vaultSharedStyles.detailBody}>
      <Text style={vaultSharedStyles.detailHeading}>{title}</Text>
      <Text style={vaultSharedStyles.detailDescription}>
        GL #{glCode} · Liquid Cash & Petty Cash Ledger · Branch {branch || 'MAIN'}
      </Text>

      {canContra && onOpenContra ? (
        <Button
          variant="primary"
          size="sm"
          icon="forward"
          label="Top-Up / Contra Transfer"
          onPress={() => onOpenContra({ ...item, bank_code: glCode === '3002' ? 'PETTY_CASH' : 'CASH_IN_HAND', account_code: glCode })}
          style={{ marginTop: 10 }}
        />
      ) : null}

      <View style={vaultSharedStyles.metricGrid}>
        <View style={[vaultSharedStyles.metric, { backgroundColor: '#f0fdf4' }]}>
          <GradientText colors={['#16a34a', '#22c55e']} style={vaultSharedStyles.metricValue}>{money(totalIn)}</GradientText>
          <Text style={vaultSharedStyles.metricLabel}>Total Inflow (Dr)</Text>
        </View>
        <View style={[vaultSharedStyles.metric, { backgroundColor: '#fef2f2' }]}>
          <GradientText colors={['#dc2626', '#ef4444']} style={vaultSharedStyles.metricValue}>{money(totalOut)}</GradientText>
          <Text style={vaultSharedStyles.metricLabel}>Total Outflow (Cr)</Text>
        </View>
        <View style={[vaultSharedStyles.metric, { backgroundColor: '#fffbeb' }]}>
          <GradientText colors={['#d97706', '#f59e0b']} style={vaultSharedStyles.metricValue}>{moneySigned(netBal)}</GradientText>
          <Text style={vaultSharedStyles.metricLabel}>Net Balance</Text>
        </View>
      </View>

      <TallyPrintBar
        title={`${title} Statement`}
        fileName={`petty_cash_${glCode}.pdf`}
        buildHtml={() => buildTallyStatementHtml({
          title: `${title.toUpperCase()} STATEMENT`,
          subtitle: `GL #${glCode} · Branch ${branch || 'MAIN'}`,
          metaPairs: [
            ['Account', `${title} (#${glCode})`],
            ['Total Inflow', money(totalIn)],
            ['Total Outflow', money(totalOut)],
            ['Net Balance', moneySigned(netBal)],
          ],
          columns: [
            { label: 'Date' },
            { label: 'Doc #' },
            { label: 'Narration' },
            { label: 'In (Dr)', align: 'right' },
            { label: 'Out (Cr)', align: 'right' },
            { label: 'Balance', align: 'right' },
          ],
          rows: txns.map((tx) => [
            formatDate(tx.doc_date || tx.transaction_date || tx.date),
            tx.doc_no || tx.transaction_no || '—',
            tx.narration || tx.memo || '—',
            Number(tx.debit || 0) > 0 ? money(tx.debit) : '—',
            Number(tx.credit || 0) > 0 ? money(tx.credit) : '—',
            moneySigned(tx.running_balance ?? tx.balance ?? 0),
          ]),
        })}
      />

      <View style={{ marginTop: 14 }}>
        <Text style={[vaultSharedStyles.detailHeading, { fontSize: 15 }]}>Cash Postings ({txns.length})</Text>
        {loading ? (
          <ActivityIndicator size="small" color="#ca8a04" style={{ marginTop: 10 }} />
        ) : txns.length > 0 ? (
          <View style={styles.txContainer}>
            {txns.map((tx, idx) => {
              const dr = Number(tx.debit || 0);
              const cr = Number(tx.credit || 0);
              return (
                <View key={`pc-tx-${tx.id || idx}`} style={styles.txRow}>
                  <View style={{ flex: 1, paddingRight: 8 }}>
                    <Text style={styles.txNo}>{tx.doc_no || tx.transaction_no || `Txn #${idx + 1}`}</Text>
                    <Text style={styles.txNarration} numberOfLines={2}>{tx.narration || tx.memo || 'Cash entry'}</Text>
                    <Text style={styles.txDate}>{formatDate(tx.doc_date || tx.transaction_date || tx.date)}</Text>
                  </View>
                  <View style={{ alignItems: 'flex-end' }}>
                    <Text style={[styles.txAmount, { color: dr > 0 ? '#16a34a' : '#dc2626' }]}>
                      {dr > 0 ? `+${money(dr)}` : `-${money(cr)}`}
                    </Text>
                    <Text style={styles.txBal}>Bal: {moneySigned(tx.running_balance ?? tx.balance ?? 0)}</Text>
                  </View>
                </View>
              );
            })}
          </View>
        ) : (
          <Text style={styles.emptyText}>No cash transactions recorded yet.</Text>
        )}
      </View>
    </View>
  );
}

// ── 2. STAFF ADVANCES ────────────────────────────────────────────────────────
export function StaffAdvancesRow({ item, isSelected, onSelect }) {
  const bal = Number(item.closing_balance ?? 0);
  const name = item.staff_name || item.STAFF_NAME || item.staff_code || 'Staff';
  const code = item.staff_code || item.STAFF_CODE || '';

  return (
    <ListItem
      key={`sa-${code || name}`}
      title={name}
      subtitle={[
        code,
        [item.branch || item.BRANCH, item.role || item.ROLE, item.department || item.DEPARTMENT].filter(Boolean).join(' · '),
      ].filter(Boolean)}
      status="active"
      trailing={(
        <View style={vaultSharedStyles.trailingRight}>
          <Text style={[vaultSharedStyles.amountText, { color: bal > 0.005 ? '#dc2626' : bal < -0.005 ? '#16a34a' : '#64748b' }]}>
            {formatDrCr(bal)}
          </Text>
          <Text style={vaultSharedStyles.amountMuted}>{bal >= 0 ? 'recoverable' : 'payable'}</Text>
        </View>
      )}
      onPress={onSelect}
      style={isSelected ? styles.listItemSelectedPurple : undefined}
    />
  );
}

export function StaffAdvancesDetail({ item, apiCall, onNewAdvance, role = 'STAFF' }) {
  const [entityBal, setEntityBal] = useState(null);
  const [loading, setLoading] = useState(false);
  const canCreate = (ROLE_LEVELS[String(role || '').toUpperCase()] || 0) >= ROLE_LEVELS.ACCOUNTANT;

  const code = String(item.staff_code || item.STAFF_CODE || '').trim();
  const name = item.staff_name || item.STAFF_NAME || code;

  useEffect(() => {
    let cancelled = false;
    if (code && apiCall) {
      setLoading(true);
      apiCall(`/api/ledger/balances/entity/${encodeURIComponent(code)}`)
        .then((res) => { if (!cancelled) setEntityBal(res); })
        .catch(() => { if (!cancelled) setEntityBal(null); })
        .finally(() => { if (!cancelled) setLoading(false); });
    }
    return () => { cancelled = true; };
  }, [code]);

  const given = Number(entityBal?.total_debit ?? item.advances_given ?? 0);
  const recovered = Number(entityBal?.total_credit ?? item.settled_or_recovered ?? 0);
  const closing = Number(entityBal?.closing_balance ?? item.closing_balance ?? 0);

  return (
    <View style={vaultSharedStyles.detailBody}>
      <Text style={vaultSharedStyles.detailHeading}>Staff Advance · {name}</Text>
      <Text style={vaultSharedStyles.detailDescription}>
        Code {code} · {item.branch || item.BRANCH || 'MAIN'} · {item.role || item.ROLE || 'STAFF'}
      </Text>

      {canCreate && onNewAdvance ? (
        <Button
          variant="primary"
          size="sm"
          icon="plus"
          label="Record Advance / Recovery"
          onPress={() => onNewAdvance(code)}
          style={{ marginTop: 10 }}
        />
      ) : null}

      <View style={vaultSharedStyles.metricGrid}>
        <View style={[vaultSharedStyles.metric, { backgroundColor: '#fef2f2' }]}>
          <GradientText colors={['#dc2626', '#ef4444']} style={vaultSharedStyles.metricValue}>{money(given)}</GradientText>
          <Text style={vaultSharedStyles.metricLabel}>Advances Given (Dr)</Text>
        </View>
        <View style={[vaultSharedStyles.metric, { backgroundColor: '#f0fdf4' }]}>
          <GradientText colors={['#16a34a', '#22c55e']} style={vaultSharedStyles.metricValue}>{money(recovered)}</GradientText>
          <Text style={vaultSharedStyles.metricLabel}>Recovered (Cr)</Text>
        </View>
        <View style={[vaultSharedStyles.metric, { backgroundColor: '#faf5ff' }]}>
          <GradientText colors={['#9333ea', '#c084fc']} style={vaultSharedStyles.metricValue}>{formatDrCr(closing)}</GradientText>
          <Text style={vaultSharedStyles.metricLabel}>Closing Balance</Text>
        </View>
      </View>

      {loading ? <ActivityIndicator size="small" color="#9333ea" style={{ marginTop: 8 }} /> : null}

      <View style={vaultSharedStyles.pairCard}>
        <View style={vaultSharedStyles.detailPair}>
          <Text style={vaultSharedStyles.detailKey}>Staff Name</Text>
          <Text style={vaultSharedStyles.detailValue}>{name}</Text>
        </View>
        <View style={vaultSharedStyles.detailPair}>
          <Text style={vaultSharedStyles.detailKey}>Staff Code</Text>
          <Text style={vaultSharedStyles.detailValue}>{code}</Text>
        </View>
        <View style={vaultSharedStyles.detailPair}>
          <Text style={vaultSharedStyles.detailKey}>Branch</Text>
          <Text style={vaultSharedStyles.detailValue}>{entityBal?.branch || item.branch || '—'}</Text>
        </View>
        <View style={vaultSharedStyles.detailPair}>
          <Text style={vaultSharedStyles.detailKey}>Department / Role</Text>
          <Text style={vaultSharedStyles.detailValue}>
            {[entityBal?.department || item.department, entityBal?.role || item.role].filter(Boolean).join(' · ') || '—'}
          </Text>
        </View>
        <View style={vaultSharedStyles.detailPair}>
          <Text style={vaultSharedStyles.detailKey}>Mobile</Text>
          <Text style={vaultSharedStyles.detailValue}>{entityBal?.mobile || item.mobile || '—'}</Text>
        </View>
      </View>

      <TallyPrintBar
        title={`Staff Advance - ${name}`}
        fileName={`staff_advance_${code}.pdf`}
        buildHtml={() => buildTallyStatementHtml({
          title: 'STAFF ADVANCE LEDGER SUMMARY',
          subtitle: `${name} (${code})`,
          metaPairs: [
            ['Staff', `${name} (${code})`],
            ['Branch', entityBal?.branch || item.branch || '—'],
            ['Closing Balance', formatDrCr(closing)],
          ],
          columns: [
            { label: 'Particulars' },
            { label: 'Amount', align: 'right' },
          ],
          rows: [
            ['Total Advances Given (Dr)', money(given)],
            ['Total Recovered / Settled (Cr)', money(recovered)],
            ['Net Outstanding Balance', formatDrCr(closing)],
          ],
        })}
      />
    </View>
  );
}

// ── 3. BRANCH ADVANCES ───────────────────────────────────────────────────────
export function BranchAdvancesRow({ item, isSelected, onSelect }) {
  const net = Number(item.net_receivable_payable ?? 0);
  const code = item.branch_code || item.BRANCH_CODE || 'BRANCH';
  const name = item.branch_name || item.BRANCH_NAME || code;

  return (
    <ListItem
      key={`ba-${code}`}
      title={`${name} (${code})`}
      subtitle={[
        item.city || '',
        `Bank/Cash: ${money(item.bank_cash_closing || 0)} · Staff: ${formatDrCr(item.staff_closing || 0)}`,
      ].filter(Boolean)}
      status="active"
      trailing={(
        <View style={vaultSharedStyles.trailingRight}>
          <Text style={[vaultSharedStyles.amountText, { color: net >= 0 ? '#16a34a' : '#db2777' }]}>
            {moneySigned(net)}
          </Text>
          <Text style={vaultSharedStyles.amountMuted}>net position</Text>
        </View>
      )}
      onPress={onSelect}
      style={isSelected ? styles.listItemSelectedPink : undefined}
    />
  );
}

export function BranchAdvancesDetail({ item }) {
  const code = item.branch_code || item.BRANCH_CODE || 'BRANCH';
  const name = item.branch_name || item.BRANCH_NAME || code;

  return (
    <View style={vaultSharedStyles.detailBody}>
      <Text style={vaultSharedStyles.detailHeading}>{name} ({code})</Text>
      <Text style={vaultSharedStyles.detailDescription}>
        Branch Treasury & Inter-Branch Ledger Balances {item.city ? `· ${item.city}` : ''}
      </Text>

      <View style={vaultSharedStyles.metricGrid}>
        <View style={[vaultSharedStyles.metric, { backgroundColor: '#f0fdf4' }]}>
          <GradientText colors={['#16a34a', '#22c55e']} style={vaultSharedStyles.metricValue}>
            {moneySigned(item.ar_debtors_closing || 0)}
          </GradientText>
          <Text style={vaultSharedStyles.metricLabel}>AR Debtors</Text>
        </View>
        <View style={[vaultSharedStyles.metric, { backgroundColor: '#fff7ed' }]}>
          <GradientText colors={['#ea580c', '#f97316']} style={vaultSharedStyles.metricValue}>
            {moneySigned(item.ap_creditors_closing || 0)}
          </GradientText>
          <Text style={vaultSharedStyles.metricLabel}>AP Creditors</Text>
        </View>
      </View>
      <View style={[vaultSharedStyles.metricGrid, { marginTop: 8 }]}>
        <View style={[vaultSharedStyles.metric, { backgroundColor: '#eff6ff' }]}>
          <GradientText colors={['#2563eb', '#3b82f6']} style={vaultSharedStyles.metricValue}>
            {moneySigned(item.bank_cash_closing || 0)}
          </GradientText>
          <Text style={vaultSharedStyles.metricLabel}>Bank & Cash</Text>
        </View>
        <View style={[vaultSharedStyles.metric, { backgroundColor: '#fdf2f8' }]}>
          <GradientText colors={['#db2777', '#f472b6']} style={vaultSharedStyles.metricValue}>
            {formatDrCr(item.staff_closing || 0)}
          </GradientText>
          <Text style={vaultSharedStyles.metricLabel}>Staff Advances</Text>
        </View>
      </View>

      <View style={vaultSharedStyles.pairCard}>
        <View style={vaultSharedStyles.detailPair}>
          <Text style={vaultSharedStyles.detailKey}>Branch Code</Text>
          <Text style={vaultSharedStyles.detailValue}>{code}</Text>
        </View>
        <View style={vaultSharedStyles.detailPair}>
          <Text style={vaultSharedStyles.detailKey}>Branch Name</Text>
          <Text style={vaultSharedStyles.detailValue}>{name}</Text>
        </View>
        <View style={vaultSharedStyles.detailPair}>
          <Text style={vaultSharedStyles.detailKey}>City</Text>
          <Text style={vaultSharedStyles.detailValue}>{item.city || '—'}</Text>
        </View>
        <View style={vaultSharedStyles.detailPair}>
          <Text style={vaultSharedStyles.detailKey}>Net Receivable / Payable</Text>
          <Text style={[vaultSharedStyles.detailValue, { fontWeight: '900' }]}>{moneySigned(item.net_receivable_payable || 0)}</Text>
        </View>
      </View>

      <TallyPrintBar
        title={`Branch Summary - ${code}`}
        fileName={`branch_${code}.pdf`}
        buildHtml={() => buildTallyStatementHtml({
          title: 'BRANCH LEDGER POSITION',
          subtitle: `${name} (${code})`,
          metaPairs: [
            ['Branch', `${name} (${code})`],
            ['City', item.city || '—'],
            ['Net Position', moneySigned(item.net_receivable_payable || 0)],
          ],
          columns: [
            { label: 'Category' },
            { label: 'Closing Balance', align: 'right' },
          ],
          rows: [
            ['AR Debtors Closing', moneySigned(item.ar_debtors_closing || 0)],
            ['AP Creditors Closing', moneySigned(item.ap_creditors_closing || 0)],
            ['Bank & Cash Closing', moneySigned(item.bank_cash_closing || 0)],
            ['Staff Advances Closing', formatDrCr(item.staff_closing || 0)],
            ['Net Receivable / Payable', moneySigned(item.net_receivable_payable || 0)],
          ],
        })}
      />
    </View>
  );
}

// ── 4. EXPENSE CLAIMS ────────────────────────────────────────────────────────
export function ExpenseClaimsRow({ item, isSelected, onSelect }) {
  const amount = Number(item.amount || item.total_amount || 0);
  const isVoid = docStatus(item) === 'VOID';
  const meta = item.metadata || {};

  return (
    <ListItem
      key={`exp-${item.id || item.doc_no || item.transaction_no}`}
      title={item.doc_no || item.transaction_no || `Claim #${item.id}`}
      subtitle={[
        `${meta.staff_name || meta.staff_code || 'Staff'} · ${formatDate(item.doc_date || item.transaction_date || item.date)}`,
        item.narration || meta.category || '',
      ].filter(Boolean)}
      status={isVoid ? 'pending' : 'active'}
      trailing={(
        <View style={vaultSharedStyles.trailingRight}>
          <Text style={[vaultSharedStyles.amountText, isVoid ? { textDecorationLine: 'line-through', color: '#94a3b8' } : { color: '#e11d48' }]}>
            {money(amount)}
          </Text>
          <DocStatusBadge item={item} />
        </View>
      )}
      onPress={onSelect}
      style={isSelected ? styles.listItemSelectedRose : undefined}
    />
  );
}

export function ExpenseClaimsDetail({ item, apiCall, onRefresh, role = 'MANAGER', onNewClaim }) {
  const docNo = item.doc_no || item.transaction_no || item.id;
  const amount = Number(item.amount || item.total_amount || 0);
  const meta = item.metadata || {};
  const canClaim = (ROLE_LEVELS[String(role || '').toUpperCase()] || 0) >= ROLE_LEVELS.STAFF;

  return (
    <View style={vaultSharedStyles.detailBody}>
      <Text style={vaultSharedStyles.detailHeading}>{docNo}</Text>
      <Text style={vaultSharedStyles.detailDescription}>
        Expense Claim / Voucher · Branch {item.branch_code || item.branch || 'MAIN'}
      </Text>

      <View style={vaultSharedStyles.metricGrid}>
        <View style={[vaultSharedStyles.metric, { backgroundColor: '#fff1f2' }]}>
          <GradientText colors={['#e11d48', '#fb7185']} style={vaultSharedStyles.metricValue}>{money(amount)}</GradientText>
          <Text style={vaultSharedStyles.metricLabel}>Claim Amount</Text>
        </View>
        <View style={[vaultSharedStyles.metric, { backgroundColor: '#eff6ff' }]}>
          <GradientText colors={['#2563eb', '#3b82f6']} style={vaultSharedStyles.metricValue}>
            {formatDate(item.doc_date || item.transaction_date || item.date)}
          </GradientText>
          <Text style={vaultSharedStyles.metricLabel}>Claim Date</Text>
        </View>
      </View>

      <View style={vaultSharedStyles.pairCard}>
        <View style={vaultSharedStyles.detailPair}>
          <Text style={vaultSharedStyles.detailKey}>Staff / Claimant</Text>
          <Text style={vaultSharedStyles.detailValue}>{meta.staff_name || meta.staff_code || '—'}</Text>
        </View>
        <View style={vaultSharedStyles.detailPair}>
          <Text style={vaultSharedStyles.detailKey}>Reference</Text>
          <Text style={vaultSharedStyles.detailValue}>{item.ref_no || item.reference || '—'}</Text>
        </View>
        <View style={vaultSharedStyles.detailPair}>
          <Text style={vaultSharedStyles.detailKey}>Narration</Text>
          <Text style={vaultSharedStyles.detailValue}>{item.narration || 'Expense claim'}</Text>
        </View>
      </View>

      <DocEntries docNo={docNo} apiCall={apiCall} />

      <TallyPrintBar
        title={`Expense Claim - ${docNo}`}
        fileName={`expense_${docNo || 'claim'}.pdf`}
        buildHtml={() => buildVoucherHtmlWithFetch(apiCall, docNo, {
          voucherType: 'EXPENSE VOUCHER',
          partyLabel: 'Claimant / Staff',
          partyName: meta.staff_name || meta.staff_code || '—',
          partyCode: meta.staff_code || '',
          referenceLabel: 'Ref #',
          referenceValue: item.ref_no || '—',
          date: item.doc_date || item.transaction_date || item.date,
          amount,
          narration: item.narration || 'Staff expense claim',
        })}
      />

      {canClaim && onNewClaim ? (
        <Button variant="secondary" size="sm" icon="plus" label="New Expense Claim" onPress={onNewClaim} style={{ marginTop: 12 }} />
      ) : null}

      <VoidDocument item={item} role={role} apiCall={apiCall} onRefresh={onRefresh} docNo={docNo} />
    </View>
  );
}

export function ExpenseClaimCreateModal({
  visible = false,
  mode = 'expense',
  onClose,
  apiCall,
  onCreated,
  staffList = [],
  coaRows = [],
  activeBranch = 'MAIN',
  prefillStaff = '',
}) {
  const isAdvance = mode === 'staff-advance';
  const todayIso = useMemo(() => new Date().toISOString().slice(0, 10), []);
  const [staffCode, setStaffCode] = useState('');
  const [advDirection, setAdvDirection] = useState('GIVEN'); // GIVEN | RECOVERED
  const [expenseCode, setExpenseCode] = useState('5000');
  const [payFromCode, setPayFromCode] = useState('3002');
  const [amount, setAmount] = useState('');
  const [docDate, setDocDate] = useState(todayIso);
  const [refNo, setRefNo] = useState('');
  const [narration, setNarration] = useState('');
  const [datePickerOpen, setDatePickerOpen] = useState(false);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!visible) return;
    setStaffCode(prefillStaff ? String(prefillStaff).trim() : '');
    setAdvDirection('GIVEN');
    setAmount('');
    setDocDate(new Date().toISOString().slice(0, 10));
    setRefNo('');
    setNarration('');
    setPayFromCode('3002');
  }, [visible, prefillStaff]);

  const staffOptions = useMemo(() => (
    (staffList || []).map((s) => {
      const code = String(s.STAFF_CODE || s.staff_code || s.code || '').trim();
      const name = String(s.STAFF_NAME || s.staff_name || s.name || code).trim();
      return { value: code, label: name && name !== code ? `${name} (${code})` : code, name };
    }).filter((o) => o.value)
  ), [staffList]);

  const selectedStaffName = useMemo(() => (
    staffOptions.find((o) => String(o.value).toUpperCase() === String(staffCode).toUpperCase())?.name || staffCode
  ), [staffOptions, staffCode]);

  const expenseOptions = useMemo(() => {
    const list = (coaRows || []).filter((a) => {
      const cat = String(a.category || a.account_type || '').toUpperCase();
      const code = String(a.code || a.account_code || '');
      return cat === 'EXPENSE' || code.startsWith('5') || code.startsWith('6');
    });
    const base = list.length > 0 ? list : [{ code: '5000', name: 'Operating & Freight Expense' }];
    return base.map((a) => {
      const code = String(a.code || a.account_code || '5000');
      const name = a.name || a.account_name || 'Expense';
      return { value: code, label: `${code} · ${name}` };
    });
  }, [coaRows]);

  const handleSubmit = async () => {
    if (!staffCode) {
      Alert.alert('Validation', 'Please select a Staff / Employee.');
      return;
    }
    const amt = Number(amount || 0);
    if (!(amt > 0)) {
      Alert.alert('Validation', 'Amount must be greater than 0.');
      return;
    }
    setSaving(true);
    try {
      const advAcc = '4006';
      const entries = isAdvance
        ? (advDirection === 'GIVEN'
          ? [
              { account_code: advAcc, debit: amt, credit: 0, entity_code: staffCode, entity_type: 'STAFF', memo: narration.trim() || `Staff advance to ${selectedStaffName}` },
              { account_code: payFromCode, debit: 0, credit: amt, entity_code: activeBranch || 'MAIN', entity_type: 'BRANCH', memo: narration.trim() || `Advance paid to ${selectedStaffName}` },
            ]
          : [
              { account_code: payFromCode, debit: amt, credit: 0, entity_code: activeBranch || 'MAIN', entity_type: 'BRANCH', memo: narration.trim() || `Advance recovery from ${selectedStaffName}` },
              { account_code: advAcc, debit: 0, credit: amt, entity_code: staffCode, entity_type: 'STAFF', memo: narration.trim() || `Staff advance recovered (${selectedStaffName})` },
            ])
        : [
            { account_code: expenseCode || '5000', debit: amt, credit: 0, entity_code: staffCode, entity_type: 'STAFF', memo: narration.trim() || `Expense claim by ${selectedStaffName}` },
            { account_code: payFromCode, debit: 0, credit: amt, entity_code: activeBranch || 'MAIN', entity_type: 'BRANCH', memo: narration.trim() || `Expense reimbursement (${selectedStaffName})` },
          ];

      const res = await apiCall('/api/accounting/journal', 'POST', {
        doc_date: docDate || todayIso,
        branch_code: activeBranch || 'MAIN',
        ref_no: refNo.trim() || `${isAdvance ? 'ADV' : 'EXP'}-${staffCode}`,
        narration: narration.trim() || `${isAdvance ? (advDirection === 'GIVEN' ? 'Staff Advance' : 'Advance Recovery') : 'Expense Claim'} — ${selectedStaffName}`,
        entries,
        metadata: {
          source: isAdvance ? 'staff_advance' : 'expense_claim',
          staff_code: staffCode,
          staff_name: selectedStaffName,
          direction: isAdvance ? advDirection : 'CLAIM',
        },
      });
      Alert.alert('Posted', `Journal ${res?.doc_no || ''} posted successfully.`);
      if (onCreated) onCreated(res);
      if (onClose) onClose();
    } catch (err) {
      Alert.alert('Error', err?.message || 'Failed to post voucher');
    } finally {
      setSaving(false);
    }
  };

  if (!visible) return null;

  return (
    <SheetModal
      visible={visible}
      onClose={onClose}
      title={isAdvance ? 'Record Staff Advance' : 'New Expense Claim'}
      subtitle={`Branch: ${activeBranch || 'MAIN'} · Double-Entry Journal`}
      icon={isAdvance ? 'account-cog-outline' : 'receipt'}
      colors={isAdvance ? ['#9333ea', '#c084fc'] : ['#e11d48', '#fb7185']}
      footer={(
        <>
          <Button variant="secondary" label="Cancel" onPress={onClose} style={{ flex: 1 }} />
          <Button variant="primary" icon="check" label={saving ? 'Posting…' : 'Post Entry'} disabled={saving} onPress={handleSubmit} style={{ flex: 1.4 }} />
        </>
      )}
    >
      {isAdvance ? (
        <View style={styles.fieldGroup}>
          <Text style={styles.fieldLabel}>Entry Type</Text>
          <View style={{ flexDirection: 'row', gap: 8 }}>
            {[['GIVEN', 'Give Advance (Dr)'], ['RECOVERED', 'Recover Advance (Cr)']].map(([val, lbl]) => {
              const active = advDirection === val;
              return (
                <TouchableOpacity key={val} style={[styles.chip, { flex: 1, alignItems: 'center' }, active && styles.chipActive]} onPress={() => setAdvDirection(val)}>
                  <Text style={[styles.chipText, active && styles.chipTextActive]}>{lbl}</Text>
                </TouchableOpacity>
              );
            })}
          </View>
        </View>
      ) : null}

      <View style={styles.fieldGroup}>
        <Text style={styles.fieldLabel}>Staff / Employee *</Text>
        <Dropdown value={staffCode} options={staffOptions} onChange={setStaffCode} placeholder="Select Staff…" searchable />
      </View>

      {!isAdvance ? (
        <View style={styles.fieldGroup}>
          <Text style={styles.fieldLabel}>Expense Account *</Text>
          <Dropdown value={expenseCode} options={expenseOptions} onChange={setExpenseCode} searchable />
        </View>
      ) : null}

      <View style={styles.fieldGroup}>
        <Text style={styles.fieldLabel}>Cash / Bank Account *</Text>
        <View style={{ flexDirection: 'row', gap: 8 }}>
          {[['3002', 'Petty Cash (3002)'], ['3003', 'Cash In Hand (3003)']].map(([val, lbl]) => {
            const active = payFromCode === val;
            return (
              <TouchableOpacity key={val} style={[styles.chip, { flex: 1, alignItems: 'center' }, active && styles.chipActive]} onPress={() => setPayFromCode(val)}>
                <Text style={[styles.chipText, active && styles.chipTextActive]}>{lbl}</Text>
              </TouchableOpacity>
            );
          })}
        </View>
      </View>

      <View style={{ flexDirection: 'row', gap: 10 }}>
        <View style={[styles.fieldGroup, { flex: 1 }]}>
          <Text style={styles.fieldLabel}>Amount (₹) *</Text>
          <TextInput value={amount} onChangeText={setAmount} keyboardType="decimal-pad" placeholder="0.00" placeholderTextColor="#94a3b8" style={styles.input} />
        </View>
        <View style={[styles.fieldGroup, { flex: 1 }]}>
          <Text style={styles.fieldLabel}>Date *</Text>
          <TouchableOpacity style={[styles.input, { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }]} onPress={() => setDatePickerOpen(true)}>
            <Text style={{ fontSize: 13, fontWeight: '700', color: '#0f172a' }}>{docDate}</Text>
            <Icon name="calendar" size={14} color="#e11d48" />
          </TouchableOpacity>
        </View>
      </View>

      <View style={styles.fieldGroup}>
        <Text style={styles.fieldLabel}>Reference / Bill #</Text>
        <TextInput value={refNo} onChangeText={setRefNo} placeholder="Optional receipt / voucher ref" placeholderTextColor="#94a3b8" style={styles.input} />
      </View>

      <View style={styles.fieldGroup}>
        <Text style={styles.fieldLabel}>Narration</Text>
        <TextInput value={narration} onChangeText={setNarration} placeholder="Describe expense or advance…" placeholderTextColor="#94a3b8" style={styles.input} />
      </View>

      <DatePickerModal
        visible={datePickerOpen}
        value={docDate}
        onChange={(d) => { setDocDate(d); setDatePickerOpen(false); }}
        onClose={() => setDatePickerOpen(false)}
        colors={['#e11d48', '#fb7185']}
      />
    </SheetModal>
  );
}

const styles = StyleSheet.create({
  listItemSelected: { borderColor: '#ca8a04', backgroundColor: '#fefce8' },
  listItemSelectedPurple: { borderColor: '#9333ea', backgroundColor: '#faf5ff' },
  listItemSelectedPink: { borderColor: '#db2777', backgroundColor: '#fdf2f8' },
  listItemSelectedRose: { borderColor: '#e11d48', backgroundColor: '#fff1f2' },
  txContainer: { backgroundColor: '#fff', borderRadius: 10, borderWidth: 1, borderColor: '#e2e8f0', marginTop: 8, overflow: 'hidden' },
  txRow: { flexDirection: 'row', justifyContent: 'space-between', padding: 10, borderBottomWidth: 1, borderBottomColor: '#f1f5f9' },
  txNo: { fontSize: 12, fontWeight: '800', color: '#1e293b' },
  txNarration: { fontSize: 11, color: '#64748b', marginTop: 2 },
  txDate: { fontSize: 10, color: '#94a3b8', marginTop: 2 },
  txAmount: { fontSize: 12, fontWeight: '800' },
  txBal: { fontSize: 10, fontWeight: '700', color: '#64748b', marginTop: 2 },
  emptyText: { color: '#64748b', fontSize: 11.5, marginTop: 6 },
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
  chip: {
    paddingVertical: 7,
    paddingHorizontal: 10,
    borderRadius: 9,
    borderWidth: 1,
    borderColor: '#cbd5e1',
    backgroundColor: '#f8fafc',
  },
  chipActive: { borderColor: '#e11d48', backgroundColor: '#fff1f2' },
  chipText: { fontSize: 11.5, fontWeight: '700', color: '#475569' },
  chipTextActive: { color: '#be123c', fontWeight: '900' },
});

export default {
  PettyCashRow,
  PettyCashDetail,
  StaffAdvancesRow,
  StaffAdvancesDetail,
  BranchAdvancesRow,
  BranchAdvancesDetail,
  ExpenseClaimsRow,
  ExpenseClaimsDetail,
  ExpenseClaimCreateModal,
};
