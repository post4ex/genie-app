// components/OtpGate.js — Centralized 2FA (Google Authenticator) & OTP Gate (Web parity)
// useOtpGate({ apiBase, token, user }) → { open, gate, close, request }
//
// Features:
// 1. Dual Authentication Pipeline:
//    - Google Authenticator (TOTP): If user has IS_TOTP_ENABLED, asks for 6-digit app code immediately (no SMS/WhatsApp spam).
//    - Stateless OTP: Fallback or default for non-2FA users via WhatsApp/Email.
// 2. Seamless Write-Token Resolution:
//    - Resolves single-use write_token on success, rejects on cancel.
// 3. Global Reusability:
//    - Used across Admin (Clients, Staff, Branches, Modes, Carriers, B2B2C, Users), BookOrder, Orders, and Uploader.

import React, { useState, useCallback, useRef } from 'react';
import {
  Modal, View, Text, TextInput, TouchableOpacity, ActivityIndicator, StyleSheet, Platform,
} from 'react-native';
import LoadingOverlay from './LoadingOverlay';

const BRAND_RED = '#9C2007';
const BRAND_GRAY = '#374151';

export const isUserTotp = (u) => {
  if (!u) return false;
  const val = u.IS_TOTP_ENABLED ?? u.is_totp_enabled;
  return val === true || val === 1 || val === 'true' || val === '1';
};

const styles = StyleSheet.create({
  overlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.55)',
    alignItems: 'center',
    justifyContent: 'center',
    padding: 20,
  },
  card: {
    width: '100%',
    maxWidth: 380,
    backgroundColor: '#fff',
    borderRadius: 16,
    padding: 22,
    ...(Platform.OS === 'web'
      ? { boxShadow: '0 20px 60px rgba(0,0,0,0.3)' }
      : {
          shadowColor: '#000',
          shadowOffset: { width: 0, height: 10 },
          shadowOpacity: 0.25,
          shadowRadius: 20,
          elevation: 10,
        }),
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 6,
  },
  title: {
    fontSize: 16,
    fontWeight: '800',
    color: '#111827',
  },
  badge: {
    fontSize: 10,
    fontWeight: '700',
    paddingHorizontal: 7,
    paddingVertical: 3,
    borderRadius: 6,
    textTransform: 'uppercase',
  },
  badgeGAuth: {
    backgroundColor: '#eff6ff',
    color: '#2563eb',
    borderWidth: 1,
    borderColor: '#bfdbfe',
  },
  badgeOtp: {
    backgroundColor: '#ecfdf5',
    color: '#059669',
    borderWidth: 1,
    borderColor: '#a7f3d0',
  },
  hint: {
    fontSize: 12,
    color: '#6b7280',
    marginBottom: 14,
    lineHeight: 17,
  },
  msgBox: {
    padding: 10,
    borderRadius: 8,
    marginBottom: 12,
  },
  msgText: {
    fontSize: 12,
    fontWeight: '600',
    textAlign: 'center',
  },
  msgError: {
    backgroundColor: '#fef2f2',
    color: '#b91c1c',
    borderWidth: 1,
    borderColor: '#fecaca',
  },
  msgSuccess: {
    backgroundColor: '#ecfdf5',
    color: '#047857',
    borderWidth: 1,
    borderColor: '#a7f3d0',
  },
  inputWrap: {
    marginBottom: 16,
  },
  inputLabel: {
    fontSize: 11,
    fontWeight: '700',
    color: '#4b5563',
    textTransform: 'uppercase',
    letterSpacing: 0.5,
    marginBottom: 6,
  },
  input: {
    borderWidth: 1.5,
    borderColor: '#d1d5db',
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 12,
    fontSize: 20,
    letterSpacing: 8,
    textAlign: 'center',
    fontWeight: '700',
    color: '#111827',
    backgroundColor: '#f9fafb',
  },
  inputFocused: {
    borderColor: BRAND_RED,
    backgroundColor: '#fff',
  },
  buttonRow: {
    flexDirection: 'row',
    gap: 10,
  },
  primaryBtn: {
    flex: 1,
    backgroundColor: BRAND_RED,
    borderRadius: 10,
    paddingVertical: 12,
    alignItems: 'center',
    justifyContent: 'center',
    flexDirection: 'row',
    gap: 6,
  },
  primaryText: {
    color: '#fff',
    fontWeight: '700',
    fontSize: 14,
  },
  secondaryBtn: {
    borderRadius: 10,
    paddingVertical: 12,
    paddingHorizontal: 16,
    backgroundColor: '#f3f4f6',
    alignItems: 'center',
    justifyContent: 'center',
  },
  secondaryText: {
    color: BRAND_GRAY,
    fontSize: 13,
    fontWeight: '600',
  },
  resendWrap: {
    marginTop: 14,
    alignItems: 'center',
  },
  resendText: {
    color: '#4f46e5',
    fontSize: 12,
    fontWeight: '600',
    textDecorationLine: 'underline',
  },
});

