import React, { useEffect, useMemo, useState } from 'react';
import {
  Alert, KeyboardAvoidingView, Modal, Platform, ScrollView,
  StyleSheet, Text, TextInput, TouchableOpacity, View,
} from 'react-native';
import ListItem from '../../components/ListItem';
import Button from '../../components/Button';
import Icon from '../../components/icons';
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

export function BillingConsoleRow({ item, isSelected, onSelect, checked = false, onToggleCheck }) {
  return (
    <View style={styles.rowWrap}>
      {onToggleCheck ? (
        <TouchableOpacity
          onPress={onToggleCheck}
          accessibilityRole="checkbox"
          accessibilityState={{ checked }}
          style={styles.rowChkHit}
        >
          <View style={[styles.chkBox, checked && { borderColor: '#4f46e5', backgroundColor: '#4f46e5' }]}>
            {checked ? <Text style={styles.chkMark}>✓</Text> : null}
          </View>
        </TouchableOpacity>
      ) : null}
      <View style={{ flex: 1 }}>
        <ListItem
          title={item.batch_key}
          subtitle={[
            `${item.client_name || item.client_code} (${item.client_code})`,
            `${item.branch_code} · ${item.orders_count || 0} ord${item.is_topay ? ' · TOPAY' : ''}${item.is_cod ? ' · COD' : ''}${item.is_legacy_ungrouped ? ' · UNGROUPED' : ''}${item.gst_inc === 'N' ? ' · BOS' : ''}`,
          ]}
          status={item.is_legacy_ungrouped ? 'pending' : 'active'}
          trailing={(
            <View style={vaultSharedStyles.trailingRight}>
              <Text style={vaultSharedStyles.amountText}>{money(item.total_amount)}</Text>
              <Text style={[vaultSharedStyles.amountMuted, { color: '#b45309', fontWeight: '800' }]}>UNBILLED</Text>
            </View>
          )}
          onPress={onSelect}
          style={isSelected ? styles.selected : undefined}
        />
      </View>
    </View>
  );
}

