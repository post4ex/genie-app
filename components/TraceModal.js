import React, { useEffect, useState, useCallback } from 'react';
import {
  Modal,
  View,
  Text,
  TouchableOpacity,
  ScrollView,
  TextInput,
  ActivityIndicator,
  StyleSheet,
} from 'react-native';

export default function TraceModal({
  visible,
  reference,
  apiBase,
  token,
  onClose,
  onChanged,
}) {
  const [loading, setLoading] = useState(false);
  const [data, setData] = useState(null);
  const [selectedTargets, setSelectedTargets] = useState([]);
  const [selectedStaff, setSelectedStaff] = useState([]);
  const [extraPhones, setExtraPhones] = useState('');
  const [extraEmails, setExtraEmails] = useState('');
  const [saving, setSaving] = useState(false);
  const [msg, setMsg] = useState(null);

  const apiFetch = useCallback(
    async (path, method = 'GET', body = null) => {
      const headers = { 'Content-Type': 'application/json' };
      if (token) headers.Authorization = `Bearer ${token}`;
      const opts = { method, headers };
      if (body !== null && method !== 'GET') opts.body = JSON.stringify(body);
      const res = await fetch(`${apiBase}${path}`, opts);
      const json = await res.json().catch(() => ({}));
      if (!res.ok || json.status === 'error') {
        throw new Error(json.detail || json.message || `Request failed (${res.status})`);
      }
      return json;
    },
    [apiBase, token]
  );

  useEffect(() => {
    let active = true;
    async function load() {
      if (!visible || !reference) return;
      setLoading(true);
      setMsg(null);
      setSelectedTargets([]);
      setSelectedStaff([]);
      setExtraPhones('');
      setExtraEmails('');
      try {
        const res = await apiFetch(`/api/shipments/trace/options?reference=${encodeURIComponent(reference)}`);
        if (active) setData(res.data || null);
      } catch (err) {
        if (active) setMsg({ tone: 'error', text: err.message });
      } finally {
        if (active) setLoading(false);
      }
    }
    load();
    return () => { active = false; };
  }, [visible, reference, apiFetch]);

  const toggle = (list, setList, val) => {
    setList(list.includes(val) ? list.filter((x) => x !== val) : [...list, val]);
  };

  const handleSubscribe = async () => {
    setSaving(true);
    setMsg(null);
    try {
      const out = await apiFetch('/api/shipments/trace', 'POST', {
        reference,
        action: 'subscribe',
        targets: selectedTargets,
        staff_codes: selectedStaff,
        extra_phones: extraPhones.split(',').map((s) => s.trim()).filter(Boolean),
        extra_emails: extraEmails.split(',').map((s) => s.trim()).filter(Boolean),
      });
      setData((prev) => (prev ? { ...prev, on_trace: true, phones_count: out.phones_count, emails_count: out.emails_count } : prev));
      setMsg({ tone: 'success', text: `Trace active (${out.phones_count} WA, ${out.emails_count} Mail).` });
      onChanged?.(out);
    } catch (err) {
      setMsg({ tone: 'error', text: err.message });
    } finally {
      setSaving(false);
    }
  };

  const handleClear = async () => {
    setSaving(true);
    setMsg(null);
    try {
      const out = await apiFetch('/api/shipments/trace', 'POST', { reference, action: 'clear' });
      setData((prev) => (prev ? { ...prev, on_trace: false, phones_count: 0, emails_count: 0 } : prev));
      setMsg({ tone: 'success', text: 'Trace stopped & cleared.' });
      onChanged?.(out);
    } catch (err) {
      setMsg({ tone: 'error', text: err.message });
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <View style={styles.overlay}>
        <View style={styles.box}>
          <View style={styles.header}>
            <Text style={styles.title}>🔔 Trace Shipment</Text>
            <TouchableOpacity onPress={onClose}>
              <Text style={styles.close}>✕</Text>
            </TouchableOpacity>
          </View>

          {loading ? (
            <ActivityIndicator size="small" color="#0284c7" style={{ marginVertical: 20 }} />
          ) : data ? (
            <ScrollView style={{ maxHeight: 420 }} contentContainerStyle={{ gap: 10 }}>
              <View style={[styles.statusBar, data.on_trace ? styles.statusOn : styles.statusOff]}>
                <Text style={styles.refText}>Ref: {data.reference}</Text>
                <Text style={[styles.statusText, data.on_trace ? styles.statusTextOn : styles.statusTextOff]}>
                  {data.on_trace ? `● ON TRACE (${data.phones_count} WA / ${data.emails_count} Mail)` : '○ Not Traced'}
                </Text>
              </View>

              <Text style={styles.secLabel}>SELECT RECIPIENTS</Text>
              {(data.groups || []).map((g) => {
                const on = selectedTargets.includes(g.id);
                return (
                  <TouchableOpacity
                    key={g.id}
                    style={[styles.optRow, on && styles.optRowOn]}
                    onPress={() => toggle(selectedTargets, setSelectedTargets, g.id)}
                  >
                    <Text style={[styles.optLabel, on && styles.optLabelOn]}>
                      {on ? '☑ ' : '☐ '}{g.label}
                    </Text>
                    <Text style={styles.optCount}>{g.count}</Text>
                  </TouchableOpacity>
                );
              })}

              {(data.staff || []).length > 0 ? (
                <>
                  <Text style={styles.secLabel}>BRANCH STAFF</Text>
                  {data.staff.map((s) => {
                    const on = selectedStaff.includes(s.staff_code);
                    return (
                      <TouchableOpacity
                        key={s.staff_code}
                        style={[styles.optRow, on && styles.optRowOn]}
                        onPress={() => toggle(selectedStaff, setSelectedStaff, s.staff_code)}
                      >
                        <Text style={[styles.optLabel, on && styles.optLabelOn]}>
                          {on ? '☑ ' : '☐ '}{s.name} ({s.staff_code})
                        </Text>
                      </TouchableOpacity>
                    );
                  })}
                </>
              ) : null}

              {data.can_add_extra ? (
                <>
                  <Text style={styles.secLabel}>EXTRA PHONES / EMAILS</Text>
                  <TextInput
                    style={styles.input}
                    value={extraPhones}
                    onChangeText={setExtraPhones}
                    placeholder="Phones (comma separated)"
                    placeholderTextColor="#94a3b8"
                  />
                  <TextInput
                    style={styles.input}
                    value={extraEmails}
                    onChangeText={setExtraEmails}
                    placeholder="Emails (comma separated)"
                    placeholderTextColor="#94a3b8"
                    autoCapitalize="none"
                  />
                </>
              ) : null}

              {msg ? (
                <View style={[styles.msgBox, msg.tone === 'error' ? styles.msgErr : styles.msgOk]}>
                  <Text style={[styles.msgText, msg.tone === 'error' ? styles.msgTextErr : styles.msgTextOk]}>
                    {msg.text}
                  </Text>
                </View>
              ) : null}

              <View style={styles.footer}>
                <TouchableOpacity
                  style={[styles.primaryBtn, saving && { opacity: 0.5 }]}
                  disabled={saving}
                  onPress={handleSubscribe}
                >
                  <Text style={styles.primaryBtnText}>Add / Update Trace</Text>
                </TouchableOpacity>
                {data.on_trace ? (
                  <TouchableOpacity
                    style={[styles.stopBtn, saving && { opacity: 0.5 }]}
                    disabled={saving}
                    onPress={handleClear}
                  >
                    <Text style={styles.stopBtnText}>Stop</Text>
                  </TouchableOpacity>
                ) : null}
              </View>
            </ScrollView>
          ) : null}
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  overlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.45)', justifyContent: 'center', padding: 18 },
  box: { backgroundColor: '#fff', borderRadius: 12, padding: 16 },
  header: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10 },
  title: { fontSize: 16, fontWeight: '800', color: '#0f172a' },
  close: { fontSize: 18, color: '#64748b', padding: 4 },
  statusBar: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', padding: 10, borderRadius: 8, borderWidth: 1 },
  statusOn: { backgroundColor: '#ecfdf5', borderColor: '#a7f3d0' },
  statusOff: { backgroundColor: '#f8fafc', borderColor: '#e2e8f0' },
  refText: { fontSize: 12, fontWeight: '700', color: '#0f172a' },
  statusText: { fontSize: 11, fontWeight: '700' },
  statusTextOn: { color: '#047857' },
  statusTextOff: { color: '#64748b' },
  secLabel: { fontSize: 10, fontWeight: '800', color: '#64748b', marginTop: 4 },
  optRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', padding: 9, borderRadius: 8, borderWidth: 1, borderColor: '#e2e8f0', backgroundColor: '#f8fafc' },
  optRowOn: { borderColor: '#0284c7', backgroundColor: '#f0f9ff' },
  optLabel: { fontSize: 12, fontWeight: '600', color: '#334155' },
  optLabelOn: { color: '#0369a1' },
  optCount: { fontSize: 11, color: '#94a3b8' },
  input: { borderWidth: 1, borderColor: '#cbd5e1', borderRadius: 8, paddingHorizontal: 10, paddingVertical: 8, fontSize: 12, color: '#0f172a' },
  msgBox: { padding: 9, borderRadius: 8 },
  msgErr: { backgroundColor: '#fef2f2' },
  msgOk: { backgroundColor: '#ecfdf5' },
  msgText: { fontSize: 12, fontWeight: '600' },
  msgTextErr: { color: '#b91c1c' },
  msgTextOk: { color: '#047857' },
  footer: { flexDirection: 'row', gap: 8, marginTop: 6 },
  primaryBtn: { flex: 1, backgroundColor: '#0284c7', borderRadius: 8, paddingVertical: 11, alignItems: 'center' },
  primaryBtnText: { color: '#fff', fontSize: 13, fontWeight: '700' },
  stopBtn: { backgroundColor: '#fef2f2', borderWidth: 1, borderColor: '#fca5a5', borderRadius: 8, paddingHorizontal: 14, justifyContent: 'center' },
  stopBtnText: { color: '#b91c1c', fontSize: 13, fontWeight: '700' },
});
