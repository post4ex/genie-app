import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { StyleSheet, View, Text, Image, Animated, Easing } from 'react-native';

const ICON_IMG = require('../assets/favicon.png');

const LoadingOverlayContext = createContext({
  showOverlay: () => {},
  hideOverlay: () => {},
});

export function useLoadingOverlay() {
  return useContext(LoadingOverlayContext);
}

/**
 * Web-parity loading overlay (WEBAPP/vault.html & login.html):
 * Always renders inside its parent content area (never covering Header/Footer),
 * centered vertically & horizontally, with 80x80 spinning #9C2007 ring,
 * 44x44 Genie favicon in the center, and #1e3a8a status text below.
 */
export function LoadingOverlay({ visible, text = 'Loading...' }) {
  const spinAnim = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    if (!visible) {
      spinAnim.setValue(0);
      return undefined;
    }
    const loop = Animated.loop(
      Animated.timing(spinAnim, {
        toValue: 1,
        duration: 900,
        easing: Easing.linear,
        useNativeDriver: true,
      })
    );
    loop.start();
    return () => loop.stop();
  }, [visible, spinAnim]);

  if (!visible) return null;

  const spin = spinAnim.interpolate({
    inputRange: [0, 1],
    outputRange: ['0deg', '360deg'],
  });

  return (
    <View style={styles.overlay} pointerEvents="auto">
      <View style={styles.centerBox}>
        <View style={styles.spinnerBox}>
          <Animated.View style={[styles.ring, { transform: [{ rotate: spin }] }]} />
          <View style={styles.iconCircle}>
            <Image source={ICON_IMG} style={styles.logo} resizeMode="contain" />
          </View>
        </View>
        <Text style={styles.label}>{text}</Text>
      </View>
    </View>
  );
}

export function LoadingOverlayProvider({ children, forceVisible = false, forceText = 'Loading Genie...' }) {
  const [state, setState] = useState({ visible: false, text: 'Loading...' });
  const timerRef = useRef(null);

  const showOverlay = useCallback((text = 'Loading...', timeoutMs = 6000) => {
    if (timerRef.current) clearTimeout(timerRef.current);
    setState({ visible: true, text });
    if (timeoutMs > 0) {
      timerRef.current = setTimeout(() => {
        setState({ visible: false, text: 'Loading...' });
      }, timeoutMs);
    }
  }, []);

  const hideOverlay = useCallback(() => {
    if (timerRef.current) {
      clearTimeout(timerRef.current);
      timerRef.current = null;
    }
    setState((prev) => (prev.visible ? { visible: false, text: 'Loading...' } : prev));
  }, []);

  return (
    <LoadingOverlayContext.Provider value={{ showOverlay, hideOverlay }}>
      <View style={styles.providerWrap}>
        {children}
        <LoadingOverlay
          visible={forceVisible || state.visible}
          text={forceVisible ? forceText : state.text}
        />
      </View>
    </LoadingOverlayContext.Provider>
  );
}

export default LoadingOverlay;

const styles = StyleSheet.create({
  providerWrap: {
    flex: 1,
    position: 'relative',
  },
  overlay: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    backgroundColor: 'rgba(255, 255, 255, 0.92)',
    alignItems: 'center',
    justifyContent: 'center',
    zIndex: 9999,
  },
  centerBox: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  spinnerBox: {
    width: 80,
    height: 80,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 10,
  },
  ring: {
    position: 'absolute',
    top: 0,
    left: 0,
    width: 80,
    height: 80,
    borderRadius: 40,
    borderWidth: 3,
    borderColor: 'rgba(156, 32, 7, 0.15)',
    borderTopColor: '#9C2007',
    zIndex: 1,
  },
  iconCircle: {
    width: 56,
    height: 56,
    borderRadius: 28,
    backgroundColor: '#ffffff',
    alignItems: 'center',
    justifyContent: 'center',
    zIndex: 2,
  },
  logo: {
    width: 40,
    height: 40,
  },
  label: {
    color: '#1e3a8a',
    fontSize: 12,
    fontWeight: '700',
    letterSpacing: 0.4,
    textAlign: 'center',
  },
});
