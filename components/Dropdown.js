// components/Dropdown.js — Centralized futuristic dropdown / select field.
// A tappable field (label + current value + cool gradient chevron) that opens a
// glass option menu with the active option highlighted in a cool indigo→violet
// gradient, optional quick search for long lists, and a Close control.
//
//   <Dropdown label="SHIPMENT STATUS" value="intransit" options={STATUS_OPTIONS} onChange={setStatus} searchable />
//
// options: array of strings (value = label) OR
//          { value, label, sublabel? } — sublabel renders a muted second line
//          (e.g. branch/carrier code under its full name).
// Fully static — no Animated (crash-free pattern).

import React, { useMemo, useState } from 'react';
import { KeyboardAvoidingView, Modal, Platform, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { GradientGlyph } from './icons';
import SearchBar from './SearchBar';

const normalizeOptions = (options) => (options || []).map(o =>
  typeof o === 'string' ? { value: o, label: o } : o
);

const ACTIVE = ['#047857', '#065f46'];    // deep emerald (active option)
const GRAY = ['#94a3b8', '#94a3b8'];      // neutral chevron colour

function Dropdown({
  label,
  value,
  options = [],
  onChange,
  placeholder = 'Select',
  searchable = false,
  disabled = false,
  compact = false,
  style,
}) {
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState('');

  const opts = useMemo(() => normalizeOptions(options), [options]);
  const current = opts.find(o => o.value === value);

  const filtered = useMemo(() => {
    const needle = q.trim().toLowerCase();
    if (!needle) return opts;
    return opts.filter(o =>
      [o.label, o.sublabel, o.value].filter(Boolean).map(String).some(s => s.toLowerCase().includes(needle))
    );
  }, [opts, q]);

  const openMenu = () => { setQ(''); setOpen(true); };

  return (
    <>
      <View style={[styles.fieldWrap, style]}>
        {label ? <Text style={styles.label}>{label}</Text> : null}
        <Pressable
          onPress={disabled ? undefined : openMenu}
          disabled={disabled}
          accessibilityRole="button"
          accessibilityLabel={label ? `${label}: ${current?.label || placeholder}` : (current?.label || placeholder)}
          accessibilityState={{ disabled }}
          style={({ pressed }) => [styles.field, compact && styles.fieldCompact, disabled && styles.fieldDisabled, pressed && styles.pressed]}
        >
          <Text style={[styles.valueText, !current && styles.placeholderText]} numberOfLines={1}>
            {current ? current.label : placeholder}
          </Text>
          {/* Neutral chevron — no colour chip */}
          <GradientGlyph name="chevron-down" size={16} colors={GRAY} />
        </Pressable>
      </View>

      {open ? (
      <Modal visible={open} transparent animationType="none" statusBarTranslucent hardwareAccelerated onRequestClose={() => setOpen(false)}>
        <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : 'height'} style={styles.overlay}>
          <Pressable style={StyleSheet.absoluteFill} onPress={() => setOpen(false)} />
          <View style={styles.menu}>
            <View style={styles.menuHeader}>
              <Text style={styles.menuTitle}>{label || 'Select'}</Text>
              <Pressable
                onPress={() => setOpen(false)}
                hitSlop={8}
                style={({ pressed }) => [styles.menuClose, pressed && styles.pressed]}
                accessibilityLabel="Close dropdown"
              >
                <GradientGlyph name="close" size={15} colors={['#475569', '#64748b']} />
              </Pressable>
            </View>

            {searchable ? (
              <SearchBar
                value={q}
                onChangeText={setQ}
                placeholder="Search options…"
                hideScanner
                autoFocus
                style={styles.searchBar}
              />
            ) : null}

            <ScrollView style={styles.list} keyboardShouldPersistTaps="handled">
              {filtered.map(opt => {
                const active = opt.value === value;
                const isDisabled = Boolean(opt.disabled);
                return (
                  <Pressable
                    key={String(opt.value)}
                    disabled={isDisabled}
                    onPress={() => {
                      if (isDisabled) return;
                      if (onChange) onChange(opt.value);
                      setOpen(false);
                    }}
                    style={({ pressed }) => [
                      styles.option,
                      isDisabled && styles.optionDisabled,
                      pressed && !isDisabled && styles.pressed
                    ]}
                  >
                    {active ? (
                      <LinearGradient colors={ACTIVE} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={styles.optionActiveFill}>
                        <View style={styles.optionRow}>
                          <Text style={styles.optionLabelActive} numberOfLines={1}>{opt.label}</Text>
                          {opt.badge ? (
                            <View style={styles.badgeActive}>
                              <Text style={styles.badgeTextActive}>{opt.badge}</Text>
                            </View>
                          ) : null}
                        </View>
                        {opt.sublabel ? <Text style={styles.optionSubActive} numberOfLines={1}>{opt.sublabel}</Text> : null}
                      </LinearGradient>
                    ) : (
                      <>
                        <View style={styles.optionRow}>
                          <Text style={[styles.optionLabel, isDisabled && styles.optionLabelDisabled]} numberOfLines={1}>
                            {opt.label}
                          </Text>
                          {opt.badge ? (
                            <View style={[styles.badge, isDisabled && styles.badgeDisabled]}>
                              <Text style={[styles.badgeText, isDisabled && styles.badgeTextDisabled]}>{opt.badge}</Text>
                            </View>
                          ) : null}
                          {isDisabled && !opt.badge ? (
                            <View style={styles.badgeDisabled}>
                              <Text style={styles.badgeTextDisabled}>Unavailable</Text>
                            </View>
                          ) : null}
                        </View>
                        {opt.sublabel ? (
                          <Text style={[styles.optionSub, isDisabled && styles.optionSubDisabled]} numberOfLines={1}>
                            {opt.sublabel}
                          </Text>
                        ) : null}
                      </>
                    )}
                  </Pressable>
                );
              })}
              {filtered.length === 0 ? <Text style={styles.emptyText}>No options match “{q}”</Text> : null}
            </ScrollView>
          </View>
        </KeyboardAvoidingView>
      </Modal>
      ) : null}
    </>
  );
}

