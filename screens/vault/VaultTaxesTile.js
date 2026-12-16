import React, { useEffect, useState } from 'react';
import { View, Text, StyleSheet } from 'react-native';
import GradientText from '../../components/GradientText';
import ListItem from '../../components/ListItem';
import { money, moneySigned, vaultSharedStyles } from './vaultShared';

export function Row({ item, isSelected, onSelect }) {
  const rate = item.rate != null ? Number(item.rate) : 18;
  const net = Number(item.net || item.balance || 0);

  return (
    <ListItem
      key={`tax-${item.id || item.code}`}
      title={item.name}
      subtitle={[
        `Tax Code: ${item.code || item.account_code || '—'} · Rate: ${rate}%`,
        item.description || 'Statutory Tax Rate',
      ].filter(Boolean)}
      status="active"
      trailing={(
        <View style={vaultSharedStyles.trailingRight}>
          <Text style={[vaultSharedStyles.amountText, { color: net >= 0 ? '#15803d' : '#b91c1c' }]}>
            {moneySigned(net)}
          </Text>
          <Text style={vaultSharedStyles.amountMuted}>{rate}% Rate</Text>
        </View>
      )}
      onPress={onSelect}
      style={isSelected ? styles.listItemSelected : undefined}
    />
  );
}

export function Detail({ item, apiCall }) {
  const rate = item.rate != null ? Number(item.rate) : 18;
  const debit = Number(item.DEBIT || item.debit || 0);
  const credit = Number(item.CREDIT || item.credit || 0);
  const net = Number(item.net || item.balance || (debit - credit));
  const [gst, setGst] = useState(null);

  // Web vault-taxes.js loads the live GST summary beside the tax rates.
  useEffect(() => {
    let cancelled = false;
    if (apiCall) {
      apiCall('/api/accounting/reports/gst-summary')
        .then((res) => { if (!cancelled) setGst(res || null); })
        .catch(() => { if (!cancelled) setGst(null); });
    }
    return () => { cancelled = true; };
  }, []);

  const outputGst = Number(gst?.output_gst?.total ?? gst?.total_output_tax ?? 0);
  const inputGst = Number(gst?.input_gst_itc?.total ?? gst?.total_input_itc ?? 0);
  const netGst = Number(gst?.net_gst_payable ?? (outputGst - inputGst));

  return (
    <View style={vaultSharedStyles.detailBody}>
      <Text style={vaultSharedStyles.detailHeading}>{item.name}</Text>
      <Text style={vaultSharedStyles.detailDescription}>
        Tax Authority Ledger · Rate: {rate}%
      </Text>

      <View style={vaultSharedStyles.metricGrid}>
        <View style={[vaultSharedStyles.metric, { backgroundColor: '#fefce8' }]}>
          <GradientText colors={['#ca8a04', '#f59e0b']} style={vaultSharedStyles.metricValue}>
            {`${rate}%`}
          </GradientText>
          <Text style={vaultSharedStyles.metricLabel}>Tax Percentage</Text>
        </View>
        <View style={[vaultSharedStyles.metric, { backgroundColor: '#eff6ff' }]}>
          <GradientText colors={['#0284c7', '#38bdf8']} style={vaultSharedStyles.metricValue}>
            {moneySigned(net)}
          </GradientText>
          <Text style={vaultSharedStyles.metricLabel}>Net Tax Balance</Text>
        </View>
      </View>

      <Text style={[vaultSharedStyles.detailHeading, { fontSize: 14, marginTop: 14 }]}>GST Summary (GSTR-3B)</Text>
      <View style={vaultSharedStyles.metricGrid}>
        <View style={[vaultSharedStyles.metric, { backgroundColor: '#fef2f2' }]}>
          <GradientText colors={['#dc2626', '#ef4444']} style={vaultSharedStyles.metricValue}>{money(outputGst)}</GradientText>
          <Text style={vaultSharedStyles.metricLabel}>Output Tax</Text>
        </View>
        <View style={[vaultSharedStyles.metric, { backgroundColor: '#f0fdf4' }]}>
          <GradientText colors={['#16a34a', '#22c55e']} style={vaultSharedStyles.metricValue}>{money(inputGst)}</GradientText>
          <Text style={vaultSharedStyles.metricLabel}>Input Tax Credit</Text>
        </View>
        <View style={[vaultSharedStyles.metric, { backgroundColor: '#eef2ff' }]}>
          <GradientText colors={['#4338ca', '#6366f1']} style={vaultSharedStyles.metricValue}>{moneySigned(netGst)}</GradientText>
          <Text style={vaultSharedStyles.metricLabel}>Net GST Payable</Text>
        </View>
      </View>

      <View style={vaultSharedStyles.pairCard}>
        <View style={vaultSharedStyles.detailPair}>
          <Text style={vaultSharedStyles.detailKey}>Tax Name</Text>
          <Text style={vaultSharedStyles.detailValue}>{item.name}</Text>
        </View>
        <View style={vaultSharedStyles.detailPair}>
          <Text style={vaultSharedStyles.detailKey}>Tax Code</Text>
          <Text style={vaultSharedStyles.detailValue}>{item.code || item.account_code || '—'}</Text>
        </View>
        <View style={vaultSharedStyles.detailPair}>
          <Text style={vaultSharedStyles.detailKey}>Account Classification</Text>
          <Text style={vaultSharedStyles.detailValue}>Control Ledger (Duties & Taxes)</Text>
        </View>
        <View style={vaultSharedStyles.detailPair}>
          <Text style={vaultSharedStyles.detailKey}>Input Tax (Debits)</Text>
          <Text style={vaultSharedStyles.detailValue}>{money(debit)}</Text>
        </View>
        <View style={vaultSharedStyles.detailPair}>
          <Text style={vaultSharedStyles.detailKey}>Output Tax (Credits)</Text>
          <Text style={vaultSharedStyles.detailValue}>{money(credit)}</Text>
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
