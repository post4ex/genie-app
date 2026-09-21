import React from 'react';
import { View, Text, StyleSheet } from 'react-native';
import GradientText from '../../components/GradientText';
import ListItem from '../../components/ListItem';
import { vaultSharedStyles } from './vaultShared';

export function Row({ item, isSelected, onSelect }) {
  const rate = item.tax_rate != null ? `${item.tax_rate}%` : '18%';

  return (
    <ListItem
      key={`prd-${item.code}`}
      title={item.name}
      subtitle={[
        `HSN: ${item.hsn_code || '3923'} · ${item.uom || 'PACK'}`,
        `${item.units_per_pack || 1} units/pack · Inventory 1300`,
      ]}
      status="active"
      trailing={(
        <View style={vaultSharedStyles.trailingRight}>
          <Text style={[vaultSharedStyles.amountText, { color: '#0891b2' }]}>{rate}</Text>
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
        HSN Code: {item.hsn_code || '3923'} · Packaging Unit: {item.uom || 'PACK'}
      </Text>

      <View style={vaultSharedStyles.metricGrid}>
        <View style={[vaultSharedStyles.metric, { backgroundColor: '#ecfeff' }]}>
          <GradientText colors={['#0891b2', '#06b6d4']} style={vaultSharedStyles.metricValue}>
            {item.tax_rate != null ? `${item.tax_rate}%` : '18%'}
          </GradientText>
          <Text style={vaultSharedStyles.metricLabel}>GST Rate</Text>
        </View>
        <View style={[vaultSharedStyles.metric, { backgroundColor: '#f8fafc' }]}>
          <GradientText colors={['#64748b', '#334155']} style={vaultSharedStyles.metricValue}>
            {item.units_per_pack || 1} Pcs
          </GradientText>
          <Text style={vaultSharedStyles.metricLabel}>Units / Pack</Text>
        </View>
      </View>

      <View style={vaultSharedStyles.pairCard}>
        <View style={vaultSharedStyles.detailPair}>
          <Text style={vaultSharedStyles.detailKey}>Product SKU</Text>
          <Text style={vaultSharedStyles.detailValue}>{item.code}</Text>
        </View>
        <View style={vaultSharedStyles.detailPair}>
          <Text style={vaultSharedStyles.detailKey}>HSN Classification</Text>
          <Text style={vaultSharedStyles.detailValue}>{item.hsn_code || '3923.21.00'}</Text>
        </View>
        <View style={vaultSharedStyles.detailPair}>
          <Text style={vaultSharedStyles.detailKey}>Default Tax Code</Text>
          <Text style={vaultSharedStyles.detailValue}>{item.default_tax_code || 'I18O'}</Text>
        </View>
        <View style={vaultSharedStyles.detailPair}>
          <Text style={vaultSharedStyles.detailKey}>Balance Sheet Asset</Text>
          <Text style={vaultSharedStyles.detailValue}>1300 Inventory Stock</Text>
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  listItemSelected: {
    borderColor: '#0891b2',
    backgroundColor: '#ecfeff',
  },
});

export default { Row, Detail };
