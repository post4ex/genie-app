// components/OtpGate.js — Generic OTP confirmation gate (web otp-write.js parity)
// useOtpGate({ apiBase, token }) → { open, gate, close }
//   open(otpType, identifier, title) → Promise<write_token>  (resolves token,
//   rejects on cancel/error). Server appends the requester's username to the
//   scope — frontend only sends the identifier (REFERENCE / UID / record id).
//   gate — render this JSX once per screen: {otpGate.gate}
//
// OtpCodeModal — enter-only dialog (no send — the code was already delivered,
// e.g. consignee delivery OTP auto-sent on Out for Delivery).
//   <OtpCodeModal visible={...} onClose={() => ...} onSubmit={(code) => ...} />

import React, { useState, useCallback, useRef } from 'react';
import {
  Modal, View, Text, TextInput, TouchableOpacity, ActivityIndicator, StyleSheet,
} from 'react-native';

const BRAND = ['#9C2007', '#f59e0b'];

const styles = StyleSheet.create({
  overlay:        { flex: 1, backgroundColor: 'rgba(0,0,0,0.5)', alignItems: 'center', justifyContent: 'center', padding: 24 },
  card:           { width: '100%', maxWidth: 360, backgroundColor: '#fff', borderRadius: 14, padding: 18 },
  title:          { fontSize: 15, fontWeight: '700', color: '#1f2937', marginBottom: 4 },
  hint:           { fontSize: 12, color: '#6b7280', marginBottom: 12 },
  error:          { fontSize: 12, color: '#b91c1c', marginBottom: 8 },
  input:          { borderWidth: 1, borderColor: '#d1d5db', borderRadius: 8, paddingHorizontal: 12, paddingVertical: 10, fontSize: 18, letterSpacing: 8, textAlign: 'center', fontFamily: undefined, marginBottom: 12 },
  row:            { flexDirection: 'row', gap: 8 },
  primaryBtn:     { flex: 1, backgroundColor: BRAND[0], borderRadius: 8, paddingVertical: 10, alignItems: 'center', justifyContent: 'center', flexDirection: 'row', gap: 6 },
  primaryText:    { color: '#fff', fontWeight: '600', fontSize: 13 },
  secondaryBtn:   { borderRadius: 8, paddingVertical: 10, paddingHorizontal: 14, alignItems: 'center', justifyContent: 'center' },
  secondaryText:  { color: '#374151', fontSize: 12 },
  resendText:     { color: '#4f46e5', fontSize: 12, textAlign: 'center', marginTop: 10 },
});

