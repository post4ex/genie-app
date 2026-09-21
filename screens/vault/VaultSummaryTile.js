import React from 'react';
import { View, Text, StyleSheet } from 'react-native';
import GradientText from '../../components/GradientText';
import ListItem from '../../components/ListItem';
import { accentSparkle } from '../../components/Tile';
import { money, moneySigned, vaultSharedStyles } from './vaultShared';

const VAULT = { from: '#0f172a', to: '#334155' };

export function Row({ item, summary = {}, isSelected, onSelect }) {
  return (
    <ListItem
      key="summary-row"
      title="Financial Summary"
      subtitle={[
        `Receivables ${moneySigned(summary.receivable || 0)} · Bank & Cash ${moneySigned(summary.bank || 0)}`,
        `Revenue ${moneySigned(summary.revenue || 0)} · Expenses ${moneySigned(summary.expense || 0)}`,
      ]}
      status={summary.posted ? 'active' : 'pending'}
      onPress={onSelect}
      style={isSelected ? styles.listItemSelected : undefined}
    />
  );
}

export function Detail({ summary = {}, branch = '', customerCount = 0 }) {
  return (
    <View style={vaultSharedStyles.detailBody}>
      <Text style={vaultSharedStyles.detailHeading}>Financial Summary</Text>
      <Text style={vaultSharedStyles.detailDescription}>
        {branch ? `Branch ${branch}` : 'All branches'} · {summary.posted ? 'live general ledger' : 'live double-entry overview'}
      </Text>
      <View style={vaultSharedStyles.metricGrid}>
        {[
          ['Receivables', summary.receivable, ['#0ea5e9', '#2563eb'], '#eff6ff'],
          ['Bank & Cash', summary.bank, ['#16a34a', '#22c55e'], '#f0fdf4'],
          ['Revenue (FY)', summary.revenue, ['#7c3aed', '#4f46e5'], '#eef2ff'],
          ['Expenses', summary.expense, ['#f59e0b', '#d97706'], '#fffbeb'],
        ].map(([label, value, grad, bg]) => (
          <View key={label} style={[vaultSharedStyles.metric, { backgroundColor: bg }]}>
            <GradientText colors={grad} style={vaultSharedStyles.metricValue}>
              {moneySigned(value || 0)}
            </GradientText>
            <Text style={vaultSharedStyles.metricLabel}>{label}</Text>
          </View>
        ))}
      </View>
      <View style={[styles.netCard, accentSparkle(VAULT.from, true)]}>
        <Text style={vaultSharedStyles.metricLabel}>PROFIT (REVENUE − EXPENSES)</Text>
        <GradientText colors={[VAULT.from, VAULT.to]} style={styles.netValue}>
          {summary.posted ? moneySigned(summary.profit) : '₹0.00'}
        </GradientText>
        <Text style={vaultSharedStyles.detailDescription}>
          Receivables outstanding: {money(summary.receivable || 0)} across {customerCount} client account(s)
        </Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  netCard: {
    padding: 16,
    borderRadius: 14,
    backgroundColor: '#fff',
    borderWidth: 1.5,
    marginTop: 12,
  },
  netValue: {
    fontSize: 28,
    fontWeight: '900',
    marginTop: 4,
    marginBottom: 6,
  },
  listItemSelected: {
    borderColor: '#0284c7',
    backgroundColor: '#f0f9ff',
  },
});

export default { Row, Detail };
