import React from 'react';
import { View, Text, StyleSheet } from 'react-native';
import GradientText from '../../components/GradientText';
import ListItem from '../../components/ListItem';
import { vaultSharedStyles } from './vaultShared';

export function Row({ item, isSelected, onSelect }) {
  const rate = item.tax_rate != null ? `${item.tax_rate}%` : '18%';

  return (
    <ListItem
      key={`srv-${item.code || item.mode_code}`}
      title={item.name}
      subtitle={[
        `SAC: ${item.sac_code || '996812'} · Mode: ${item.mode_name || item.mode_code}`,
        `UOM: ${item.uom || 'KG'} · Min Wt: ${item.min_weight_kg || 0}kg`,
      ]}
      status="active"
      trailing={(
        <View style={vaultSharedStyles.trailingRight}>
          <Text style={[vaultSharedStyles.amountText, { color: '#4f46e5' }]}>{rate}</Text>
          <Text style={vaultSharedStyles.amountMuted}>GST rate</Text>
        </View>
      )}
      onPress={onSelect}
      style={isSelected ? styles.listItemSelected : undefined}
    />
  );
}

export function Detail({ item }) {
  return (
    <View style={vaultSharedStyles.detailBody}>
      <Text style={vaultSharedStyles.detailHeading}>{item.name}</Text>
      <Text style={vaultSharedStyles.detailDescription}>
        Mode: {item.mode_name || item.mode_code} · SAC Code: {item.sac_code || '996812'}
      </Text>

      <View style={vaultSharedStyles.metricGrid}>
        <View style={[vaultSharedStyles.metric, { backgroundColor: '#eef2ff' }]}>
          <GradientText colors={['#4f46e5', '#6366f1']} style={vaultSharedStyles.metricValue}>
            {item.tax_rate != null ? `${item.tax_rate}%` : '18%'}
          </GradientText>
          <Text style={vaultSharedStyles.metricLabel}>GST Rate</Text>
        </View>
        <View style={[vaultSharedStyles.metric, { backgroundColor: '#f0fdf4' }]}>
          <GradientText colors={['#16a34a', '#22c55e']} style={vaultSharedStyles.metricValue}>
            {item.uom || 'KG'}
          </GradientText>
          <Text style={vaultSharedStyles.metricLabel}>Billing UOM</Text>
        </View>
      </View>

      <View style={vaultSharedStyles.pairCard}>
        <View style={vaultSharedStyles.detailPair}>
          <Text style={vaultSharedStyles.detailKey}>Service Code</Text>
          <Text style={vaultSharedStyles.detailValue}>{item.code}</Text>
        </View>
        <View style={vaultSharedStyles.detailPair}>
          <Text style={vaultSharedStyles.detailKey}>Mode of Transit</Text>
          <Text style={vaultSharedStyles.detailValue}>{item.mode_name || item.mode_code || 'Express Air'}</Text>
        </View>
        <View style={vaultSharedStyles.detailPair}>
          <Text style={vaultSharedStyles.detailKey}>Min Chargeable Weight</Text>
          <Text style={vaultSharedStyles.detailValue}>{item.min_weight_kg != null ? `${item.min_weight_kg} KG` : '0 KG'}</Text>
        </View>
        <View style={vaultSharedStyles.detailPair}>
          <Text style={vaultSharedStyles.detailKey}>Volumetric Divisor</Text>
          <Text style={vaultSharedStyles.detailValue}>{item.volumetric_divisor || 5000}</Text>
        </View>
        <View style={vaultSharedStyles.detailPair}>
          <Text style={vaultSharedStyles.detailKey}>GL Revenue Ledger</Text>
          <Text style={vaultSharedStyles.detailValue}>{item.revenue_account_pattern || '4000 Operating Revenue'}</Text>
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  listItemSelected: {
    borderColor: '#4f46e5',
    backgroundColor: '#eef2ff',
  },
});

export default { Row, Detail };
