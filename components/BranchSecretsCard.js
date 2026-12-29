import React, { useEffect, useState, useCallback } from 'react';
import {
  View,
  Text,
  TouchableOpacity,
  Modal,
  TextInput,
  ActivityIndicator,
  StyleSheet,
  Alert,
} from 'react-native';

const SECRET_DEFS = [
  {
    id: 'gmail',
    label: 'Gmail SMTP App Password',
    flag: 'GMAIL_SMTP_PASS_SET',
    endpoint: '/api/branch/gmail-pass',
    fields: [
      { key: 'GMAIL_SMTP_PASS', label: 'App Password (16+ chars)', secure: true, placeholder: 'Paste Gmail App Password' },
    ],
  },
  {
    id: 'shiprocket',
    label: 'Shiprocket API',
    flag: 'SHIPROCKET_API_SET',
    endpoint: '/api/branch/api-creds',
    provider: 'shiprocket',
    fields: [
      { key: 'email', label: 'Email', placeholder: 'api-user@domain.com' },
      { key: 'password', label: 'Password', secure: true, placeholder: 'Enter password' },
    ],
  },
  {
    id: 'bigship',
    label: 'Bigship API',
    flag: 'BIGSHIP_API_SET',
    endpoint: '/api/branch/api-creds',
    provider: 'bigship',
    fields: [
      { key: 'username', label: 'Username / Email', placeholder: 'user@domain.com' },
      { key: 'password', label: 'Password', secure: true, placeholder: 'Enter password' },
      { key: 'access_key', label: 'Access Key', secure: true, placeholder: 'Enter access key' },
    ],
  },
  {
    id: 'nimbuspost',
    label: 'NimbusPost API',
    flag: 'NIMBUSPOST_API_SET',
    endpoint: '/api/branch/api-creds',
    provider: 'nimbuspost',
    fields: [
      { key: 'api_key', label: 'API Key', placeholder: 'npk_...' },
      { key: 'api_secret', label: 'API Secret', secure: true, placeholder: 'Enter API secret' },
    ],
  },
  {
    id: 'skart',
    label: 'Skart API',
    flag: 'SKART_API_SET',
    endpoint: '/api/branch/api-creds',
    provider: 'skart',
    fields: [
      { key: 'user', label: 'User / Email', placeholder: 'user@domain.com' },
      { key: 'password', label: 'Password', secure: true, placeholder: 'Enter password' },
      { key: 'franchisee', label: 'Franchisee ID', numeric: true, placeholder: '0' },
    ],
  },
];

