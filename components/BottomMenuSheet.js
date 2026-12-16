import React, { useRef, useEffect, useState } from 'react';
import {
  StyleSheet, View, TouchableOpacity, Platform, Animated, Keyboard,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { GradientIcon } from './icons';

// Bottom-bar tabs in display order (index = position in the pill bar)
const TABS = [
  { key: 'orders', icon: 'orders' },
  { key: 'uploader', icon: 'upload' },
  { key: 'status', icon: 'status' },
  { key: 'book', icon: 'book' },
  { key: 'vault', icon: 'vault' },
  { key: 'scan', icon: 'scan' },
  { key: 'menu', icon: 'menu' },
];

// Icon that springs to full size when active, shrinks slightly when idle.
function TabIcon({ active, name, size, iconSize }) {
  const scale = useRef(new Animated.Value(active ? 1 : 0.92)).current;

  useEffect(() => {
    scale.stopAnimation();
    Animated.spring(scale, {
      toValue: active ? 1 : 0.92,
      useNativeDriver: true,
      friction: 5,
      tension: 160,
    }).start();
  }, [active, scale]);

  return (
    <Animated.View style={{ transform: [{ scale }] }}>
      <GradientIcon name={name} size={size} iconSize={iconSize} />
    </Animated.View>
  );
}

// Floating pill shadow — web uses boxShadow, native uses elevation
const floatingShadow = Platform.OS === 'web'
  ? { boxShadow: '0px 6px 20px rgba(15, 23, 42, 0.12)' }
  : {
      shadowColor: '#0f172a',
      shadowOpacity: 0.12,
      shadowRadius: 12,
      shadowOffset: { width: 0, height: 5 },
      elevation: 8,
    };

function BottomMenuSheet({ activeTab, onNavigate }) {
  const insets = useSafeAreaInsets();
  const [barWidth, setBarWidth] = useState(0);
  const [keyboardOpen, setKeyboardOpen] = useState(false);
  const indicatorAnim = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    const showEv = Platform.OS === 'ios' ? 'keyboardWillShow' : 'keyboardDidShow';
    const hideEv = Platform.OS === 'ios' ? 'keyboardWillHide' : 'keyboardDidHide';
    const s = Keyboard.addListener(showEv, () => setKeyboardOpen(true));
    const h = Keyboard.addListener(hideEv, () => setKeyboardOpen(false));
    return () => {
      s.remove();
      h.remove();
    };
  }, []);

  // Active tab index for the sliding pill (-1 when on Dashboard / off-bar screen)
  const activeIndex = TABS.findIndex((t) => t.key === activeTab);

  useEffect(() => {
    if (activeIndex < 0) return;
    indicatorAnim.stopAnimation();
    Animated.spring(indicatorAnim, {
      toValue: activeIndex,
      useNativeDriver: true,
      friction: 8,
      tension: 90,
    }).start();
  }, [activeIndex, indicatorAnim]);

  if (keyboardOpen) return null;

  return (
    <View style={[styles.container, { marginBottom: Math.max(insets.bottom + 6, 12) }]}>
      {/* ── 6-Tab Bottom Navigation Bar ── */}
      <View style={styles.bottomBar}>
        <View
          style={styles.tabsRow}
          onLayout={(e) => setBarWidth(e.nativeEvent.layout.width)}
        >
          {/* Sliding active-pill behind the selected icon */}
          {barWidth > 0 && activeIndex >= 0 && (
            <Animated.View
              style={[
                styles.activePill,
                {
                  width: (barWidth / TABS.length) * 0.62,
                  left: (barWidth / TABS.length) * 0.19,
                  transform: [
                    {
                      translateX: indicatorAnim.interpolate({
                        inputRange: [0, TABS.length - 1],
                        outputRange: [0, (barWidth / TABS.length) * (TABS.length - 1)],
                      }),
                    },
                  ],
                },
              ]}
            />
          )}

          {TABS.map((tab) => (
            <TouchableOpacity
              key={tab.key}
              style={styles.tabItem}
              delayPressIn={0}
              activeOpacity={0.7}
              onPress={() => onNavigate(tab.key)}
              accessibilityRole="tab"
              accessibilityState={{ selected: activeTab === tab.key }}
              accessibilityLabel={tab.key}
            >
              <TabIcon active={activeTab === tab.key} name={tab.icon} size={34} iconSize={15} />
            </TouchableOpacity>
          ))}
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    marginHorizontal: 14,
    borderRadius: 24,
  },
  bottomBar: {
    backgroundColor: '#ffffff',
    borderRadius: 24,
    borderWidth: 1,
    borderColor: '#e2e8f0',
    paddingTop: 8,
    paddingBottom: 6,
    overflow: 'hidden',
    ...floatingShadow,
  },
  tabsRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  tabItem: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 6,
  },
  activePill: {
    position: 'absolute',
    top: 6,
    height: 34,
    borderRadius: 17,
    backgroundColor: 'rgba(100, 116, 139, 0.12)',
    borderWidth: 1,
    borderColor: 'rgba(100, 116, 139, 0.10)',
  },
});

export default React.memo(BottomMenuSheet);