export function BillingConsoleTopBar({
  batches = [],
  selectedKeys = [],
  apiCall,
  onRefresh,
  onClearSelection,
}) {
  const [modal, setModal] = useState(null); // 'merge' | 'bulk-issue' | 'bulk-send' | null
  const [busy, setBusy] = useState(false);

  // Merge state
  const [mergeTarget, setMergeTarget] = useState('');

  // Bulk Issue state
  const [issueDate, setIssueDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [sendClient, setSendClient] = useState(true);
  const [sendGroup, setSendGroup] = useState(false);
  const [sendMail, setSendMail] = useState(true);
  const [autoTopay, setAutoTopay] = useState(false);

  // Bulk Send state
  const [incPdf, setIncPdf] = useState(true);
  const [incXls, setIncXls] = useState(false);
  const [incCsv, setIncCsv] = useState(false);
  const [incJson, setIncJson] = useState(false);

  const selectedBatches = useMemo(
    () => batches.filter((b) => selectedKeys.includes(b.batch_key)),
    [batches, selectedKeys],
  );
  const namedSelected = useMemo(
    () => selectedBatches.filter((b) => !b.is_legacy_ungrouped && b.invoice_id),
    [selectedBatches],
  );
  const uniqueClients = new Set(selectedBatches.map((b) => b.client_code));
  const uniqueBranches = new Set(selectedBatches.map((b) => b.branch_code));
  const canMerge = selectedBatches.length >= 2 && uniqueClients.size === 1 && uniqueBranches.size === 1;
  const mergeMismatch = selectedBatches.length >= 2 && (uniqueClients.size > 1 || uniqueBranches.size > 1);
  const canBulk = namedSelected.length >= 1;
  const hasTopay = namedSelected.some((b) => b.is_topay);
  const bulkTotal = namedSelected.reduce((s, b) => s + (+b.total_amount || 0), 0);

  const openMerge = () => {
    const firstNamed = selectedBatches.find((b) => !b.is_legacy_ungrouped && b.invoice_id);
    setMergeTarget(firstNamed?.invoice_id || selectedBatches[0]?.batch_key || '');
    setModal('merge');
  };

  const openBulkIssue = () => {
    setIssueDate(new Date().toISOString().slice(0, 10));
    setSendClient(true);
    setSendGroup(false);
    setSendMail(true);
    setAutoTopay(false);
    setModal('bulk-issue');
  };

  const openBulkSend = () => {
    setIncPdf(true);
    setIncXls(false);
    setIncCsv(false);
    setIncJson(false);
    setSendClient(true);
    setSendGroup(false);
    setSendMail(true);
    setModal('bulk-send');
  };

  const handleMerge = async () => {
    if (!mergeTarget.trim()) { Alert.alert('Validation', 'Target Batch ID is required.'); return; }
    setBusy(true);
    try {
      const res = await apiCall('/api/billing-console/merge', 'POST', {
        source_keys: selectedBatches.map((b) => b.batch_key),
        target_invoice_id: mergeTarget.trim(),
      });
      setModal(null);
      onClearSelection?.();
      Alert.alert('Merged', `Merged ${res?.updated || 0} orders into ${res?.target_invoice_id || mergeTarget.trim()}.`);
      onRefresh?.();
    } catch (err) {
      Alert.alert('Merge Failed', err.message || 'Could not merge batches.');
    } finally {
      setBusy(false);
    }
  };

  const handleBulkIssue = async () => {
    if (!issueDate.trim()) { Alert.alert('Validation', 'Invoice date is required.'); return; }
    setBusy(true);
    try {
      const res = await apiCall('/api/billing-console/bulk-issue', 'POST', {
        invoice_ids: namedSelected.map((b) => b.invoice_id),
        inv_date: new Date(`${issueDate.trim()}T00:00:00Z`).getTime() || Date.now(),
        send_client: sendClient,
        send_group: sendGroup,
        send_mail: sendMail,
        auto_settle_topay: autoTopay,
      });
      setModal(null);
      onClearSelection?.();
      const ok = (res?.issued || []).length;
      const fail = (res?.failed || []).length;
      Alert.alert('Bulk Issue Complete', `${ok} batch(es) issued${fail ? `, ${fail} failed` : ''}.`);
      onRefresh?.();
    } catch (err) {
      Alert.alert('Bulk Issue Failed', err.message || 'Could not issue selected batches.');
    } finally {
      setBusy(false);
    }
  };

  const handleBulkSend = async () => {
    if (!incPdf && !incXls && !incCsv && !incJson) { Alert.alert('Select Format', 'Select at least one attachment format.'); return; }
    if (!sendClient && !sendGroup && !sendMail) { Alert.alert('Select Channel', 'Select Client WA, Group WA, or Mail.'); return; }
    setBusy(true);
    try {
      const res = await apiCall('/api/billing-console/bulk-send', 'POST', {
        invoice_ids: namedSelected.map((b) => b.invoice_id),
        include_invoice_pdf: false,
        include_shipment_pdf: incPdf,
        include_xls: incXls,
        include_csv: incCsv,
        include_json: incJson,
        send_client: sendClient,
        send_group: sendGroup,
        send_mail: sendMail,
      });
      setModal(null);
      onClearSelection?.();
      const ok = (res?.sent || []).length;
      const fail = (res?.failed || []).length;
      Alert.alert('Bulk Sent', `${ok} batch(es) sent${fail ? `, ${fail} failed` : ''}.`);
    } catch (err) {
      Alert.alert('Bulk Send Failed', err.message || 'Could not send selected batches.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <View style={styles.topBar}>
      <View style={styles.topBarHead}>
        <Text style={[styles.topBarText, mergeMismatch && { color: '#dc2626' }]}>
          {selectedBatches.length > 0
            ? (mergeMismatch
              ? 'Different client/branch for Merge'
              : `${selectedBatches.length} batch(es) selected`)
            : 'Select batches to Merge / Bill / Send'}
        </Text>
        {selectedBatches.length > 0 ? (
          <TouchableOpacity onPress={onClearSelection}>
            <Text style={styles.clearText}>Clear</Text>
          </TouchableOpacity>
        ) : null}
      </View>
      <View style={styles.topBarBtns}>
        <Button variant={canMerge ? 'primary' : 'secondary'} size="sm" label={`Merge (${selectedBatches.length})`} disabled={!canMerge} onPress={openMerge} style={{ flex: 1 }} />
        <Button variant={canBulk ? 'mint' : 'secondary'} size="sm" icon="bolt" label={`Bill (${namedSelected.length})`} disabled={!canBulk} onPress={openBulkIssue} style={{ flex: 1 }} />
        <Button variant={canBulk ? 'ghost' : 'secondary'} size="sm" icon="send" label={`Send (${namedSelected.length})`} disabled={!canBulk} onPress={openBulkSend} style={{ flex: 1 }} />
      </View>

      {modal ? (
        <Modal visible animationType="slide" transparent onRequestClose={() => setModal(null)}>
          <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : 'height'} style={styles.modalOverlay}>
            <View style={styles.modalCard}>
              <View style={styles.modalHead}>
                <Text style={styles.modalTitle}>
                  {modal === 'merge' ? `Merge ${selectedBatches.length} Batches`
                    : modal === 'bulk-issue' ? `Issue ${namedSelected.length} Batch(es)`
                    : `Send ${namedSelected.length} Batch(es)`}
                </Text>
                <Button variant="tint" size="sm" iconOnly icon="close" onPress={() => setModal(null)} accessibilityLabel="Close" />
              </View>

              <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ gap: 10 }}>
                {modal === 'merge' ? (
                  <>
                    <Text style={styles.modalInfo}>
                      Client: {selectedBatches[0]?.client_name} ({selectedBatches[0]?.client_code})
                    </Text>
                    <Text style={styles.shptSub}>
                      Batches: {selectedBatches.map((b) => b.batch_key).join(', ')}
                    </Text>
                    <Text style={styles.fieldLabel}>TARGET BATCH ID *</Text>
                    <TextInput style={styles.input} value={mergeTarget} onChangeText={setMergeTarget} autoCapitalize="characters" />
                  </>
                ) : null}

                {modal === 'bulk-issue' ? (
                  <>
                    <Text style={styles.modalInfo}>
                      Selected: {namedSelected.length} batches · Combined Total: {money(bulkTotal)}
                    </Text>
                    <Text style={styles.fieldLabel}>INVOICE DATE (YYYY-MM-DD)</Text>
                    <TextInput style={styles.input} value={issueDate} onChangeText={setIssueDate} placeholder="YYYY-MM-DD" placeholderTextColor="#94a3b8" />
                    <View style={styles.chkWrap}>
                      <CheckChip label="Client WA" checked={sendClient} onToggle={() => setSendClient((v) => !v)} color="#16a34a" />
                      <CheckChip label="Group WA" checked={sendGroup} onToggle={() => setSendGroup((v) => !v)} color="#16a34a" />
                      <CheckChip label="Mail" checked={sendMail} onToggle={() => setSendMail((v) => !v)} color="#2563eb" />
                      {hasTopay ? <CheckChip label="Auto-settle TOPAY (#7016)" checked={autoTopay} onToggle={() => setAutoTopay((v) => !v)} color="#4f46e5" /> : null}
                    </View>
                  </>
                ) : null}

                {modal === 'bulk-send' ? (
                  <>
                    <Text style={styles.fieldLabel}>ATTACHMENTS TO SEND</Text>
                    <View style={styles.chkWrap}>
                      <CheckChip label="Shipment List (PDF)" checked={incPdf} onToggle={() => setIncPdf((v) => !v)} />
                      <CheckChip label="Excel (.xls)" checked={incXls} onToggle={() => setIncXls((v) => !v)} />
                      <CheckChip label="CSV (.csv)" checked={incCsv} onToggle={() => setIncCsv((v) => !v)} />
                      <CheckChip label="Raw JSON (.json)" checked={incJson} onToggle={() => setIncJson((v) => !v)} />
                    </View>
                    <Text style={styles.fieldLabel}>RECIPIENTS</Text>
                    <View style={styles.chkWrap}>
                      <CheckChip label="Client WA" checked={sendClient} onToggle={() => setSendClient((v) => !v)} color="#16a34a" />
                      <CheckChip label="Group WA" checked={sendGroup} onToggle={() => setSendGroup((v) => !v)} color="#16a34a" />
                      <CheckChip label="Mail" checked={sendMail} onToggle={() => setSendMail((v) => !v)} color="#2563eb" />
                    </View>
                  </>
                ) : null}
              </ScrollView>

              <View style={styles.modalActions}>
                <Button variant="secondary" size="sm" label="Cancel" onPress={() => setModal(null)} style={{ flex: 1 }} />
                <Button
                  variant="primary"
                  size="sm"
                  icon="check"
                  label={busy ? 'Please wait...' : 'Confirm'}
                  loading={busy}
                  disabled={busy}
                  onPress={modal === 'merge' ? handleMerge : modal === 'bulk-issue' ? handleBulkIssue : handleBulkSend}
                  style={{ flex: 1 }}
                />
              </View>
            </View>
          </KeyboardAvoidingView>
        </Modal>
      ) : null}
    </View>
  );
}

