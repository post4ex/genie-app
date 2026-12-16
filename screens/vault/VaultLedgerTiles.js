// screens/vault/VaultLedgerTiles.js — Ledger modules that the React app did not
// have before. Each mirrors the matching web module (WEBAPP/jawaS/vault-*.js)
// with the same data source, labels and limits.
//
// Web modules that are still placeholders in the web app (expenses, wallet,
// journal, recurring, opening balances, pending approvals, bulk import) are
// placeholders here too, with the same wording. That is deliberate: an exact
// copy must not invent features the web app does not have.

import React, { useEffect, useState } from 'react';
import { ActivityIndicator, Alert, StyleSheet, Text, TextInput, TouchableOpacity, View } from 'react-native';
import GradientText from '../../components/GradientText';
import ListItem from '../../components/ListItem';
import { ROLE_LEVELS } from '../../core/config';
import { money, moneySigned, formatDate, vaultSharedStyles } from './vaultShared';

// ── Shared bits ──────────────────────────────────────────────────────────────
export function EmptyNote({ title, text }) {
  return (
    <View style={vaultSharedStyles.empty}>
      <GradientText colors={['#94a3b8', '#cbd5e1']} style={vaultSharedStyles.emptyTitle}>{title}</GradientText>
      <Text style={vaultSharedStyles.emptyText}>{text}</Text>
    </View>
  );
}

function Pair({ label, value, color }) {
  return (
    <View style={vaultSharedStyles.detailPair}>
      <Text style={vaultSharedStyles.detailKey}>{label}</Text>
      <Text style={[vaultSharedStyles.detailValue, color ? { color } : null]}>{value ?? '—'}</Text>
    </View>
  );
}

function ActionButton({ label, color = '#4f46e5', onPress, busy }) {
  return (
    <TouchableOpacity
      style={[vaultSharedStyles.actionBtn, { backgroundColor: color }]}
      onPress={onPress}
      disabled={busy}
    >
      {busy ? <ActivityIndicator size="small" color="#fff" /> : <Text style={vaultSharedStyles.actionBtnText}>{label}</Text>}
    </TouchableOpacity>
  );
}

// ═══════════════════════════════════════════════════════════════════════════
// SHARED DOCUMENT PIECES — used by invoices, bills, credit and debit notes.
// Web parity: GL lines table, POSTED/DRAFT/VOID badge, void with reason.
// ═══════════════════════════════════════════════════════════════════════════
export const docStatus = (item) => String(item?.status || 'POSTED').toUpperCase();

export function DocStatusBadge({ item }) {
  const status = docStatus(item);
  const tone = status === 'VOID' || status === 'CANCELLED'
    ? { bg: '#fee2e2', fg: '#b91c1c' }
    : status === 'DRAFT' ? { bg: '#fef3c7', fg: '#b45309' } : { bg: '#dcfce7', fg: '#15803d' };
  return (
    <View style={[styles.badge, { backgroundColor: tone.bg }]}>
      <Text style={[styles.badgeText, { color: tone.fg }]}>{status}</Text>
    </View>
  );
}

// Double-entry lines for one document (web: entries table in every detail view).
export function DocEntries({ docNo, apiCall }) {
  const [entries, setEntries] = useState(null);
  const [error, setError] = useState('');

  useEffect(() => {
    let cancelled = false;
    if (!docNo || !apiCall) return undefined;
    apiCall(`/api/ledger/transactions/${encodeURIComponent(docNo)}`)
      .then((res) => { if (!cancelled) setEntries(Array.isArray(res?.entries) ? res.entries : []); })
      .catch((err) => { if (!cancelled) setError(err.message || 'Could not load ledger lines.'); });
    return () => { cancelled = true; };
  }, [docNo]);

  const totalDr = (entries || []).reduce((s, e) => s + Number(e.debit || 0), 0);
  const totalCr = (entries || []).reduce((s, e) => s + Number(e.credit || 0), 0);

  return (
    <View style={styles.entriesCard}>
      <Text style={styles.entriesTitle}>Double-Entry Ledger</Text>
      {error ? <Text style={styles.errorText}>{error}</Text> : null}
      {!error && entries == null ? <ActivityIndicator size="small" color="#4f46e5" /> : null}
      {!error && entries != null && entries.length === 0 ? (
        <Text style={styles.entriesEmpty}>No ledger lines for this document.</Text>
      ) : null}
      {(entries || []).map((e, i) => (
        <View key={`${e.id || i}`} style={styles.entryRow}>
          <View style={{ flex: 1 }}>
            <Text style={styles.entryAccount}>{e.account_code} · {e.account_name || ''}</Text>
            <Text style={styles.entryMeta}>{[e.entity_code, e.memo].filter(Boolean).join(' · ') || '—'}</Text>
          </View>
          <Text style={[styles.entryAmount, { color: Number(e.debit) > 0 ? '#0f172a' : '#cbd5e1' }]}>
            {Number(e.debit) > 0 ? money(e.debit) : '—'}
          </Text>
          <Text style={[styles.entryAmount, { color: Number(e.credit) > 0 ? '#0f172a' : '#cbd5e1' }]}>
            {Number(e.credit) > 0 ? money(e.credit) : '—'}
          </Text>
        </View>
      ))}
      {entries != null && entries.length > 0 ? (
        <View style={[styles.entryRow, styles.entryTotal]}>
          <Text style={[styles.entryAccount, { flex: 1 }]}>Total</Text>
          <Text style={styles.entryAmount}>{money(totalDr)}</Text>
          <Text style={styles.entryAmount}>{money(totalCr)}</Text>
        </View>
      ) : null}
    </View>
  );
}