async function otpFetch(apiBase, token, endpoint, payload) {
  const res = await fetch(`${apiBase}${endpoint}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
    body: JSON.stringify(payload),
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok || json.status === 'error') throw new Error(json.message || json.detail || `Request failed (${res.status})`);
  return json;
}

// ── Hook: full flow (send → enter code → verify → write_token) ──────────────
export function useOtpGate({ apiBase, token }) {
  const [state, setState] = useState(null); // { otpType, identifier, title, error, busy, resending }
  const [code, setCode] = useState('');
  const resolvers = useRef(null);

  const close = useCallback((err) => {
    if (resolvers.current) {
      const { resolve, reject } = resolvers.current;
      resolvers.current = null;
      if (err) reject(err); else resolve(null);
    }
    setState(null);
    setCode('');
  }, []);

  const open = useCallback((otpType, identifier, title = 'Confirm with OTP') => {
    return new Promise((resolve, reject) => {
      resolvers.current = { resolve, reject };
      setCode('');
      setState({ otpType, identifier, title, error: '', busy: false, resending: false });
      (async () => {
        try {
          await otpFetch(apiBase, token, '/api/otp/send', { otp_type: otpType, identifier });
        } catch (e) {
          setState((s) => (s ? { ...s, error: e.message } : s));
        }
      })();
    });
  }, [apiBase, token]);

  const submit = useCallback(async () => {
    if (!state || !code.trim()) return;
    setState((s) => ({ ...s, busy: true, error: '' }));
    try {
      const res = await otpFetch(apiBase, token, '/api/otp/verify', {
        otp_type: state.otpType, identifier: state.identifier, code: code.trim(),
      });
      const { resolve } = resolvers.current || {};
      resolvers.current = null;
      setState(null);
      setCode('');
      resolve && resolve(res.write_token);
    } catch (e) {
      setState((s) => ({ ...s, busy: false, error: e.message }));
      setCode('');
    }
  }, [state, code, apiBase, token]);

  const resend = useCallback(async () => {
    if (!state) return;
    setState((s) => ({ ...s, resending: true, error: '' }));
    try {
      await otpFetch(apiBase, token, '/api/otp/send', { otp_type: state.otpType, identifier: state.identifier });
      setState((s) => ({ ...s, resending: false }));
    } catch (e) {
      setState((s) => ({ ...s, resending: false, error: e.message }));
    }
  }, [state, apiBase, token]);

  const gate = state ? (
    <Modal visible transparent animationType="fade" onRequestClose={() => close(new Error('cancelled'))}>
      <View style={styles.overlay}>
        <View style={styles.card}>
          <Text style={styles.title}>{state.title}</Text>
          <Text style={styles.hint}>An OTP has been sent to your email &amp; WhatsApp.</Text>
          {state.error ? <Text style={styles.error}>{state.error}</Text> : null}
          <TextInput
            style={styles.input}
            value={code}
            onChangeText={setCode}
            placeholder="Enter OTP"
            keyboardType="numeric"
            maxLength={10}
            autoFocus
            onSubmitEditing={submit}
          />
          <View style={styles.row}>
            <TouchableOpacity style={styles.primaryBtn} onPress={submit} disabled={state.busy}>
              {state.busy ? <ActivityIndicator color="#fff" /> : <Text style={styles.primaryText}>Verify</Text>}
            </TouchableOpacity>
            <TouchableOpacity style={styles.secondaryBtn} onPress={() => close(new Error('cancelled'))}>
              <Text style={styles.secondaryText}>Cancel</Text>
            </TouchableOpacity>
          </View>
          <TouchableOpacity onPress={resend} disabled={state.resending}>
            <Text style={styles.resendText}>{state.resending ? 'Resending…' : 'Resend OTP'}</Text>
          </TouchableOpacity>
        </View>
      </View>
    </Modal>
  ) : null;

  return { open, gate, close };
}

// ── Enter-only dialog (code already delivered elsewhere) ─────────────────────
export default function OtpCodeModal({ visible, onClose, onSubmit, title = 'Enter OTP', hint = 'An OTP has been sent. Enter it to continue.' }) {
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  if (!visible) return null;

  const submit = async () => {
    if (!code.trim() || busy) return;
    setBusy(true);
    try {
      await onSubmit(code.trim());
    } finally {
      setBusy(false);
      setCode('');
    }
  };

  return (
    <Modal visible transparent animationType="fade" onRequestClose={onClose}>
      <View style={styles.overlay}>
        <View style={styles.card}>
          <Text style={styles.title}>{title}</Text>
          <Text style={styles.hint}>{hint}</Text>
          <TextInput
            style={styles.input}
            value={code}
            onChangeText={setCode}
            placeholder="Enter OTP"
            keyboardType="numeric"
            maxLength={10}
            autoFocus
            onSubmitEditing={submit}
          />
          <View style={styles.row}>
            <TouchableOpacity style={styles.primaryBtn} onPress={submit} disabled={busy}>
              {busy ? <ActivityIndicator color="#fff" /> : <Text style={styles.primaryText}>Verify</Text>}
            </TouchableOpacity>
            <TouchableOpacity style={styles.secondaryBtn} onPress={onClose}>
              <Text style={styles.secondaryText}>Cancel</Text>
            </TouchableOpacity>
          </View>
        </View>
      </View>
    </Modal>
  );
}