export function BillingConsoleDetail({ item, allBatches = [], apiCall, onRefresh }) {
  const [selectedRefs, setSelectedRefs] = useState([]);
  const [modal, setModal] = useState(null); // 'split' | 'shift' | 'issue' | null
  const [busy, setBusy] = useState(false);

  const [splitId, setSplitId] = useState('');
  const [shiftTarget, setShiftTarget] = useState('');
  const [issueDate, setIssueDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [sendClient, setSendClient] = useState(true);
  const [sendGroup, setSendGroup] = useState(false);
  const [sendMail, setSendMail] = useState(true);
  const [autoTopay, setAutoTopay] = useState(false);

  useEffect(() => {
    setSelectedRefs([]);
  }, [item.batch_key]);

  const orders = useMemo(() => (Array.isArray(item.orders) ? item.orders : []), [item.orders]);
  const otherBatches = useMemo(
    () => allBatches.filter((b) =>
      b.batch_key !== item.batch_key
      && b.client_code === item.client_code
      && b.branch_code === item.branch_code
      && !b.is_legacy_ungrouped),
    [allBatches, item],
  );

  const selCount = selectedRefs.length;
  const canSplit = selCount > 0 && (orders.length > selCount || item.is_legacy_ungrouped);
  const canShift = selCount > 0 && otherBatches.length > 0;
  const allSelected = orders.length > 0 && selCount === orders.length;

  const toggleRef = (ref) => {
    setSelectedRefs((prev) => (prev.includes(ref) ? prev.filter((r) => r !== ref) : [...prev, ref]));
  };

  const toggleAll = () => {
    if (allSelected) setSelectedRefs([]);
    else setSelectedRefs(orders.map((o) => o.reference).filter(Boolean));
  };

  const handleSplit = async () => {
    setBusy(true);
    try {
      const res = await apiCall('/api/billing-console/split', 'POST', {
        references: selectedRefs,
        new_invoice_id: splitId.trim() || null,
      });
      setModal(null);
      setSelectedRefs([]);
      Alert.alert('Split Complete', `Split ${res?.updated || selCount} shipment(s) into ${res?.target_invoice_id || 'new batch'}.`);
      onRefresh?.();
    } catch (err) {
      Alert.alert('Split Failed', err.message || 'Could not split shipments.');
    } finally {
      setBusy(false);
    }
  };

  const handleShift = async () => {
    if (!shiftTarget) { Alert.alert('Select Batch', 'Choose a target unbilled batch.'); return; }
    setBusy(true);
    try {
      const res = await apiCall('/api/billing-console/shift', 'POST', {
        references: selectedRefs,
        target_invoice_id: shiftTarget,
      });
      setModal(null);
      setSelectedRefs([]);
      Alert.alert('Shifted', `Shifted ${res?.updated || selCount} shipment(s) to ${res?.target_invoice_id || shiftTarget}.`);
      onRefresh?.();
    } catch (err) {
      Alert.alert('Shift Failed', err.message || 'Could not shift shipments.');
    } finally {
      setBusy(false);
    }
  };

  const handleQuickIssue = async () => {
    if (!issueDate.trim()) { Alert.alert('Validation', 'Invoice date is required.'); return; }
    setBusy(true);
    try {
      const res = await apiCall('/api/issueInvoice', 'POST', {
        invoice_id: item.invoice_id,
        inv_date: new Date(`${issueDate.trim()}T00:00:00Z`).getTime() || Date.now(),
        send_client: sendClient,
        send_group: sendGroup,
        send_mail: sendMail,
        auto_settle_topay: autoTopay,
      });
      setModal(null);
      Alert.alert('Issued', `Issued ${res?.inv_number || ''} (${res?.updated || orders.length} shipments).`);
      onRefresh?.();
    } catch (err) {
      Alert.alert('Issue Failed', err.message || 'Could not issue invoice.');
    } finally {
      setBusy(false);
    }
  };

  const handleCashSettle = () => {
    if (!item.invoice_id) return;
    Alert.alert(
      'Cash Bill & Settle',
      `Bill & settle ${item.invoice_id} (${money(item.total_amount)}) directly into #3003 Cash In Hand?`,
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
              Alert.alert('Settled', `Issued ${res?.inv_number || ''} & Cash Receipt ${res?.rec_no || ''}.`);
              onRefresh?.();
            } catch (err) {
              Alert.alert('Failed', err.message || 'Cash settle failed.');
            } finally {
              setBusy(false);
            }
          },
        },
      ],
    );
  };

  return (
    <View style={vaultSharedStyles.detailBody}>
      {/* Batch Summary Header */}
      <View style={styles.webCard}>
        <View style={styles.summaryTop}>
          <View style={{ flex: 1, gap: 4 }}>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6, alignItems: 'center' }}>
              <View style={styles.consolePill}><Text style={styles.consolePillText}>UNBILLED CONSOLE</Text></View>
              <View style={styles.branchPill}><Text style={styles.branchPillText}>{item.branch_code}</Text></View>
            </View>
            <Text style={styles.batchTitle}>{item.batch_key}</Text>
            <Text style={styles.batchSub}>
              {item.client_name} ({item.client_code}) · {item.orders_count || orders.length} shipments · {Number(item.total_chg_wt || 0).toFixed(2)} kg
            </Text>
          </View>
          <View style={{ alignItems: 'flex-end' }}>
            <Text style={styles.totalLabel}>UNBILLED TOTAL</Text>
            <Text style={styles.totalVal}>{money(item.total_amount)}</Text>
          </View>
        </View>
        {!item.is_legacy_ungrouped ? (
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
            <Button variant="mint" size="sm" icon="bolt" label="Issue Bill" disabled={busy} onPress={() => { setIssueDate(new Date().toISOString().slice(0, 10)); setModal('issue'); }} style={{ flex: 1 }} />
            {item.client_code === 'CASH' ? (
              <Button variant="otp" size="sm" label="Cash Settle" disabled={busy} onPress={handleCashSettle} style={{ flex: 1 }} />
            ) : null}
          </View>
        ) : null}
      </View>

      {/* Split / Shift Toolbar */}
      <View style={[styles.webCard, { backgroundColor: '#f8fafc', marginTop: 10 }]}>
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
          <Text style={{ fontSize: 11.5, fontWeight: '700', color: selCount > 0 ? '#4338ca' : '#475569' }}>
            {selCount > 0 ? `${selCount} shipment(s) selected` : 'Select shipments below to Split or Shift'}
          </Text>
          <TouchableOpacity onPress={toggleAll}>
            <Text style={styles.clearText}>{allSelected ? 'Unselect All' : 'Select All'}</Text>
          </TouchableOpacity>
        </View>
        <View style={{ flexDirection: 'row', gap: 8 }}>
          <Button
            variant={canSplit ? 'otp' : 'secondary'}
            size="sm"
            label={`Split to New Bill (${selCount})`}
            disabled={!canSplit}
            onPress={() => { setSplitId(''); setModal('split'); }}
            style={{ flex: 1 }}
          />
          <Button
            variant={canShift ? 'primary' : 'secondary'}
            size="sm"
            label={`Shift to Batch (${selCount})`}
            disabled={!canShift}
            onPress={() => { setShiftTarget(otherBatches[0]?.batch_key || ''); setModal('shift'); }}
            style={{ flex: 1 }}
          />
        </View>
      </View>

      {/* Shipments List */}
      <View style={[styles.webCard, { marginTop: 10 }]}>
        <Text style={styles.cardTitle}>Shipments ({orders.length})</Text>
        {orders.map((o, idx) => {
          const ref = o.reference || `ord-${idx}`;
          const isChk = selectedRefs.includes(ref);
          return (
            <TouchableOpacity key={ref} activeOpacity={0.8} onPress={() => toggleRef(ref)} style={[styles.ordCard, isChk && styles.ordCardChecked]}>
              <View style={[styles.chkBox, isChk && { borderColor: '#4f46e5', backgroundColor: '#4f46e5', marginTop: 2 }]}>
                {isChk ? <Text style={styles.chkMark}>✓</Text> : null}
              </View>
              <View style={{ flex: 1 }}>
                <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 6 }}>
                  <Text style={styles.ordTitle}>{o.awb_number || ref}</Text>
                  <Text style={styles.ordAmt}>{money(o.total)}</Text>
                </View>
                <Text style={styles.shptSub}>
                  {formatDate(o.order_date)} · {o.carrier || '—'} · {o.dest_city || '—'} · {Number(o.chg_wt || 0).toFixed(2)} kg
                </Text>
              </View>
            </TouchableOpacity>
          );
        })}
      </View>

      {modal ? (
        <Modal visible animationType="slide" transparent onRequestClose={() => setModal(null)}>
          <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : 'height'} style={styles.modalOverlay}>
            <View style={styles.modalCard}>
              <View style={styles.modalHead}>
                <Text style={styles.modalTitle}>
                  {modal === 'split' ? `Split ${selCount} Shipment(s)`
                    : modal === 'shift' ? `Shift ${selCount} Shipment(s)`
                    : `Issue ${item.gst_inc === 'N' ? 'Bill of Supply' : 'Tax Invoice'} — ${item.batch_key}`}
                </Text>
                <Button variant="tint" size="sm" iconOnly icon="close" onPress={() => setModal(null)} accessibilityLabel="Close" />
              </View>
              <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ gap: 10 }}>
                {modal === 'split' ? (
                  <>
                    <Text style={styles.modalInfo}>Selected shipments from {item.batch_key} will move to a new unbilled batch.</Text>
                    <Text style={styles.fieldLabel}>NEW BATCH ID (LEAVE BLANK FOR AUTO)</Text>
                    <TextInput style={styles.input} value={splitId} onChangeText={setSplitId} placeholder={`Auto: ${item.client_code}-DD-MM-YY-S1`} placeholderTextColor="#94a3b8" autoCapitalize="characters" />
                  </>
                ) : null}

                {modal === 'shift' ? (
                  <>
                    <Text style={styles.modalInfo}>Target unbilled batch ({item.client_code} · {item.branch_code}):</Text>
                    {otherBatches.map((ob) => {
                      const active = shiftTarget === ob.batch_key;
                      return (
                        <TouchableOpacity key={ob.batch_key} onPress={() => setShiftTarget(ob.batch_key)} style={[styles.targetOpt, active && styles.targetOptActive]}>
                          <Text style={[styles.targetOptTitle, active && { color: '#4338ca' }]}>{ob.batch_key}</Text>
                          <Text style={styles.shptSub}>{ob.orders_count} ord · {money(ob.total_amount)}</Text>
                        </TouchableOpacity>
                      );
                    })}
                  </>
                ) : null}

                {modal === 'issue' ? (
                  <>
                    <Text style={styles.modalInfo}>{item.client_name} · {orders.length} shipments · {money(item.total_amount)}</Text>
                    <Text style={styles.fieldLabel}>INVOICE DATE (YYYY-MM-DD)</Text>
                    <TextInput style={styles.input} value={issueDate} onChangeText={setIssueDate} placeholder="YYYY-MM-DD" placeholderTextColor="#94a3b8" />
                    <View style={styles.chkWrap}>
                      <CheckChip label="Client WA" checked={sendClient} onToggle={() => setSendClient((v) => !v)} color="#16a34a" />
                      <CheckChip label="Group WA" checked={sendGroup} onToggle={() => setSendGroup((v) => !v)} color="#16a34a" />
                      <CheckChip label="Mail" checked={sendMail} onToggle={() => setSendMail((v) => !v)} color="#2563eb" />
                      {item.is_topay ? <CheckChip label="Auto-settle TOPAY (#7016)" checked={autoTopay} onToggle={() => setAutoTopay((v) => !v)} color="#4f46e5" /> : null}
                    </View>
                  </>
                ) : null}
              </ScrollView>
              <View style={styles.modalActions}>
                <Button variant="secondary" size="sm" label="Cancel" onPress={() => setModal(null)} style={{ flex: 1 }} />
                <Button
                  variant="primary"
                  size="sm"
                  icon="check"
                  label={busy ? 'Please wait...' : 'Confirm'}
                  loading={busy}
                  disabled={busy}
                  onPress={modal === 'split' ? handleSplit : modal === 'shift' ? handleShift : handleQuickIssue}
                  style={{ flex: 1 }}
                />
              </View>
            </View>
          </KeyboardAvoidingView>
        </Modal>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  selected: { borderColor: '#4f46e5', backgroundColor: '#eef2ff' },
  rowWrap: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  rowChkHit: { paddingLeft: 4, paddingVertical: 8 },
  topBar: { backgroundColor: '#eef2ff', borderWidth: 1, borderColor: '#c7d2fe', borderRadius: 12, padding: 8, marginBottom: 8, gap: 6 },
  topBarHead: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  topBarText: { fontSize: 11.5, fontWeight: '800', color: '#3730a3' },
  clearText: { fontSize: 11.5, fontWeight: '800', color: '#4f46e5' },
  topBarBtns: { flexDirection: 'row', gap: 6 },
  webCard: { backgroundColor: '#fff', borderRadius: 14, borderWidth: 1, borderColor: '#e2e8f0', padding: 12, gap: 8 },
  summaryTop: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start', gap: 8 },
  consolePill: { backgroundColor: '#fef3c7', borderRadius: 6, paddingHorizontal: 7, paddingVertical: 2 },
  consolePillText: { fontSize: 9.5, fontWeight: '900', color: '#92400e' },
  branchPill: { backgroundColor: '#f1f5f9', borderRadius: 6, paddingHorizontal: 7, paddingVertical: 2 },
  branchPillText: { fontSize: 10, fontWeight: '800', color: '#334155' },
  batchTitle: { fontSize: 15, fontWeight: '900', color: '#0f172a' },
  batchSub: { fontSize: 11.5, color: '#475569', fontWeight: '600' },
  totalLabel: { fontSize: 9.5, fontWeight: '800', color: '#64748b' },
  totalVal: { fontSize: 18, fontWeight: '900', color: '#b45309' },
  cardTitle: { fontSize: 13, fontWeight: '800', color: '#0f172a' },
  ordCard: { flexDirection: 'row', alignItems: 'flex-start', gap: 8, padding: 10, borderRadius: 10, borderWidth: 1, borderColor: '#e2e8f0', backgroundColor: '#fff' },
  ordCardChecked: { borderColor: '#6366f1', backgroundColor: '#eef2ff' },
  ordTitle: { fontSize: 12.5, fontWeight: '800', color: '#0f172a', flex: 1 },
  ordAmt: { fontSize: 12.5, fontWeight: '800', color: '#4338ca' },
  shptSub: { fontSize: 11, color: '#64748b', marginTop: 2 },
  targetOpt: { padding: 10, borderRadius: 10, borderWidth: 1, borderColor: '#cbd5e1', backgroundColor: '#f8fafc' },
  targetOptActive: { borderColor: '#4f46e5', backgroundColor: '#eef2ff' },
  modalOverlay: { flex: 1, backgroundColor: 'rgba(15,23,42,0.55)', justifyContent: 'center', padding: 16 },
  modalCard: { backgroundColor: '#fff', borderRadius: 16, padding: 16, maxHeight: '85%' },
  modalHead: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10 },
  modalTitle: { fontSize: 14.5, fontWeight: '900', color: '#0f172a', flex: 1, marginRight: 8 },
  modalInfo: { fontSize: 12, color: '#475569', fontWeight: '600' },
  fieldLabel: { fontSize: 10, fontWeight: '800', color: '#64748b', letterSpacing: 0.5 },
  input: { height: 38, borderWidth: 1, borderColor: '#cbd5e1', borderRadius: 10, paddingHorizontal: 10, fontSize: 12.5, backgroundColor: '#f8fafc', color: '#0f172a' },
  chkWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  chkChip: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 10, paddingVertical: 6, borderRadius: 8, borderWidth: 1, borderColor: '#cbd5e1', backgroundColor: '#f8fafc' },
  chkBox: { width: 16, height: 16, borderRadius: 4, borderWidth: 1.5, borderColor: '#94a3b8', alignItems: 'center', justifyContent: 'center', backgroundColor: '#fff' },
  chkMark: { color: '#fff', fontSize: 10, fontWeight: '900', lineHeight: 12 },
  chkLabel: { fontSize: 11, fontWeight: '700', color: '#334155' },
  modalActions: { flexDirection: 'row', gap: 8, marginTop: 14 },
});

export default { Row: BillingConsoleRow, Detail: BillingConsoleDetail };
