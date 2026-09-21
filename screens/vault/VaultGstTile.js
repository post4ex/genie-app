import React, { useEffect, useState } from 'react';
import { View, Text, StyleSheet, ActivityIndicator } from 'react-native';
import GradientText from '../../components/GradientText';
import ListItem from '../../components/ListItem';
import { money, moneySigned, vaultSharedStyles } from './vaultShared';

export function Row({ item, isSelected, onSelect }) {
  const isNet = item.id === 'net_gst';
  const val = Number(item.amount) || 0;

  return (
    <ListItem
      key={`gst-row-${item.id}`}
      title={item.title}
      subtitle={[item.subtitle || 'GST Statutory Summary']}
      trailing={(
        <View style={vaultSharedStyles.trailingRight}>
          <Text style={[vaultSharedStyles.amountText, { color: isNet ? (val > 0 ? '#b91c1c' : '#15803d') : '#0f172a' }]}>
            {moneySigned(val)}
          </Text>
          <Text style={vaultSharedStyles.amountMuted}>{isNet ? 'Payable' : 'Tax Total'}</Text>
        </View>
      )}
      onPress={onSelect}
      style={isSelected ? styles.listItemSelected : undefined}
    />
  );
}

export function Detail({ gstData = {}, apiCall }) {
  const [report, setReport] = useState(gstData);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    let cancelled = false;
    if (apiCall && (!report || !report.output_tax)) {
      setLoading(true);
      apiCall('/api/accounting/reports/gst-summary')
        .then((res) => {
          if (!cancelled) setReport(res);
        })
        .catch((err) => console.warn('[GST] fetch error:', err))
        .finally(() => {
          if (!cancelled) setLoading(false);
        });
    }
    return () => { cancelled = true; };
  }, []);

  const outTax = Number(report?.output_tax?.total || report?.output_gst || 0);
  const inTax = Number(report?.input_tax?.total || report?.input_tax_credit || report?.itc || 0);
  const netGst = Number(report?.net_payable != null ? report.net_payable : (outTax - inTax));

  const outCgst = Number(report?.output_tax?.cgst || 0);
  const outSgst = Number(report?.output_tax?.sgst || 0);
  const outIgst = Number(report?.output_tax?.igst || 0);

  const inCgst = Number(report?.input_tax?.cgst || 0);
  const inSgst = Number(report?.input_tax?.sgst || 0);
  const inIgst = Number(report?.input_tax?.igst || 0);

  return (
    <View style={vaultSharedStyles.detailBody}>
      <Text style={vaultSharedStyles.detailHeading}>GST Summary (GSTR-1 / GSTR-2B)</Text>
      <Text style={vaultSharedStyles.detailDescription}>
        Goods and Services Tax · Monthly Statutory Reconciliation
      </Text>

      {loading ? (
        <ActivityIndicator size="small" color="#0284c7" style={{ marginVertical: 14 }} />
      ) : null}

      <View style={vaultSharedStyles.metricGrid}>
        <View style={[vaultSharedStyles.metric, { backgroundColor: '#eff6ff' }]}>
          <GradientText colors={['#0284c7', '#38bdf8']} style={vaultSharedStyles.metricValue}>
            {money(outTax)}
          </GradientText>
          <Text style={vaultSharedStyles.metricLabel}>Output GST (GSTR-1)</Text>
        </View>
        <View style={[vaultSharedStyles.metric, { backgroundColor: '#f0fdf4' }]}>
          <GradientText colors={['#16a34a', '#22c55e']} style={vaultSharedStyles.metricValue}>
            {money(inTax)}
          </GradientText>
          <Text style={vaultSharedStyles.metricLabel}>ITC Credit (GSTR-2B)</Text>
        </View>
        <View style={[vaultSharedStyles.metric, { backgroundColor: netGst > 0 ? '#fef2f2' : '#f0fdf4' }]}>
          <GradientText
            colors={netGst > 0 ? ['#dc2626', '#ef4444'] : ['#16a34a', '#22c55e']}
            style={vaultSharedStyles.metricValue}
          >
            {moneySigned(netGst)}
          </GradientText>
          <Text style={vaultSharedStyles.metricLabel}>{netGst >= 0 ? 'Net GST Payable' : 'Excess Credit (C/F)'}</Text>
        </View>
      </View>

      <View style={vaultSharedStyles.pairCard}>
        <View style={vaultSharedStyles.detailPair}>
          <Text style={vaultSharedStyles.detailKey}>Output CGST (Central Tax)</Text>
          <Text style={vaultSharedStyles.detailValue}>{money(outCgst || (outTax / 2))}</Text>
        </View>
        <View style={vaultSharedStyles.detailPair}>
          <Text style={vaultSharedStyles.detailKey}>Output SGST (State Tax)</Text>
          <Text style={vaultSharedStyles.detailValue}>{money(outSgst || (outTax / 2))}</Text>
        </View>
        <View style={vaultSharedStyles.detailPair}>
          <Text style={vaultSharedStyles.detailKey}>Output IGST (Integrated Tax)</Text>
          <Text style={vaultSharedStyles.detailValue}>{money(outIgst)}</Text>
        </View>
        <View style={vaultSharedStyles.detailPair}>
          <Text style={vaultSharedStyles.detailKey}>Input ITC CGST Claimable</Text>
          <Text style={vaultSharedStyles.detailValue}>{money(inCgst || (inTax / 2))}</Text>
        </View>
        <View style={vaultSharedStyles.detailPair}>
          <Text style={vaultSharedStyles.detailKey}>Input ITC SGST Claimable</Text>
          <Text style={vaultSharedStyles.detailValue}>{money(inSgst || (inTax / 2))}</Text>
        </View>
        <View style={vaultSharedStyles.detailPair}>
          <Text style={vaultSharedStyles.detailKey}>Input ITC IGST Claimable</Text>
          <Text style={vaultSharedStyles.detailValue}>{money(inIgst)}</Text>
        </View>
        <View style={[vaultSharedStyles.detailPair, { borderBottomWidth: 0 }]}>
          <Text style={[vaultSharedStyles.detailKey, { fontWeight: '900', color: '#0f172a' }]}>Total Electronic Cash Ledger Liability</Text>
          <Text style={[vaultSharedStyles.detailValue, { fontWeight: '900', color: netGst > 0 ? '#b91c1c' : '#15803d' }]}>
            {money(Math.max(0, netGst))}
          </Text>
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  listItemSelected: {
    borderColor: '#0284c7',
    backgroundColor: '#eff6ff',
  },
});

export default { Row, Detail };
