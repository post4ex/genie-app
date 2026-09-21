import React, { useEffect, useState } from 'react';
import { View, Text, StyleSheet, ActivityIndicator } from 'react-native';
import GradientText from '../../components/GradientText';
import ListItem from '../../components/ListItem';
import { money, formatDate, vaultSharedStyles } from './vaultShared';

export function Row({ item, isSelected, onSelect }) {
  const payable = Number(item.balance || item.payable || 0);

  return (
    <ListItem
      key={`vnd-${item.id || item.code || item.vendor_code}`}
      title={item.name || item.COMPANY_NAME || item.code}
      subtitle={[
        `Vendor #${item.code || item.vendor_code} · A/C #${item.account_code || '—'}`,
        item.description || 'Logistics Carrier Vendor',
      ].filter(Boolean)}
      status="active"
      trailing={(
        <View style={vaultSharedStyles.trailingRight}>
          <Text style={[vaultSharedStyles.amountText, { color: '#ea580c' }]}>{money(payable)}</Text>
          <Text style={vaultSharedStyles.amountMuted}>payable</Text>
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

  const vendorCode = item.code || item.vendor_code || item.COMPANY_CODE;

  useEffect(() => {
    let cancelled = false;
    if (vendorCode && apiCall) {
      setLoading(true);
      apiCall(`/api/accounting/vendor-statement/${encodeURIComponent(vendorCode)}`)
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
  }, [vendorCode]);

  const transactions = statement?.transactions || [];
  const payableBalance = statement?.closing_balance != null
    ? Number(statement.closing_balance)
    : Number(item.balance || item.payable || 0);

  return (
    <View style={vaultSharedStyles.detailBody}>
      <Text style={vaultSharedStyles.detailHeading}>{item.name || item.COMPANY_NAME || vendorCode}</Text>
      <Text style={vaultSharedStyles.detailDescription}>
        Carrier & Supplier Payables · Code #{vendorCode}
      </Text>

      <View style={vaultSharedStyles.metricGrid}>
        <View style={[vaultSharedStyles.metric, { backgroundColor: '#fff7ed' }]}>
          <GradientText colors={['#ea580c', '#f97316']} style={vaultSharedStyles.metricValue}>
            {money(payableBalance)}
          </GradientText>
          <Text style={vaultSharedStyles.metricLabel}>Payable Balance</Text>
        </View>
        <View style={[vaultSharedStyles.metric, { backgroundColor: '#eff6ff' }]}>
          <GradientText colors={['#0284c7', '#38bdf8']} style={vaultSharedStyles.metricValue}>
            {transactions.length}
          </GradientText>
          <Text style={vaultSharedStyles.metricLabel}>Ledger Postings</Text>
        </View>
      </View>

      <View style={vaultSharedStyles.pairCard}>
        <View style={vaultSharedStyles.detailPair}>
          <Text style={vaultSharedStyles.detailKey}>Carrier / Vendor Name</Text>
          <Text style={vaultSharedStyles.detailValue}>{item.name || item.COMPANY_NAME || vendorCode}</Text>
        </View>
        <View style={vaultSharedStyles.detailPair}>
          <Text style={vaultSharedStyles.detailKey}>Carrier Code</Text>
          <Text style={vaultSharedStyles.detailValue}>{vendorCode}</Text>
        </View>
        <View style={vaultSharedStyles.detailPair}>
          <Text style={vaultSharedStyles.detailKey}>GSTIN / Location</Text>
          <Text style={vaultSharedStyles.detailValue}>{item.description || 'Logistics Carrier Vendor'}</Text>
        </View>
        <View style={vaultSharedStyles.detailPair}>
          <Text style={vaultSharedStyles.detailKey}>Account Classification</Text>
          <Text style={vaultSharedStyles.detailValue}>Accounts Payable (Current Liability)</Text>
        </View>
      </View>

      {/* Vendor ledger postings */}
      <View style={{ marginTop: 16 }}>
        <Text style={[vaultSharedStyles.detailHeading, { fontSize: 15 }]}>Supplier Statement Postings</Text>
        {loading ? (
          <ActivityIndicator size="small" color="#ea580c" style={{ marginTop: 10 }} />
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
                  <Text style={[styles.txAmount, { color: tx.credited ? '#16a34a' : '#ea580c' }]}>
                    {money(tx.amount)}
                  </Text>
                  <Text style={styles.txType}>{tx.credited ? 'Credit (Bill)' : 'Debit (Payment)'}</Text>
                </View>
              </View>
            ))}
          </View>
        ) : (
          <Text style={[styles.hintText, { marginTop: 6 }]}>No recent vendor statement entries found.</Text>
        )}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  listItemSelected: {
    borderColor: '#ea580c',
    backgroundColor: '#fff7ed',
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
