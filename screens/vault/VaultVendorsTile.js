import React, { useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator, StyleSheet, Text, TouchableOpacity, View,
} from 'react-native';
import Button from '../../components/Button';
import GradientText from '../../components/GradientText';
import Icon from '../../components/icons';
import ListItem from '../../components/ListItem';
import TallyPrintBar from '../../components/TallyPrintBar';
import { buildTallyStatementHtml } from '../../utils/tallyPrint';
import { money, formatDate, vaultSharedStyles } from './vaultShared';

const formatBalCrDr = (val) => {
  const n = Number(val || 0);
  if (Math.abs(n) < 0.005) return money(0);
  return `${money(Math.abs(n))} ${n > 0 ? 'Cr' : 'Dr'}`;
};

const docTypeLabel = (dt) => {
  const u = String(dt || '').toUpperCase();
  if (u === 'BIL') return 'BILL';
  if (u === 'PAY') return 'PAYMENT';
  if (u === 'DN' || u === 'BDN') return 'DEBIT NOTE';
  if (u === 'JRN') return 'JOURNAL';
  return u || 'POSTING';
};

export function Row({ item, isSelected, onSelect }) {
  const payable = Number(item.balance ?? item.payable ?? 0);
  const code = item.code || item.vendor_code || item.COMPANY_CODE || '';
  const gstin = item.gstin || item.raw?.GSTIN || '';
  const loc = [item.city || item.raw?.CITY, item.state || item.raw?.STATE].filter(Boolean).join(', ');
  const balColor = payable > 0.005 ? '#ea580c' : payable < -0.005 ? '#2563eb' : '#64748b';

  return (
    <ListItem
      key={`vnd-${item.id || code}`}
      title={item.name || item.COMPANY_NAME || code}
      subtitle={[
        `${code}${item.account_code ? ` · A/C #${item.account_code}` : ''}`,
        [loc || 'Carrier', gstin ? `GSTIN: ${gstin.slice(0, 8)}…` : ''].filter(Boolean).join(' · '),
      ].filter(Boolean)}
      status={String(item.status || 'ACTIVE').toUpperCase() === 'INACTIVE' ? 'pending' : 'active'}
      trailing={(
        <View style={vaultSharedStyles.trailingRight}>
          <Text style={[vaultSharedStyles.amountText, { color: balColor }]}>{formatBalCrDr(payable)}</Text>
          <Text style={vaultSharedStyles.amountMuted}>{payable > 0.005 ? 'payable' : payable < -0.005 ? 'advance' : 'settled'}</Text>
        </View>
      )}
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
  onOpenFilter,
  onClearFilter,
  onNewBill,
  onNewDebitNote,
  onRecordPayout,
}) {
  const [statement, setStatement] = useState(null);
  const [loading, setLoading] = useState(false);

  const vendorCode = String(item.code || item.vendor_code || item.COMPANY_CODE || '').trim();
  const vendorName = item.name || item.COMPANY_NAME || vendorCode;
  const gstin = item.gstin || item.raw?.GSTIN || '';
  const pan = item.pan || item.raw?.PAN || '';
  const address = item.address || item.raw?.ADDRESS || '';
  const city = item.city || item.raw?.CITY || '';
  const state = item.state || item.raw?.STATE || '';
  const pincode = item.pincode || item.raw?.PINCODE || '';
  const phone = item.phone || item.raw?.PHONE || item.raw?.MOBILE || '';
  const email = item.email || item.raw?.EMAIL || '';
  const accCode = statement?.account_code || item.account_code || '2000';

  useEffect(() => {
    let cancelled = false;
    if (vendorCode && apiCall) {
      setLoading(true);
      const qs = new URLSearchParams();
      if (startDate) qs.set('start_date', startDate);
      if (endDate) qs.set('end_date', endDate);
      const q = qs.toString() ? `?${qs.toString()}` : '';
      apiCall(`/api/accounting/vendors/${encodeURIComponent(vendorCode)}/statement${q}`)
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
  }, [vendorCode, startDate, endDate]);

  const transactions = useMemo(() => {
    const raw = statement?.lines || statement?.entries || statement?.transactions || [];
    return Array.isArray(raw) ? raw : [];
  }, [statement]);

  const openingBal = Number(statement?.opening_balance ?? 0);
  const totalDr = Number(statement?.total_debit ?? transactions.reduce((s, t) => s + Number(t.debit || 0), 0));
  const totalCr = Number(statement?.total_credit ?? transactions.reduce((s, t) => s + Number(t.credit || 0), 0));
  const closingBal = statement?.closing_balance != null
    ? Number(statement.closing_balance)
    : Number(item.balance ?? item.payable ?? 0);

  const hasPeriodFilter = Boolean(startDate || endDate);
  const periodLabel = hasPeriodFilter
    ? `${startDate || 'Start'} → ${endDate || 'Today'}`
    : 'All Time';

  return (
    <View style={vaultSharedStyles.detailBody}>
      <Text style={vaultSharedStyles.detailHeading}>{vendorName}</Text>
      <Text style={vaultSharedStyles.detailDescription}>
        Carrier / Vendor (AP) · Code #{vendorCode} · A/C #{accCode}
      </Text>

      {/* Quick Actions matching web vault-suppliers.js */}
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 10, marginBottom: 4 }}>
        {onNewBill ? (
          <Button
            variant="primary"
            size="sm"
            icon="file"
            label="New Bill"
            onPress={() => onNewBill(vendorCode)}
            style={{ flex: 1, minWidth: 96 }}
          />
        ) : null}
        {onRecordPayout ? (
          <Button
            variant="secondary"
            size="sm"
            icon="receipt"
            label="Record Payout"
            onPress={() => onRecordPayout(vendorCode)}
            style={{ flex: 1, minWidth: 112 }}
          />
        ) : null}
        {onNewDebitNote ? (
          <Button
            variant="secondary"
            size="sm"
            icon="memos"
            label="Debit Note"
            onPress={() => onNewDebitNote(vendorCode)}
            style={{ flex: 1, minWidth: 96 }}
          />
        ) : null}
      </View>

      {/* Statement Toolbar */}
      <View style={styles.stmtToolbar}>
        <View style={styles.periodPill}>
          <Icon name="calendar" size={12} color="#ea580c" />
          <Text style={styles.periodText}>{periodLabel}</Text>
        </View>
        <View style={{ flexDirection: 'row', gap: 6 }}>
          {hasPeriodFilter && onClearFilter ? (
            <TouchableOpacity style={styles.clearBtn} onPress={onClearFilter}>
              <Text style={styles.clearBtnText}>Clear</Text>
            </TouchableOpacity>
          ) : null}
          {onOpenFilter ? (
            <TouchableOpacity style={styles.filterBtn} onPress={onOpenFilter}>
              <Icon name="filter" size={13} color="#c2410c" />
              <Text style={styles.filterBtnText}>Filter Period</Text>
            </TouchableOpacity>
          ) : null}
        </View>
      </View>

      {/* 4 Statement KPI Summary Cards */}
      <View style={vaultSharedStyles.metricGrid}>
        <View style={[vaultSharedStyles.metric, { backgroundColor: '#f8fafc' }]}>
          <GradientText colors={['#475569', '#64748b']} style={vaultSharedStyles.metricValue}>
            {formatBalCrDr(openingBal)}
          </GradientText>
          <Text style={vaultSharedStyles.metricLabel}>Opening Bal</Text>
        </View>
        <View style={[vaultSharedStyles.metric, { backgroundColor: '#eff6ff' }]}>
          <GradientText colors={['#0284c7', '#38bdf8']} style={vaultSharedStyles.metricValue}>
            {money(totalDr)}
          </GradientText>
          <Text style={vaultSharedStyles.metricLabel}>Payments / Dr</Text>
        </View>
      </View>
      <View style={[vaultSharedStyles.metricGrid, { marginTop: 8 }]}>
        <View style={[vaultSharedStyles.metric, { backgroundColor: '#fffbeb' }]}>
          <GradientText colors={['#d97706', '#f59e0b']} style={vaultSharedStyles.metricValue}>
            {money(totalCr)}
          </GradientText>
          <Text style={vaultSharedStyles.metricLabel}>Billed / Cr</Text>
        </View>
        <View style={[vaultSharedStyles.metric, { backgroundColor: '#fff7ed' }]}>
          <GradientText colors={['#ea580c', '#f97316']} style={vaultSharedStyles.metricValue}>
            {formatBalCrDr(closingBal)}
          </GradientText>
          <Text style={vaultSharedStyles.metricLabel}>Closing Payable</Text>
        </View>
      </View>

      {/* 3 Master Profile Sections */}
      <View style={vaultSharedStyles.pairCard}>
        <View style={vaultSharedStyles.detailPair}>
          <Text style={vaultSharedStyles.detailKey}>Address</Text>
          <Text style={vaultSharedStyles.detailValue}>{address || '—'}</Text>
        </View>
        <View style={vaultSharedStyles.detailPair}>
          <Text style={vaultSharedStyles.detailKey}>City / State / PIN</Text>
          <Text style={vaultSharedStyles.detailValue}>
            {[city, state, pincode].filter(Boolean).join(', ') || '—'}
          </Text>
        </View>
        <View style={vaultSharedStyles.detailPair}>
          <Text style={vaultSharedStyles.detailKey}>Status</Text>
          <Text style={vaultSharedStyles.detailValue}>{item.status || 'ACTIVE'}</Text>
        </View>
        <View style={vaultSharedStyles.detailPair}>
          <Text style={vaultSharedStyles.detailKey}>GSTIN</Text>
          <Text style={vaultSharedStyles.detailValue}>{gstin || 'Unregistered'}</Text>
        </View>
        <View style={vaultSharedStyles.detailPair}>
          <Text style={vaultSharedStyles.detailKey}>PAN</Text>
          <Text style={vaultSharedStyles.detailValue}>{pan || '—'}</Text>
        </View>
        <View style={vaultSharedStyles.detailPair}>
          <Text style={vaultSharedStyles.detailKey}>Contact</Text>
          <Text style={vaultSharedStyles.detailValue}>{[phone, email].filter(Boolean).join(' · ') || '—'}</Text>
        </View>
        <View style={vaultSharedStyles.detailPair}>
          <Text style={vaultSharedStyles.detailKey}>AP Account</Text>
          <Text style={vaultSharedStyles.detailValue}>#{accCode} Trade Creditors (Credit Normal)</Text>
        </View>
        <View style={vaultSharedStyles.detailPair}>
          <Text style={vaultSharedStyles.detailKey}>Transit Mode</Text>
          <Text style={vaultSharedStyles.detailValue}>{item.mode || item.raw?.MODE || 'SURFACE / AIR'}</Text>
        </View>
      </View>

      <TallyPrintBar
        title={`Supplier Statement - ${vendorName}`}
        fileName={`supplier_${vendorCode || 'statement'}.pdf`}
        buildHtml={() => buildTallyStatementHtml({
          title: 'VENDOR LEDGER STATEMENT',
          subtitle: `${vendorName} (${vendorCode})`,
          metaPairs: [
            ['Vendor', `${vendorName} (${vendorCode})`],
            ['GSTIN', gstin || 'Unregistered'],
            ['Period', periodLabel],
            ['Opening Balance', formatBalCrDr(openingBal)],
            ['Total Debits (Paid/Claims)', money(totalDr)],
            ['Total Credits (Bills)', money(totalCr)],
            ['Closing Balance', formatBalCrDr(closingBal)],
          ],
          columns: [
            { label: 'Date' },
            { label: 'Doc #' },
            { label: 'Type' },
            { label: 'Ref #' },
            { label: 'Particulars' },
            { label: 'Debit (Dr)', align: 'right' },
            { label: 'Credit (Cr)', align: 'right' },
            { label: 'Balance', align: 'right' },
          ],
          rows: transactions.map((tx) => [
            formatDate(tx.doc_date || tx.transaction_date || tx.date),
            tx.doc_no || tx.transaction_no || '—',
            docTypeLabel(tx.doc_type || tx.transaction_type),
            tx.ref_no || '—',
            tx.narration || tx.memo || '—',
            Number(tx.debit || 0) > 0 ? money(tx.debit) : '—',
            Number(tx.credit || 0) > 0 ? money(tx.credit) : '—',
            formatBalCrDr(tx.running_balance ?? tx.balance ?? 0),
          ]),
        })}
      />

      {/* Vendor ledger postings */}
      <View style={{ marginTop: 16 }}>
        <Text style={[vaultSharedStyles.detailHeading, { fontSize: 15 }]}>
          Vendor Ledger Statement ({transactions.length})
        </Text>
        {loading ? (
          <ActivityIndicator size="small" color="#ea580c" style={{ marginTop: 10 }} />
        ) : transactions.length > 0 ? (
          <View style={styles.txContainer}>
            {transactions.map((tx, idx) => {
              const dr = Number(tx.debit || 0);
              const cr = Number(tx.credit || 0);
              const runBal = tx.running_balance ?? tx.balance;
              return (
                <View key={`tx-${tx.id || tx.doc_no || idx}`} style={styles.txRow}>
                  <View style={{ flex: 1, paddingRight: 8 }}>
                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                      <Text style={styles.txNo}>{tx.doc_no || tx.transaction_no || `Txn #${tx.id}`}</Text>
                      <View style={styles.typePill}>
                        <Text style={styles.typePillText}>{docTypeLabel(tx.doc_type || tx.transaction_type)}</Text>
                      </View>
                    </View>
                    <Text style={styles.txNarration} numberOfLines={2}>
                      {tx.ref_no ? `Ref: ${tx.ref_no} · ` : ''}{tx.narration || tx.memo || tx.description || 'Posting'}
                    </Text>
                    <Text style={styles.txDate}>{formatDate(tx.doc_date || tx.transaction_date || tx.date)}</Text>
                  </View>
                  <View style={{ alignItems: 'flex-end' }}>
                    {cr > 0 ? (
                      <Text style={[styles.txAmount, { color: '#ea580c' }]}>+{money(cr)} Cr</Text>
                    ) : dr > 0 ? (
                      <Text style={[styles.txAmount, { color: '#2563eb' }]}>-{money(dr)} Dr</Text>
                    ) : (
                      <Text style={[styles.txAmount, { color: '#64748b' }]}>{money(tx.amount || 0)}</Text>
                    )}
                    {runBal != null ? (
                      <Text style={styles.txBal}>Bal: {formatBalCrDr(runBal)}</Text>
                    ) : null}
                  </View>
                </View>
              );
            })}
          </View>
        ) : (
          <Text style={[styles.hintText, { marginTop: 6 }]}>No vendor statement postings found for this period.</Text>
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
  stmtToolbar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: 10,
    marginBottom: 8,
    gap: 8,
  },
  periodPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: '#fff7ed',
    borderWidth: 1,
    borderColor: '#fed7aa',
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 5,
    flexShrink: 1,
  },
  periodText: { fontSize: 11, fontWeight: '800', color: '#9a3412' },
  filterBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: '#fff7ed',
    borderWidth: 1,
    borderColor: '#fdba74',
    borderRadius: 8,
    paddingHorizontal: 10,
    paddingVertical: 5,
  },
  filterBtnText: { fontSize: 11, fontWeight: '800', color: '#c2410c' },
  clearBtn: {
    backgroundColor: '#f1f5f9',
    borderWidth: 1,
    borderColor: '#cbd5e1',
    borderRadius: 8,
    paddingHorizontal: 9,
    paddingVertical: 5,
  },
  clearBtnText: { fontSize: 11, fontWeight: '800', color: '#475569' },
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
  typePill: {
    backgroundColor: '#f1f5f9',
    borderRadius: 5,
    paddingHorizontal: 5,
    paddingVertical: 1,
  },
  typePillText: { fontSize: 9, fontWeight: '800', color: '#475569' },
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
  txBal: {
    fontSize: 10,
    fontWeight: '700',
    color: '#64748b',
    marginTop: 2,
  },
});

export default { Row, Detail };
