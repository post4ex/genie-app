import React from 'react';
import { View, Text, StyleSheet } from 'react-native';
import GradientText from '../../components/GradientText';
import ListItem from '../../components/ListItem';
import { money, formatDate, vaultSharedStyles } from './vaultShared';

export function Row({ item, isSelected, onSelect }) {
  const amount = Number(item.amount || 0);

  return (
    <ListItem
      key={`cn-${item.id || item.transaction_no}`}
      title={item.transaction_no || `CN #${item.id}`}
      subtitle={[
        `${item.client_name || item.CLIENT || item.client_code || 'Client'} · ${formatDate(item.transaction_date || item.date)}`,
        item.original_invoice_no ? `Against: ${item.original_invoice_no}` : (item.narration || ''),
      ].filter(Boolean)}
      status="pending"
      trailing={(
        <View style={vaultSharedStyles.trailingRight}>
          <Text style={[vaultSharedStyles.amountText, { color: '#ea580c' }]}>{money(amount)}</Text>
          <Text style={vaultSharedStyles.amountMuted}>credit note</Text>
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
      <Text style={vaultSharedStyles.detailHeading}>{item.transaction_no || `Credit Note #${item.id}`}</Text>
      <Text style={vaultSharedStyles.detailDescription}>
        Sales Credit Note · Customer Credit Adjustment
      </Text>

      <View style={vaultSharedStyles.metricGrid}>
        <View style={[vaultSharedStyles.metric, { backgroundColor: '#fff7ed' }]}>
          <GradientText colors={['#ea580c', '#f97316']} style={vaultSharedStyles.metricValue}>
            {money(amount)}
          </GradientText>
          <Text style={vaultSharedStyles.metricLabel}>Credit Amount</Text>
        </View>
        <View style={[vaultSharedStyles.metric, { backgroundColor: '#eff6ff' }]}>
          <GradientText colors={['#0284c7', '#38bdf8']} style={vaultSharedStyles.metricValue}>
            {formatDate(item.transaction_date || item.date)}
          </GradientText>
          <Text style={vaultSharedStyles.metricLabel}>Issue Date</Text>
        </View>
      </View>

      <View style={vaultSharedStyles.pairCard}>
        <View style={vaultSharedStyles.detailPair}>
          <Text style={vaultSharedStyles.detailKey}>Client Account</Text>
          <Text style={vaultSharedStyles.detailValue}>{item.client_name || item.CLIENT || item.client_code || '—'}</Text>
        </View>
        <View style={vaultSharedStyles.detailPair}>
          <Text style={vaultSharedStyles.detailKey}>Original Sales Invoice</Text>
          <Text style={vaultSharedStyles.detailValue}>{item.original_invoice_no || item.parent_transaction_no || '—'}</Text>
        </View>
        <View style={vaultSharedStyles.detailPair}>
          <Text style={vaultSharedStyles.detailKey}>Narration / Reason</Text>
          <Text style={vaultSharedStyles.detailValue}>{item.narration || 'Sales return / rate discount adjustment'}</Text>
        </View>
        <View style={vaultSharedStyles.detailPair}>
          <Text style={vaultSharedStyles.detailKey}>GL Reversal Impact</Text>
          <Text style={vaultSharedStyles.detailValue}>Dr Revenue & Tax, Cr Client Receivables</Text>
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  listItemSelected: {
    borderColor: '#ea580c',
    backgroundColor: '#fff7ed',
  },
});

export default { Row, Detail };
