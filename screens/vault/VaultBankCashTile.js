import React, { useEffect, useState } from 'react';
import { View, Text, StyleSheet, ActivityIndicator } from 'react-native';
import GradientText from '../../components/GradientText';
import ListItem from '../../components/ListItem';
import { money, moneySigned, formatDate, vaultSharedStyles } from './vaultShared';

export function Row({ item, isSelected, onSelect }) {
  const isBank = String(item.account_type || '').toLowerCase().includes('bank');
  const bal = Number(item.balance || item.net || 0);

  return (
    <ListItem
      key={`bc-${item.id || item.account_code}`}
      title={item.name}
      subtitle={[
        isBank ? 'Current Operating Bank A/C' : 'Cash In Hand & Vault',
        item.description || (item.account_code ? `A/C #${item.account_code}` : ''),
      ].filter(Boolean)}
      status="active"
      trailing={(
        <View style={vaultSharedStyles.trailingRight}>
          <Text style={[vaultSharedStyles.amountText, { color: bal < 0 ? '#b91c1c' : '#16a34a' }]}>
            {moneySigned(bal)}
          </Text>
          <Text style={vaultSharedStyles.amountMuted}>{isBank ? 'bank balance' : 'cash balance'}</Text>
        </View>
      )}
      onPress={onSelect}
      style={isSelected ? styles.listItemSelected : undefined}
    />
  );
}

export function Detail({ item, apiCall }) {
  const [statement, setStatement] = useState(null);
  const [loading, setLoading] = useState(false);

  const isBank = String(item.account_type || '').toLowerCase().includes('bank');
  const bal = Number(item.balance || item.net || 0);

  useEffect(() => {
    let cancelled = false;
    if (item?.id && typeof item.id === 'number' && apiCall) {
      setLoading(true);
      apiCall(`/api/accounting/accounts/${item.id}/statement`)
        .then((res) => {
          if (!cancelled) setStatement(res?.statement || res);
        })
        .catch(() => {
          if (!cancelled) setStatement(null);
        })
        .finally(() => {
          if (!cancelled) setLoading(false);
        });
    }
    return () => { cancelled = true; };
  }, [item?.id]);

  const transactions = statement?.transactions || [];

  return (
    <View style={vaultSharedStyles.detailBody}>
      <Text style={vaultSharedStyles.detailHeading}>{item.name}</Text>
      <Text style={vaultSharedStyles.detailDescription}>
        {isBank ? 'Primary Bank Current Account' : 'Branch Cash & Petty Cash Ledger'}
      </Text>

      <View style={vaultSharedStyles.metricGrid}>
        <View style={[vaultSharedStyles.metric, { backgroundColor: bal >= 0 ? '#f0fdf4' : '#fef2f2' }]}>
          <GradientText
            colors={bal >= 0 ? ['#16a34a', '#22c55e'] : ['#dc2626', '#ef4444']}
            style={vaultSharedStyles.metricValue}
          >
            {moneySigned(bal)}
          </GradientText>
          <Text style={vaultSharedStyles.metricLabel}>Available Balance</Text>
        </View>
        <View style={[vaultSharedStyles.metric, { backgroundColor: '#eff6ff' }]}>
          <GradientText colors={['#1d4ed8', '#3b82f6']} style={vaultSharedStyles.metricValue}>
            {item.account_code || '1001'}
          </GradientText>
          <Text style={vaultSharedStyles.metricLabel}>GL Account Code</Text>
        </View>
      </View>

      <View style={vaultSharedStyles.pairCard}>
        <View style={vaultSharedStyles.detailPair}>
          <Text style={vaultSharedStyles.detailKey}>Account Name</Text>
          <Text style={vaultSharedStyles.detailValue}>{item.name}</Text>
        </View>
        <View style={vaultSharedStyles.detailPair}>
          <Text style={vaultSharedStyles.detailKey}>Account Type</Text>
          <Text style={vaultSharedStyles.detailValue}>{isBank ? 'Commercial Bank Account' : 'Liquid Cash'}</Text>
        </View>
        <View style={vaultSharedStyles.detailPair}>
          <Text style={vaultSharedStyles.detailKey}>Treasury Branch</Text>
          <Text style={vaultSharedStyles.detailValue}>{item.description || 'Head Office Central Treasury'}</Text>
        </View>
        <View style={vaultSharedStyles.detailPair}>
          <Text style={vaultSharedStyles.detailKey}>Settlement Ready</Text>
          <Text style={[vaultSharedStyles.detailValue, { color: '#16a34a', fontWeight: '800' }]}>Active for Inward/Outward</Text>
        </View>
      </View>

      {/* Recent bank transactions */}
      {transactions.length > 0 && (
        <View style={{ marginTop: 16 }}>
          <Text style={[vaultSharedStyles.detailHeading, { fontSize: 15 }]}>Recent Bank Postings</Text>
          <View style={styles.txContainer}>
            {transactions.slice(0, 10).map((tx, idx) => (
              <View key={`tx-${tx.id || idx}`} style={styles.txRow}>
                <View style={{ flex: 1 }}>
                  <Text style={styles.txNo}>{tx.transaction_no || `Txn #${tx.id}`}</Text>
                  <Text style={styles.txNarration} numberOfLines={1}>{tx.narration || tx.description || 'Bank posting'}</Text>
                  <Text style={styles.txDate}>{formatDate(tx.transaction_date)}</Text>
                </View>
                <View style={{ alignItems: 'flex-end' }}>
                  <Text style={[styles.txAmount, { color: tx.credited ? '#16a34a' : '#0f172a' }]}>
                    {money(tx.amount)}
                  </Text>
                  <Text style={styles.txType}>{tx.credited ? 'Deposit (Cr)' : 'Withdrawal (Dr)'}</Text>
                </View>
              </View>
            ))}
          </View>
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  listItemSelected: {
    borderColor: '#1d4ed8',
    backgroundColor: '#eff6ff',
  },
  txContainer: {
    backgroundColor: '#ffffff',
    borderRadius: 10,
    borderWidth: 1,
    borderColor: '#e2e8f0',
    marginTop: 8,
    overflow: 'hidden',
  },
  txRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    padding: 10,
    borderBottomWidth: 1,
    borderBottomColor: '#f1f5f9',
  },
  txNo: {
    fontSize: 12,
    fontWeight: '800',
    color: '#1e293b',
  },
  txNarration: {
    fontSize: 11,
    color: '#64748b',
    marginTop: 2,
  },
  txDate: {
    fontSize: 10,
    color: '#94a3b8',
    marginTop: 2,
  },
  txAmount: {
    fontSize: 12,
    fontWeight: '800',
  },
  txType: {
    fontSize: 10,
    fontWeight: '700',
    color: '#94a3b8',
    textTransform: 'uppercase',
  },
});

export default { Row, Detail };