// Void / reverse with a typed reason (web: promptVoid → /transactions/{doc}/void).
export function VoidDocument({ docNo, apiCall, onRefresh, role = 'STAFF', item }) {
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const canVoid = (ROLE_LEVELS[String(role || '').toUpperCase()] || 0) >= ROLE_LEVELS.ACCOUNTANT;
  if (!canVoid || docStatus(item) === 'VOID') return null;

  const submit = async () => {
    if (!reason.trim()) {
      Alert.alert('Reason needed', 'Type a reason for the void. The ledger stores it with the reversal.');
      return;
    }
    setBusy(true);
    try {
      await apiCall(
        `/api/ledger/transactions/${encodeURIComponent(docNo)}/void?reason=${encodeURIComponent(reason.trim())}`,
        'POST',
        {}
      );
      setOpen(false);
      setReason('');
      if (onRefresh) onRefresh();
    } catch (err) {
      Alert.alert('Void failed', err.message || 'The document was not voided.');
    } finally {
      setBusy(false);
    }
  };

  if (!open) {
    return (
      <TouchableOpacity style={[styles.voidBtn]} onPress={() => setOpen(true)}>
        <Text style={styles.voidBtnText}>Void / Reverse</Text>
      </TouchableOpacity>
    );
  }

  return (
    <View style={styles.voidCard}>
      <Text style={styles.voidTitle}>Void {docNo}</Text>
      <Text style={styles.voidHint}>The ledger keeps the document and posts a reversal entry.</Text>
      <TextInput
        value={reason}
        onChangeText={setReason}
        placeholder="Reason for void"
        placeholderTextColor="#94a3b8"
        style={styles.voidInput}
      />
      <View style={styles.voidRow}>
        <TouchableOpacity style={styles.voidCancel} onPress={() => { setOpen(false); setReason(''); }}>
          <Text style={styles.voidCancelText}>Cancel</Text>
        </TouchableOpacity>
        <TouchableOpacity style={styles.voidConfirm} onPress={submit} disabled={busy}>
          {busy ? <ActivityIndicator size="small" color="#fff" /> : <Text style={styles.voidConfirmText}>Confirm Void</Text>}
        </TouchableOpacity>
      </View>
    </View>
  );
}

// ═══════════════════════════════════════════════════════════════════════════
// BILLING — unbilled order batches + issued invoice status
// Web: vault-billing.js (Issue invoice → POST /api/issueInvoice)
// ═══════════════════════════════════════════════════════════════════════════
export function BillingRow({ item, isSelected, onSelect }) {
  const billed = !!item.billed;
  return (
    <ListItem
      title={billed ? `INV# ${item.inv_number}` : `Batch ${item.invoice_id || item.key}`}
      subtitle={[`${item.client_name || item.code || 'Client'} (${item.code || '—'}) · ${item.branch || '—'}`, formatDate(item.date)]}
      status={billed ? 'active' : 'pending'}
      trailing={(
        <View style={vaultSharedStyles.trailingRight}>
          <Text style={vaultSharedStyles.amountText}>{money(item.total)}</Text>
          <Text style={[vaultSharedStyles.amountMuted, { color: billed ? '#15803d' : '#b45309', fontWeight: '800' }]}>
            {billed ? 'BILLED' : 'UNBILLED'}
          </Text>
        </View>
      )}
      onPress={onSelect}
      style={isSelected ? styles.selected : undefined}
    />
  );
}

