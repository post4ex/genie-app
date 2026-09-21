import React, { useState } from 'react';
import { View, Text, StyleSheet, TouchableOpacity, Alert, ActivityIndicator } from 'react-native';
import GradientText from '../../components/GradientText';
import ListItem from '../../components/ListItem';
import { money, formatDate, vaultSharedStyles } from './vaultShared';

export function Row({ item, isSelected, onSelect }) {
  const isPaid = item.cleared || item.status === 'cleared' || item.status === 'paid';
  const amount = Number(item.amount || item.total || 0);

  return (
    <ListItem
      key={`inv-${item.id || item.transaction_no}`}
      title={item.transaction_no || `Invoice #${item.id}`}
      subtitle={[
        `${item.client_name || item.CLIENT || item.client_code || 'Client'} · ${formatDate(item.transaction_date || item.date)}`,
        item.narration || '',
      ].filter(Boolean)}
      status={isPaid ? 'active' : 'pending'}
      trailing={(
        <View style={vaultSharedStyles.trailingRight}>
          <Text style={vaultSharedStyles.amountText}>{money(amount)}</Text>
          <Text style={[vaultSharedStyles.amountMuted, { color: isPaid ? '#15803d' : '#b45309', fontWeight: '800' }]}>
            {isPaid ? 'CLEARED' : 'OPEN'}
          </Text>
        </View>
      )}
      onPress={onSelect}
      style={isSelected ? styles.listItemSelected : undefined}
    />
  );
}

export function Detail({ item, onRefresh, apiCall, role = 'MANAGER' }) {
  const [acting, setActing] = useState(false);
  const isPaid = item.cleared || item.status === 'cleared' || item.status === 'paid';
  const amount = Number(item.amount || item.total || 0);
  const clearedAmount = Number(item.cleared_amount || 0);
  const remaining = Math.max(0, amount - clearedAmount);

  const canCreditNote = ['ACCOUNTANT', 'MANAGER', 'ADMIN', 'MASTER'].includes(role);

  const handleIssueCreditNote = async () => {
    if (!item.id) return;
    Alert.alert(
      'Issue Credit Note',
      `Issue a credit note against ${item.transaction_no} for ${money(remaining || amount)}?`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Issue Credit Note',
          style: 'destructive',
          onPress: async () => {
            setActing(true);
            try {
              await apiCall(`/api/accounting/invoices/${item.id}/credit-note`, 'POST', {
                narration: `Credit adjustment against invoice ${item.transaction_no}`,
              });
              Alert.alert('Success', 'Credit note generated successfully.');
              if (onRefresh) onRefresh();
            } catch (err) {
              Alert.alert('Error', err.message || 'Failed to issue credit note');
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
      <Text style={vaultSharedStyles.detailHeading}>{item.transaction_no || `Invoice #${item.id}`}</Text>
      <Text style={vaultSharedStyles.detailDescription}>
        Sales Invoice · {formatDate(item.transaction_date || item.date)}
      </Text>

      <View style={vaultSharedStyles.metricGrid}>
        <View style={[vaultSharedStyles.metric, { backgroundColor: '#eff6ff' }]}>
          <GradientText colors={['#0ea5e9', '#2563eb']} style={vaultSharedStyles.metricValue}>
            {money(amount)}
          </GradientText>
          <Text style={vaultSharedStyles.metricLabel}>Invoice Total</Text>
        </View>
        <View style={[vaultSharedStyles.metric, { backgroundColor: '#f0fdf4' }]}>
          <GradientText colors={['#16a34a', '#22c55e']} style={vaultSharedStyles.metricValue}>
            {money(clearedAmount)}
          </GradientText>
          <Text style={vaultSharedStyles.metricLabel}>Cleared Amount</Text>
        </View>
        <View style={[vaultSharedStyles.metric, { backgroundColor: remaining > 0 ? '#fffbeb' : '#f8fafc' }]}>
          <GradientText colors={remaining > 0 ? ['#f59e0b', '#d97706'] : ['#64748b', '#94a3b8']} style={vaultSharedStyles.metricValue}>
            {money(remaining)}
          </GradientText>
          <Text style={vaultSharedStyles.metricLabel}>Balance Due</Text>
        </View>
      </View>

      <View style={vaultSharedStyles.pairCard}>
        <View style={vaultSharedStyles.detailPair}>
          <Text style={vaultSharedStyles.detailKey}>Client Account</Text>
          <Text style={vaultSharedStyles.detailValue}>{item.client_name || item.CLIENT || item.client_code || '—'}</Text>
        </View>
        <View style={vaultSharedStyles.detailPair}>
          <Text style={vaultSharedStyles.detailKey}>Invoice Date</Text>
          <Text style={vaultSharedStyles.detailValue}>{formatDate(item.transaction_date || item.date)}</Text>
        </View>
        <View style={vaultSharedStyles.detailPair}>
          <Text style={vaultSharedStyles.detailKey}>Taxable Amount</Text>
          <Text style={vaultSharedStyles.detailValue}>{money(item.taxable_amount || (amount / 1.18))}</Text>
        </View>
        <View style={vaultSharedStyles.detailPair}>
          <Text style={vaultSharedStyles.detailKey}>GST Component</Text>
          <Text style={vaultSharedStyles.detailValue}>{money(item.tax_amount || (amount - (amount / 1.18)))}</Text>
        </View>
        <View style={vaultSharedStyles.detailPair}>
          <Text style={vaultSharedStyles.detailKey}>Narration</Text>
          <Text style={vaultSharedStyles.detailValue}>{item.narration || 'Sales billing docket'}</Text>
        </View>
        <View style={vaultSharedStyles.detailPair}>
          <Text style={vaultSharedStyles.detailKey}>Settlement Status</Text>
          <Text style={[vaultSharedStyles.detailValue, { color: isPaid ? '#15803d' : '#b45309' }]}>
            {isPaid ? 'Fully Cleared' : 'Payment Awaited'}
          </Text>
        </View>
      </View>

      {canCreditNote && !isPaid && (
        <TouchableOpacity
          style={[vaultSharedStyles.actionBtn, { backgroundColor: '#ea580c' }]}
          onPress={handleIssueCreditNote}
          disabled={acting}
        >
          {acting ? (
            <ActivityIndicator size="small" color="#fff" />
          ) : (
            <Text style={vaultSharedStyles.actionBtnText}>Issue Credit Note Adjustment</Text>
          )}
        </TouchableOpacity>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  listItemSelected: {
    borderColor: '#0ea5e9',
    backgroundColor: '#eff6ff',
  },
});

export default { Row, Detail };
