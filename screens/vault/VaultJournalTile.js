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

export function JournalRow({ item, isSelected, onSelect }) {
  const amount = Number(item.amount || item.total_amount || 0);
  const isVoid = docStatus(item) === 'VOID';
  const docNo = item.doc_no || item.transaction_no || `JRN #${item.id}`;

  return (
    <ListItem
      key={`jrn-${item.id || docNo}`}
      title={docNo}
      subtitle={[
        `${formatDate(item.doc_date || item.transaction_date || item.date)}${item.branch_code || item.branch ? ` · ${item.branch_code || item.branch}` : ''}`,
        item.narration || item.ref_no || 'Manual Journal Entry',
      ].filter(Boolean)}
      status={isVoid ? 'pending' : 'active'}
      trailing={(
        <View style={vaultSharedStyles.trailingRight}>
          <Text style={[vaultSharedStyles.amountText, isVoid ? { textDecorationLine: 'line-through', color: '#94a3b8' } : { color: '#059669' }]}>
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

export function JournalDetail({ item, apiCall, onRefresh, role = 'ACCOUNTANT', onNewJournal }) {
  const docNo = item.doc_no || item.transaction_no || item.id;
  const amount = Number(item.amount || item.total_amount || 0);
  const isVoid = docStatus(item) === 'VOID';
  const canCreate = (ROLE_LEVELS[String(role || '').toUpperCase()] || 0) >= ROLE_LEVELS.ACCOUNTANT;

  return (
    <View style={vaultSharedStyles.detailBody}>
      <Text style={vaultSharedStyles.detailHeading}>{docNo}</Text>
      <Text style={vaultSharedStyles.detailDescription}>
        Journal Voucher · Branch {item.branch_code || item.branch || 'MAIN'}
      </Text>

      <View style={vaultSharedStyles.metricGrid}>
        <View style={[vaultSharedStyles.metric, { backgroundColor: '#ecfdf5' }]}>
          <GradientText colors={['#059669', '#10b981']} style={vaultSharedStyles.metricValue}>
            {money(amount)}
          </GradientText>
          <Text style={vaultSharedStyles.metricLabel}>Voucher Total</Text>
        </View>
        <View style={[vaultSharedStyles.metric, { backgroundColor: '#eff6ff' }]}>
          <GradientText colors={['#2563eb', '#3b82f6']} style={vaultSharedStyles.metricValue}>
            {formatDate(item.doc_date || item.transaction_date || item.date)}
          </GradientText>
          <Text style={vaultSharedStyles.metricLabel}>Posting Date</Text>
        </View>
      </View>

      <View style={vaultSharedStyles.pairCard}>
        <View style={vaultSharedStyles.detailPair}>
          <Text style={vaultSharedStyles.detailKey}>Reference</Text>
          <Text style={vaultSharedStyles.detailValue}>{item.ref_no || item.reference || '—'}</Text>
        </View>
        <View style={vaultSharedStyles.detailPair}>
          <Text style={vaultSharedStyles.detailKey}>Narration</Text>
          <Text style={vaultSharedStyles.detailValue}>{item.narration || 'Journal entry'}</Text>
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

      <DocEntries docNo={docNo} apiCall={apiCall} />

      <TallyPrintBar
        title={`Journal - ${docNo}`}
        fileName={`journal_${docNo || 'voucher'}.pdf`}
        buildHtml={() => buildVoucherHtmlWithFetch(apiCall, docNo, {
          voucherType: 'JOURNAL VOUCHER',
          partyLabel: 'Account / Branch',
          partyName: item.branch_code || item.branch || 'MAIN',
          referenceLabel: 'Ref #',
          referenceValue: item.ref_no || item.reference || '—',
          date: item.doc_date || item.transaction_date || item.date,
          amount,
          narration: item.narration || 'Manual journal entry',
        })}
      />

      {canCreate && onNewJournal ? (
        <Button variant="secondary" size="sm" icon="plus" label="New Journal Entry" onPress={onNewJournal} style={{ marginTop: 12 }} />
      ) : null}

      <VoidDocument item={item} role={role} apiCall={apiCall} onRefresh={onRefresh} docNo={docNo} />
    </View>
  );
}

const makeLine = () => ({ account_code: '', debit: '', credit: '', memo: '' });

export function JournalCreateModal({
  visible = false,
  mode = 'journal', // 'journal' | 'opening'
  onClose,
  apiCall,
  onCreated,
  coaRows = [],
  activeBranch = 'MAIN',
}) {
  const isOpening = mode === 'opening';
  const todayIso = useMemo(() => new Date().toISOString().slice(0, 10), []);
  const [docDate, setDocDate] = useState(todayIso);
  const [refNo, setRefNo] = useState('');
  const [narration, setNarration] = useState('');
  const [lines, setLines] = useState([makeLine(), makeLine()]);
  const [datePickerOpen, setDatePickerOpen] = useState(false);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!visible) return;
    setDocDate(new Date().toISOString().slice(0, 10));
    setRefNo(isOpening ? `OB-${new Date().getFullYear()}` : '');
    setNarration(isOpening ? 'Opening Balance Entry' : '');
    setLines([makeLine(), makeLine()]);
  }, [visible, isOpening]);

  const accountOptions = useMemo(() => (
    (coaRows || []).map((a) => {
      const code = String(a.code || a.account_code || '').trim();
      const name = String(a.name || a.account_name || code).trim();
      return { value: code, label: `${code} · ${name}` };
    }).filter((o) => o.value)
  ), [coaRows]);

  const totals = useMemo(() => {
    let dr = 0;
    let cr = 0;
    lines.forEach((l) => {
      dr += Math.max(0, Number(l.debit || 0));
      cr += Math.max(0, Number(l.credit || 0));
    });
    return { dr, cr, balanced: dr > 0 && Math.abs(dr - cr) < 0.01 };
  }, [lines]);

  const updateLine = (idx, patch) => {
    setLines((prev) => prev.map((r, i) => (i === idx ? { ...r, ...patch } : r)));
  };

  const handleSubmit = async () => {
    const clean = lines
      .map((l) => ({
        account_code: String(l.account_code || '').trim(),
        debit: Math.max(0, Number(l.debit || 0)),
        credit: Math.max(0, Number(l.credit || 0)),
        entity_code: activeBranch || 'MAIN',
        entity_type: 'BRANCH',
        memo: String(l.memo || narration || '').trim() || undefined,
      }))
      .filter((l) => l.account_code && (l.debit > 0 || l.credit > 0));

    if (clean.length < 2) {
      Alert.alert('Validation', 'Add at least 2 balanced account lines (Debit & Credit).');
      return;
    }
    if (!totals.balanced) {
      Alert.alert('Unbalanced', `Total Debit (${money(totals.dr)}) must equal Total Credit (${money(totals.cr)}).`);
      return;
    }

    setSaving(true);
    try {
      const res = await apiCall('/api/accounting/journal', 'POST', {
        doc_date: docDate || todayIso,
        branch_code: activeBranch || 'MAIN',
        ref_no: refNo.trim() || undefined,
        narration: narration.trim() || (isOpening ? 'Opening Balance' : 'Manual Journal Entry'),
        entries: clean,
        metadata: {
          source: isOpening ? 'opening_balance' : 'manual_journal',
        },
      });
      Alert.alert('Posted', `Journal ${res?.doc_no || ''} posted successfully.`);
      if (onCreated) onCreated(res);
      if (onClose) onClose();
    } catch (err) {
      Alert.alert('Error', err?.message || 'Failed to post journal entry');
    } finally {
      setSaving(false);
    }
  };

  if (!visible) return null;

  return (
    <SheetModal
      visible={visible}
      onClose={onClose}
      title={isOpening ? 'Post Opening Balance' : 'New Journal Voucher'}
      subtitle={`Branch: ${activeBranch || 'MAIN'} · Double-Entry GL`}
      icon="book-open-variant"
      colors={['#059669', '#10b981']}
      footer={(
        <>
          <Button variant="secondary" label="Cancel" onPress={onClose} style={{ flex: 1 }} />
          <Button
            variant="primary"
            icon="check"
            label={saving ? 'Posting…' : 'Post Journal'}
            disabled={saving}
            onPress={handleSubmit}
            style={{ flex: 1.4 }}
          />
        </>
      )}
    >
      <View style={{ flexDirection: 'row', gap: 10 }}>
        <View style={[styles.fieldGroup, { flex: 1 }]}>
          <Text style={styles.fieldLabel}>Posting Date *</Text>
          <TouchableOpacity
            style={[styles.input, { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }]}
            onPress={() => setDatePickerOpen(true)}
          >
            <Text style={{ fontSize: 13, fontWeight: '700', color: '#0f172a' }}>{docDate}</Text>
            <Icon name="calendar" size={14} color="#059669" />
          </TouchableOpacity>
        </View>
        <View style={[styles.fieldGroup, { flex: 1 }]}>
          <Text style={styles.fieldLabel}>Ref #</Text>
          <TextInput value={refNo} onChangeText={setRefNo} placeholder="Optional ref" placeholderTextColor="#94a3b8" style={styles.input} />
        </View>
      </View>

      <View style={styles.fieldGroup}>
        <Text style={styles.fieldLabel}>Narration *</Text>
        <TextInput value={narration} onChangeText={setNarration} placeholder="Journal narration…" placeholderTextColor="#94a3b8" style={styles.input} />
      </View>

      <View style={styles.sectionHeader}>
        <Text style={styles.sectionTitle}>GL Lines ({lines.length})</Text>
        <TouchableOpacity style={styles.addLineBtn} onPress={() => setLines((p) => [...p, makeLine()])}>
          <Icon name="plus" size={13} color="#059669" />
          <Text style={styles.addLineText}>Add Line</Text>
        </TouchableOpacity>
      </View>

      {lines.map((row, idx) => (
        <View key={`jrn-line-${idx}`} style={styles.lineCard}>
          <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 }}>
            <Text style={styles.lineBadge}>Line #{idx + 1}</Text>
            {lines.length > 2 ? (
              <TouchableOpacity onPress={() => setLines((p) => p.filter((_, i) => i !== idx))}>
                <Icon name="close" size={15} color="#dc2626" />
              </TouchableOpacity>
            ) : null}
          </View>
          <View style={styles.fieldGroup}>
            <Dropdown value={row.account_code} options={accountOptions} onChange={(v) => updateLine(idx, { account_code: v })} placeholder="Select GL Account…" searchable />
          </View>
          <View style={{ flexDirection: 'row', gap: 8 }}>
            <View style={{ flex: 1 }}>
              <Text style={styles.miniLabel}>Debit (₹)</Text>
              <TextInput
                value={String(row.debit)}
                onChangeText={(v) => updateLine(idx, { debit: v, credit: v ? '' : row.credit })}
                keyboardType="decimal-pad"
                placeholder="0.00"
                placeholderTextColor="#94a3b8"
                style={styles.inputSm}
              />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={styles.miniLabel}>Credit (₹)</Text>
              <TextInput
                value={String(row.credit)}
                onChangeText={(v) => updateLine(idx, { credit: v, debit: v ? '' : row.debit })}
                keyboardType="decimal-pad"
                placeholder="0.00"
                placeholderTextColor="#94a3b8"
                style={styles.inputSm}
              />
            </View>
          </View>
        </View>
      ))}

      <View style={[styles.balanceBox, totals.balanced ? styles.balanceOk : styles.balanceWarn]}>
        <Text style={styles.balanceText}>Dr {money(totals.dr)}  ·  Cr {money(totals.cr)}</Text>
        <Text style={[styles.balanceStatus, { color: totals.balanced ? '#15803d' : '#b45309' }]}>
          {totals.balanced ? '✓ Balanced' : `Diff: ${money(Math.abs(totals.dr - totals.cr))}`}
        </Text>
      </View>

      <DatePickerModal
        visible={datePickerOpen}
        value={docDate}
        onChange={(d) => { setDocDate(d); setDatePickerOpen(false); }}
        onClose={() => setDatePickerOpen(false)}
        colors={['#059669', '#10b981']}
      />
    </SheetModal>
  );
}

