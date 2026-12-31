import React, { useMemo } from 'react';
import { View, Text, StyleSheet } from 'react-native';
import GradientText from '../../components/GradientText';
import ListItem from '../../components/ListItem';
import Button from '../../components/Button';
import TallyPrintBar from '../../components/TallyPrintBar';
import { buildTallyStatementHtml } from '../../utils/tallyPrint';
import { money, moneySigned, vaultSharedStyles } from './vaultShared';

export function Row({ item, isSelected, onSelect }) {
  const name = item.label || item.name || item.account || '—';
  const debit = Number(item.debit) || 0;
  const credit = Number(item.credit) || 0;
  const net = item.net != null ? item.net : (debit - credit);

  return (
    <ListItem
      key={`tb-${item.account || item.id}`}
      title={String(name)}
      subtitle={[
        item.account ? `A/C #${item.account}` : '',
        `Dr ${money(debit)} · Cr ${money(credit)}`,
      ].filter(Boolean)}
      trailing={(
        <View style={vaultSharedStyles.trailingRight}>
          <Text style={[vaultSharedStyles.amountText, { color: Number(net) < 0 ? '#b91c1c' : '#0f172a' }]}>
            {moneySigned(net)}
          </Text>
          <Text style={vaultSharedStyles.amountMuted}>{net >= 0 ? 'Dr balance' : 'Cr balance'}</Text>
        </View>
      )}
      onPress={onSelect}
      style={isSelected ? styles.listItemSelected : undefined}
    />
  );
}

