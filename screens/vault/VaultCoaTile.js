import React, { useEffect, useState } from 'react';
import { View, Text, StyleSheet, ActivityIndicator, FlatList } from 'react-native';
import GradientText from '../../components/GradientText';
import ListItem from '../../components/ListItem';
import { money, moneySigned, formatDate, ACC_TYPE_LABEL, vaultSharedStyles } from './vaultShared';

export function Row({ item, tbBalances = {}, isSelected, onSelect }) {
  const tb = (tbBalances || {})[item.id] || (tbBalances || {})[item.account_code] || {};
  const debit = Number(tb?.debit ?? (typeof tb === 'number' ? tb : 0)) || 0;
  const credit = Number(tb?.credit ?? 0) || 0;
  const net = item.balance != null ? Number(item.balance) : (debit - credit);

  const type = ACC_TYPE_LABEL[String(item.account_type || '').toLowerCase()] || item.account_type || 'General';

  return (
    <ListItem
      key={`coa-${item.id || item.account_code}`}
      title={String(item.name || item.account || '—')}
      subtitle={[type, item.description || (item.account_code ? `Code #${item.account_code}` : '')].filter(Boolean)}
      trailing={(
        <View style={vaultSharedStyles.trailingRight}>
          <Text style={[vaultSharedStyles.amountText, { color: Number(net) < 0 ? '#b91c1c' : '#0f172a' }]}>
            {moneySigned(net)}
          </Text>
          <Text style={vaultSharedStyles.amountMuted}>balance</Text>
        </View>
      )}
      onPress={onSelect}
      style={isSelected ? styles.listItemSelected : undefined}
    />
  );
}

export function Detail({ item, apiCall, tbBalances = {} }) {
  const [statement, setStatement] = useState(null);
  const [loading, setLoading] = useState(false);

  const tb = (tbBalances || {})[item.id] || (tbBalances || {})[item.account_code] || {};
  const debit = Number(tb?.debit ?? 0) || 0;
  const credit = Number(tb?.credit ?? 0) || 0;
  const net = item.balance != null ? Number(item.balance) : (debit - credit);
  const formattedType = ACC_TYPE_LABEL[String(item.account_type || '').toLowerCase()] || item.account_type || 'General';

  useEffect(() => {
    let cancelled = false;
    if (item?.id && apiCall) {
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
        Code #{item.account_code || '—'} · {formattedType}
        {item.id ? ` · System ID #${item.id}` : ''}
      </Text>
      {item.description ? (
        <View style={styles.hintCard}>
          <Text style={styles.hintText}>{item.description}</Text>
        </View>
      ) : null}

      <View style={vaultSharedStyles.metricGrid}>
        <View style={[vaultSharedStyles.metric, { backgroundColor: '#f1f5f9' }]}>
          <GradientText colors={['#64748b', '#334155']} style={vaultSharedStyles.metricValue}>
            {money(debit)}
          </GradientText>
          <Text style={vaultSharedStyles.metricLabel}>Debits</Text>
        </View>
        <View style={[vaultSharedStyles.metric, { backgroundColor: '#f1f5f9' }]}>
          <GradientText colors={['#64748b', '#334155']} style={vaultSharedStyles.metricValue}>
            {money(credit)}
          </GradientText>
          <Text style={vaultSharedStyles.metricLabel}>Credits</Text>
        </View>
        <View style={[vaultSharedStyles.metric, { backgroundColor: '#eef2ff' }]}>
          <GradientText colors={['#6366f1', '#8b5cf6']} style={vaultSharedStyles.metricValue}>
            {moneySigned(net)}
          </GradientText>
          <Text style={vaultSharedStyles.metricLabel}>Net Balance</Text>
        </View>
      </View>

      <View style={vaultSharedStyles.pairCard}>
        <View style={vaultSharedStyles.detailPair}>
          <Text style={vaultSharedStyles.detailKey}>Account Name</Text>
          <Text style={vaultSharedStyles.detailValue}>{item.name}</Text>
        </View>
        <View style={vaultSharedStyles.detailPair}>
          <Text style={vaultSharedStyles.detailKey}>Account Code</Text>
          <Text style={vaultSharedStyles.detailValue}>{item.account_code || '—'}</Text>
        </View>
        <View style={vaultSharedStyles.detailPair}>
          <Text style={vaultSharedStyles.detailKey}>Account Category</Text>
          <Text style={vaultSharedStyles.detailValue}>{formattedType}</Text>
        </View>
        <View style={vaultSharedStyles.detailPair}>
          <Text style={vaultSharedStyles.detailKey}>Currency</Text>
          <Text style={vaultSharedStyles.detailValue}>{item.currency || 'INR (₹)'}</Text>
        </View>
      </View>

      {/* Ledger statement transactions */}
      <View style={{ marginTop: 16 }}>
        <Text style={[vaultSharedStyles.detailHeading, { fontSize: 15 }]}>Recent Ledger Postings</Text>
        {loading ? (
          <ActivityIndicator size="small" color="#6366f1" style={{ marginTop: 10 }} />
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
                  <Text style={styles.txType}>{tx.credited ? 'Credit' : 'Debit'}</Text>
                </View>
              </View>
            ))}
          </View>
        ) : (
          <Text style={[styles.hintText, { marginTop: 6 }]}>No recent ledger entries found for this period.</Text>
        )}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  listItemSelected: {
    borderColor: '#6366f1',
    backgroundColor: '#f5f3ff',
  },
  hintCard: {
    marginTop: 6,
    marginBottom: 8,
    padding: 10,
    backgroundColor: '#f8fafc',
    borderRadius: 8,
    borderWidth: 1,
    borderColor: '#e2e8f0',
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
