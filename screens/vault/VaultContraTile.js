import React, { useState } from 'react';
import { View, Text, StyleSheet, TouchableOpacity, Alert, ActivityIndicator } from 'react-native';
import GradientText from '../../components/GradientText';
import ListItem from '../../components/ListItem';
import TallyPrintBar from '../../components/TallyPrintBar';
import { buildTallyVoucherHtml } from '../../utils/tallyPrint';
import { money, moneySigned, vaultSharedStyles } from './vaultShared';

export function Row({ item, isSelected, onSelect }) {
  const offset = Number(item.contra_offset_available || item.offset || 0);

  return (
    <ListItem
      key={`contra-${item.party_code || item.id}`}
      title={item.party_name || item.name || item.party_code}
      subtitle={[
        `Rec: ${money(item.receivable_balance || 0)} · Pay: ${money(item.payable_balance || 0)}`,
        `Eligible Offset: ${money(offset)}`,
      ]}
      status={offset > 0 ? 'active' : 'pending'}
      trailing={(
        <View style={vaultSharedStyles.trailingRight}>
          <Text style={[vaultSharedStyles.amountText, { color: '#0284c7' }]}>{money(offset)}</Text>
          <Text style={vaultSharedStyles.amountMuted}>contra offset</Text>
        </View>
      )}
      onPress={onSelect}
      style={isSelected ? styles.listItemSelected : undefined}
    />
  );
}

export function Detail({ item, onRefresh, apiCall, role = 'ACCOUNTANT' }) {
  const [settling, setSettling] = useState(false);
  const rec = Number(item.receivable_balance || 0);
  const pay = Number(item.payable_balance || 0);
  const offset = Number(item.contra_offset_available || Math.min(rec, pay) || 0);
  const netDue = rec - pay;

  const canExecute = ['ACCOUNTANT', 'ADMIN', 'MASTER'].includes(role);

  const handleExecuteContra = async () => {
    if (!item.party_code || offset <= 0) return;
    Alert.alert(
      'Execute Contra Settlement',
      `Execute dual-party offset of ${money(offset)} between Receivable and Payable ledgers for ${item.party_name || item.party_code}?`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Confirm Offset',
          onPress: async () => {
            setSettling(true);
            try {
              await apiCall('/api/accounting/contra-settlement', 'POST', {
                party_code: item.party_code,
                amount: offset,
                narration: `Contra voucher netting for ${item.party_code}`,
              });
              Alert.alert('Success', 'Contra settlement executed and posted.');
              if (onRefresh) onRefresh();
            } catch (err) {
              Alert.alert('Error', err.message || 'Contra settlement failed');
            } finally {
              setSettling(false);
            }
          },
        },
      ]
    );
  };

  return (
    <View style={vaultSharedStyles.detailBody}>
      <Text style={vaultSharedStyles.detailHeading}>{item.party_name || item.name || item.party_code}</Text>
      <Text style={vaultSharedStyles.detailDescription}>
        Contra Voucher Settlement · Dual Party Reconciliation
      </Text>

      <View style={vaultSharedStyles.metricGrid}>
        <View style={[vaultSharedStyles.metric, { backgroundColor: '#eff6ff' }]}>
          <GradientText colors={['#0284c7', '#38bdf8']} style={vaultSharedStyles.metricValue}>
            {money(rec)}
          </GradientText>
          <Text style={vaultSharedStyles.metricLabel}>Receivable A/C</Text>
        </View>
        <View style={[vaultSharedStyles.metric, { backgroundColor: '#fff7ed' }]}>
          <GradientText colors={['#ea580c', '#f97316']} style={vaultSharedStyles.metricValue}>
            {money(pay)}
          </GradientText>
          <Text style={vaultSharedStyles.metricLabel}>Payable A/C</Text>
        </View>
        <View style={[vaultSharedStyles.metric, { backgroundColor: '#f0fdf4' }]}>
          <GradientText colors={['#16a34a', '#22c55e']} style={vaultSharedStyles.metricValue}>
            {money(offset)}
          </GradientText>
          <Text style={vaultSharedStyles.metricLabel}>Offset Available</Text>
        </View>
      </View>

      <View style={vaultSharedStyles.pairCard}>
        <View style={vaultSharedStyles.detailPair}>
          <Text style={vaultSharedStyles.detailKey}>Party Code</Text>
          <Text style={vaultSharedStyles.detailValue}>{item.party_code}</Text>
        </View>
        <View style={vaultSharedStyles.detailPair}>
          <Text style={vaultSharedStyles.detailKey}>Dual Role</Text>
          <Text style={vaultSharedStyles.detailValue}>B2B Client & Logistics Carrier</Text>
        </View>
        <View style={vaultSharedStyles.detailPair}>
          <Text style={vaultSharedStyles.detailKey}>Net Balance Position</Text>
          <Text style={[vaultSharedStyles.detailValue, { color: netDue >= 0 ? '#16a34a' : '#ea580c' }]}>
            {netDue >= 0 ? `${money(netDue)} Net Receivable` : `${money(Math.abs(netDue))} Net Payable`}
          </Text>
        </View>
        <View style={vaultSharedStyles.detailPair}>
          <Text style={vaultSharedStyles.detailKey}>Accounting GL Mechanism</Text>
          <Text style={vaultSharedStyles.detailValue}>Dr Accounts Payable, Cr Accounts Receivable</Text>
        </View>
      </View>

      <TallyPrintBar
        title={`Contra - ${item.party_code}`}
        fileName={`contra_${item.party_code || 'voucher'}.pdf`}
        buildHtml={() => buildTallyVoucherHtml({
          voucherType: 'CONTRA VOUCHER',
          docNo: `CNT-${item.party_code || '001'}`,
          date: Date.now(),
          partyLabel: 'Dual Party',
          partyName: item.party_name || item.name || item.party_code,
          partyCode: item.party_code,
          referenceLabel: 'Net Due',
          referenceValue: netDue >= 0 ? `${money(netDue)} Rec` : `${money(Math.abs(netDue))} Pay`,
          amount: offset,
          narration: `Contra voucher netting (${money(rec)} Receivable vs ${money(pay)} Payable)`,
          entries: [
            { account_code: '2000', account_name: 'Accounts Payable', memo: 'Contra offset', debit: offset, credit: 0 },
            { account_code: '1010', account_name: 'Accounts Receivable', memo: 'Contra offset', debit: 0, credit: offset },
          ],
        })}
      />

      {canExecute && offset > 0 && (
        <TouchableOpacity
          style={[vaultSharedStyles.actionBtn, { backgroundColor: '#0284c7' }]}
          onPress={handleExecuteContra}
          disabled={settling}
        >
          {settling ? (
            <ActivityIndicator size="small" color="#fff" />
          ) : (
            <Text style={vaultSharedStyles.actionBtnText}>Execute Contra Settlement ({money(offset)})</Text>
          )}
        </TouchableOpacity>
      )}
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
