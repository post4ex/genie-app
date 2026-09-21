import React from 'react';
import { View, Text, StyleSheet } from 'react-native';
import GradientText from '../../components/GradientText';
import ListItem from '../../components/ListItem';
import { money, moneySigned, ACC_TYPE_LABEL, vaultSharedStyles } from './vaultShared';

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

export function Detail({ item, tbReport = {} }) {
  const debit = Number(item.debit) || 0;
  const credit = Number(item.credit) || 0;
  const net = item.net != null ? item.net : (debit - credit);

  const totalDebits = Number(tbReport?.total_debits || tbReport?.total_debit || 0);
  const totalCredits = Number(tbReport?.total_credits || tbReport?.total_credit || 0);
  const diff = Math.abs(totalDebits - totalCredits);
  const isBalanced = diff < 0.01;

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
  paritySub: {
    fontSize: 11,
    color: '#475569',
    marginTop: 3,
  },
});

export default { Row, Detail };
