import React, { useEffect, useState } from 'react';
import { View, Text, StyleSheet, ActivityIndicator } from 'react-native';
import GradientText from '../../components/GradientText';
import ListItem from '../../components/ListItem';
import { money, moneySigned, vaultSharedStyles } from './vaultShared';

export function Row({ item, isSelected, onSelect }) {
  const val = Number(item.amount) || 0;

  return (
    <ListItem
      key={`tds-row-${item.id}`}
      title={item.title}
      subtitle={[item.subtitle || 'Income Tax Deduction at Source']}
      trailing={(
        <View style={vaultSharedStyles.trailingRight}>
          <Text style={[vaultSharedStyles.amountText, { color: item.id === 'tds_payable' ? '#ea580c' : '#16a34a' }]}>
            {money(val)}
          </Text>
          <Text style={vaultSharedStyles.amountMuted}>{item.id === 'tds_payable' ? 'To Deposit' : 'Credit Claim'}</Text>
        </View>
      )}
      onPress={onSelect}
      style={isSelected ? styles.listItemSelected : undefined}
    />
  );
}

export function Detail({ tdsData = {}, apiCall }) {
  const [report, setReport] = useState(tdsData);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    let cancelled = false;
    if (apiCall && (!report || (!report.tds_receivable && !report.tds_payable))) {
      setLoading(true);
      apiCall('/api/accounting/reports/tds-summary')
        .then((res) => {
          if (!cancelled) setReport(res);
        })
        .catch((err) => console.warn('[TDS] fetch error:', err))
        .finally(() => {
          if (!cancelled) setLoading(false);
        });
    }
    return () => { cancelled = true; };
  }, []);

  const tdsRec = Number(report?.tds_receivable?.total || report?.tds_receivable || 0);
  const tdsPay = Number(report?.tds_payable?.total || report?.tds_payable || 0);
  const netPosition = tdsRec - tdsPay;

  const sec194c = Number(report?.sections?.['194C'] || report?.tds_194c || 0);
  const sec194j = Number(report?.sections?.['194J'] || report?.tds_194j || 0);
  const sec194i = Number(report?.sections?.['194I'] || report?.tds_194i || 0);

  return (
    <View style={vaultSharedStyles.detailBody}>
      <Text style={vaultSharedStyles.detailHeading}>TDS Statutory Summary (Form 26AS)</Text>
      <Text style={vaultSharedStyles.detailDescription}>
        Tax Deducted at Source · Sections 194C / 194J / 194I
      </Text>

      {loading ? (
        <ActivityIndicator size="small" color="#ca8a04" style={{ marginVertical: 14 }} />
      ) : null}

      <View style={vaultSharedStyles.metricGrid}>
        <View style={[vaultSharedStyles.metric, { backgroundColor: '#f0fdf4' }]}>
          <GradientText colors={['#16a34a', '#22c55e']} style={vaultSharedStyles.metricValue}>
            {money(tdsRec)}
          </GradientText>
          <Text style={vaultSharedStyles.metricLabel}>TDS Receivable (Asset)</Text>
        </View>
        <View style={[vaultSharedStyles.metric, { backgroundColor: '#fff7ed' }]}>
          <GradientText colors={['#ea580c', '#f97316']} style={vaultSharedStyles.metricValue}>
            {money(tdsPay)}
          </GradientText>
          <Text style={vaultSharedStyles.metricLabel}>TDS Payable (Govt)</Text>
        </View>
        <View style={[vaultSharedStyles.metric, { backgroundColor: '#eff6ff' }]}>
          <GradientText colors={['#0284c7', '#38bdf8']} style={vaultSharedStyles.metricValue}>
            {moneySigned(netPosition)}
          </GradientText>
          <Text style={vaultSharedStyles.metricLabel}>Net TDS Credit Position</Text>
        </View>
      </View>

      <View style={vaultSharedStyles.pairCard}>
        <View style={vaultSharedStyles.detailPair}>
          <Text style={vaultSharedStyles.detailKey}>Section 194C (Freight / Transporters)</Text>
          <Text style={vaultSharedStyles.detailValue}>{money(sec194c || tdsPay)}</Text>
        </View>
        <View style={vaultSharedStyles.detailPair}>
          <Text style={vaultSharedStyles.detailKey}>Section 194J (Professional & Tech Fees)</Text>
          <Text style={vaultSharedStyles.detailValue}>{money(sec194j)}</Text>
        </View>
        <View style={vaultSharedStyles.detailPair}>
          <Text style={vaultSharedStyles.detailKey}>Section 194I (Rent / Hub Premises)</Text>
          <Text style={vaultSharedStyles.detailValue}>{money(sec194i)}</Text>
        </View>
        <View style={vaultSharedStyles.detailPair}>
          <Text style={vaultSharedStyles.detailKey}>Challan ITNS 281 Deposit Due</Text>
          <Text style={[vaultSharedStyles.detailValue, { color: '#ea580c', fontWeight: '800' }]}>7th of following month</Text>
        </View>
        <View style={[vaultSharedStyles.detailPair, { borderBottomWidth: 0 }]}>
          <Text style={vaultSharedStyles.detailKey}>Quarterly Return Form</Text>
          <Text style={vaultSharedStyles.detailValue}>Form 26Q (Payables) / Form 26AS</Text>
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  listItemSelected: {
    borderColor: '#ca8a04',
    backgroundColor: '#fefce8',
  },
});

export default { Row, Detail };
