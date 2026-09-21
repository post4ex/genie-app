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
      key={`bill-${item.id || item.transaction_no}`}
      title={item.transaction_no || `Bill #${item.id}`}
      subtitle={[
        `${item.vendor_name || item.carrier_name || item.name || 'Vendor'} · ${formatDate(item.transaction_date || item.date)}`,
        item.narration || '',
      ].filter(Boolean)}
      status={isPaid ? 'active' : 'pending'}
      trailing={(
        <View style={vaultSharedStyles.trailingRight}>
          <Text style={vaultSharedStyles.amountText}>{money(amount)}</Text>
          <Text style={[vaultSharedStyles.amountMuted, { color: isPaid ? '#15803d' : '#ea580c', fontWeight: '800' }]}>
            {isPaid ? 'PAID' : 'PAYABLE'}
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

  const canDebitNote = ['ACCOUNTANT', 'MANAGER', 'ADMIN', 'MASTER'].includes(role);

  const handleIssueDebitNote = async () => {
    if (!item.id) return;
    Alert.alert(
      'Issue Debit Note',
      `Issue a debit note adjustment against vendor bill ${item.transaction_no} for ${money(remaining || amount)}?`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Issue Debit Note',
          style: 'destructive',
          onPress: async () => {
            setActing(true);
            try {
              await apiCall(`/api/accounting/vendor-bills/${item.id}/debit-note`, 'POST', {
                narration: `Debit adjustment on supplier bill ${item.transaction_no}`,
              });
              Alert.alert('Success', 'Debit note generated successfully.');
              if (onRefresh) onRefresh();
            } catch (err) {
              Alert.alert('Error', err.message || 'Failed to issue debit note');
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
      <Text style={vaultSharedStyles.detailHeading}>{item.transaction_no || `Bill #${item.id}`}</Text>
      <Text style={vaultSharedStyles.detailDescription}>
        Carrier & Supplier Purchase Bill · Accounts Payable
      </Text>

      <View style={vaultSharedStyles.metricGrid}>
        <View style={[vaultSharedStyles.metric, { backgroundColor: '#fff7ed' }]}>
          <GradientText colors={['#ea580c', '#f97316']} style={vaultSharedStyles.metricValue}>
            {money(amount)}
          </GradientText>
          <Text style={vaultSharedStyles.metricLabel}>Bill Total</Text>
        </View>
        <View style={[vaultSharedStyles.metric, { backgroundColor: '#f0fdf4' }]}>
          <GradientText colors={['#16a34a', '#22c55e']} style={vaultSharedStyles.metricValue}>
            {money(clearedAmount)}
          </GradientText>
          <Text style={vaultSharedStyles.metricLabel}>Paid to Date</Text>
        </View>
        <View style={[vaultSharedStyles.metric, { backgroundColor: remaining > 0 ? '#fef2f2' : '#f8fafc' }]}>
          <GradientText colors={remaining > 0 ? ['#dc2626', '#ef4444'] : ['#64748b', '#94a3b8']} style={vaultSharedStyles.metricValue}>
            {money(remaining)}
          </GradientText>
          <Text style={vaultSharedStyles.metricLabel}>Outstanding</Text>
        </View>
      </View>

      <View style={vaultSharedStyles.pairCard}>
        <View style={vaultSharedStyles.detailPair}>
          <Text style={vaultSharedStyles.detailKey}>Carrier / Supplier</Text>
          <Text style={vaultSharedStyles.detailValue}>{item.vendor_name || item.carrier_name || item.name || '—'}</Text>
        </View>
        <View style={vaultSharedStyles.detailPair}>
          <Text style={vaultSharedStyles.detailKey}>Bill Date</Text>
          <Text style={vaultSharedStyles.detailValue}>{formatDate(item.transaction_date || item.date)}</Text>
        </View>
        <View style={vaultSharedStyles.detailPair}>
          <Text style={vaultSharedStyles.detailKey}>Due Date</Text>
          <Text style={vaultSharedStyles.detailValue}>{formatDate(item.due_date || item.transaction_date)}</Text>
        </View>
        <View style={vaultSharedStyles.detailPair}>
          <Text style={vaultSharedStyles.detailKey}>Taxable Amount</Text>
          <Text style={vaultSharedStyles.detailValue}>{money(item.taxable_amount || (amount / 1.18))}</Text>
        </View>
        <View style={vaultSharedStyles.detailPair}>
          <Text style={vaultSharedStyles.detailKey}>Input Tax Credit (ITC)</Text>
          <Text style={vaultSharedStyles.detailValue}>{money(item.tax_amount || (amount - (amount / 1.18)))}</Text>
        </View>
        <View style={vaultSharedStyles.detailPair}>
          <Text style={vaultSharedStyles.detailKey}>Narration</Text>
          <Text style={vaultSharedStyles.detailValue}>{item.narration || 'Carrier freight & handling payables'}</Text>
        </View>
      </View>

      {canDebitNote && !isPaid && (
        <TouchableOpacity
          style={[vaultSharedStyles.actionBtn, { backgroundColor: '#7c3aed' }]}
          onPress={handleIssueDebitNote}
          disabled={acting}
        >
          {acting ? (
            <ActivityIndicator size="small" color="#fff" />
          ) : (
            <Text style={vaultSharedStyles.actionBtnText}>Issue Debit Note Deduction</Text>
          )}
        </TouchableOpacity>
      )}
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
