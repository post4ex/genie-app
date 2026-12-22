import React, { useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator, Alert, Modal, ScrollView, StyleSheet,
  Text, TouchableOpacity, View,
} from 'react-native';
import ListItem from '../../components/ListItem';
import Button from '../../components/Button';
import TallyPrintBar from '../../components/TallyPrintBar';
import { buildTallyStatementHtml } from '../../utils/tallyPrint';
import { money, formatDate, vaultSharedStyles } from './vaultShared';

function balText(val) {
  const n = Number(val || 0);
  if (n > 0.005) return `${money(n)} Dr`;
  if (n < -0.005) return `${money(Math.abs(n))} Cr`;
  return money(0);
}

export function Row({ item, isSelected, onSelect }) {
  const out = item.outstanding != null ? Number(item.outstanding) : null;
  const sub1 = [item.CODE, item.branch, item.city].filter(Boolean).join(' · ');
  const sub2 = item.GSTIN ? `GSTIN: ${item.GSTIN}` : (item.description || 'B2B Customer');

  return (
    <ListItem
      key={`cust-${item.id || item.CODE}`}
      title={item.NAME || item.name || item.CODE}
      subtitle={[sub1, sub2].filter(Boolean)}
      status={out != null && out > 0 ? 'pending' : 'active'}
      trailing={out != null ? (
        <View style={vaultSharedStyles.trailingRight}>
          <Text style={[vaultSharedStyles.amountText, { color: out > 0 ? '#dc2626' : out < 0 ? '#16a34a' : '#475569' }]}>
            {balText(out)}
          </Text>
          <Text style={vaultSharedStyles.amountMuted}>
            {out > 0 ? 'receivable' : out < 0 ? 'advance' : 'settled'}
          </Text>
        </View>
      ) : null}
      onPress={onSelect}
      style={isSelected ? styles.listItemSelected : undefined}
    />
  );
}

