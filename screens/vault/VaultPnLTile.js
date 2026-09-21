import React, { useEffect, useState } from 'react';
import { View, Text, StyleSheet, ActivityIndicator } from 'react-native';
import GradientText from '../../components/GradientText';
import ListItem from '../../components/ListItem';
import { money, moneySigned, vaultSharedStyles } from './vaultShared';

export function Row({ item, isSelected, onSelect }) {
  const isNet = item.id === 'net_profit';
  const val = Number(item.amount) || 0;

  return (
    <ListItem
      key={`pnl-${item.id}`}
      title={item.title}
      subtitle={[item.subtitle || 'Profit & Loss Statement']}
      trailing={(
        <View style={vaultSharedStyles.trailingRight}>
          <Text style={[vaultSharedStyles.amountText, { color: isNet ? (val >= 0 ? '#16a34a' : '#dc2626') : '#0f172a' }]}>
            {moneySigned(val)}
          </Text>
          <Text style={vaultSharedStyles.amountMuted}>{isNet ? 'Net Result' : 'FY Total'}</Text>
        </View>
      )}
      onPress={onSelect}
      style={isSelected ? styles.listItemSelected : undefined}
    />
  );
}

export function Detail({ pnlData = {}, onRefresh, apiCall }) {
  const [report, setReport] = useState(pnlData);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    let cancelled = false;
    if (apiCall && (!report || !report.operating_revenue)) {
      setLoading(true);
      apiCall('/api/accounting/reports/profit-and-loss')
        .then((res) => {
          if (!cancelled) setReport(res);
        })
        .catch((err) => console.warn('[PnL] fetch error:', err))
        .finally(() => {
          if (!cancelled) setLoading(false);
        });
    }
    return () => { cancelled = true; };
  }, []);

  const opRev = Number(report?.operating_revenue || 0);
  const otherRev = Number(report?.other_revenue || 0);
  const totalRev = Number(report?.total_revenue || (opRev + otherRev));

  const dirExp = Number(report?.direct_expense || 0);
  const opExp = Number(report?.operating_expense || 0);
  const overheadExp = Number(report?.overhead_expense || 0);
  const totalExp = Number(report?.total_expenses || report?.total_expense || (dirExp + opExp + overheadExp));

  const grossProfit = Number(report?.gross_profit || (totalRev - dirExp));
  const netProfit = Number(report?.net_profit != null ? report.net_profit : (totalRev - totalExp));

  return (
    <View style={vaultSharedStyles.detailBody}>
      <Text style={vaultSharedStyles.detailHeading}>Profit & Loss Statement</Text>
      <Text style={vaultSharedStyles.detailDescription}>
        Audited Income Statement · Financial Year Overview
      </Text>

      {loading ? (
        <ActivityIndicator size="small" color="#059669" style={{ marginVertical: 14 }} />
      ) : null}

      <View style={vaultSharedStyles.metricGrid}>
        <View style={[vaultSharedStyles.metric, { backgroundColor: '#f0fdf4' }]}>
          <GradientText colors={['#16a34a', '#22c55e']} style={vaultSharedStyles.metricValue}>
            {money(totalRev)}
          </GradientText>
          <Text style={vaultSharedStyles.metricLabel}>Total Revenue</Text>
        </View>
        <View style={[vaultSharedStyles.metric, { backgroundColor: '#fff7ed' }]}>
          <GradientText colors={['#ea580c', '#f97316']} style={vaultSharedStyles.metricValue}>
            {money(totalExp)}
          </GradientText>
          <Text style={vaultSharedStyles.metricLabel}>Total Expenses</Text>
        </View>
        <View style={[vaultSharedStyles.metric, { backgroundColor: netProfit >= 0 ? '#eff6ff' : '#fef2f2' }]}>
          <GradientText
            colors={netProfit >= 0 ? ['#2563eb', '#3b82f6'] : ['#dc2626', '#ef4444']}
            style={vaultSharedStyles.metricValue}
          >
            {moneySigned(netProfit)}
          </GradientText>
          <Text style={vaultSharedStyles.metricLabel}>Net Profit / Margin</Text>
        </View>
      </View>

      <View style={vaultSharedStyles.pairCard}>
        <View style={vaultSharedStyles.detailPair}>
          <Text style={vaultSharedStyles.detailKey}>Operating Revenue (Sales)</Text>
          <Text style={vaultSharedStyles.detailValue}>{money(opRev)}</Text>
        </View>
        <View style={vaultSharedStyles.detailPair}>
          <Text style={vaultSharedStyles.detailKey}>Other Non-Operating Revenue</Text>
          <Text style={vaultSharedStyles.detailValue}>{money(otherRev)}</Text>
        </View>
        <View style={vaultSharedStyles.detailPair}>
          <Text style={[vaultSharedStyles.detailKey, { fontWeight: '800' }]}>Gross Profit (Revenue − Direct Costs)</Text>
          <Text style={[vaultSharedStyles.detailValue, { fontWeight: '800', color: '#16a34a' }]}>{money(grossProfit)}</Text>
        </View>
        <View style={vaultSharedStyles.detailPair}>
          <Text style={vaultSharedStyles.detailKey}>Direct Carrier & Freight Expenses</Text>
          <Text style={vaultSharedStyles.detailValue}>{money(dirExp)}</Text>
        </View>
        <View style={vaultSharedStyles.detailPair}>
          <Text style={vaultSharedStyles.detailKey}>Operating & Administrative Expenses</Text>
          <Text style={vaultSharedStyles.detailValue}>{money(opExp)}</Text>
        </View>
        <View style={vaultSharedStyles.detailPair}>
          <Text style={vaultSharedStyles.detailKey}>Overhead & Office Expenses</Text>
          <Text style={vaultSharedStyles.detailValue}>{money(overheadExp)}</Text>
        </View>
        <View style={[vaultSharedStyles.detailPair, { borderBottomWidth: 0 }]}>
          <Text style={[vaultSharedStyles.detailKey, { fontWeight: '900', color: '#0f172a' }]}>Net Profit / (Loss)</Text>
          <Text style={[vaultSharedStyles.detailValue, { fontWeight: '900', color: netProfit >= 0 ? '#16a34a' : '#dc2626' }]}>
            {moneySigned(netProfit)}
          </Text>
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  listItemSelected: {
    borderColor: '#059669',
    backgroundColor: '#ecfdf5',
  },
});

export default { Row, Detail };