export default function BranchSecretsCard({
  branch,
  apiBase,
  token,
  getWriteToken,
}) {
  const [flags, setFlags] = useState({
    GMAIL_SMTP_PASS_SET: !!branch?.GMAIL_SMTP_PASS_SET,
    SHIPROCKET_API_SET: !!branch?.SHIPROCKET_API_SET,
    BIGSHIP_API_SET: !!branch?.BIGSHIP_API_SET,
    NIMBUSPOST_API_SET: !!branch?.NIMBUSPOST_API_SET,
    SKART_API_SET: !!branch?.SKART_API_SET,
  });
  const [loading, setLoading] = useState(false);
  const [activeDef, setActiveDef] = useState(null);
  const [formVals, setFormVals] = useState({});
  const [saving, setSaving] = useState(false);
  const [errMsg, setErrMsg] = useState('');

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
    async function loadStatus() {
      if (!branch?.id) return;
      setLoading(true);
      try {
        const res = await apiFetch(`/api/branch/secrets-status?record_id=${encodeURIComponent(branch.id)}`);
        if (!active) return;
        setFlags({
          GMAIL_SMTP_PASS_SET: !!res.GMAIL_SMTP_PASS_SET,
          SHIPROCKET_API_SET: !!res.SHIPROCKET_API_SET,
          BIGSHIP_API_SET: !!res.BIGSHIP_API_SET,
          NIMBUSPOST_API_SET: !!res.NIMBUSPOST_API_SET,
          SKART_API_SET: !!res.SKART_API_SET,
        });
      } catch (_) {
        // leave current fallback flags
      } finally {
        if (active) setLoading(false);
      }
    }
    loadStatus();
    return () => { active = false; };
  }, [branch?.id, apiFetch]);

  const openEdit = (def) => {
    setFormVals({});
    setErrMsg('');
    setActiveDef(def);
  };

  const handleSave = async () => {
    if (!activeDef || !branch?.id) return;
    setErrMsg('');
    for (const f of activeDef.fields) {
      if (!f.numeric && !String(formVals[f.key] || '').trim()) {
        setErrMsg(`${f.label} is required.`);
        return;
      }
    }
    setSaving(true);
    try {
      const writeToken = await getWriteToken(
        branch.id,
        `Update ${activeDef.label} for ${branch.BRANCH_CODE}`
      );
      if (!writeToken) {
        setSaving(false);
        return;
      }
      let payload;
      if (activeDef.id === 'gmail') {
        payload = {
          record_id: branch.id,
          action: 'set',
          write_token: writeToken,
          GMAIL_SMTP_PASS: String(formVals.GMAIL_SMTP_PASS || '').replace(/\s+/g, ''),
        };
      } else {
        const creds = {};
        activeDef.fields.forEach((f) => {
          const raw = String(formVals[f.key] || '').trim();
          creds[f.key] = f.numeric ? (parseInt(raw, 10) || 0) : raw;
        });
        payload = {
          record_id: branch.id,
          provider: activeDef.provider,
          action: 'set',
          write_token: writeToken,
          credentials: creds,
        };
      }
      const res = await apiFetch(activeDef.endpoint, 'POST', payload);
      setFlags((prev) => ({ ...prev, [activeDef.flag]: !!res[activeDef.flag] }));
      setActiveDef(null);
    } catch (err) {
      setErrMsg(err.message || 'Failed to save credentials.');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = (def) => {
    if (!branch?.id) return;
    Alert.alert(
      `Delete ${def.label}`,
      `Delete saved ${def.label} for branch "${branch.BRANCH_CODE}"?`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Delete',
          style: 'destructive',
          onPress: async () => {
            try {
              const writeToken = await getWriteToken(
                branch.id,
                `Delete ${def.label} for ${branch.BRANCH_CODE}`
              );
              if (!writeToken) return;
              const payload = def.id === 'gmail'
                ? { record_id: branch.id, action: 'delete', write_token: writeToken }
                : { record_id: branch.id, provider: def.provider, action: 'delete', write_token: writeToken };
              await apiFetch(def.endpoint, 'POST', payload);
              setFlags((prev) => ({ ...prev, [def.flag]: false }));
            } catch (err) {
              Alert.alert('Error', err.message || 'Delete failed.');
            }
          },
        },
      ]
    );
  };

  return (
    <View style={styles.card}>
      <View style={styles.headerRow}>
        <Text style={styles.heading}>Write-Only API & SMTP Credentials</Text>
        {loading ? <ActivityIndicator size="small" color="#0284c7" /> : null}
      </View>

      {SECRET_DEFS.map((def) => {
        const isSet = !!flags[def.flag];
        return (
          <View key={def.id} style={styles.row}>
            <View style={{ flex: 1, marginRight: 8 }}>
              <Text style={styles.rowLabel}>{def.label}</Text>
              <View style={[styles.badge, isSet ? styles.badgeOn : styles.badgeOff]}>
                <Text style={[styles.badgeText, isSet ? styles.badgeTextOn : styles.badgeTextOff]}>
                  {isSet ? '● Configured (Hidden)' : '○ Not Set'}
                </Text>
              </View>
            </View>
            <View style={styles.actions}>
              <TouchableOpacity style={styles.editBtn} onPress={() => openEdit(def)}>
                <Text style={styles.editBtnText}>{isSet ? 'Edit' : 'Add'}</Text>
              </TouchableOpacity>
              {isSet ? (
                <TouchableOpacity style={styles.delBtn} onPress={() => handleDelete(def)}>
                  <Text style={styles.delBtnText}>Delete</Text>
                </TouchableOpacity>
              ) : null}
            </View>
          </View>
        );
      })}

      <Modal visible={Boolean(activeDef)} transparent animationType="fade" onRequestClose={() => setActiveDef(null)}>
        <View style={styles.modalOverlay}>
          <View style={styles.modalBox}>
            <Text style={styles.modalTitle}>
              {activeDef ? `${flags[activeDef.flag] ? 'Update' : 'Add'} ${activeDef.label}` : ''}
            </Text>
            <Text style={styles.modalSub}>
              Write-only: saved credentials are never returned or displayed on device.
            </Text>

            {activeDef?.fields.map((f) => (
              <View key={f.key} style={{ marginTop: 10 }}>
                <Text style={styles.inputLabel}>{f.label}</Text>
                <TextInput
                  style={styles.input}
                  value={String(formVals[f.key] ?? '')}
                  onChangeText={(v) => setFormVals((prev) => ({ ...prev, [f.key]: v }))}
                  placeholder={f.placeholder}
                  placeholderTextColor="#94a3b8"
                  secureTextEntry={!!f.secure}
                  keyboardType={f.numeric ? 'numeric' : 'default'}
                  autoCapitalize="none"
                />
              </View>
            ))}

            {errMsg ? <Text style={styles.errText}>{errMsg}</Text> : null}

            <View style={styles.modalFooter}>
              <TouchableOpacity style={styles.cancelBtn} onPress={() => setActiveDef(null)} disabled={saving}>
                <Text style={styles.cancelBtnText}>Cancel</Text>
              </TouchableOpacity>
              <TouchableOpacity style={[styles.saveBtn, saving && { opacity: 0.5 }]} onPress={handleSave} disabled={saving}>
                {saving ? <ActivityIndicator size="small" color="#fff" /> : <Text style={styles.saveBtnText}>Save (OTP)</Text>}
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: '#fff',
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#e2e8f0',
    padding: 14,
    marginBottom: 12,
    gap: 10,
  },
  headerRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  heading: { fontSize: 13, fontWeight: '700', color: '#334155' },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    borderTopWidth: 1,
    borderTopColor: '#f1f5f9',
    paddingTop: 10,
  },
  rowLabel: { fontSize: 12, fontWeight: '700', color: '#1e293b', marginBottom: 4 },
  badge: { alignSelf: 'flex-start', borderRadius: 6, paddingHorizontal: 8, paddingVertical: 2 },
  badgeOn: { backgroundColor: '#dcfce7' },
  badgeOff: { backgroundColor: '#f1f5f9' },
  badgeText: { fontSize: 11, fontWeight: '700' },
  badgeTextOn: { color: '#15803d' },
  badgeTextOff: { color: '#64748b' },
  actions: { flexDirection: 'row', gap: 6 },
  editBtn: { paddingHorizontal: 10, paddingVertical: 6, borderRadius: 6, backgroundColor: '#eef2ff' },
  editBtnText: { fontSize: 12, fontWeight: '700', color: '#4338ca' },
  delBtn: { paddingHorizontal: 10, paddingVertical: 6, borderRadius: 6, backgroundColor: '#fef2f2' },
  delBtnText: { fontSize: 12, fontWeight: '700', color: '#b91c1c' },
  modalOverlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.45)', justifyContent: 'center', padding: 20 },
  modalBox: { backgroundColor: '#fff', borderRadius: 12, padding: 16 },
  modalTitle: { fontSize: 16, fontWeight: '800', color: '#0f172a' },
  modalSub: { fontSize: 11, color: '#64748b', marginTop: 4 },
  inputLabel: { fontSize: 11, fontWeight: '700', color: '#334155', marginBottom: 4 },
  input: {
    borderWidth: 1,
    borderColor: '#cbd5e1',
    borderRadius: 8,
    paddingHorizontal: 10,
    paddingVertical: 8,
    fontSize: 13,
    color: '#0f172a',
  },
  errText: { color: '#b91c1c', fontSize: 12, fontWeight: '600', marginTop: 8 },
  modalFooter: { flexDirection: 'row', justifyContent: 'flex-end', gap: 8, marginTop: 16 },
  cancelBtn: { paddingHorizontal: 14, paddingVertical: 9, borderRadius: 8, backgroundColor: '#f1f5f9' },
  cancelBtnText: { color: '#334155', fontSize: 13, fontWeight: '700' },
  saveBtn: { paddingHorizontal: 16, paddingVertical: 9, borderRadius: 8, backgroundColor: '#0284c7', minWidth: 96, alignItems: 'center' },
  saveBtnText: { color: '#fff', fontSize: 13, fontWeight: '700' },
});