export function BillingDetail({ item, apiCall, onRefresh }) {
  const [busy, setBusy] = useState(false);

  const issue = () => {
    if (!item.invoice_id) {
      Alert.alert('Cannot issue', 'This batch has no INVOICE_ID, so the ledger cannot post it.');
      return;
    }
    Alert.alert(
      'Issue Invoice',
      `Post batch ${item.invoice_id} for ${money(item.total)} to the ledger?`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Confirm & Post',
          onPress: async () => {
            setBusy(true);
            try {
              await apiCall('/api/issueInvoice', 'POST', {
                invoice_id: item.invoice_id,
                inv_date: item.date ? new Date(`${String(item.date).slice(0, 10)}T00:00:00Z`).getTime() : Date.now(),
                send_client: false,
                send_group: false,
                send_mail: false,
                auto_settle_topay: false,
              });
              Alert.alert('Posted', `Invoice issued for batch ${item.invoice_id}.`);
              if (onRefresh) onRefresh();
            } catch (err) {
              Alert.alert('Error', err.message || 'Could not issue the invoice.');
            } finally {
              setBusy(false);
            }
          },
        },
      ]
    );
  };

  return (
    <View style={vaultSharedStyles.detailBody}>
      <Text style={vaultSharedStyles.detailHeading}>
        {item.billed ? `INV# ${item.inv_number}` : `Batch ${item.invoice_id || item.key}`}
      </Text>
      <Text style={vaultSharedStyles.detailDescription}>
        {item.client_name || item.code} · Branch {item.branch || '—'} · {formatDate(item.date)}
      </Text>
      <View style={vaultSharedStyles.metricGrid}>
        <View style={[vaultSharedStyles.metric, { backgroundColor: '#eef2ff' }]}>
          <GradientText colors={['#4338ca', '#6366f1']} style={vaultSharedStyles.metricValue}>{money(item.total)}</GradientText>
          <Text style={vaultSharedStyles.metricLabel}>Batch Total</Text>
        </View>
        <View style={[vaultSharedStyles.metric, { backgroundColor: '#f8fafc' }]}>
          <GradientText colors={['#475569', '#64748b']} style={vaultSharedStyles.metricValue}>{item.orders || 0}</GradientText>
          <Text style={vaultSharedStyles.metricLabel}>Shipments</Text>
        </View>
      </View>
      <View style={vaultSharedStyles.pairCard}>
        <Pair label="Invoice Number" value={item.inv_number} />
        <Pair label="Invoice ID" value={item.invoice_id} />
        <Pair label="Client Code" value={item.code} />
        <Pair label="Branch" value={item.branch} />
        <Pair label="Invoice Date" value={formatDate(item.date)} />
        <Pair
          label="Status"
          value={item.billed ? 'Billed' : 'Unbilled (ready to invoice)'}
          color={item.billed ? '#15803d' : '#b45309'}
        />
      </View>
      {!item.billed ? <ActionButton label="Issue Invoice" onPress={issue} busy={busy} color="#059669" /> : null}
    </View>
  );
}

// ═══════════════════════════════════════════════════════════════════════════
// BILLING CONSOLE — invoice payment statuses
// Web: vault-billing-console.js + GET /api/ledger/billing/invoice-statuses
// ═══════════════════════════════════════════════════════════════════════════
const STATUS_COLOR = {
  PAID: '#15803d',
  TOPAY_SETTLED: '#4338ca',
  PARTIAL: '#b45309',
  UNPAID: '#b91c1c',
};

export function BillingConsoleRow({ item, isSelected, onSelect }) {
  return (
    <ListItem
      title={`INV# ${item.invoice_no}`}
      subtitle={[item.client_name || 'Client', formatDate(item.date)]}
      status={item.status === 'PAID' || item.status === 'TOPAY_SETTLED' ? 'active' : 'pending'}
      trailing={(
        <View style={vaultSharedStyles.trailingRight}>
          <Text style={vaultSharedStyles.amountText}>{money(item.invoice_amount)}</Text>
          <Text style={[vaultSharedStyles.amountMuted, { color: STATUS_COLOR[item.status] || '#64748b', fontWeight: '800' }]}>
            {String(item.status || '').replace('_', ' ')}
          </Text>
        </View>
      )}
      onPress={onSelect}
      style={isSelected ? styles.selected : undefined}
    />
  );
}

export function BillingConsoleDetail({ item }) {
  const settled = Number(item.settled_amount || 0);
  const total = Number(item.invoice_amount || 0);
  const due = Math.max(0, total - settled);
  return (
    <View style={vaultSharedStyles.detailBody}>
      <Text style={vaultSharedStyles.detailHeading}>INV# {item.invoice_no}</Text>
      <Text style={vaultSharedStyles.detailDescription}>{item.client_name || 'Client'} · {formatDate(item.date)}</Text>
      <View style={vaultSharedStyles.metricGrid}>
        <View style={[vaultSharedStyles.metric, { backgroundColor: '#eff6ff' }]}>
          <GradientText colors={['#2563eb', '#3b82f6']} style={vaultSharedStyles.metricValue}>{money(total)}</GradientText>
          <Text style={vaultSharedStyles.metricLabel}>Invoice Amount</Text>
        </View>
        <View style={[vaultSharedStyles.metric, { backgroundColor: '#f0fdf4' }]}>
          <GradientText colors={['#16a34a', '#22c55e']} style={vaultSharedStyles.metricValue}>{money(settled)}</GradientText>
          <Text style={vaultSharedStyles.metricLabel}>Settled Amount</Text>
        </View>
        <View style={[vaultSharedStyles.metric, { backgroundColor: due > 0 ? '#fffbeb' : '#f8fafc' }]}>
          <GradientText colors={due > 0 ? ['#d97706', '#ef4444'] : ['#64748b', '#94a3b8']} style={vaultSharedStyles.metricValue}>
            {money(due)}
          </GradientText>
          <Text style={vaultSharedStyles.metricLabel}>Balance Due</Text>
        </View>
      </View>
      <View style={vaultSharedStyles.pairCard}>
        <Pair label="Payment Status" value={String(item.status || '—').replace('_', ' ')} color={STATUS_COLOR[item.status]} />
        <Pair label="Invoice Date" value={formatDate(item.date)} />
        <Pair label="Client" value={item.client_name} />
        <Pair label="Branch" value={item.branch} />
      </View>
    </View>
  );
}

