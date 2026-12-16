// components/PageHeader.js — Standardized Global Page Title & Header Component
// Provides uniform Dashboard-style branding with gradient text, underline accent bar,
// subtitle, and optional sub-view back navigation across the entire application.

import React from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { COLORS } from '../styles/theme';
import GradientText from './GradientText';
import Icon from './icons';

export const BRAND_GRADIENT = ['#9C2007', '#f59e0b'];

function PageHeader({
  title,
  subtitle,
  colors = BRAND_GRADIENT,
  onBack,
  rightAction,
  style,
  titleStyle,
  subtitleStyle,
  children,
}) {
  return (
    <View style={[styles.headerContainer, style]}>
      {onBack ? (
        <View style={styles.navRow}>
          <TouchableOpacity
            style={styles.backButton}
            onPress={onBack}
            activeOpacity={0.7}
            hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
          >
            <Icon name="chevron-left" size={16} color={colors[0] || COLORS.primary} />
          </TouchableOpacity>
          <View style={styles.navTitleCenter}>
            <GradientText colors={colors} style={[styles.navTitle, titleStyle]} numberOfLines={1}>
              {title}
            </GradientText>
            <LinearGradient
              colors={colors}
              start={{ x: 0, y: 0 }}
              end={{ x: 1, y: 1 }}
              style={styles.pageTitleBar}
            />
          </View>
          {rightAction ? (
            <View style={styles.navRightAction}>{rightAction}</View>
          ) : (
            <View style={styles.navSpacer} />
          )}
        </View>
      ) : rightAction ? (
        <View style={styles.navRow}>
          <View style={styles.navSpacer} />
          <View style={styles.navTitleCenter}>
            <GradientText colors={colors} style={[styles.navTitle, titleStyle]} numberOfLines={1}>
              {title}
            </GradientText>
            <LinearGradient
              colors={colors}
              start={{ x: 0, y: 0 }}
              end={{ x: 1, y: 1 }}
              style={styles.pageTitleBar}
            />
            {subtitle ? (
              <Text style={[styles.pageSubtitle, subtitleStyle]} numberOfLines={1}>{subtitle}</Text>
            ) : null}
          </View>
          <View style={styles.navRightAction}>{rightAction}</View>
        </View>
      ) : (
        <View style={styles.centerBlock}>
          <View style={styles.titleWrapper}>
            <GradientText colors={colors} style={[styles.pageTitle, titleStyle]}>
              {title}
            </GradientText>
            <LinearGradient
              colors={colors}
              start={{ x: 0, y: 0 }}
              end={{ x: 1, y: 1 }}
              style={styles.pageTitleBar}
            />
          </View>
          {subtitle ? (
            <Text style={[styles.pageSubtitle, subtitleStyle]}>{subtitle}</Text>
          ) : null}
        </View>
      )}
      {children}
    </View>
  );
}

const styles = StyleSheet.create({
  headerContainer: {
    marginBottom: 6,
  },
  centerBlock: {
    alignItems: 'center',
  },
  titleWrapper: {
    alignItems: 'center',
    marginBottom: 6,
  },
  pageTitle: {
    fontSize: 24,
    fontWeight: '900',
    letterSpacing: 0.5,
    textAlign: 'center',
  },
  pageTitleBar: {
    width: 46,
    height: 3,
    borderRadius: 2,
    marginTop: 8,
    alignSelf: 'center',
  },
  pageSubtitle: {
    fontSize: 12,
    color: '#64748b',
    textAlign: 'center',
    marginBottom: 14,
    paddingHorizontal: 12,
  },
  navRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 4,
    paddingVertical: 6,
    marginBottom: 10,
  },
  navTitleCenter: {
    flex: 1,
    alignItems: 'center',
  },
  navTitle: {
    fontSize: 20,
    fontWeight: '800',
    letterSpacing: 0.3,
    textAlign: 'center',
  },
  backButton: {
    width: 38,
    height: 38,
    borderRadius: 12,
    backgroundColor: '#fff',
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: '#e2e8f0',
    shadowColor: '#0f172a',
    shadowOpacity: 0.04,
    shadowRadius: 4,
    shadowOffset: { width: 0, height: 2 },
    elevation: 1,
  },
  navSpacer: {
    width: 38,
  },
  navRightAction: {
    minWidth: 38,
    alignItems: 'center',
    justifyContent: 'center',
  },
});

export default React.memo(PageHeader);
