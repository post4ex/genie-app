import React, { useMemo, useState } from 'react';
import {
  Alert, KeyboardAvoidingView, Modal, Platform, ScrollView,
  StyleSheet, Text, TextInput, TouchableOpacity, View,
} from 'react-native';
import ListItem from '../../components/ListItem';
import Button from '../../components/Button';
import Icon from '../../components/icons';
import { ROLE_LEVELS } from '../../core/config';
import {
  buildTaxInvoiceHtml, buildShipmentsPdfHtml, buildXlsContent, buildCsvContent,
  buildJsonContent, printBillingHtml, saveAndShareFile,
} from '../../utils/billingPrintExport';
import { money, formatDate, vaultSharedStyles } from './vaultShared';

function CheckChip({ label, checked, onToggle, color = '#4f46e5' }) {
  return (
    <TouchableOpacity
      style={[styles.chkChip, checked && { borderColor: color, backgroundColor: `${color}18` }]}
      onPress={onToggle}
      accessibilityRole="checkbox"
      accessibilityState={{ checked }}
    >
      <View style={[styles.chkBox, checked && { borderColor: color, backgroundColor: color }]}>
        {checked ? <Text style={styles.chkMark}>✓</Text> : null}
      </View>
      <Text style={[styles.chkLabel, checked && { color, fontWeight: '800' }]}>{label}</Text>
    </TouchableOpacity>
  );
}

export function BillingRow({ item, isSelected, onSelect }) {
  const billed = !!item.billed;
  const st = String(item.payment_status || (billed ? 'BILLED' : 'UNBILLED')).toUpperCase();
  return (
    <ListItem
      title={billed ? `INV# ${item.inv_number}` : `Batch ${item.invoice_id || item.key}`}
      subtitle={[
        `${item.client_name || item.code || 'Client'} (${item.code || '—'}) · ${item.branch || '—'} · ${item.orders || 0} shpt`,
        formatDate(item.date),
      ]}
      status={billed ? 'active' : 'pending'}
      trailing={(
        <View style={vaultSharedStyles.trailingRight}>
          <Text style={vaultSharedStyles.amountText}>{money(item.total)}</Text>
          <Text style={[vaultSharedStyles.amountMuted, { color: billed ? '#15803d' : '#b45309', fontWeight: '800' }]}>
            {st}
          </Text>
        </View>
      )}
      onPress={onSelect}
      style={isSelected ? styles.selected : undefined}
    />
  );
}