// ═══════════════════════════════════════════════════════════════════════════
// CHEQUES & PDC — register + lifecycle actions
// Web: vault-cheques.js (deposit / clear / bounce / cancel)
// ═══════════════════════════════════════════════════════════════════════════
const CHEQUE_ACTIONS = {
  RECEIVED: [['Deposit', 'deposit', '#2563eb'], ['Clear', 'clear', '#059669'], ['Bounce', 'bounce', '#dc2626'], ['Cancel', 'cancel', '#64748b']],
  ISSUED: [['Clear', 'clear', '#059669'], ['Bounce', 'bounce', '#dc2626'], ['Cancel', 'cancel', '#64748b']],
  DEPOSITED: [['Clear', 'clear', '#059669'], ['Bounce', 'bounce', '#dc2626']],
};

export function ChequesRow({ item, isSelected, onSelect }) {
  const inward = String(item.cheque_type || '').toUpperCase() === 'INWARD';
  return (
    <ListItem
      title={`${item.cheque_no} · ${item.party_name || item.party_code}`}
      subtitle={[
        `${inward ? 'Inward' : 'Outward'}${item.is_pdc ? ' · PDC' : ''} · ${formatDate(item.cheque_date)}`,
        `${item.bank_name || 'Bank —'} · ${item.branch_code || ''}`,
      ]}
      status={item.status === 'CLEARED' ? 'active' : 'pending'}
      trailing={(
        <View style={vaultSharedStyles.trailingRight}>
          <Text style={vaultSharedStyles.amountText}>{money(item.amount)}</Text>
          <Text style={[vaultSharedStyles.amountMuted, { fontWeight: '800', color: item.status === 'CLEARED' ? '#15803d' : '#b45309' }]}>
            {item.status}
          </Text>
        </View>
      )}
      onPress={onSelect}
      style={isSelected ? styles.selected : undefined}
    />
  );
}

export function ChequesDetail({ item, apiCall, onRefresh }) {
  const [busy, setBusy] = useState(false);

  const run = (action, label) => {
    Alert.alert(
      `${label} cheque`,
      `${label} cheque ${item.cheque_no} for ${money(item.amount)}?`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: label,
          onPress: async () => {
            setBusy(true);
            try {
              await apiCall(`/api/accounting/cheques/${item.id}/${action}`, 'POST', {});
              if (onRefresh) onRefresh();
            } catch (err) {
              Alert.alert('Error', err.message || `Could not ${action} the cheque.`);
            } finally {
              setBusy(false);
            }
          },
        },
      ]
    );
  };

  const actions = CHEQUE_ACTIONS[String(item.status || '').toUpperCase()] || [];

  return (
    <View style={vaultSharedStyles.detailBody}>
      <Text style={vaultSharedStyles.detailHeading}>Cheque {item.cheque_no}</Text>
      <Text style={vaultSharedStyles.detailDescription}>
        {item.cheque_type} · {item.is_pdc ? 'Post-dated' : 'Current'} · {item.status}
      </Text>
      <View style={vaultSharedStyles.metricGrid}>
        <View style={[vaultSharedStyles.metric, { backgroundColor: '#eef2ff' }]}>
          <GradientText colors={['#4338ca', '#6366f1']} style={vaultSharedStyles.metricValue}>{money(item.amount)}</GradientText>
          <Text style={vaultSharedStyles.metricLabel}>Cheque Amount</Text>
        </View>
      </View>
      <View style={vaultSharedStyles.pairCard}>
        <Pair label="Party" value={item.party_name || item.party_code} />
        <Pair label="Party Type" value={item.party_type} />
        <Pair label="Cheque Date" value={formatDate(item.cheque_date)} />
        <Pair label="Bank" value={item.bank_name} />
        <Pair label=" Deposit Account" value={item.deposit_account} />
        <Pair label="Branch" value={item.branch_code} />
        <Pair label="Cleared On" value={item.cleared_date ? formatDate(item.cleared_date) : null} />
        <Pair label="Bounce Reason" value={item.bounce_reason} />
        <Pair label="Status" value={item.status} />
        <Pair label="Narration" value={item.narration} />
      </View>
      {actions.map(([label, action, color]) => (
        <ActionButton key={action} label={label} color={color} busy={busy} onPress={() => run(action, label)} />
      ))}
    </View>
  );
}