const styles = StyleSheet.create({
  fieldWrap: {},
  label: {
    fontSize: 10,
    fontWeight: '800',
    color: '#64748b',
    letterSpacing: 1,
    marginBottom: 5,
  },
  fieldDisabled: {},
  fieldCompact: {
    minHeight: 40,
  },
  field: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
    minHeight: 46,
    backgroundColor: '#ffffff',
    borderRadius: 13,
    borderWidth: 1.5,
    borderColor: '#94a3b8',
    borderStyle: 'solid',
    paddingLeft: 13,
    paddingRight: 8,
    ...(Platform.OS === 'web'
      ? { boxShadow: '0px 1px 3px rgba(15, 23, 42, 0.04), 0px 4px 14px rgba(15, 23, 42, 0.05)' }
      : {
          shadowColor: '#0f172a',
          shadowOpacity: 0.06,
          shadowRadius: 8,
          shadowOffset: { width: 0, height: 3 },
          elevation: 2,
        }),
  },
  valueText: {
    flex: 1,
    fontSize: 13,
    fontWeight: '700',
    color: '#0f172a',
  },
  placeholderText: {
    color: '#94a3b8',
    fontWeight: '600',
  },

  pressed: { opacity: 0.7 },

  // ── Menu ──
  overlay: {
    flex: 1,
    backgroundColor: 'rgba(15, 23, 42, 0.45)',
    alignItems: 'center',
    justifyContent: 'center',
    padding: 20,
  },
  menu: {
    width: '100%',
    maxWidth: 380,
    maxHeight: 440,
    backgroundColor: '#ffffff',
    borderRadius: 18,
    overflow: 'hidden',
    ...(Platform.OS === 'web'
      ? { boxShadow: '0px 10px 40px rgba(15, 23, 42, 0.18)' }
      : {
          shadowColor: '#0f172a',
          shadowOpacity: 0.2,
          shadowRadius: 24,
          shadowOffset: { width: 0, height: 10 },
          elevation: 12,
        }),
  },
  menuHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingTop: 14,
    paddingBottom: 10,
    borderBottomWidth: 1,
    borderBottomColor: '#f1f5f9',
  },
  menuTitle: {
    fontSize: 14,
    fontWeight: '800',
    color: '#1e293b',
    letterSpacing: 0.3,
  },
  menuClose: {
    width: 28,
    height: 28,
    borderRadius: 14,
    backgroundColor: '#f1f5f9',
    alignItems: 'center',
    justifyContent: 'center',
  },
  searchBar: {
    margin: 12,
    marginBottom: 6,
  },
  list: {
    paddingHorizontal: 12,
    paddingBottom: 12,
  },
  option: {
    borderRadius: 12,
    paddingHorizontal: 13,
    paddingVertical: 11,
    marginTop: 4,
  },
  optionActiveFill: {
    borderRadius: 12,
    paddingHorizontal: 13,
    paddingVertical: 11,
  },
  optionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  optionDisabled: {
    opacity: 0.5,
    backgroundColor: '#f8fafc',
  },
  optionLabel: {
    flex: 1,
    fontSize: 13,
    fontWeight: '700',
    color: '#1e293b',
  },
  optionLabelDisabled: {
    color: '#94a3b8',
  },
  optionLabelActive: {
    flex: 1,
    fontSize: 13,
    fontWeight: '800',
    color: '#ffffff',
  },
  optionSub: {
    fontSize: 10.5,
    fontWeight: '600',
    color: '#94a3b8',
    marginTop: 2,
  },
  optionSubDisabled: {
    color: '#cbd5e1',
  },
  optionSubActive: {
    fontSize: 10.5,
    fontWeight: '600',
    color: 'rgba(255, 255, 255, 0.8)',
    marginTop: 2,
  },
  badge: {
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: 6,
    backgroundColor: '#eff6ff',
    borderWidth: 1,
    borderColor: '#bfdbfe',
  },
  badgeActive: {
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: 6,
    backgroundColor: 'rgba(255, 255, 255, 0.25)',
  },
  badgeDisabled: {
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: 6,
    backgroundColor: '#f1f5f9',
    borderColor: '#e2e8f0',
  },
  badgeText: {
    fontSize: 9.5,
    fontWeight: '800',
    color: '#2563eb',
    letterSpacing: 0.3,
  },
  badgeTextActive: {
    fontSize: 9.5,
    fontWeight: '800',
    color: '#ffffff',
    letterSpacing: 0.3,
  },
  badgeTextDisabled: {
    fontSize: 9.5,
    fontWeight: '700',
    color: '#94a3b8',
  },
  emptyText: {
    fontSize: 12,
    fontWeight: '600',
    color: '#94a3b8',
    textAlign: 'center',
    paddingVertical: 18,
  },
});

export default React.memo(Dropdown);
