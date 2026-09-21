import React, { useEffect, useState } from 'react';
import { View, Text, StyleSheet, ActivityIndicator } from 'react-native';
import GradientText from '../../components/GradientText';
import ListItem from '../../components/ListItem';
import { money, formatDate, vaultSharedStyles } from './vaultShared';

export function Row({ item, isSelected, onSelect }) {
  const out = item.outstanding != null ? Number(item.outstanding) : null;

  return (
    <ListItem
      key={`cust-${item.id || item.CODE}`}
      title={item.NAME || item.name || item.CODE}
      subtitle={[
        `A/C #${item.account_code || item.CODE} · ${item.CODE}`,
        out != null ? `${item.txCount ?? 0} ledger txn(s)` : (item.description || 'Verified B2B Client'),
      ].filter(Boolean)}
      status={out != null && out > 0 ? 'pending' : 'active'}
      trailing={out != null ? (
        <View style={vaultSharedStyles.trailingRight}>
          <Text style={[vaultSharedStyles.amountText, { color: out > 0 ? '#b45309' : '#15803d' }]}>
            {money(out)}
          </Text>
          <Text style={vaultSharedStyles.amountMuted}>outstanding</Text>
        </View>
      ) : null}
      onPress={onSelect}
      style={isSelected ? styles.listItemSelected : undefined}
    />
  );
}

export function Detail({ item, apiCall }) {
  const [statement, setStatement] = useState(null);
  const [loading, setLoading] = useState(false);

  const clientCode = item.CODE || item.code || item.account_code;

  useEffect(() => {
    let cancelled = false;
    if (clientCode && apiCall) {
      setLoading(true);
      apiCall(`/api/accounting/statement/${encodeURIComponent(clientCode)}`)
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
  }, [clientCode]);

  const transactions = statement?.transactions || [];
  const closingBalance = statement?.closing_balance != null
    ? Number(statement.closing_balance)
    : (item.outstanding != null ? Number(item.outstanding) : 0);

  return (
    <View style={vaultSharedStyles.detailBody}>
      <Text style={vaultSharedStyles.detailHeading}>{item.NAME || item.name || item.CODE}</Text>
      <Text style={vaultSharedStyles.detailDescription}>
        Client Code: {clientCode} · Account #{item.account_code || clientCode}
      </Text>

      <View style={vaultSharedStyles.metricGrid}>
        <View style={[vaultSharedStyles.metric, { backgroundColor: '#f0fdf4' }]}>
          <GradientText colors={['#16a34a', '#22c55e']} style={vaultSharedStyles.metricValue}>
            {money(closingBalance)}
          </GradientText>
          <Text style={vaultSharedStyles.metricLabel}>Closing Balance</Text>
        </View>
        <View style={[vaultSharedStyles.metric, { backgroundColor: '#eff6ff' }]}>
          <GradientText colors={['#0ea5e9', '#2563eb']} style={vaultSharedStyles.metricValue}>
            {transactions.length || item.txCount || 0}
          </GradientText>
          <Text style={vaultSharedStyles.metricLabel}>Ledger Postings</Text>
        </View>
      </View>

      <View style={vaultSharedStyles.pairCard}>
        <View style={vaultSharedStyles.detailPair}>
          <Text style={vaultSharedStyles.detailKey}>Client Name</Text>
          <Text style={vaultSharedStyles.detailValue}>{item.NAME || item.name || clientCode}</Text>
        </View>
        <View style={vaultSharedStyles.detailPair}>
          <Text style={vaultSharedStyles.detailKey}>Client Code</Text>
          <Text style={vaultSharedStyles.detailValue}>{clientCode}</Text>
        </View>
        <View style={vaultSharedStyles.detailPair}>
          <Text style={vaultSharedStyles.detailKey}>GSTIN / Location</Text>
          <Text style={vaultSharedStyles.detailValue}>{item.description || item.GSTIN || 'Registered B2B Client'}</Text>
        </View>
        <View style={vaultSharedStyles.detailPair}>
          <Text style={vaultSharedStyles.detailKey}>Account Status</Text>
          <Text style={[vaultSharedStyles.detailValue, { color: '#16a34a' }]}>Active / Good Standing</Text>
        </View>
      </View>

      {/* Client ledger transactions */}
      <View style={{ marginTop: 16 }}>
        <Text style={[vaultSharedStyles.detailHeading, { fontSize: 15 }]}>Client Statement Postings</Text>
        {loading ? (
          <ActivityIndicator size="small" color="#10b981" style={{ marginTop: 10 }} />
        ) : transactions.length > 0 ? (
          <View style={styles.txContainer}>
            {transactions.slice(0, 10).map((tx, idx) => (
              <View key={`tx-${tx.id || idx}`} style={styles.txRow}>
                <View style={{ flex: 1 }}>
                  <Text style={styles.txNo}>{tx.transaction_no || `Txn #${tx.id}`}</Text>
                  <Text style={styles.txNarration} numberOfLines={1}>{tx.narration || tx.description || 'Posting'}</Text>
                  <Text style={styles.txDate}>{formatDate(tx.transaction_date)}</Text>
                </View>
                <View style={{ alignItems: 'flex-end' }}>
                  <Text style={[styles.txAmount, { color: tx.credited ? '#16a34a' : '#0f172a' }]}>
                    {money(tx.amount)}
                  </Text>
                  <Text style={styles.txType}>{tx.credited ? 'Credit (Payment)' : 'Debit (Invoice)'}</Text>
                </View>
              </View>
            ))}
          </View>
        ) : (
          <Text style={[styles.hintText, { marginTop: 6 }]}>No recent statement entries found.</Text>
        )}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  listItemSelected: {
    borderColor: '#059669',
    backgroundColor: '#ecfdf5',
  },
  hintText: {
    color: '#64748b',
    fontSize: 11,
    lineHeight: 16,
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
