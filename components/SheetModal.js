import React, { useEffect, useState } from 'react';
import {
  Keyboard, KeyboardAvoidingView, Modal, Platform, Pressable, ScrollView,
  StyleSheet, Text, TouchableOpacity, View, useWindowDimensions,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import GradientText from './GradientText';
import { GradientGlyph } from './icons';

const DEFAULT_GRAD = ['#9C2007', '#f59e0b'];

export default function SheetModal({
  visible = false,
  onClose,
  title = '',
  subtitle = '',
  icon = 'plus',
  colors = DEFAULT_GRAD,
  footer = null,
  children,
}) {
  const insets = useSafeAreaInsets();
  const { height: winHeight } = useWindowDimensions();
  const [keyboardHeight, setKeyboardHeight] = useState(0);
  const keyboardOpen = keyboardHeight > 0;

  useEffect(() => {
    if (!visible) {
      setKeyboardHeight(0);
      return undefined;
    }
    const showEvent = Platform.OS === 'ios' ? 'keyboardWillShow' : 'keyboardDidShow';
    const hideEvent = Platform.OS === 'ios' ? 'keyboardWillHide' : 'keyboardDidHide';
    const showSub = Keyboard.addListener(showEvent, (e) => setKeyboardHeight(e?.endCoordinates?.height || 260));
    const hideSub = Keyboard.addListener(hideEvent, () => setKeyboardHeight(0));
    return () => {
      showSub.remove();
      hideSub.remove();
    };
  }, [visible]);

  if (!visible) return null;

  const androidSheetHeight = keyboardOpen
    ? Math.max(240, Math.min(winHeight * 0.9, winHeight - keyboardHeight - Math.max(insets.top, 20)))
    : undefined;

  return (
    <Modal visible animationType="slide" transparent statusBarTranslucent onRequestClose={onClose}>
      <View
        style={[
          styles.overlay,
          Platform.OS === 'android' && keyboardOpen
            ? { paddingBottom: keyboardHeight, paddingTop: Math.max(insets.top, 20) }
            : null,
        ]}
      >
        <Pressable
          style={styles.backdrop}
          onPress={onClose}
          accessibilityLabel="Dismiss modal backdrop"
        />
        <KeyboardAvoidingView
          behavior={Platform.OS === 'ios' ? 'padding' : undefined}
          style={[
            styles.sheetContainer,
            Platform.OS === 'android' && keyboardOpen && androidSheetHeight
              ? { height: '100%', maxHeight: androidSheetHeight, flexShrink: 1 }
              : null,
          ]}
        >
          <View style={[styles.sheet, { paddingBottom: keyboardOpen ? 4 : Math.max(insets.bottom, 12) }]}>
            <View style={styles.header}>
              <View style={styles.headerTitleRow}>
                <GradientGlyph name={icon} size={20} colors={colors} />
                <View style={{ flexShrink: 1 }}>
                  <GradientText colors={colors} style={styles.title}>{title}</GradientText>
                  {subtitle ? <Text style={styles.subtitle}>{subtitle}</Text> : null}
                </View>
              </View>
              <TouchableOpacity style={styles.closeBtn} onPress={onClose} accessibilityLabel="Close">
                <Text style={styles.closeBtnText}>✕</Text>
              </TouchableOpacity>
            </View>

            <ScrollView
              style={styles.body}
              keyboardShouldPersistTaps="handled"
              automaticallyAdjustKeyboardInsets
              contentContainerStyle={{ paddingBottom: keyboardOpen ? 28 : 24, gap: 10 }}
            >
              {children}
              {footer && keyboardOpen ? <View style={styles.inlineFooter}>{footer}</View> : null}
            </ScrollView>

            {footer && !keyboardOpen ? <View style={styles.footer}>{footer}</View> : null}
          </View>
        </KeyboardAvoidingView>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  overlay: {
    flex: 1,
    backgroundColor: 'rgba(15, 23, 42, 0.55)',
    justifyContent: 'flex-end',
    alignItems: 'center',
    width: '100%',
  },
  backdrop: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: 'transparent',
  },
  sheetContainer: {
    width: '100%',
    height: '90%',
    alignItems: 'center',
    justifyContent: 'flex-end',
  },
  sheet: {
    width: '100%',
    maxWidth: Platform.OS === 'web' ? 760 : '100%',
    height: '100%',
    backgroundColor: '#ffffff',
    borderTopLeftRadius: 18,
    borderTopRightRadius: 18,
    alignSelf: 'center',
    overflow: 'hidden',
    ...(Platform.OS === 'web'
      ? { boxShadow: '0px -4px 24px rgba(0, 0, 0, 0.18)' }
      : { shadowColor: '#000', shadowOffset: { width: 0, height: -4 }, shadowOpacity: 0.18, shadowRadius: 24, elevation: 12 }),
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 18,
    paddingVertical: 14,
    borderBottomWidth: 1,
    borderBottomColor: '#e2e8f0',
    backgroundColor: '#f8fafc',
    borderTopLeftRadius: 18,
    borderTopRightRadius: 18,
  },
  headerTitleRow: { flexDirection: 'row', alignItems: 'center', gap: 10, flex: 1, marginRight: 8 },
  title: { fontSize: 16, fontWeight: '900' },
  subtitle: { fontSize: 11, color: '#64748b', marginTop: 1 },
  closeBtn: {
    width: 30,
    height: 30,
    borderRadius: 15,
    backgroundColor: '#e2e8f0',
    alignItems: 'center',
    justifyContent: 'center',
  },
  closeBtnText: { color: '#475569', fontSize: 14, fontWeight: '800' },
  body: { flex: 1, paddingHorizontal: 16, paddingTop: 14 },
  footer: {
    flexDirection: 'row',
    gap: 8,
    paddingHorizontal: 16,
    paddingTop: 10,
    borderTopWidth: 1,
    borderTopColor: '#e2e8f0',
    backgroundColor: '#fff',
  },
  inlineFooter: {
    flexDirection: 'row',
    gap: 8,
    paddingTop: 10,
    borderTopWidth: 1,
    borderTopColor: '#e2e8f0',
    marginTop: 6,
  },
});