// ═══════════════════════════════════════════════════════════════════════════
// EMPLOYEES — web reads IDB STAFF
// Web: vault-payroll.js (employees tile)
// ═══════════════════════════════════════════════════════════════════════════
export function EmployeesRow({ item, isSelected, onSelect }) {
  return (
    <ListItem
      title={item.STAFF_NAME || item.STAFF_CODE || 'Employee'}
      subtitle={[
        `${item.STAFF_CODE || ''} · ${item.ROLE || 'Staff'}`,
        [item.BRANCH, item.DEPARTMENT, item.MOBILE].filter(Boolean).join(' · '),
      ]}
      status={String(item.STATUS || '').toLowerCase() === 'active' ? 'active' : 'pending'}
      trailing={(
        <View style={vaultSharedStyles.trailingRight}>
          <Text style={vaultSharedStyles.amountMuted}>{item.STATUS || '—'}</Text>
        </View>
      )}
      onPress={onSelect}
      style={isSelected ? styles.selected : undefined}
    />
  );
}

export function EmployeesDetail({ item, branch }) {
  return (
    <View style={vaultSharedStyles.detailBody}>
      <Text style={vaultSharedStyles.detailHeading}>{item.STAFF_NAME || item.STAFF_CODE}</Text>
      <Text style={vaultSharedStyles.detailDescription}>
        {item.ROLE || 'Staff'} · {item.DEPARTMENT || 'No department'} · {branch ? `Branch ${branch}` : 'All branches'}
      </Text>
      <View style={vaultSharedStyles.pairCard}>
        <Pair label="Staff Code" value={item.STAFF_CODE} />
        <Pair label="Role" value={item.ROLE} />
        <Pair label="Status" value={item.STATUS} />
        <Pair label="Branch" value={item.BRANCH} />
        <Pair label="Department" value={item.DEPARTMENT} />
        <Pair label="Mobile" value={item.MOBILE} />
        <Pair label="Email" value={item.EMAIL} />
        <Pair label="PAN" value={item.PAN_NUM} />
        <Pair label="Joining Date" value={item.DOJ ? formatDate(item.DOJ) : null} />
      </View>
    </View>
  );
}

// ═══════════════════════════════════════════════════════════════════════════
// PAYROLL — KPI dashboard from IDB STAFF (web salary structures are pending)
// Web: vault-payroll.js (_renderPayrollDashboard)
// ═══════════════════════════════════════════════════════════════════════════
export function PayrollRow({ item, isSelected, onSelect }) {
  return (
    <ListItem
      title="Payroll Dashboard"
      subtitle={[`${item.totalStaff} employees · ${item.active} active`, `${item.withSalary} salary structure(s) set`]}
      status="pending"
      onPress={onSelect}
      style={isSelected ? styles.selected : undefined}
    />
  );
}

export function PayrollDetail({ item }) {
  const kpis = [
    ['Total Employees', item.totalStaff, ['#475569', '#64748b'], '#f8fafc'],
    ['Active', item.active, ['#16a34a', '#22c55e'], '#f0fdf4'],
    ['Salaries Set', `${item.withSalary}/${item.active}`, ['#4338ca', '#6366f1'], '#eef2ff'],
    ['Monthly Payroll', money(item.totalPayroll), ['#ea580c', '#f97316'], '#fff7ed'],
    ['Payslips', item.payslips, ['#059669', '#10b981'], '#ecfdf5'],
  ];
  return (
    <View style={vaultSharedStyles.detailBody}>
      <Text style={vaultSharedStyles.detailHeading}>Payroll</Text>
      <Text style={vaultSharedStyles.detailDescription}>Employee salary structures and payslips</Text>
      <View style={vaultSharedStyles.metricGrid}>
        {kpis.map(([label, value, grad, bg]) => (
          <View key={label} style={[vaultSharedStyles.metric, { backgroundColor: bg }]}>
            <GradientText colors={grad} style={vaultSharedStyles.metricValue}>{String(value)}</GradientText>
            <Text style={vaultSharedStyles.metricLabel}>{label}</Text>
          </View>
        ))}
      </View>
      <View style={[styles.notice, { backgroundColor: '#fffbeb', borderColor: '#fde68a' }]}>
        <Text style={styles.noticeText}>
          Salary structures and payslips are not wired to the accounting engine yet. Set-salary and
          month-end processing stay disabled, as on the web ledger.
        </Text>
      </View>
    </View>
  );
}

