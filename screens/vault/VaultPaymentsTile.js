import React, { useState } from 'react';
import { View, Text, StyleSheet, TouchableOpacity, Alert, ActivityIndicator } from 'react-native';
import GradientText from '../../components/GradientText';
import ListItem from '../../components/ListItem';
import { money, formatDate, vaultSharedStyles } from './vaultShared';

export function Row({ item, isSelected, onSelect }) {
  const amount = Number(item.amount || 0);

  return (
    <ListItem
      key={`pay-${item.id || item.transaction_no}`}
      title={item.transaction_no || `Payment #${item.id}`}
      subtitle={[
        `${item.vendor_name || item.carrier_name || item.name || 'Vendor'} · ${formatDate(item.transaction_date || item.date)}`,
        item.reference ? `Ref: ${item.reference}` : (item.narration || ''),
      ].filter(Boolean)}
      status="active"
      trailing={(
        <View style={vaultSharedStyles.trailingRight}>
          <Text style={[vaultSharedStyles.amountText, { color: '#d97706' }]}>{money(amount)}</Text>
          <Text style={vaultSharedStyles.amountMuted}>paid</Text>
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

  const handleVoidPayment = async () => {
    if (!item.id) return;
    Alert.alert(
      'Void Vendor Payment',
      `Are you sure you want to void payment ${item.transaction_no}? This will restore the vendor payable balance.`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Confirm Void',
          style: 'destructive',
          onPress: async () => {
            setActing(true);
            try {
              await apiCall(`/api/accounting/vendor-payments/${item.id}/void`, 'POST', {});
              Alert.alert('Success', 'Payment successfully voided.');
              if (onRefresh) onRefresh();
            } catch (err) {
              Alert.alert('Error', err.message || 'Failed to void payment');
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
      <Text style={vaultSharedStyles.detailHeading}>{item.transaction_no || `Payment #${item.id}`}</Text>
      <Text style={vaultSharedStyles.detailDescription}>
        Carrier & Supplier Payout · Outward Disbursement
      </Text>

      <View style={vaultSharedStyles.metricGrid}>
        <View style={[vaultSharedStyles.metric, { backgroundColor: '#fffbeb' }]}>
          <GradientText colors={['#f59e0b', '#d97706']} style={vaultSharedStyles.metricValue}>
            {money(amount)}
          </GradientText>
          <Text style={vaultSharedStyles.metricLabel}>Disbursed Amount</Text>
        </View>
        <View style={[vaultSharedStyles.metric, { backgroundColor: '#eff6ff' }]}>
          <GradientText colors={['#2563eb', '#3b82f6']} style={vaultSharedStyles.metricValue}>
            {formatDate(item.transaction_date || item.date)}
          </GradientText>
          <Text style={vaultSharedStyles.metricLabel}>Payout Date</Text>
        </View>
      </View>

      <View style={vaultSharedStyles.pairCard}>
        <View style={vaultSharedStyles.detailPair}>
          <Text style={vaultSharedStyles.detailKey}>Carrier / Vendor</Text>
          <Text style={vaultSharedStyles.detailValue}>{item.vendor_name || item.carrier_name || item.name || '—'}</Text>
        </View>
        <View style={vaultSharedStyles.detailPair}>
          <Text style={vaultSharedStyles.detailKey}>Disbursing Account</Text>
          <Text style={vaultSharedStyles.detailValue}>{item.account_name || 'HDFC Bank - Current A/C'}</Text>
        </View>
        <View style={vaultSharedStyles.detailPair}>
          <Text style={vaultSharedStyles.detailKey}>Bank UTR / Reference</Text>
          <Text style={vaultSharedStyles.detailValue}>{item.reference || item.utr || '—'}</Text>
        </View>
        <View style={vaultSharedStyles.detailPair}>
          <Text style={vaultSharedStyles.detailKey}>Narration</Text>
          <Text style={vaultSharedStyles.detailValue}>{item.narration || 'Vendor line-haul payout'}</Text>
        </View>
        <View style={vaultSharedStyles.detailPair}>
          <Text style={vaultSharedStyles.detailKey}>GL Entry Type</Text>
          <Text style={vaultSharedStyles.detailValue}>Debit Vendor Payable, Credit Bank A/C</Text>
        </View>
      </View>

      {canVoid && (
        <TouchableOpacity
          style={[vaultSharedStyles.actionBtn, { backgroundColor: '#dc2626' }]}
          onPress={handleVoidPayment}
          disabled={acting}
        >
          {acting ? (
            <ActivityIndicator size="small" color="#fff" />
          ) : (
            <Text style={vaultSharedStyles.actionBtnText}>Void Vendor Payment Entry</Text>
          )}
        </TouchableOpacity>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  listItemSelected: {
    borderColor: '#f59e0b',
    backgroundColor: '#fffbeb',
  },
});

export default { Row, Detail };
