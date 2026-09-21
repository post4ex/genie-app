import React from 'react';
import { View, Text, StyleSheet } from 'react-native';
import GradientText from '../../components/GradientText';
import ListItem from '../../components/ListItem';
import { money, formatDate, vaultSharedStyles } from './vaultShared';

export function Row({ item, isSelected, onSelect }) {
  const amount = Number(item.amount || 0);

  return (
    <ListItem
      key={`dn-${item.id || item.transaction_no}`}
      title={item.transaction_no || `DN #${item.id}`}
      subtitle={[
        `${item.vendor_name || item.carrier_name || item.name || 'Vendor'} · ${formatDate(item.transaction_date || item.date)}`,
        item.original_bill_no ? `Against: ${item.original_bill_no}` : (item.narration || ''),
      ].filter(Boolean)}
      status="pending"
      trailing={(
        <View style={vaultSharedStyles.trailingRight}>
          <Text style={[vaultSharedStyles.amountText, { color: '#7c3aed' }]}>{money(amount)}</Text>
          <Text style={vaultSharedStyles.amountMuted}>debit note</Text>
        </View>
      )}
      onPress={onSelect}
      style={isSelected ? styles.listItemSelected : undefined}
    />
  );
}

export function Detail({ item }) {
  const amount = Number(item.amount || 0);

  return (
    <View style={vaultSharedStyles.detailBody}>
      <Text style={vaultSharedStyles.detailHeading}>{item.transaction_no || `Debit Note #${item.id}`}</Text>
      <Text style={vaultSharedStyles.detailDescription}>
        Purchase Debit Note · Supplier Payable Deduction
      </Text>

      <View style={vaultSharedStyles.metricGrid}>
        <View style={[vaultSharedStyles.metric, { backgroundColor: '#f5f3ff' }]}>
          <GradientText colors={['#7c3aed', '#6366f1']} style={vaultSharedStyles.metricValue}>
            {money(amount)}
          </GradientText>
          <Text style={vaultSharedStyles.metricLabel}>Deduction Amount</Text>
        </View>
        <View style={[vaultSharedStyles.metric, { backgroundColor: '#eff6ff' }]}>
          <GradientText colors={['#0284c7', '#38bdf8']} style={vaultSharedStyles.metricValue}>
            {formatDate(item.transaction_date || item.date)}
          </GradientText>
          <Text style={vaultSharedStyles.metricLabel}>Note Date</Text>
        </View>
      </View>

      <View style={vaultSharedStyles.pairCard}>
        <View style={vaultSharedStyles.detailPair}>
          <Text style={vaultSharedStyles.detailKey}>Carrier / Vendor</Text>
          <Text style={vaultSharedStyles.detailValue}>{item.vendor_name || item.carrier_name || item.name || '—'}</Text>
        </View>
        <View style={vaultSharedStyles.detailPair}>
          <Text style={vaultSharedStyles.detailKey}>Original Purchase Bill</Text>
          <Text style={vaultSharedStyles.detailValue}>{item.original_bill_no || item.parent_transaction_no || '—'}</Text>
        </View>
        <View style={vaultSharedStyles.detailPair}>
          <Text style={vaultSharedStyles.detailKey}>Narration / Dispute Reason</Text>
          <Text style={vaultSharedStyles.detailValue}>{item.narration || 'Weight discrepancy / rate adjustment deduction'}</Text>
        </View>
        <View style={vaultSharedStyles.detailPair}>
          <Text style={vaultSharedStyles.detailKey}>GL Reversal Impact</Text>
          <Text style={vaultSharedStyles.detailValue}>Dr Vendor Payable, Cr Freight Expense & ITC</Text>
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  listItemSelected: {
    borderColor: '#7c3aed',
    backgroundColor: '#f5f3ff',
  },
});

export default { Row, Detail };