export function BillingDetail({ item, apiCall, onRefresh, onEditOrder = null, role = 'STAFF' }) {
  const [busy, setBusy] = useState(false);
  const [chargesOrder, setChargesOrder] = useState(null);

  // Modals: 'issue' | 'send' | 'reminder' | 'recover' | 'unbill' | null
  const [activeModal, setActiveModal] = useState(null);

  // Issue Invoice state
  const [invDate, setInvDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [sendClient, setSendClient] = useState(false);
  const [sendGroup, setSendGroup] = useState(false);
  const [sendMail, setSendMail] = useState(false);
  const [autoSettleTopay, setAutoSettleTopay] = useState(false);

  // Send Docs state
  const [incInvPdf, setIncInvPdf] = useState(true);
  const [incShipPdf, setIncShipPdf] = useState(false);
  const [incXls, setIncXls] = useState(false);
  const [incCsv, setIncCsv] = useState(false);
  const [incJson, setIncJson] = useState(false);

  // Recover TOPAY state
  const [recoverRefs, setRecoverRefs] = useState([]);
  const [recoverDate, setRecoverDate] = useState(() => new Date().toISOString().slice(0, 10));

  const shipments = useMemo(() => (Array.isArray(item.shipments) ? item.shipments : []), [item.shipments]);
  const billed = !!item.billed;
  const canUnbill = (ROLE_LEVELS[role] || 0) >= ROLE_LEVELS.ACCOUNTANT;
  const br = item.branchInfo || {};
  const b2b = item.clientInfo || {};
  const isTopayBatch = String(item.invoice_id || '').toUpperCase().includes('TOPAY') || item.topayCount > 0 || shipments.some((s) => String(s.TOPAY || '').toUpperCase() === 'YES');
  const payStatus = String(item.payment_status || '').toUpperCase();
  const isTopaySettled = payStatus === 'TOPAY_SETTLED';
  const showReminder = billed && payStatus !== 'PAID' && !isTopaySettled;

  const summaryTotals = useMemo(() => {
    let fright = 0; let otherCharges = 0; let cgst = 0; let sgst = 0; let igst = 0; let taxable = 0; let total = 0;
    shipments.forEach((s) => {
      fright += +s.FRIGHT || 0;
      otherCharges += (+s.FUEL_CHG || 0) + (+s.COD_CHG || 0) + (+s.TOPAY_CHG || 0)
        + (+s.FOV_CHG || 0) + (+s.EWAY_CHG || 0) + (+s.AWB_CHG || 0) + (+s.PACK_CHG || 0) + (+s.DEV_CHG || 0);
      cgst += +s.CGST || 0;
      sgst += +s.SGST || 0;
      igst += +s.IGST || 0;
      taxable += +s.TAXABLE || 0;
      total += +s.TOTAL || 0;
    });
    return { fright, otherCharges, cgst, sgst, igst, taxable, grandTotal: Number(item.total || total || 0) };
  }, [shipments, item.total]);

  const openModal = (type) => {
    const today = new Date().toISOString().slice(0, 10);
    setInvDate(today);
    setRecoverDate(today);
    setSendClient(type === 'reminder' || type === 'send');
    setSendGroup(false);
    setSendMail(type === 'reminder' || type === 'send');
    setAutoSettleTopay(false);
    setRecoverRefs([]);
    setActiveModal(type);
  };

  const handleIssue = async () => {
    if (!item.invoice_id) {
      Alert.alert('Cannot issue', 'This batch has no INVOICE_ID, so the ledger cannot post it.');
      return;
    }
    if (!invDate.trim()) {
      Alert.alert('Validation', 'Invoice date is required (YYYY-MM-DD).');
      return;
    }
    setBusy(true);
    try {
      const ms = new Date(`${invDate.trim()}T00:00:00Z`).getTime() || Date.now();
      const res = await apiCall('/api/issueInvoice', 'POST', {
        invoice_id: item.invoice_id,
        inv_date: ms,
        send_client: sendClient,
        send_group: sendGroup,
        send_mail: sendMail,
        auto_settle_topay: autoSettleTopay,
      });
      setActiveModal(null);
      Alert.alert('Invoice Issued', `INV# ${res?.inv_number || ''} posted (${res?.updated || shipments.length} shipments).`);
      onRefresh?.();
    } catch (err) {
      Alert.alert('Issue Failed', err.message || 'Could not issue the invoice.');
    } finally {
      setBusy(false);
    }
  };

  const handleCashBillSettle = () => {
    if (!item.invoice_id) { Alert.alert('Missing ID', 'Batch has no INVOICE_ID.'); return; }
    Alert.alert(
      'Cash Bill & Settle',
      `Bill & settle ${item.invoice_id} (${money(item.total)}) directly into #3003 Cash In Hand?`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Confirm',
          onPress: async () => {
            setBusy(true);
            try {
              const res = await apiCall('/api/ledger/billing/cash-bill-settle', 'POST', {
                invoice_id: item.invoice_id,
                inv_date: Date.now(),
              });
              Alert.alert('Settled', `Issued ${res?.inv_number || ''} & Cash Receipt ${res?.rec_no || ''}`);
              onRefresh?.();
            } catch (err) {
              Alert.alert('Failed', err.message || 'Cash bill & settle failed.');
            } finally {
              setBusy(false);
            }
          },
        },
      ],
    );
  };

  const handleSettleTopay = () => {
    Alert.alert(
      'Settle TOPAY',
      `Settle TOPAY invoice ${item.inv_number} (${money(item.total)}) via #7016 To-Pay Clearing?`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Confirm',
          onPress: async () => {
            setBusy(true);
            try {
              const res = await apiCall('/api/ledger/billing/settle-topay', 'POST', {
                invoice_id: item.invoice_id || '',
                inv_number: item.inv_number,
              });
              Alert.alert('Settled', `Settled ${res?.inv_number || item.inv_number} via ${res?.jrn_no || '#7016'}`);
              onRefresh?.();
            } catch (err) {
              Alert.alert('Failed', err.message || 'Settle TOPAY failed.');
            } finally {
              setBusy(false);
            }
          },
        },
      ],
    );
  };

  const handleRecoverTopay = async () => {
    if (!recoverRefs.length) { Alert.alert('Select AWBs', 'Select at least one unpaid TOPAY shipment.'); return; }
    setBusy(true);
    try {
      const res = await apiCall('/api/ledger/billing/recover-topay', 'POST', {
        references: recoverRefs,
        inv_date: recoverDate.trim(),
        send_client: sendClient,
        send_group: sendGroup,
        send_mail: sendMail,
      });
      setActiveModal(null);
      const docs = (res?.created || []).map((x) => x.doc_no).join(', ');
      Alert.alert('Recovery Issued', docs ? `Recovery Invoice(s): ${docs}` : 'Recovery invoice issued.');
      onRefresh?.();
    } catch (err) {
      Alert.alert('Recovery Failed', err.message || 'Could not recover TOPAY.');
    } finally {
      setBusy(false);
    }
  };

  const handleSendDocs = async () => {
    if (!incInvPdf && !incShipPdf && !incXls && !incCsv && !incJson) {
      Alert.alert('Select Document', 'Select at least one document format.');
      return;
    }
    if (!sendClient && !sendGroup && !sendMail) {
      Alert.alert('Select Recipient', 'Select at least one recipient (Client WA, Group WA, or Email).');
      return;
    }
    setBusy(true);
    try {
      const res = await apiCall('/api/ledger/billing/send', 'POST', {
        invoice_id: item.invoice_id,
        inv_number: item.inv_number || null,
        include_invoice_pdf: incInvPdf,
        include_shipment_pdf: incShipPdf,
        include_xls: incXls,
        include_csv: incCsv,
        include_json: incJson,
        send_client: sendClient,
        send_group: sendGroup,
        send_mail: sendMail,
      });
      setActiveModal(null);
      const ch = [res?.wa_sent ? 'WhatsApp' : null, res?.email_sent ? 'Email' : null].filter(Boolean).join(' & ');
      Alert.alert(ch ? 'Sent' : 'No Target', ch ? `Sent ${(res?.files || []).join(', ')} via ${ch}` : `No valid WhatsApp/Email target on ${item.code}`);
    } catch (err) {
      Alert.alert('Send Failed', err.message || 'Failed to send documents.');
    } finally {
      setBusy(false);
    }
  };

  const handleReminder = async () => {
    if (!sendClient && !sendGroup && !sendMail) {
      Alert.alert('Select Channel', 'Select Client WA, Group WA, or Email.');
      return;
    }
    setBusy(true);
    try {
      const res = await apiCall('/api/ledger/billing/send-reminder', 'POST', {
        inv_number: item.inv_number,
        send_client: sendClient,
        send_group: sendGroup,
        send_mail: sendMail,
      });
      setActiveModal(null);
      const ch = [res?.wa_sent ? 'WhatsApp' : null, res?.email_sent ? 'Email' : null].filter(Boolean).join(' & ');
      Alert.alert(ch ? 'Reminder Sent' : 'No Target', ch ? `Reminder sent via ${ch}` : 'No valid target found.');
    } catch (err) {
      Alert.alert('Reminder Failed', err.message || 'Could not send reminder.');
    } finally {
      setBusy(false);
    }
  };

  const handleUnbill = async () => {
    setBusy(true);
    try {
      const res = await apiCall('/api/unbillInvoice', 'POST', {
        inv_number: item.inv_number,
        invoice_id: item.invoice_id,
        branch: item.branch,
      });
      setActiveModal(null);
      Alert.alert('Unbilled', `Invoice ${item.inv_number} reversed (${res?.unbilled_orders_count || shipments.length} orders returned to unbilled).`);
      onRefresh?.();
    } catch (err) {
      Alert.alert('Unbill Failed', err.message || 'Could not unbill invoice.');
    } finally {
      setBusy(false);
    }
  };

  const handlePrint = async () => {
    const title = billed ? `Tax Invoice - ${item.inv_number}` : `Batch - ${item.invoice_id || item.key}`;
    const html = buildTaxInvoiceHtml(item, shipments, b2b, br);
    try {
      await printBillingHtml(title, html);
    } catch (err) {
      Alert.alert('Print Failed', err?.message || 'Could not print invoice.');
    }
  };

  const handleExportFormat = async (fmt) => {
    setActiveModal(null);
    try {
      if (fmt === 'pdf') {
        const html = buildShipmentsPdfHtml(item, shipments, b2b);
        await printBillingHtml(`Shipments-${item.inv_number || item.invoice_id || 'List'}`, html);
      } else if (fmt === 'xls') {
        const { content, fileName } = buildXlsContent(item, shipments, b2b, br);
        await saveAndShareFile(content, fileName, 'application/vnd.ms-excel;charset=utf-8');
      } else if (fmt === 'csv') {
        const { content, fileName } = buildCsvContent(item, shipments, b2b);
        await saveAndShareFile(content, fileName, 'text/csv;charset=utf-8;');
      } else if (fmt === 'json') {
        const { content, fileName } = buildJsonContent(item, shipments, b2b, br);
        await saveAndShareFile(content, fileName, 'application/json;charset=utf-8;');
      }
    } catch (err) {
      Alert.alert('Export Failed', err?.message || 'Could not export file.');
    }
  };

  return (
    <View style={vaultSharedStyles.detailBody}>
      {/* Card 1 — Invoice Header Details (Mobile Web Parity) */}
      <View style={styles.webCard}>
        <View style={styles.card1Header}>
          <View style={styles.badgeCol}>
            <View style={[styles.invPill, billed ? styles.invPillBilled : styles.invPillUnbilled]}>
              <Text style={styles.invPillText}>{billed ? `#${item.inv_number}` : 'UNBILLED BATCH'}</Text>
            </View>
            <View style={[styles.statusPill, billed ? styles.statusPillBilled : styles.statusPillUnbilled]}>
              <Text style={[styles.statusPillText, billed ? styles.statusTextBilled : styles.statusTextUnbilled]}>
                {billed ? '✓ Posted to Master Ledger' : 'Pending Invoice Generation'}
              </Text>
            </View>
          </View>
          <View style={{ alignItems: 'flex-end' }}>
            <Text style={styles.totalLabel}>TOTAL INVOICE VALUE</Text>
            <Text style={styles.totalVal}>{money(item.total)}</Text>
          </View>
        </View>

        <View style={styles.infoBox}>
          <Text style={styles.infoBoxEyebrow}>BILLED BY (ORIGIN BRANCH)</Text>
          <Text style={styles.infoBoxTitle}>{br.BRANCH_NAME || item.branch || 'POST4EX LOGISTICS'}</Text>
          {(br.BRANCH_ADDRESS || br.BRANCH_CITY) ? (
            <Text style={styles.infoBoxSub}>{[br.BRANCH_ADDRESS, br.BRANCH_CITY].filter(Boolean).join(', ')}</Text>
          ) : null}
          <Text style={styles.infoBoxMeta}>GSTIN: <Text style={styles.infoBoxMono}>{br.BRANCH_GSTIN || 'N/A'}</Text> · Phone: {br.BRANCH_MOBILE || '—'}</Text>
        </View>

        <View style={styles.infoBox}>
          <Text style={styles.infoBoxEyebrow}>BILL TO (CLIENT / DEBTOR)</Text>
          <Text style={[styles.infoBoxTitle, { color: '#4338ca' }]}>{b2b.B2B_NAME || item.client_name || item.code}</Text>
          {(b2b.B2B_ADDRESS || b2b.B2B_CITY || b2b.B2B_STATE) ? (
            <Text style={styles.infoBoxSub}>
              {[b2b.B2B_ADDRESS, b2b.B2B_CITY].filter(Boolean).join(', ')}{b2b.B2B_STATE ? ` (${b2b.B2B_STATE})` : ''}
            </Text>
          ) : null}
          <Text style={styles.infoBoxMeta}>GSTIN: <Text style={styles.infoBoxMono}>{b2b.GSTIN || b2b.ID_GST_PAN_ADHAR || 'Unregistered'}</Text> · Code: <Text style={styles.infoBoxMono}>{item.code || '—'}</Text></Text>
        </View>

        <View style={styles.infoBox}>
          <View style={styles.kvRow}><Text style={styles.kvKey}>Invoice No:</Text><Text style={styles.kvValMono}>{item.inv_number || 'Not Issued'}</Text></View>
          <View style={styles.kvRow}><Text style={styles.kvKey}>Invoice Date:</Text><Text style={styles.kvVal}>{billed && item.date ? formatDate(item.date) : '—'}</Text></View>
          <View style={styles.kvRow}><Text style={styles.kvKey}>Batch ID:</Text><Text style={styles.kvValMono}>{item.invoice_id || '—'}</Text></View>
          <View style={[styles.kvRow, styles.kvRowBorder]}>
            <Text style={styles.kvKey}>Shipments:</Text>
            <Text style={[styles.kvVal, { color: '#4338ca' }]}>{shipments.length} AWBs</Text>
          </View>
          {item.topayCount > 0 ? (
            <View style={styles.kvRow}>
              <Text style={styles.kvKey}>TOPAY ({item.topayCount}):</Text>
              <Text style={[styles.kvVal, { color: '#b45309' }]}>{money(item.topayAmount)}</Text>
            </View>
          ) : null}
          {item.codCount > 0 ? (
            <View style={styles.kvRow}>
              <Text style={styles.kvKey}>COD ({item.codCount}):</Text>
              <Text style={[styles.kvVal, { color: '#15803d' }]}>{money(item.codAmount)}</Text>
            </View>
          ) : null}
        </View>
      </View>

      {/* Card 2 — Shipments in Batch & Action Buttons (Mobile Web Parity) */}
      <View style={[styles.webCard, { marginTop: 12 }]}>
        <View style={styles.card2Header}>
          <Text style={styles.card2Title}>Shipments in Batch ({shipments.length})</Text>

          <View style={styles.actionsRow}>
            {!billed ? (
              <>
                <Button variant="primary" size="sm" icon="bolt" label="Issue" disabled={busy} onPress={() => openModal('issue')} style={styles.actionBtn} />
                {String(item.code || '').toUpperCase() === 'CASH' ? (
                  <Button variant="mint" size="sm" label="Cash Bill & Settle" disabled={busy} onPress={handleCashBillSettle} style={styles.actionBtn} />
                ) : null}
              </>
            ) : (
              <>
                {canUnbill ? <Button variant="danger" size="sm" icon="trash" label="Unbill" disabled={busy} onPress={() => openModal('unbill')} style={styles.actionBtn} /> : null}
                {isTopayBatch && !isTopaySettled ? (
                  <Button variant="mint" size="sm" label="Settle TOPAY (#7016)" disabled={busy} onPress={handleSettleTopay} style={styles.actionBtn} />
                ) : null}
                {isTopayBatch ? (
                  <Button variant="secondary" size="sm" label="Recover Unpaid" disabled={busy} onPress={() => openModal('recover')} style={styles.actionBtn} />
                ) : null}
              </>
            )}
          </View>

          <View style={styles.actionsRow}>
            {showReminder ? <Button variant="otp" size="sm" icon="bell" label="Reminder" disabled={busy} onPress={() => openModal('reminder')} style={styles.actionBtn} /> : null}
            <Button variant="secondary" size="sm" icon="print" label="Print" disabled={busy} onPress={handlePrint} style={styles.actionBtn} />
            <Button variant="mint" size="sm" icon="download" label="Export" disabled={busy} onPress={() => setActiveModal('export')} style={styles.actionBtn} />
            <Button variant="ghost" size="sm" icon="send" label="Send" disabled={busy} onPress={() => openModal('send')} style={styles.actionBtn} />
          </View>
        </View>

        {shipments.length > 0 ? shipments.slice(0, 100).map((o, idx) => {
          const ref = o.REFERENCE || `row-${idx}`;
          const frightVal = o.FRIGHT ?? o.TOTAL ?? 0;
          return (
            <View key={ref} style={styles.shptCard}>
              <View style={styles.shptTop}>
                <Text style={styles.shptTitle}>{idx + 1}. {o.AWB_NUMBER || o.REFERENCE || 'N/A'}</Text>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                  <TouchableOpacity
                    onPress={() => setChargesOrder(o)}
                    accessibilityLabel="Charges Breakdown"
                    style={styles.shptIconBtn}
                  >
                    <Icon name="info" size={14} color="#2563eb" />
                  </TouchableOpacity>
                  {!billed && onEditOrder ? (
                    <TouchableOpacity
                      onPress={() => onEditOrder(o)}
                      accessibilityLabel={`Edit Order ${o.AWB_NUMBER || o.REFERENCE || ''}`}
                      style={[styles.shptIconBtn, { backgroundColor: '#eef2ff' }]}
                    >
                      <Icon name="edit" size={13} color="#4f46e5" />
                    </TouchableOpacity>
                  ) : null}
                  <Text style={styles.shptAmt}>{money(frightVal)}</Text>
                </View>
              </View>
              <Text style={styles.shptSub}>
                {formatDate(o.ORDER_DATE)} · {o.CARRIER || 'N/A'} · {o.MODE || 'SURFACE'} · {o.PIECS || 1} pcs
              </Text>
              <Text style={styles.shptRoute}>{o.ORIGIN_CITY || 'N/A'} → {o.DEST_CITY || 'N/A'}</Text>
              <View style={styles.shptBottom}>
                <Text style={styles.shptWt}>Chg Wt: {Number(o.CHG_WT || o.WEIGHT || 0).toFixed(2)} kg</Text>
                <View style={{ flexDirection: 'row', gap: 6 }}>
                  {String(o.TOPAY || '').toUpperCase() === 'YES' ? <Text style={styles.tagAmber}>TOPAY</Text> : null}
                  {Number(o.COD || 0) > 0 ? <Text style={styles.tagGreen}>COD</Text> : null}
                </View>
              </View>
            </View>
          );
        }) : (
          <Text style={styles.shptSub}>No shipments found in this batch.</Text>
        )}
      </View>

      {/* Card 3 — Charges & GST Statutory Breakdown (Web parity) */}
      <View style={[styles.webCard, { marginTop: 12 }]}>
        <View style={styles.card2Header}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
            <View style={styles.calcBadge}>
              <Icon name="calculator-variant" size={14} color="#4f46e5" />
            </View>
            <Text style={styles.card2Title}>Charges & GST Statutory Breakdown</Text>
          </View>
          <Text style={styles.sacLabel}>SAC Code: 996812 (Courier Services)</Text>
        </View>

        <View style={styles.statRow}>
          <Text style={styles.statKey}>Courier Freight Amount</Text>
          <Text style={styles.statVal}>{money(summaryTotals.fright)}</Text>
        </View>
        {summaryTotals.otherCharges > 0 ? (
          <View style={styles.statRow}>
            <Text style={styles.statKey}>Surcharges (Fuel, FOV, AWB, Dev)</Text>
            <Text style={styles.statVal}>{money(summaryTotals.otherCharges)}</Text>
          </View>
        ) : null}
        <View style={styles.statTurnover}>
          <Text style={styles.statTurnoverKey}>Net Taxable Turnover</Text>
          <Text style={styles.statTurnoverVal}>{money(summaryTotals.taxable)}</Text>
        </View>

        {summaryTotals.cgst > 0 ? (
          <View style={styles.statRow}>
            <Text style={styles.statKey}>Central GST (CGST 9%)</Text>
            <Text style={styles.statVal}>{money(summaryTotals.cgst)}</Text>
          </View>
        ) : null}
        {summaryTotals.sgst > 0 ? (
          <View style={styles.statRow}>
            <Text style={styles.statKey}>State GST (SGST 9%)</Text>
            <Text style={styles.statVal}>{money(summaryTotals.sgst)}</Text>
          </View>
        ) : null}
        {summaryTotals.igst > 0 ? (
          <View style={styles.statRow}>
            <Text style={styles.statKey}>Integrated GST (IGST 18%)</Text>
            <Text style={styles.statVal}>{money(summaryTotals.igst)}</Text>
          </View>
        ) : null}
        <View style={styles.statGrand}>
          <Text style={styles.statGrandKey}>GRAND TOTAL</Text>
          <Text style={styles.statGrandVal}>{money(summaryTotals.grandTotal)}</Text>
        </View>
      </View>

      {/* ── Shipment Charges Breakdown Modal (Web showShipmentCharges parity) ── */}
      {chargesOrder ? (
        <Modal visible animationType="fade" transparent onRequestClose={() => setChargesOrder(null)}>
          <View style={styles.modalOverlay}>
            <View style={styles.modalCard}>
              <View style={styles.modalHead}>
                <View style={{ flex: 1, marginRight: 8 }}>
                  <Text style={styles.modalTitle}>Charges Breakdown</Text>
                  <Text style={styles.shptSub}>
                    {chargesOrder.AWB_NUMBER || chargesOrder.REFERENCE || 'N/A'} · {chargesOrder.CARRIER || '—'} · {chargesOrder.MODE || 'SURFACE'}
                  </Text>
                </View>
                <Button variant="tint" size="sm" iconOnly icon="close" onPress={() => setChargesOrder(null)} accessibilityLabel="Close" />
              </View>
              <ScrollView style={{ maxHeight: 380 }}>
                <View style={styles.chargesTable}>
                  {[
                    ['Freight (Base)', +chargesOrder.FRIGHT || 0, true],
                    ['Fuel Surcharge', +chargesOrder.FUEL_CHG || 0, false],
                    ['Docket / Dev Charge', +chargesOrder.DEV_CHG || 0, false],
                    ['AWB Charge', +chargesOrder.AWB_CHG || 0, false],
                    ['Packaging Charge', +chargesOrder.PACK_CHG || 0, false],
                    ['COD Charge', +chargesOrder.COD_CHG || 0, false],
                    ['ToPay Charge', +chargesOrder.TOPAY_CHG || 0, false],
                    ['FOV / Insurance Charge', +chargesOrder.FOV_CHG || 0, false],
                    ['E-Way Bill Charge', +chargesOrder.EWAY_CHG || 0, false],
                    ['ODA / Handling / Other', (+chargesOrder.ODA_CHG || 0) + (+chargesOrder.HANDLING_CHG || 0) + (+chargesOrder.DOCKET_CHG || 0) + (+chargesOrder.OTHER_CHG || 0), false],
                  ]
                    .filter(([, val]) => Math.abs(val) > 0.001)
                    .map(([label, val, isBase]) => (
                      <View key={label} style={styles.chargesRow}>
                        <Text style={[styles.chargesKey, isBase && { fontWeight: '800', color: '#0f172a' }]}>{label}</Text>
                        <Text style={[styles.chargesVal, isBase && { fontWeight: '900' }]}>{money(val)}</Text>
                      </View>
                    ))}
                  <View style={[styles.chargesRow, styles.chargesSubtotal]}>
                    <Text style={[styles.chargesKey, { fontWeight: '800', color: '#0f172a' }]}>Taxable Subtotal</Text>
                    <Text style={[styles.chargesVal, { fontWeight: '900' }]}>{money(chargesOrder.TAXABLE || 0)}</Text>
                  </View>
                  {[
                    ['CGST', +chargesOrder.CGST || 0],
                    ['SGST', +chargesOrder.SGST || 0],
                    ['IGST', +chargesOrder.IGST || 0],
                  ]
                    .filter(([, val]) => Math.abs(val) > 0.001)
                    .map(([label, val]) => (
                      <View key={label} style={styles.chargesRow}>
                        <Text style={styles.chargesKey}>{label}</Text>
                        <Text style={styles.chargesVal}>{money(val)}</Text>
                      </View>
                    ))}
                  <View style={[styles.chargesRow, styles.chargesGrand]}>
                    <Text style={[styles.chargesKey, { fontWeight: '900', color: '#1e3a8a', fontSize: 13 }]}>Grand Total</Text>
                    <Text style={[styles.chargesVal, { fontWeight: '900', color: '#1d4ed8', fontSize: 13 }]}>{money(chargesOrder.TOTAL || chargesOrder.FRIGHT || 0)}</Text>
                  </View>
                </View>
              </ScrollView>
              <View style={styles.modalActions}>
                {!billed && onEditOrder ? (
                  <Button
                    variant="secondary"
                    size="sm"
                    icon="edit"
                    label="Edit Order"
                    onPress={() => {
                      const target = chargesOrder;
                      setChargesOrder(null);
                      onEditOrder(target);
                    }}
                    style={{ flex: 1 }}
                  />
                ) : null}
                <Button variant="primary" size="sm" label="Close" onPress={() => setChargesOrder(null)} style={{ flex: 1 }} />
              </View>
            </View>
          </View>
        </Modal>
      ) : null}

      {/* ── Issue / Send / Reminder / Recover / Unbill Modal ── */}
      {activeModal ? (
        <Modal visible animationType="slide" transparent onRequestClose={() => setActiveModal(null)}>
          <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : 'height'} style={styles.modalOverlay}>
            <View style={styles.modalCard}>
              <View style={styles.modalHead}>
                <Text style={styles.modalTitle}>
                  {activeModal === 'issue' ? `Issue Invoice — ${item.invoice_id}`
                    : activeModal === 'send' ? `Send — ${item.inv_number || item.invoice_id}`
                    : activeModal === 'export' ? 'Export Format'
                    : activeModal === 'reminder' ? `Payment Reminder — ${item.inv_number}`
                    : activeModal === 'recover' ? `Recover TOPAY — ${item.inv_number}`
                    : `Unbill / Void — ${item.inv_number}`}
                </Text>
                <Button variant="tint" size="sm" iconOnly icon="close" onPress={() => setActiveModal(null)} accessibilityLabel="Close" />
              </View>

              <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ gap: 10 }}>
                {activeModal === 'issue' ? (
                  <>
                    <Text style={styles.fieldLabel}>INVOICE DATE (YYYY-MM-DD)</Text>
                    <TextInput style={styles.input} value={invDate} onChangeText={setInvDate} placeholder="YYYY-MM-DD" placeholderTextColor="#94a3b8" />
                    <View style={styles.chkWrap}>
                      <CheckChip label="Client WA" checked={sendClient} onToggle={() => setSendClient((v) => !v)} />
                      <CheckChip label="Group WA" checked={sendGroup} onToggle={() => setSendGroup((v) => !v)} />
                      <CheckChip label="Email" checked={sendMail} onToggle={() => setSendMail((v) => !v)} />
                      {item.topayCount > 0 ? (
                        <CheckChip label="Auto-settle TOPAY" checked={autoSettleTopay} onToggle={() => setAutoSettleTopay((v) => !v)} color="#059669" />
                      ) : null}
                    </View>
                  </>
                ) : null}

                {activeModal === 'send' ? (
                  <>
                    <Text style={styles.fieldLabel}>DOCUMENTS</Text>
                    <View style={styles.chkWrap}>
                      <CheckChip label="Invoice PDF" checked={incInvPdf} onToggle={() => setIncInvPdf((v) => !v)} />
                      <CheckChip label="Shipments PDF" checked={incShipPdf} onToggle={() => setIncShipPdf((v) => !v)} />
                      <CheckChip label="Excel" checked={incXls} onToggle={() => setIncXls((v) => !v)} />
                      <CheckChip label="CSV" checked={incCsv} onToggle={() => setIncCsv((v) => !v)} />
                      <CheckChip label="JSON" checked={incJson} onToggle={() => setIncJson((v) => !v)} />
                    </View>
                    <Text style={styles.fieldLabel}>RECIPIENTS</Text>
                    <View style={styles.chkWrap}>
                      <CheckChip label="Client WA" checked={sendClient} onToggle={() => setSendClient((v) => !v)} color="#16a34a" />
                      <CheckChip label="Group WA" checked={sendGroup} onToggle={() => setSendGroup((v) => !v)} color="#16a34a" />
                      <CheckChip label="Email" checked={sendMail} onToggle={() => setSendMail((v) => !v)} color="#2563eb" />
                    </View>
                  </>
                ) : null}

                {activeModal === 'export' ? (
                  <View style={{ gap: 8 }}>
                    <Button variant="danger" size="sm" icon="print" label="Shipments PDF (Print / Save PDF)" onPress={() => handleExportFormat('pdf')} />
                    <Button variant="mint" size="sm" icon="download" label="Excel Workbook (.xls)" onPress={() => handleExportFormat('xls')} />
                    <Button variant="primary" size="sm" icon="download" label="CSV Spreadsheet (.csv)" onPress={() => handleExportFormat('csv')} />
                    <Button variant="secondary" size="sm" icon="download" label="JSON Data (.json)" onPress={() => handleExportFormat('json')} />
                  </View>
                ) : null}

                {activeModal === 'reminder' ? (
                  <>
                    <Text style={styles.modalInfo}>Party: {item.client_name || item.code} · Amount: {money(item.total)}</Text>
                    <View style={styles.chkWrap}>
                      <CheckChip label="Client WA" checked={sendClient} onToggle={() => setSendClient((v) => !v)} color="#16a34a" />
                      <CheckChip label="Group WA" checked={sendGroup} onToggle={() => setSendGroup((v) => !v)} color="#16a34a" />
                      <CheckChip label="Email" checked={sendMail} onToggle={() => setSendMail((v) => !v)} color="#2563eb" />
                    </View>
                  </>
                ) : null}

                {activeModal === 'recover' ? (
                  <>
                    <Text style={styles.fieldLabel}>RECOVERY INVOICE DATE</Text>
                    <TextInput style={styles.input} value={recoverDate} onChangeText={setRecoverDate} placeholder="YYYY-MM-DD" placeholderTextColor="#94a3b8" />
                    <Text style={styles.fieldLabel}>SELECT UNPAID TOPAY SHIPMENTS</Text>
                    {shipments.filter((s) => String(s.TOPAY || '').trim().toUpperCase() === 'YES').map((s) => {
                      const on = recoverRefs.includes(s.REFERENCE);
                      return (
                        <CheckChip
                          key={s.REFERENCE}
                          label={`${s.AWB_NUMBER || s.REFERENCE} (${money(s.TOTAL)})`}
                          checked={on}
                          onToggle={() => setRecoverRefs((prev) => (on ? prev.filter((x) => x !== s.REFERENCE) : [...prev, s.REFERENCE]))}
                          color="#d97706"
                        />
                      );
                    })}
                    <View style={styles.chkWrap}>
                      <CheckChip label="Client WA" checked={sendClient} onToggle={() => setSendClient((v) => !v)} />
                      <CheckChip label="Group WA" checked={sendGroup} onToggle={() => setSendGroup((v) => !v)} />
                      <CheckChip label="Email" checked={sendMail} onToggle={() => setSendMail((v) => !v)} />
                    </View>
                  </>
                ) : null}

                {activeModal === 'unbill' ? (
                  <View style={styles.warnBox}>
                    <Text style={styles.warnText}>
                      This cancels invoice {item.inv_number} ({shipments.length} shipments, {money(item.total)}) and posts a reversal journal if the GST period is open.
                    </Text>
                  </View>
                ) : null}
              </ScrollView>

              {activeModal !== 'export' ? (
                <View style={styles.modalActions}>
                  <Button variant="secondary" size="sm" label="Cancel" onPress={() => setActiveModal(null)} style={{ flex: 1 }} />
                  <Button
                    variant={activeModal === 'unbill' ? 'danger' : 'primary'}
                    size="sm"
                    icon="check"
                    label={busy ? 'Please wait...' : 'Confirm'}
                    loading={busy}
                    disabled={busy}
                    onPress={
                      activeModal === 'issue' ? handleIssue
                        : activeModal === 'send' ? handleSendDocs
                        : activeModal === 'reminder' ? handleReminder
                        : activeModal === 'recover' ? handleRecoverTopay
                        : handleUnbill
                    }
                    style={{ flex: 1 }}
                  />
                </View>
              ) : null}
            </View>
          </KeyboardAvoidingView>
        </Modal>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  selected: { borderColor: '#d97706', backgroundColor: '#fffbeb' },
  webCard: { backgroundColor: '#fff', borderRadius: 14, borderWidth: 1, borderColor: '#e2e8f0', padding: 12, gap: 10 },
  card1Header: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start', borderBottomWidth: 1, borderBottomColor: '#f1f5f9', paddingBottom: 10, gap: 8 },
  badgeCol: { flex: 1, gap: 5, alignItems: 'flex-start' },
  invPill: { paddingHorizontal: 8, paddingVertical: 3, borderRadius: 6 },
  invPillBilled: { backgroundColor: '#0f172a' },
  invPillUnbilled: { backgroundColor: '#f59e0b' },
  invPillText: { color: '#fff', fontSize: 11, fontWeight: '900' },
  statusPill: { paddingHorizontal: 8, paddingVertical: 2, borderRadius: 999, borderWidth: 1 },
  statusPillBilled: { backgroundColor: '#d1fae5', borderColor: '#6ee7b7' },
  statusPillUnbilled: { backgroundColor: '#fef3c7', borderColor: '#fcd34d' },
  statusPillText: { fontSize: 10, fontWeight: '800' },
  statusTextBilled: { color: '#065f46' },
  statusTextUnbilled: { color: '#92400e' },
  totalLabel: { fontSize: 9.5, fontWeight: '800', color: '#64748b', letterSpacing: 0.4 },
  totalVal: { fontSize: 19, fontWeight: '900', color: '#4338ca' },
  infoBox: { backgroundColor: '#f8fafc', borderRadius: 10, borderWidth: 1, borderColor: '#e2e8f0', padding: 10, gap: 2 },
  infoBoxEyebrow: { fontSize: 9.5, fontWeight: '800', color: '#94a3b8', letterSpacing: 0.5 },
  infoBoxTitle: { fontSize: 13.5, fontWeight: '800', color: '#0f172a' },
  infoBoxSub: { fontSize: 11.5, color: '#475569' },
  infoBoxMeta: { fontSize: 11, color: '#64748b', marginTop: 1 },
  infoBoxMono: { fontWeight: '800', color: '#1e293b' },
  kvRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingVertical: 2 },
  kvRowBorder: { borderTopWidth: 1, borderTopColor: '#e2e8f0', marginTop: 3, paddingTop: 5 },
  kvKey: { fontSize: 11.5, color: '#64748b', fontWeight: '600' },
  kvVal: { fontSize: 11.5, color: '#1e293b', fontWeight: '800' },
  kvValMono: { fontSize: 11.5, color: '#0f172a', fontWeight: '800' },
  card2Header: { borderBottomWidth: 1, borderBottomColor: '#f1f5f9', paddingBottom: 10, gap: 8 },
  card2Title: { fontSize: 13.5, fontWeight: '800', color: '#0f172a' },
  actionsRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  actionBtn: { flexGrow: 1 },
  shptCard: { padding: 10, borderRadius: 10, borderWidth: 1, borderColor: '#e2e8f0', backgroundColor: '#fff', gap: 3 },
  shptTop: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 8 },
  shptTitle: { fontSize: 12.5, fontWeight: '800', color: '#0f172a', flex: 1 },
  shptIconBtn: { width: 26, height: 26, borderRadius: 8, backgroundColor: '#eff6ff', alignItems: 'center', justifyContent: 'center' },
  chargesTable: { borderWidth: 1, borderColor: '#e2e8f0', borderRadius: 10, overflow: 'hidden' },
  chargesRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingHorizontal: 10, paddingVertical: 7, borderBottomWidth: 1, borderBottomColor: '#f1f5f9', backgroundColor: '#fff' },
  chargesSubtotal: { backgroundColor: '#f8fafc', borderTopWidth: 1, borderTopColor: '#cbd5e1' },
  chargesGrand: { backgroundColor: '#eff6ff', borderTopWidth: 1.5, borderTopColor: '#93c5fd', borderBottomWidth: 0 },
  chargesKey: { fontSize: 12, color: '#475569', fontWeight: '600' },
  chargesVal: { fontSize: 12, color: '#0f172a', fontWeight: '700' },
  calcBadge: { width: 26, height: 26, borderRadius: 8, backgroundColor: '#eef2ff', alignItems: 'center', justifyContent: 'center' },
  sacLabel: { fontSize: 11, fontWeight: '700', color: '#475569' },
  statRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingVertical: 5, borderBottomWidth: 1, borderBottomColor: '#f1f5f9' },
  statKey: { fontSize: 12, color: '#475569' },
  statVal: { fontSize: 12, fontWeight: '800', color: '#0f172a' },
  statTurnover: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingHorizontal: 8, paddingVertical: 6, borderRadius: 8, backgroundColor: '#f8fafc', borderBottomWidth: 1, borderBottomColor: '#e2e8f0' },
  statTurnoverKey: { fontSize: 12, fontWeight: '800', color: '#1e293b' },
  statTurnoverVal: { fontSize: 12, fontWeight: '900', color: '#0f172a' },
  statGrand: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingHorizontal: 8, paddingVertical: 8, borderRadius: 8, backgroundColor: '#eef2ff', borderTopWidth: 1, borderTopColor: '#cbd5e1' },
  statGrandKey: { fontSize: 13, fontWeight: '900', color: '#1e1b4b' },
  statGrandVal: { fontSize: 13.5, fontWeight: '900', color: '#4338ca' },
  shptSub: { fontSize: 11, color: '#64748b' },
  shptRoute: { fontSize: 11.5, color: '#475569', fontWeight: '600' },
  shptBottom: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginTop: 2 },
  shptWt: { fontSize: 11, color: '#64748b' },
  shptAmt: { fontSize: 12.5, fontWeight: '800', color: '#4338ca' },
  tagAmber: { fontSize: 9, fontWeight: '900', color: '#b45309', marginTop: 2 },
  tagGreen: { fontSize: 9, fontWeight: '900', color: '#15803d', marginTop: 2 },
  chargesBox: { marginTop: 8, paddingTop: 6, borderTopWidth: 1, borderTopColor: '#f1f5f9' },
  chargesText: { fontSize: 10.5, color: '#475569', lineHeight: 15 },
  modalOverlay: { flex: 1, backgroundColor: 'rgba(15,23,42,0.55)', justifyContent: 'center', padding: 16 },
  modalCard: { backgroundColor: '#fff', borderRadius: 16, padding: 16, maxHeight: '85%' },
  modalHead: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10 },
  modalTitle: { fontSize: 14.5, fontWeight: '900', color: '#0f172a', flex: 1, marginRight: 8 },
  modalInfo: { fontSize: 12, color: '#475569', fontWeight: '600' },
  fieldLabel: { fontSize: 10, fontWeight: '800', color: '#64748b', letterSpacing: 0.5 },
  input: { height: 38, borderWidth: 1, borderColor: '#cbd5e1', borderRadius: 10, paddingHorizontal: 10, fontSize: 12.5, backgroundColor: '#f8fafc', color: '#0f172a' },
  chkWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  chkChip: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 10, paddingVertical: 6, borderRadius: 8, borderWidth: 1, borderColor: '#cbd5e1', backgroundColor: '#f8fafc' },
  chkBox: { width: 15, height: 15, borderRadius: 4, borderWidth: 1.5, borderColor: '#94a3b8', alignItems: 'center', justifyContent: 'center', backgroundColor: '#fff' },
  chkMark: { color: '#fff', fontSize: 10, fontWeight: '900', lineHeight: 12 },
  chkLabel: { fontSize: 11, fontWeight: '700', color: '#334155' },
  warnBox: { padding: 12, borderRadius: 10, backgroundColor: '#fef2f2', borderWidth: 1, borderColor: '#fecaca' },
  warnText: { fontSize: 12, color: '#991b1b', lineHeight: 17 },
  modalActions: { flexDirection: 'row', gap: 8, marginTop: 14 },
});

export default { Row: BillingRow, Detail: BillingDetail };