// ═══════════════════════════════════════════════════════════════════════════
// PLACEHOLDER TILES — same state as the web modules
// ═══════════════════════════════════════════════════════════════════════════
export const PLACEHOLDER_COPY = {
  wallet: {
    row: 'Petty Cash Wallet',
    title: 'Wallet',
    text: 'The web ledger opens Wallet as the Petty-Cash view. No cash accounts are posted yet.',
  },
  'expense-claims': {
    row: 'Expense Claims',
    title: 'No expense claims found.',
    text: 'Creating expense claims is not available yet. The web ledger shows the same empty register.',
  },
  'petty-cash': {
    row: 'Petty Cash',
    title: 'No cash accounts found in ledger.',
    text: 'Petty-cash balances come from the ledger. None are posted yet.',
  },
  'staff-advances': {
    row: 'Staff Advances',
    title: 'No staff advances found in ledger.',
    text: 'Staff advance balances come from the ledger. None are posted yet.',
  },
  'branch-advances': {
    row: 'Branch Advances',
    title: 'No branch advances found in ledger.',
    text: 'Branch advance balances come from the ledger. None are posted yet.',
  },
  'journal-entries': {
    row: 'Journal Entries',
    title: 'No journal entries found.',
    text: 'Journal posting is not wired to the accounting engine yet.',
  },
  'opening-balances': {
    row: 'Opening Balances',
    title: 'No opening balances found.',
    text: 'Opening-balance posting is not wired to the accounting engine yet.',
  },
  recurring: {
    row: 'Recurring',
    title: 'No recurring templates found.',
    text: 'Recurring journal templates are not wired to the accounting engine yet.',
  },
  'pending-approvals': {
    row: 'Pending Approvals',
    title: 'No pending entries.',
    text: 'Approval queue is not wired to the accounting engine yet.',
  },
  'bulk-import': {
    row: 'Bulk Import',
    title: 'Bulk Import is not wired up yet.',
    text: 'Import runs from the web ledger once the accounting engine exposes it.',
  },
};

export function PlaceholderRow({ tileId, isSelected, onSelect }) {
  const copy = PLACEHOLDER_COPY[tileId] || { row: 'Ledger' };
  return (
    <ListItem
      title={copy.row}
      subtitle="No records"
      status="pending"
      onPress={onSelect}
      style={isSelected ? styles.selected : undefined}
    />
  );
}

export function PlaceholderDetail({ tileId }) {
  const copy = PLACEHOLDER_COPY[tileId] || { title: 'Not available.', text: '' };
  return (
    <View style={vaultSharedStyles.detailBody}>
      <EmptyNote title={copy.title} text={copy.text} />
    </View>
  );
}

// ═══════════════════════════════════════════════════════════════════════════
// CLOSE FY — FY lock records + lock / unlock
// Web: vault-close-fy.js (/api/ledger/fy/locks, /lock, /unlock)
// ═══════════════════════════════════════════════════════════════════════════
export function CloseFyRow({ item, isSelected, onSelect }) {
  const locked = String(item.status || '').toUpperCase() === 'LOCKED';
  return (
    <ListItem
      title={`FY 20${item.fy}`}
      subtitle={[`${item.start_date} to ${item.end_date}`, item.locked_by ? `Locked by ${item.locked_by}` : 'Open for posting']}
      status={locked ? 'pending' : 'active'}
      trailing={(
        <View style={vaultSharedStyles.trailingRight}>
          <Text style={[vaultSharedStyles.amountMuted, { fontWeight: '800', color: locked ? '#b91c1c' : '#15803d' }]}>
            {locked ? 'LOCKED' : 'OPEN'}
          </Text>
        </View>
      )}
      onPress={onSelect}
      style={isSelected ? styles.selected : undefined}
    />
  );
}

