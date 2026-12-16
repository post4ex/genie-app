import React from 'react';
import { View, Text, StyleSheet, TouchableOpacity } from 'react-native';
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

export function Detail({ summary = {}, branch = '', customerCount = 0, onNavigateTile }) {
  const bank = Number(summary.bank || 0);
  const receivable = Number(summary.receivable || 0);
  const payable = Number(summary.payable || 0);
  const netPosture = bank + receivable - payable;

  const cards = [
    ['Receivables', receivable, ['#0ea5e9', '#2563eb'], '#eff6ff', 'customers'],
    ['Payables', payable, ['#16a34a', '#22c55e'], '#f0fdf4', 'suppliers'],
    ['Bank & Cash', bank, ['#0284c7', '#38bdf8'], '#f0f9ff', 'bank-accounts'],
    ['Revenue (FY)', summary.revenue, ['#7c3aed', '#4f46e5'], '#eef2ff', null],
    ['Expenses', summary.expense, ['#f59e0b', '#d97706'], '#fffbeb', null],
  ];

  return (
    <View style={vaultSharedStyles.detailBody}>
      <Text style={vaultSharedStyles.detailHeading}>Financial Summary</Text>
      <Text style={vaultSharedStyles.detailDescription}>
        {branch ? `Branch ${branch}` : 'All branches'} · {summary.posted ? 'live general ledger' : 'live double-entry overview'}
      </Text>
      <View style={vaultSharedStyles.metricGrid}>
        {cards.map(([label, value, grad, bg, targetTile]) => {
          const Wrap = targetTile && onNavigateTile ? TouchableOpacity : View;
          return (
            <Wrap
              key={label}
              activeOpacity={0.8}
              onPress={targetTile && onNavigateTile ? () => onNavigateTile(targetTile) : undefined}
              style={[vaultSharedStyles.metric, { backgroundColor: bg }]}
            >
              <GradientText colors={grad} style={vaultSharedStyles.metricValue}>
                {moneySigned(value || 0)}
              </GradientText>
              <Text style={vaultSharedStyles.metricLabel}>
                {label}{targetTile && onNavigateTile ? ' →' : ''}
              </Text>
            </Wrap>
          );
        })}
      </View>
      <View style={[styles.netCard, accentSparkle(VAULT.from, true)]}>
        <Text style={vaultSharedStyles.metricLabel}>NET OPERATIONAL POSTURE (BANK + RECEIVABLE − PAYABLE)</Text>
        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
          <GradientText colors={netPosture >= 0 ? ['#15803d', '#22c55e'] : ['#b91c1c', '#ef4444']} style={styles.netValue}>
            {moneySigned(netPosture)}
          </GradientText>
          <View style={[styles.badge, { backgroundColor: netPosture >= 0 ? '#dcfce7' : '#fee2e2' }]}>
            <Text style={[styles.badgeText, { color: netPosture >= 0 ? '#15803d' : '#b91c1c' }]}>
              {netPosture >= 0 ? 'SURPLUS' : 'DEFICIT'}
            </Text>
          </View>
        </View>
        <Text style={vaultSharedStyles.detailDescription}>
          Profit (Rev − Exp): {summary.posted ? moneySigned(summary.profit) : '₹0.00'} · {customerCount} client account(s)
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
    fontSize: 26,
    fontWeight: '900',
    marginTop: 4,
    marginBottom: 6,
  },
  badge: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 999,
  },
  badgeText: {
    fontSize: 10,
    fontWeight: '900',
    letterSpacing: 0.6,
  },
  listItemSelected: {
    borderColor: '#0284c7',
    backgroundColor: '#f0f9ff',
  },
});

export default { Row, Detail };