const styles = StyleSheet.create({
  listItemSelected: { borderColor: '#059669', backgroundColor: '#ecfdf5' },
  fieldGroup: { marginBottom: 10 },
  fieldLabel: { fontSize: 11.5, fontWeight: '800', color: '#334155', marginBottom: 4 },
  miniLabel: { fontSize: 10.5, fontWeight: '700', color: '#64748b', marginBottom: 3 },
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
  sectionHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 },
  sectionTitle: { fontSize: 12.5, fontWeight: '900', color: '#0f172a' },
  addLineBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: '#ecfdf5',
    borderWidth: 1,
    borderColor: '#a7f3d0',
    borderRadius: 8,
    paddingHorizontal: 10,
    paddingVertical: 5,
  },
  addLineText: { fontSize: 11.5, fontWeight: '800', color: '#059669' },
  lineCard: { backgroundColor: '#f8fafc', borderWidth: 1, borderColor: '#e2e8f0', borderRadius: 12, padding: 10, marginBottom: 10 },
  lineBadge: { fontSize: 11, fontWeight: '900', color: '#475569', textTransform: 'uppercase' },
  balanceBox: { borderRadius: 10, borderWidth: 1, padding: 10, flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 },
  balanceOk: { backgroundColor: '#f0fdf4', borderColor: '#bbf7d0' },
  balanceWarn: { backgroundColor: '#fffbeb', borderColor: '#fde68a' },
  balanceText: { fontSize: 12, fontWeight: '800', color: '#0f172a' },
  balanceStatus: { fontSize: 11.5, fontWeight: '900' },
});

export default { Row: JournalRow, Detail: JournalDetail, JournalCreateModal };
