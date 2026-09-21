import React, { useState } from 'react';
import { View, Text, StyleSheet, TouchableOpacity, Alert, ActivityIndicator } from 'react-native';
import GradientText from '../../components/GradientText';
import ListItem from '../../components/ListItem';
import { money, formatDate, vaultSharedStyles } from './vaultShared';

export function Row({ item, isSelected, onSelect }) {
  const amount = Number(item.amount || 0);

  return (
    <ListItem
      key={`rcpt-${item.id || item.transaction_no}`}
      title={item.transaction_no || `Receipt #${item.id}`}
      subtitle={[
        `${item.client_name || item.CLIENT || item.client_code || 'Client'} · ${formatDate(item.transaction_date || item.date)}`,
        item.narration || '',
      ].filter(Boolean)}
      status="active"
      trailing={(
        <View style={vaultSharedStyles.trailingRight}>
          <Text style={[vaultSharedStyles.amountText, { color: '#16a34a' }]}>{money(amount)}</Text>
          <Text style={vaultSharedStyles.amountMuted}>received</Text>
        </View>
      )}
      onPress={onSelect}
      style={isSelected ? styles.listItemSelected : undefined}
    />
  );
}

export function Detail({ item, onRefresh, apiCall, role = 'MANAGER' }) {
  const [acting, setActing] = useState(false);
  const amount = Number(item.amount || 0);
  const canVoid = ['ACCOUNTANT', 'ADMIN', 'MASTER'].includes(role);

  const handleVoidReceipt = async () => {
    if (!item.id) return;
    Alert.alert(
      'Void Receipt',
      `Are you sure you want to void receipt ${item.transaction_no}? This will reverse the client clearance and bank posting.`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Confirm Void',
          style: 'destructive',
          onPress: async () => {
            setActing(true);
            try {
              await apiCall(`/api/accounting/receipts/${item.id}/void`, 'POST', {});
              Alert.alert('Success', 'Receipt successfully voided.');
              if (onRefresh) onRefresh();
            } catch (err) {
              Alert.alert('Error', err.message || 'Failed to void receipt');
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
      <Text style={vaultSharedStyles.detailHeading}>{item.transaction_no || `Receipt #${item.id}`}</Text>
      <Text style={vaultSharedStyles.detailDescription}>
        Client Payment Receipt · Inward Collection
      </Text>

      <View style={vaultSharedStyles.metricGrid}>
        <View style={[vaultSharedStyles.metric, { backgroundColor: '#f0fdf4' }]}>
          <GradientText colors={['#16a34a', '#22c55e']} style={vaultSharedStyles.metricValue}>
            {money(amount)}
          </GradientText>
          <Text style={vaultSharedStyles.metricLabel}>Amount Received</Text>
        </View>
        <View style={[vaultSharedStyles.metric, { backgroundColor: '#eef2ff' }]}>
          <GradientText colors={['#4f46e5', '#6366f1']} style={vaultSharedStyles.metricValue}>
            {formatDate(item.transaction_date || item.date)}
          </GradientText>
          <Text style={vaultSharedStyles.metricLabel}>Receipt Date</Text>
        </View>
      </View>

      <View style={vaultSharedStyles.pairCard}>
        <View style={vaultSharedStyles.detailPair}>
          <Text style={vaultSharedStyles.detailKey}>Party / Customer</Text>
          <Text style={vaultSharedStyles.detailValue}>{item.client_name || item.CLIENT || item.client_code || '—'}</Text>
        </View>
        <View style={vaultSharedStyles.detailPair}>
          <Text style={vaultSharedStyles.detailKey}>Payment Mode / Account</Text>
          <Text style={vaultSharedStyles.detailValue}>{item.account_name || item.payment_mode || 'Bank Account'}</Text>
        </View>
        <View style={vaultSharedStyles.detailPair}>
          <Text style={vaultSharedStyles.detailKey}>Reference / UTR</Text>
          <Text style={vaultSharedStyles.detailValue}>{item.reference || item.utr || '—'}</Text>
        </View>
        <View style={vaultSharedStyles.detailPair}>
          <Text style={vaultSharedStyles.detailKey}>Narration</Text>
          <Text style={vaultSharedStyles.detailValue}>{item.narration || 'Payment received'}</Text>
        </View>
        <View style={vaultSharedStyles.detailPair}>
          <Text style={vaultSharedStyles.detailKey}>GL Entry Type</Text>
          <Text style={vaultSharedStyles.detailValue}>Credit Client A/C, Debit Bank A/C</Text>
        </View>
      </View>

      {canVoid && (
        <TouchableOpacity
          style={[vaultSharedStyles.actionBtn, { backgroundColor: '#dc2626' }]}
          onPress={handleVoidReceipt}
          disabled={acting}
        >
          {acting ? (
            <ActivityIndicator size="small" color="#fff" />
          ) : (
            <Text style={vaultSharedStyles.actionBtnText}>Void Receipt Entry</Text>
          )}
        </TouchableOpacity>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  listItemSelected: {
    borderColor: '#16a34a',
    backgroundColor: '#f0fdf4',
  },
});

export default { Row, Detail };