export function Detail({ item, tbReport = {}, onViewInCoa }) {
  const debit = Number(item.debit) || 0;
  const credit = Number(item.credit) || 0;
  const net = item.net != null ? item.net : (debit - credit);

  const totalDebits = Number(tbReport?.total_debits || tbReport?.total_debit || 0);
  const totalCredits = Number(tbReport?.total_credits || tbReport?.total_credit || 0);
  const diff = Math.abs(totalDebits - totalCredits);
  const isBalanced = diff < 0.01;

  const categorySummary = useMemo(() => {
    const rows = Array.isArray(tbReport?.rows) ? tbReport.rows : (Array.isArray(tbReport?.accounts) ? tbReport.accounts : []);
    const cats = {
      ASSET:     { name: 'Assets', count: 0, dr: 0, cr: 0, color: '#2563eb', bg: '#eff6ff' },
      LIABILITY: { name: 'Liabilities', count: 0, dr: 0, cr: 0, color: '#b45309', bg: '#fffbeb' },
      EQUITY:    { name: 'Equity', count: 0, dr: 0, cr: 0, color: '#7c3aed', bg: '#faf5ff' },
      REVENUE:   { name: 'Revenue', count: 0, dr: 0, cr: 0, color: '#059669', bg: '#ecfdf5' },
      EXPENSE:   { name: 'Expenses', count: 0, dr: 0, cr: 0, color: '#dc2626', bg: '#fef2f2' },
    };
    rows.forEach((r) => {
      const rawCat = String(r.category || r.account_type || '').toUpperCase();
      const key = rawCat.includes('ASSET') || rawCat === 'BANK' || rawCat === 'RECEIVABLE' ? 'ASSET'
        : rawCat.includes('LIAB') || rawCat === 'PAYABLE' ? 'LIABILITY'
        : rawCat.includes('EQUITY') ? 'EQUITY'
        : rawCat.includes('REV') || rawCat.includes('INCOME') ? 'REVENUE'
        : rawCat.includes('EXP') ? 'EXPENSE'
        : null;
      if (!key || !cats[key]) return;
      cats[key].count += 1;
      cats[key].dr += Number(r.debit ?? r.total_debit) || 0;
      cats[key].cr += Number(r.credit ?? r.total_credit) || 0;
    });
    return Object.entries(cats);
  }, [tbReport]);

  const buildTrialBalanceHtml = () => {
    const rows = Array.isArray(tbReport?.rows) ? tbReport.rows : (Array.isArray(tbReport?.accounts) ? tbReport.accounts : [item]);
    return buildTallyStatementHtml({
      title: 'TRIAL BALANCE REPORT',
      subtitle: isBalanced ? 'Trial Balance in Parity (Balanced)' : `Discrepancy: ${money(diff)}`,
      metaPairs: [
        ['Total Debits', money(totalDebits)],
        ['Total Credits', money(totalCredits)],
        ['Status', isBalanced ? 'Balanced' : `Diff ${money(diff)}`],
      ],
      columns: [
        { label: 'Code' },
        { label: 'Account' },
        { label: 'Debit', align: 'right' },
        { label: 'Credit', align: 'right' },
      ],
      rows: rows.map((r) => [
        r.account || r.account_code || '—',
        r.label || r.name || r.account_name || '—',
        (Number(r.debit ?? r.total_debit) || 0).toFixed(2),
        (Number(r.credit ?? r.total_credit) || 0).toFixed(2),
      ]),
      totalsRow: ['TOTAL', `${rows.length} accounts`, totalDebits.toFixed(2), totalCredits.toFixed(2)],
    });
  };

  return (
    <View style={vaultSharedStyles.detailBody}>
      <Text style={vaultSharedStyles.detailHeading}>{item.label || item.name || item.account}</Text>
      <Text style={vaultSharedStyles.detailDescription}>
        Trial Balance Entry · Account #{item.account || item.account_code || '—'}
      </Text>

      {/* Parity Status Banner */}
      <View style={[styles.parityBanner, { backgroundColor: isBalanced ? '#f0fdf4' : '#fef2f2', borderColor: isBalanced ? '#86efac' : '#fca5a5' }]}>
        <Text style={[styles.parityTitle, { color: isBalanced ? '#15803d' : '#b91c1c' }]}>
          {isBalanced ? '✓ Trial Balance in Parity (Balanced)' : '⚠ Discrepancy Detected'}
        </Text>
        <Text style={styles.paritySub}>
          Total Debits: {money(totalDebits)} · Total Credits: {money(totalCredits)}
          {!isBalanced ? ` · Difference: ${money(diff)}` : ''}
        </Text>
      </View>

      <View style={vaultSharedStyles.metricGrid}>
        <View style={[vaultSharedStyles.metric, { backgroundColor: '#f1f5f9' }]}>
          <GradientText colors={['#64748b', '#334155']} style={vaultSharedStyles.metricValue}>
            {money(debit)}
          </GradientText>
          <Text style={vaultSharedStyles.metricLabel}>Total Debit</Text>
        </View>
        <View style={[vaultSharedStyles.metric, { backgroundColor: '#f1f5f9' }]}>
          <GradientText colors={['#64748b', '#334155']} style={vaultSharedStyles.metricValue}>
            {money(credit)}
          </GradientText>
          <Text style={vaultSharedStyles.metricLabel}>Total Credit</Text>
        </View>
        <View style={[vaultSharedStyles.metric, { backgroundColor: '#eef2ff' }]}>
          <GradientText colors={['#7c3aed', '#4f46e5']} style={vaultSharedStyles.metricValue}>
            {moneySigned(net)}
          </GradientText>
          <Text style={vaultSharedStyles.metricLabel}>Net Closing</Text>
        </View>
      </View>

      <View style={vaultSharedStyles.pairCard}>
        <View style={vaultSharedStyles.detailPair}>
          <Text style={vaultSharedStyles.detailKey}>Account Number</Text>
          <Text style={vaultSharedStyles.detailValue}>{item.account || '—'}</Text>
        </View>
        <View style={vaultSharedStyles.detailPair}>
          <Text style={vaultSharedStyles.detailKey}>Account Name</Text>
          <Text style={vaultSharedStyles.detailValue}>{item.label || item.name || '—'}</Text>
        </View>
        <View style={vaultSharedStyles.detailPair}>
          <Text style={vaultSharedStyles.detailKey}>Entry Classification</Text>
          <Text style={vaultSharedStyles.detailValue}>{net >= 0 ? 'Debit Normal Balance' : 'Credit Normal Balance'}</Text>
        </View>
        <View style={vaultSharedStyles.detailPair}>
          <Text style={vaultSharedStyles.detailKey}>System Entity</Text>
          <Text style={vaultSharedStyles.detailValue}>Entity #1 (Corporate Books)</Text>
        </View>
      </View>

      {onViewInCoa ? (
        <View style={styles.actionsRow}>
          <Button
            variant="primary"
            size="sm"
            icon="forward"
            label="View in COA"
            onPress={() => onViewInCoa(item.account || item.account_code)}
            style={{ flex: 1 }}
          />
        </View>
      ) : null}
      <TallyPrintBar
        title="Trial Balance Report"
        fileName="trial_balance.pdf"
        buildHtml={buildTrialBalanceHtml}
      />

      {categorySummary.some(([, d]) => d.count > 0) ? (
        <View style={styles.eqCard}>
          <Text style={styles.eqTitle}>MASTER ACCOUNTING EQUATION</Text>
          <Text style={styles.eqSub}>Assets + Expenses = Liabilities + Equity + Revenue</Text>
          {categorySummary.map(([key, d]) => {
            const cNet = Math.abs(d.dr - d.cr);
            const side = (key === 'ASSET' || key === 'EXPENSE') ? (d.dr >= d.cr ? 'Dr' : 'Cr') : (d.cr >= d.dr ? 'Cr' : 'Dr');
            return (
              <View key={key} style={styles.eqRow}>
                <View style={[styles.eqBadge, { backgroundColor: d.bg }]}>
                  <Text style={[styles.eqBadgeText, { color: d.color }]}>{d.name} ({d.count})</Text>
                </View>
                <Text style={styles.eqVal}>{money(cNet)} {side}</Text>
              </View>
            );
          })}
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  listItemSelected: {
    borderColor: '#7c3aed',
    backgroundColor: '#eef2ff',
  },
  parityBanner: {
    padding: 12,
    borderRadius: 10,
    borderWidth: 1,
    marginVertical: 10,
  },
  parityTitle: {
    fontSize: 12,
    fontWeight: '800',
  },
  actionsRow: { flexDirection: 'row', gap: 8, marginTop: 12 },
  eqCard: { marginTop: 14, padding: 12, borderRadius: 12, borderWidth: 1, borderColor: '#e2e8f0', backgroundColor: '#fff' },
  eqTitle: { fontSize: 10, fontWeight: '900', color: '#475569', letterSpacing: 0.6 },
  eqSub: { fontSize: 10, color: '#94a3b8', marginTop: 2, marginBottom: 8 },
  eqRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingVertical: 6, borderTopWidth: 1, borderTopColor: '#f1f5f9' },
  eqBadge: { paddingHorizontal: 8, paddingVertical: 3, borderRadius: 6 },
  eqBadgeText: { fontSize: 11, fontWeight: '800' },
  eqVal: { fontSize: 12, fontWeight: '800', color: '#0f172a' },
  paritySub: {
    fontSize: 11,
    color: '#475569',
    marginTop: 3,
  },
});

export default { Row, Detail };