export function CloseFyDetail({ item, apiCall, onRefresh, role = 'STAFF' }) {
  const [busy, setBusy] = useState(false);
  const locked = String(item.status || '').toUpperCase() === 'LOCKED';
  const roleUpper = String(role || '').toUpperCase();
  const rLevel = ROLE_LEVELS[roleUpper] || 0;
  const isAdmin = rLevel >= ROLE_LEVELS.ADMIN;
  const canLock = rLevel >= ROLE_LEVELS.ACCOUNTANT;
  const canAct = locked ? isAdmin : canLock;

  const act = () => {
    const endpoint = locked ? '/api/ledger/fy/unlock' : '/api/ledger/fy/lock';
    Alert.alert(
      locked ? 'Unlock financial year' : 'Lock financial year',
      locked
        ? `Unlock FY 20${item.fy}? Backdated posting becomes possible again.`
        : `Lock FY 20${item.fy}? Backdated vouchers and voids become impossible.`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: locked ? 'Unlock' : 'Lock & Seal',
          onPress: async () => {
            setBusy(true);
            try {
              await apiCall(endpoint, 'POST', { fy: item.fy });
              if (onRefresh) onRefresh();
            } catch (err) {
              Alert.alert('Error', err.message || 'The request failed.');
            } finally {
              setBusy(false);
            }
          },
        },
      ]
    );
  };

  return (
    <View style={vaultSharedStyles.detailBody}>
      <Text style={vaultSharedStyles.detailHeading}>Financial Year 20{item.fy}</Text>
      <Text style={vaultSharedStyles.detailDescription}>1-Apr to 31-Mar · period lock enforcement</Text>
      <View style={vaultSharedStyles.metricGrid}>
        <View style={[vaultSharedStyles.metric, { backgroundColor: locked ? '#fef2f2' : '#ecfdf5' }]}>
          <GradientText colors={locked ? ['#dc2626', '#ef4444'] : ['#059669', '#10b981']} style={vaultSharedStyles.metricValue}>
            {locked ? 'LOCKED' : 'OPEN'}
          </GradientText>
          <Text style={vaultSharedStyles.metricLabel}>Period Status</Text>
        </View>
      </View>
      <View style={vaultSharedStyles.pairCard}>
        <Pair label="Start Date" value={item.start_date} />
        <Pair label="End Date" value={item.end_date} />
        <Pair label="Locked At" value={item.locked_at ? String(item.locked_at) : null} />
        <Pair label="Locked By" value={item.locked_by} />
        <Pair label="Notes" value={item.notes} />
      </View>
      <View style={[styles.notice, { backgroundColor: locked ? '#fef2f2' : '#eff6ff', borderColor: locked ? '#fecaca' : '#bfdbfe' }]}>
        <Text style={styles.noticeText}>
          {locked
            ? `Posting, voiding and unbilling for ${item.start_date} to ${item.end_date} are blocked.`
            : `Posting between ${item.start_date} and ${item.end_date} is allowed. Sealing the year blocks backdated entries.`}
        </Text>
      </View>
      {canAct ? (
        <ActionButton
          label={locked ? 'Unlock FY (Admin Override)' : 'Lock & Seal Financial Year'}
          color={locked ? '#dc2626' : '#d97706'}
          busy={busy}
          onPress={act}
        />
      ) : null}
    </View>
  );
}

// ═══════════════════════════════════════════════════════════════════════════
// BANK RECON — paste a statement and match it (web: vault-summary.js)
// ═══════════════════════════════════════════════════════════════════════════
export function BankReconRow({ isSelected, onSelect }) {
  return (
    <ListItem
      title="Bank Reconciliation"
      subtitle="Paste statement · parse and match"
      status="pending"
      onPress={onSelect}
      style={isSelected ? styles.selected : undefined}
    />
  );
}