export function Detail({
  item,
  apiCall,
  startDate = '',
  endDate = '',
  onNewInvoice = null,
  onOpenFilter = null,
  onClearFilter = null,
}) {
  const [statement, setStatement] = useState(null);
  const [loading, setLoading] = useState(false);
  const [sendOpen, setSendOpen] = useState(false);
  const [sendWa, setSendWa] = useState(true);
  const [sendEmail, setSendEmail] = useState(true);
  const [sending, setSending] = useState(false);

  const clientCode = item.CODE || item.code || item.account_code;
  const raw = item.raw || {};
  const name = item.NAME || item.name || raw.B2B_NAME || clientCode;
  const branch = item.branch || raw.BRANCH || '';
  const gstin = item.GSTIN || raw.GSTIN || raw.ID_GST_PAN_ADHAR || '';
  const address = item.address || raw.B2B_ADDRESS || '';
  const city = item.city || raw.B2B_CITY || '';
  const state = item.state || raw.B2B_STATE || '';
  const pincode = item.pincode || raw.B2B_PINCODE || '';
  const gstCode = item.gst_code || raw.GST_CODE || '';
  const phone = item.phone || raw.MOBILE_NUMBER || '';
  const email = item.email || raw.EMAIL || '';
  const billCycle = item.bill_cycle || raw.BILL_CYCLE || 'M';
  const creditLimit = Number(item.credit_limit ?? raw.CREDIT_LIMIT ?? 0);
  const status = item.status || raw.STATUS || 'ACTIVE';

  useEffect(() => {
    let cancelled = false;
    if (!clientCode || !apiCall) return undefined;
    setLoading(true);
    const params = [];
    if (startDate) params.push(`start_date=${encodeURIComponent(startDate)}`);
    if (endDate) params.push(`end_date=${encodeURIComponent(endDate)}`);
    const qs = params.length ? `?${params.join('&')}` : '';

    const loadStmt = async () => {
      try {
        return await apiCall(`/api/accounting/clients/${encodeURIComponent(clientCode)}/statement${qs}`);
      } catch (_) {
        return apiCall(`/api/accounting/accounts/1010/statement?entity_code=${encodeURIComponent(clientCode)}${params.length ? `&${params.join('&')}` : ''}`);
      }
    };

    loadStmt()
      .then((res) => {
        if (!cancelled) setStatement(res?.statement || res);
      })
      .catch(() => {
        if (!cancelled) setStatement(null);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => { cancelled = true; };
  }, [clientCode, startDate, endDate, apiCall]);

  const entries = useMemo(() => {
    const rawList = Array.isArray(statement?.entries)
      ? statement.entries
      : (Array.isArray(statement?.transactions) ? statement.transactions : (Array.isArray(statement?.lines) ? statement.lines : []));
    return rawList.filter((e) => {
      const st = String(e.status || e.header_status || '').toUpperCase();
      const narr = String(e.narration || e.memo || '').toLowerCase();
      if (st === 'VOID') return false;
      if (narr.includes('reversal of voided document') || narr.includes('[voided:')) return false;
      return true;
    });
  }, [statement]);

  const openingBal = Number(statement?.opening_balance || 0);
  const totalDr = Number(statement?.total_debit ?? entries.reduce((s, e) => s + Number(e.debit || 0), 0));
  const totalCr = Number(statement?.total_credit ?? entries.reduce((s, e) => s + Number(e.credit || 0), 0));
  const closingBal = statement?.closing_balance != null
    ? Number(statement.closing_balance)
    : (item.outstanding != null ? Number(item.outstanding) : (openingBal + totalDr - totalCr));

  const handleSendStatement = async () => {
    if (!sendWa && !sendEmail) {
      Alert.alert('Select Channel', 'Select WhatsApp or Email.');
      return;
    }
    setSending(true);
    try {
      const res = await apiCall(`/api/ledger/clients/${encodeURIComponent(clientCode)}/statement/send`, 'POST', {
        start_date: startDate || null,
        end_date: endDate || null,
        branch_code: branch || null,
        send_wa: sendWa,
        send_email: sendEmail,
      });
      setSendOpen(false);
      const via = [res?.wa_sent ? 'WhatsApp' : null, res?.email_sent ? 'Email' : null].filter(Boolean).join(' & ');
      Alert.alert(via ? 'Statement Sent' : 'No Target', via ? `Statement PDF sent to ${clientCode} via ${via}.` : `No valid WhatsApp/Email target found on ${clientCode}.`);
    } catch (err) {
      Alert.alert('Send Failed', err.message || 'Failed to send statement PDF.');
    } finally {
      setSending(false);
    }
  };

  return (
    <View style={vaultSharedStyles.detailBody}>
      {/* Top Header Card */}
      <View style={styles.card}>
        <View style={styles.pillRow}>
          <View style={styles.pillBlue}><Text style={styles.pillBlueText}>B2B CUSTOMER</Text></View>
          <View style={styles.pillSlate}><Text style={styles.pillSlateText}>CODE: {clientCode}</Text></View>
          {branch ? <View style={styles.pillIndigo}><Text style={styles.pillIndigoText}>BRANCH: {branch}</Text></View> : null}
          {gstin ? <View style={styles.pillAmber}><Text style={styles.pillAmberText}>GSTIN: {gstin}</Text></View> : null}
        </View>
        <Text style={vaultSharedStyles.detailHeading}>{name}</Text>
        <Text style={vaultSharedStyles.detailDescription}>GL Account: #1010 (Accounts Receivable / Trade Debtors)</Text>

        <View style={styles.arBar}>
          <Text style={styles.arLabel}>OUTSTANDING AR BALANCE</Text>
          <Text style={[styles.arVal, { color: closingBal > 0 ? '#dc2626' : closingBal < 0 ? '#16a34a' : '#0f172a' }]}>
            {balText(closingBal)}
          </Text>
        </View>

        <View style={styles.actionsRow}>
          {onNewInvoice ? (
            <Button variant="primary" size="sm" icon="plus" label="New Invoice" onPress={() => onNewInvoice(clientCode)} style={{ flex: 1 }} />
          ) : null}
          <Button variant="mint" size="sm" icon="send" label="Send Stmt" onPress={() => setSendOpen(true)} style={{ flex: 1 }} />
        </View>

        <TallyPrintBar
          title={`Client Statement - ${name}`}
          fileName={`client_${clientCode || 'statement'}.pdf`}
          buildHtml={() => buildTallyStatementHtml({
            title: 'CUSTOMER LEDGER STATEMENT',
            subtitle: `${name} (${clientCode})${startDate || endDate ? ` · ${startDate || 'Start'} to ${endDate || 'Today'}` : ''}`,
            branchCode: branch || 'MAIN',
            metaPairs: [
              ['Client', `${name} (${clientCode})`],
              ['GSTIN', gstin || 'Unregistered'],
              ['Opening Balance', balText(openingBal)],
              ['Total Debit', money(totalDr)],
              ['Total Credit', money(totalCr)],
              ['Closing Balance', balText(closingBal)],
            ],
            columns: [
              { label: 'Date' },
              { label: 'Voucher No' },
              { label: 'Type' },
              { label: 'Narration' },
              { label: 'Debit', align: 'right' },
              { label: 'Credit', align: 'right' },
              { label: 'Balance', align: 'right' },
            ],
            rows: entries.map((e) => [
              formatDate(e.doc_date || e.transaction_date || e.date),
              e.doc_no || e.transaction_no || '—',
              e.doc_type || e.transaction_type || '—',
              e.narration || e.memo || '—',
              Number(e.debit || 0) > 0 ? money(e.debit) : '—',
              Number(e.credit || 0) > 0 ? money(e.credit) : '—',
              e.running_balance != null ? balText(e.running_balance) : '—',
            ]),
            totalsRow: ['TOTAL', '', '', `${entries.length} entries`, money(totalDr), money(totalCr), balText(closingBal)],
          })}
        />
      </View>

      {/* Master Profile Cards */}
      <View style={[styles.card, { marginTop: 10 }]}>
        <Text style={styles.sectionEyebrow}>BILLING ADDRESS {gstCode ? `· STATE CODE ${gstCode}` : ''}</Text>
        <Text style={styles.profileText}>{address || '—'}</Text>
        {(city || state || pincode) ? (
          <Text style={styles.profileSub}>{[city, state].filter(Boolean).join(', ')}{pincode ? ` — ${pincode}` : ''}</Text>
        ) : null}
        <View style={styles.divider} />
        <Text style={styles.sectionEyebrow}>CONTACT & CREDIT TERMS · {status}</Text>
        <View style={vaultSharedStyles.detailPair}>
          <Text style={vaultSharedStyles.detailKey}>Phone</Text>
          <Text style={vaultSharedStyles.detailValue}>{phone || '—'}</Text>
        </View>
        <View style={vaultSharedStyles.detailPair}>
          <Text style={vaultSharedStyles.detailKey}>Email</Text>
          <Text style={vaultSharedStyles.detailValue}>{email || '—'}</Text>
        </View>
        <View style={vaultSharedStyles.detailPair}>
          <Text style={vaultSharedStyles.detailKey}>Billing Cycle / Credit Limit</Text>
          <Text style={vaultSharedStyles.detailValue}>{billCycle} · {creditLimit > 0 ? money(creditLimit) : 'No Limit'}</Text>
        </View>
      </View>

      {/* Statement KPIs */}
      <View style={styles.kpiGrid}>
        <View style={[styles.kpiBox, { backgroundColor: '#f8fafc' }]}>
          <Text style={styles.kpiLabel}>OPENING</Text>
          <Text style={styles.kpiVal}>{balText(openingBal)}</Text>
        </View>
        <View style={[styles.kpiBox, { backgroundColor: '#fef2f2' }]}>
          <Text style={styles.kpiLabel}>DEBIT (+)</Text>
          <Text style={[styles.kpiVal, { color: '#b91c1c' }]}>{money(totalDr)}</Text>
        </View>
        <View style={[styles.kpiBox, { backgroundColor: '#f0fdf4' }]}>
          <Text style={styles.kpiLabel}>CREDIT (-)</Text>
          <Text style={[styles.kpiVal, { color: '#15803d' }]}>{money(totalCr)}</Text>
        </View>
        <View style={[styles.kpiBox, { backgroundColor: '#eff6ff' }]}>
          <Text style={styles.kpiLabel}>CLOSING</Text>
          <Text style={[styles.kpiVal, { color: closingBal > 0 ? '#dc2626' : '#15803d' }]}>{balText(closingBal)}</Text>
        </View>
      </View>

      {/* Client Statement Postings */}
      <View style={[styles.card, { marginTop: 10 }]}>
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
          <View style={{ flex: 1 }}>
            <Text style={styles.cardTitle}>Running Ledger Statement ({entries.length})</Text>
            <Text style={styles.profileSub}>
              {(startDate || endDate)
                ? `${startDate || 'Start'} → ${endDate || 'Present'}`
                : (statement?.start_date || statement?.end_date)
                  ? `${statement.start_date || 'Start'} → ${statement.end_date || 'Present'} (Current FY)`
                  : 'Current FY'}
            </Text>
          </View>
          <View style={{ flexDirection: 'row', gap: 6, alignItems: 'center' }}>
            {onOpenFilter ? (
              <Button
                variant={startDate || endDate ? 'danger' : 'secondary'}
                size="xs"
                icon="filter"
                label="Filter Period"
                onPress={onOpenFilter}
              />
            ) : null}
            {(startDate || endDate) && onClearFilter ? (
              <Button variant="ghost" size="xs" label="Clear" onPress={onClearFilter} />
            ) : null}
          </View>
        </View>
        {loading ? (
          <ActivityIndicator size="small" color="#10b981" style={{ marginVertical: 14 }} />
        ) : (entries.length > 0 || openingBal !== 0) ? (
          <>
            <View style={[styles.txRow, { backgroundColor: '#f8fafc', paddingHorizontal: 8, borderRadius: 8 }]}>
              <View style={{ flex: 1 }}>
                <Text style={styles.txNo}>OPENING BALANCE B/F</Text>
                <Text style={styles.txNarration}>
                  {statement?.start_date ? `Carried forward before ${statement.start_date}` : 'Opening balance'}
                </Text>
              </View>
              <View style={{ alignItems: 'flex-end' }}>
                <Text style={[styles.txAmount, { color: openingBal > 0 ? '#dc2626' : openingBal < 0 ? '#16a34a' : '#0f172a' }]}>
                  {balText(openingBal)}
                </Text>
              </View>
            </View>
            {entries.map((e, idx) => {
            const dr = Number(e.debit || 0);
            const cr = Number(e.credit || 0);
            const isCr = cr > 0 && dr === 0;
            return (
              <View key={`tx-${e.id || e.doc_no || idx}`} style={styles.txRow}>
                <View style={{ flex: 1 }}>
                  <Text style={styles.txNo}>{e.doc_no || e.transaction_no || `Txn #${e.id}`} · {e.doc_type || 'TXN'}</Text>
                  <Text style={styles.txNarration} numberOfLines={2}>{e.narration || e.memo || 'Posting'}</Text>
                  <Text style={styles.txDate}>{formatDate(e.doc_date || e.transaction_date || e.date)}</Text>
                </View>
                <View style={{ alignItems: 'flex-end' }}>
                  <Text style={[styles.txAmount, { color: isCr ? '#16a34a' : '#dc2626' }]}>
                    {isCr ? `-${money(cr)} Cr` : `+${money(dr || e.amount || 0)} Dr`}
                  </Text>
                  {e.running_balance != null ? (
                    <Text style={styles.txType}>Bal: {balText(e.running_balance)}</Text>
                  ) : null}
                </View>
              </View>
            );
          })}
          </>
        ) : (
          <Text style={styles.hintText}>No statement postings found for this period.</Text>
        )}
      </View>

      {/* Send Statement Modal */}
      {sendOpen ? (
        <Modal visible animationType="none" transparent statusBarTranslucent hardwareAccelerated onRequestClose={() => setSendOpen(false)}>
          <View style={styles.modalOverlay}>
            <View style={styles.modalCard}>
              <View style={styles.modalHead}>
                <Text style={styles.modalTitle}>Send Statement PDF — {clientCode}</Text>
                <Button variant="tint" size="sm" iconOnly icon="close" onPress={() => setSendOpen(false)} accessibilityLabel="Close" />
              </View>
              <Text style={styles.profileSub}>
                {startDate || endDate ? `Period: ${startDate || 'Start'} to ${endDate || 'Today'}` : 'Period: Full Ledger Statement'}
              </Text>
              <View style={{ flexDirection: 'row', gap: 8, marginTop: 6 }}>
                <TouchableOpacity style={[styles.chkChip, sendWa && styles.chkChipActive]} onPress={() => setSendWa((v) => !v)}>
                  <Text style={[styles.chkText, sendWa && { color: '#15803d' }]}>{sendWa ? '✓ ' : ''}Client WhatsApp</Text>
                </TouchableOpacity>
                <TouchableOpacity style={[styles.chkChip, sendEmail && styles.chkChipActive]} onPress={() => setSendEmail((v) => !v)}>
                  <Text style={[styles.chkText, sendEmail && { color: '#1d4ed8' }]}>{sendEmail ? '✓ ' : ''}Client Email</Text>
                </TouchableOpacity>
              </View>
              <View style={{ flexDirection: 'row', gap: 8, marginTop: 12 }}>
                <Button variant="secondary" size="sm" label="Cancel" onPress={() => setSendOpen(false)} style={{ flex: 1 }} />
                <Button variant="primary" size="sm" icon="send" label={sending ? 'Sending...' : 'Send Now'} loading={sending} disabled={sending} onPress={handleSendStatement} style={{ flex: 1 }} />
              </View>
            </View>
          </View>
        </Modal>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  listItemSelected: { borderColor: '#10b981', backgroundColor: '#ecfdf5' },
  card: { backgroundColor: '#fff', borderRadius: 14, borderWidth: 1, borderColor: '#e2e8f0', padding: 12, gap: 6 },
  pillRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  pillBlue: { backgroundColor: '#dbeafe', borderRadius: 6, paddingHorizontal: 7, paddingVertical: 2 },
  pillBlueText: { fontSize: 9.5, fontWeight: '900', color: '#1e40af' },
  pillSlate: { backgroundColor: '#f1f5f9', borderRadius: 6, paddingHorizontal: 7, paddingVertical: 2 },
  pillSlateText: { fontSize: 9.5, fontWeight: '800', color: '#334155' },
  pillIndigo: { backgroundColor: '#eef2ff', borderRadius: 6, paddingHorizontal: 7, paddingVertical: 2 },
  pillIndigoText: { fontSize: 9.5, fontWeight: '800', color: '#4338ca' },
  pillAmber: { backgroundColor: '#fef3c7', borderRadius: 6, paddingHorizontal: 7, paddingVertical: 2 },
  pillAmberText: { fontSize: 9.5, fontWeight: '800', color: '#92400e' },
  arBar: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', backgroundColor: '#f8fafc', borderRadius: 10, padding: 10, borderWidth: 1, borderColor: '#e2e8f0', marginTop: 4 },
  arLabel: { fontSize: 10, fontWeight: '800', color: '#64748b' },
  arVal: { fontSize: 17, fontWeight: '900' },
  actionsRow: { flexDirection: 'row', gap: 8, marginTop: 4 },
  sectionEyebrow: { fontSize: 9.5, fontWeight: '800', color: '#94a3b8', letterSpacing: 0.5 },
  profileText: { fontSize: 12.5, fontWeight: '700', color: '#0f172a' },
  profileSub: { fontSize: 11.5, color: '#475569' },
  divider: { height: 1, backgroundColor: '#f1f5f9', marginVertical: 4 },
  kpiGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 10 },
  kpiBox: { width: '48%', flexGrow: 1, borderRadius: 10, borderWidth: 1, borderColor: '#e2e8f0', padding: 10, gap: 2 },
  kpiLabel: { fontSize: 9.5, fontWeight: '800', color: '#64748b' },
  kpiVal: { fontSize: 13.5, fontWeight: '900', color: '#0f172a' },
  cardTitle: { fontSize: 13.5, fontWeight: '800', color: '#0f172a' },
  txRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingVertical: 8, borderBottomWidth: 1, borderBottomColor: '#f1f5f9', gap: 8 },
  txNo: { fontSize: 12.5, fontWeight: '800', color: '#0f172a' },
  txNarration: { fontSize: 11, color: '#475569', marginTop: 1 },
  txDate: { fontSize: 10, color: '#94a3b8', marginTop: 1 },
  txAmount: { fontSize: 12.5, fontWeight: '800' },
  txType: { fontSize: 10, color: '#64748b', marginTop: 2 },
  hintText: { fontSize: 12, color: '#64748b', marginTop: 6 },
  modalOverlay: { flex: 1, backgroundColor: 'rgba(15,23,42,0.55)', justifyContent: 'center', padding: 16 },
  modalCard: { backgroundColor: '#fff', borderRadius: 16, padding: 16, gap: 8 },
  modalHead: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  modalTitle: { fontSize: 14.5, fontWeight: '900', color: '#0f172a', flex: 1 },
  chkChip: { flex: 1, paddingVertical: 8, paddingHorizontal: 10, borderRadius: 8, borderWidth: 1, borderColor: '#cbd5e1', backgroundColor: '#f8fafc', alignItems: 'center' },
  chkChipActive: { borderColor: '#16a34a', backgroundColor: '#f0fdf4' },
  chkText: { fontSize: 11.5, fontWeight: '800', color: '#334155' },
});

export default { Row, Detail };