async function otpFetch(apiBase, token, endpoint, payload) {
  const res = await fetch(`${apiBase}${endpoint}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
    body: JSON.stringify(payload),
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok || json.status === 'error') {
    throw new Error(json.detail || json.message || `Request failed (${res.status})`);
  }
  return json;
}

// ── Hook: full unified 2FA & OTP flow ────────────────────────────────────────
export function useOtpGate({ apiBase, token, user }) {
  const [state, setState] = useState(null);
  const [code, setCode] = useState('');
  const [infoMsg, setInfoMsg] = useState('');
  const resolvers = useRef(null);

  const close = useCallback((err) => {
    if (resolvers.current) {
      const { resolve, reject } = resolvers.current;
      resolvers.current = null;
      if (err) reject(err);
      else resolve(null);
    }
    setState(null);
    setCode('');
    setInfoMsg('');
  }, []);

  const open = useCallback((otpType, identifier, title = null, options = {}) => {
    return new Promise((resolve, reject) => {
      resolvers.current = { resolve, reject };
      setCode('');
      setInfoMsg('');

      const targetUser = options.user || user;
      const isGAuth = options.isTotp !== undefined ? Boolean(options.isTotp) : isUserTotp(targetUser);

      const defaultTitle = isGAuth ? 'Confirm with Authenticator App' : 'Confirm with OTP';
      const defaultHint = isGAuth
        ? 'Enter the 6-digit code from Google Authenticator.'
        : 'An OTP has been sent to your email & WhatsApp.';

      setState({
        otpType,
        identifier,
        title: title || defaultTitle,
        hint: defaultHint,
        isGAuth,
        error: '',
        busy: false,
        resending: false,
        customSend: options.customSend || null,
        customVerify: options.customVerify || null,
      });

      // If user does NOT have GAuth, trigger send immediately
      if (!isGAuth) {
        (async () => {
          try {
            if (options.customSend) {
              await options.customSend();
            } else {
              await otpFetch(apiBase, token, '/api/otp/send', {
                otp_type: otpType,
                identifier,
                extra_vars: options.extra_vars,
              });
            }
          } catch (e) {
            setState((s) => (s ? { ...s, error: e.message } : s));
          }
        })();
      }
    });
  }, [apiBase, token, user]);

  const submit = useCallback(async (customCode = null) => {
    const codeToVerify = String(customCode || code).replace(/\s+/g, '').trim();
    if (!state || !codeToVerify) return;

    setState((s) => ({ ...s, busy: true, error: '' }));
    try {
      let result;
      if (state.customVerify) {
        result = await state.customVerify(codeToVerify);
      } else {
        result = await otpFetch(apiBase, token, '/api/otp/verify', {
          otp_type: state.otpType,
          identifier: state.identifier,
          code: codeToVerify,
        });
      }

      const writeToken = result?.write_token || result?.token || result;
      const { resolve } = resolvers.current || {};
      resolvers.current = null;
      setState(null);
      setCode('');
      setInfoMsg('');
      if (resolve) resolve(writeToken);
    } catch (e) {
      setState((s) => ({ ...s, busy: false, error: e.message }));
      setCode('');
    }
  }, [state, code, apiBase, token]);

  const resend = useCallback(async () => {
    if (!state) return;
    setState((s) => ({ ...s, resending: true, error: '' }));
    try {
      if (state.customSend) {
        await state.customSend(true);
      } else {
        await otpFetch(apiBase, token, '/api/otp/send', {
          otp_type: state.otpType,
          identifier: state.identifier,
        });
      }
      setState((s) => ({
        ...s,
        resending: false,
        isGAuth: false,
        hint: 'An OTP has been sent to your email & WhatsApp.',
      }));
      setInfoMsg('OTP sent to your email & WhatsApp.');
    } catch (e) {
      setState((s) => ({ ...s, resending: false, error: e.message }));
    }
  }, [state, apiBase, token]);

  const handleCodeChange = (val) => {
    const cleaned = val.replace(/[^\d]/g, '').slice(0, 10);
    setCode(cleaned);
    if (state?.error) {
      setState((s) => (s ? { ...s, error: '' } : s));
    }
  };

  const gate = state ? (
    <Modal visible transparent animationType="fade" onRequestClose={() => close(new Error('cancelled'))}>
      <View style={styles.overlay}>
        <View style={styles.card}>
          <View style={styles.headerRow}>
            <Text style={styles.title}>{state.title}</Text>
            <Text style={[styles.badge, state.isGAuth ? styles.badgeGAuth : styles.badgeOtp]}>
              {state.isGAuth ? '2FA / GAuth' : 'SMS / Email'}
            </Text>
          </View>
          <Text style={styles.hint}>{state.hint}</Text>

          {state.error ? (
            <View style={[styles.msgBox, styles.msgError]}>
              <Text style={[styles.msgText, { color: '#b91c1c' }]}>{state.error}</Text>
            </View>
          ) : null}

          {infoMsg ? (
            <View style={[styles.msgBox, styles.msgSuccess]}>
              <Text style={[styles.msgText, { color: '#047857' }]}>{infoMsg}</Text>
            </View>
          ) : null}

          <View style={styles.inputWrap}>
            <Text style={styles.inputLabel}>
              {state.isGAuth ? '6-Digit Authenticator Code' : '6-Digit OTP'}
            </Text>
            <TextInput
              style={styles.input}
              value={code}
              onChangeText={handleCodeChange}
              placeholder="000000"
              placeholderTextColor="#9ca3af"
              keyboardType="numeric"
              maxLength={10}
              autoFocus
              onSubmitEditing={() => submit()}
            />
          </View>

          <View style={styles.buttonRow}>
            <TouchableOpacity
              style={styles.primaryBtn}
              onPress={() => submit()}
              disabled={state.busy || !code.trim()}
            >
              {state.busy ? (
                <ActivityIndicator color="#fff" size="small" />
              ) : (
                <Text style={styles.primaryText}>Verify &amp; Continue</Text>
              )}
            </TouchableOpacity>
            <TouchableOpacity
              style={styles.secondaryBtn}
              onPress={() => close(new Error('cancelled'))}
              disabled={state.busy}
            >
              <Text style={styles.secondaryText}>Cancel</Text>
            </TouchableOpacity>
          </View>

          <TouchableOpacity style={styles.resendWrap} onPress={resend} disabled={state.resending || state.busy}>
            <Text style={styles.resendText}>
              {state.resending
                ? 'Sending OTP…'
                : state.isGAuth
                ? 'Send OTP to WhatsApp instead'
                : 'Resend OTP'}
            </Text>
          </TouchableOpacity>
        </View>
      </View>
    </Modal>
  ) : null;

  return { open, gate, close, submit };
}

// ── Enter-only dialog (code already delivered elsewhere) ─────────────────────
export default function OtpCodeModal({
  visible,
  onClose,
  onSubmit,
  title = 'Enter OTP',
  hint = 'An OTP has been sent. Enter it to continue.',
  isGAuth = false,
}) {
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  if (!visible) return null;

  const handleSubmit = async () => {
    if (!code.trim() || busy) return;
    setBusy(true);
    setError('');
    try {
      await onSubmit(code.trim());
      setCode('');
    } catch (e) {
      setError(e.message || 'Verification failed');
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal visible transparent animationType="fade" onRequestClose={onClose}>
      <View style={styles.overlay}>
        <View style={styles.card}>
          <View style={styles.headerRow}>
            <Text style={styles.title}>{title}</Text>
            <Text style={[styles.badge, isGAuth ? styles.badgeGAuth : styles.badgeOtp]}>
              {isGAuth ? '2FA' : 'OTP'}
            </Text>
          </View>
          <Text style={styles.hint}>{hint}</Text>

          {error ? (
            <View style={[styles.msgBox, styles.msgError]}>
              <Text style={[styles.msgText, { color: '#b91c1c' }]}>{error}</Text>
            </View>
          ) : null}

          <View style={styles.inputWrap}>
            <Text style={styles.inputLabel}>
              {isGAuth ? 'Authenticator Code' : 'OTP Code'}
            </Text>
            <TextInput
              style={styles.input}
              value={code}
              onChangeText={(v) => {
                setCode(v.replace(/[^\d]/g, '').slice(0, 10));
                setError('');
              }}
              placeholder="000000"
              placeholderTextColor="#9ca3af"
              keyboardType="numeric"
              maxLength={10}
              autoFocus
              onSubmitEditing={handleSubmit}
            />
          </View>

          <View style={styles.buttonRow}>
            <TouchableOpacity
              style={styles.primaryBtn}
              onPress={handleSubmit}
              disabled={busy || !code.trim()}
            >
              {busy ? (
                <ActivityIndicator color="#fff" size="small" />
              ) : (
                <Text style={styles.primaryText}>Verify</Text>
              )}
            </TouchableOpacity>
            <TouchableOpacity style={styles.secondaryBtn} onPress={onClose} disabled={busy}>
              <Text style={styles.secondaryText}>Cancel</Text>
            </TouchableOpacity>
          </View>
          <LoadingOverlay visible={busy} text="Verifying..." />
        </View>
      </View>
    </Modal>
  );
}