export function BankReconDetail() {
  const [raw, setRaw] = useState('');
  const [result, setResult] = useState(null);

  const parse = () => {
    const text = raw.trim();
    if (!text) {
      setResult({ error: 'Paste bank statement data first.' });
      return;
    }
    let rows = [];
    try {
      const json = JSON.parse(text);
      if (Array.isArray(json)) rows = json;
    } catch (_) {
      rows = text.split('\n').filter((l) => l.trim()).map((line) => {
        const p = line.split('\t');
        return {
          date: (p[0] || '').trim(),
          ref: (p[1] || '').trim(),
          debit: parseFloat(p[2]) || 0,
          credit: parseFloat(p[3]) || 0,
          narration: p.slice(4).join(' ').trim(),
        };
      });
    }
    if (!rows.length) {
      setResult({ error: 'No transactions parsed.' });
      return;
    }
    // The web module has no posted payments to match against yet.
    setResult({ rows });
  };

  return (
    <View style={vaultSharedStyles.detailBody}>
      <Text style={vaultSharedStyles.detailHeading}>Bank Reconciliation</Text>
      <Text style={vaultSharedStyles.detailDescription}>
        Paste bank statement transactions (TSV: date, ref, debit, credit, narration) or a JSON array.
      </Text>
      <TextInput
        value={raw}
        onChangeText={setRaw}
        multiline
        numberOfLines={8}
        placeholder={'2026-04-01\tNEFT123\t0\t50000\tPayment received'}
        placeholderTextColor="#94a3b8"
        style={styles.statementInput}
      />
      <ActionButton label="Parse & Match" onPress={parse} />
      {result?.error ? <Text style={styles.errorText}>{result.error}</Text> : null}
      {result?.rows ? (
        <View style={styles.reconResult}>
          <Text style={styles.reconSummary}>
            {result.rows.length} statement line(s) parsed · 0 matched · 0 unmatched
          </Text>
          <Text style={styles.reconNote}>
            Matching waits for the accounting engine payment feed, same as the web ledger.
          </Text>
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  selected: { borderColor: '#6366f1', backgroundColor: '#eef2ff' },
  badge: { paddingHorizontal: 8, paddingVertical: 2, borderRadius: 999 },
  badgeText: { fontSize: 9, fontWeight: '900', letterSpacing: 0.4 },
  entriesCard: {
    marginTop: 12,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#e2e8f0',
    backgroundColor: '#fff',
    padding: 10,
  },
  entriesTitle: { fontSize: 11, fontWeight: '900', color: '#334155', textTransform: 'uppercase', marginBottom: 6 },
  entriesEmpty: { color: '#94a3b8', fontSize: 11, paddingVertical: 6 },
  entryRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingVertical: 6,
    borderBottomWidth: 1,
    borderBottomColor: '#f1f5f9',
  },
  entryTotal: { borderBottomWidth: 0, borderTopWidth: 1, borderTopColor: '#cbd5e1', marginTop: 2 },
  entryAccount: { fontSize: 11, fontWeight: '700', color: '#1e293b' },
  entryMeta: { fontSize: 10, color: '#64748b', marginTop: 1 },
  entryAmount: { width: 84, textAlign: 'right', fontSize: 11, fontWeight: '700' },
  voidBtn: {
    marginTop: 12,
    paddingVertical: 10,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: '#fecaca',
    backgroundColor: '#fef2f2',
    alignItems: 'center',
  },
  voidBtnText: { color: '#b91c1c', fontSize: 12, fontWeight: '800' },
  voidCard: { marginTop: 12, padding: 12, borderRadius: 10, borderWidth: 1, borderColor: '#fecaca', backgroundColor: '#fef2f2' },
  voidTitle: { fontSize: 12, fontWeight: '900', color: '#991b1b' },
  voidHint: { fontSize: 10, color: '#b91c1c', marginTop: 2, marginBottom: 8 },
  voidInput: {
    borderWidth: 1,
    borderColor: '#fca5a5',
    borderRadius: 8,
    paddingHorizontal: 10,
    paddingVertical: 8,
    fontSize: 12,
    color: '#0f172a',
    backgroundColor: '#fff',
  },
  voidRow: { flexDirection: 'row', gap: 8, marginTop: 10 },
  voidCancel: { flex: 1, paddingVertical: 9, borderRadius: 8, backgroundColor: '#fff', borderWidth: 1, borderColor: '#e2e8f0', alignItems: 'center' },
  voidCancelText: { color: '#475569', fontSize: 12, fontWeight: '700' },
  voidConfirm: { flex: 1, paddingVertical: 9, borderRadius: 8, backgroundColor: '#dc2626', alignItems: 'center' },
  voidConfirmText: { color: '#fff', fontSize: 12, fontWeight: '800' },
  notice: {
    marginTop: 12,
    padding: 12,
    borderRadius: 10,
    borderWidth: 1,
  },
  noticeText: { color: '#475569', fontSize: 11, lineHeight: 17 },
  statementInput: {
    minHeight: 140,
    borderWidth: 1,
    borderColor: '#cbd5e1',
    borderRadius: 10,
    padding: 10,
    fontSize: 12,
    color: '#0f172a',
    marginTop: 10,
    marginBottom: 10,
    textAlignVertical: 'top',
    backgroundColor: '#fff',
  },
  errorText: { color: '#b91c1c', fontSize: 12, marginTop: 10 },
  reconResult: { marginTop: 12, padding: 12, borderRadius: 10, backgroundColor: '#f8fafc', borderWidth: 1, borderColor: '#e2e8f0' },
  reconSummary: { color: '#0f172a', fontSize: 12, fontWeight: '800' },
  reconNote: { color: '#64748b', fontSize: 11, marginTop: 4, lineHeight: 16 },
});

// List-pane message for tiles whose web source is still empty.
export const placeholderEmptyText = (tileId) => {
  const copy = PLACEHOLDER_COPY[tileId];
  return copy ? copy.title : null;
};

export const LedgerExtraTiles = {
  billing: { Row: BillingRow, Detail: BillingDetail },
  'billing-console': { Row: BillingConsoleRow, Detail: BillingConsoleDetail },
  cheques: { Row: ChequesRow, Detail: ChequesDetail },
  employees: { Row: EmployeesRow, Detail: EmployeesDetail },
  payroll: { Row: PayrollRow, Detail: PayrollDetail },
  'close-fy': { Row: CloseFyRow, Detail: CloseFyDetail },
  'bank-recon': { Row: BankReconRow, Detail: BankReconDetail },
  'bulk-import': { Row: PlaceholderRow, Detail: PlaceholderDetail },
  wallet: { Row: PlaceholderRow, Detail: PlaceholderDetail },
  'expense-claims': { Row: PlaceholderRow, Detail: PlaceholderDetail },
  'petty-cash': { Row: PlaceholderRow, Detail: PlaceholderDetail },
  'staff-advances': { Row: PlaceholderRow, Detail: PlaceholderDetail },
  'branch-advances': { Row: PlaceholderRow, Detail: PlaceholderDetail },
  'journal-entries': { Row: PlaceholderRow, Detail: PlaceholderDetail },
  'opening-balances': { Row: PlaceholderRow, Detail: PlaceholderDetail },
  recurring: { Row: PlaceholderRow, Detail: PlaceholderDetail },
  'pending-approvals': { Row: PlaceholderRow, Detail: PlaceholderDetail },
};

export default LedgerExtraTiles;
