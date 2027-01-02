import React, { useState, useEffect } from 'react';
import {
  StyleSheet, Modal, View, Text, TouchableOpacity, ScrollView,
  ActivityIndicator, Alert, Linking, Platform
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import * as Updates from 'expo-updates';
import packageJson from '../package.json';
import { COLORS } from '../styles/theme';
import LoadingOverlay from './LoadingOverlay';

const CURRENT_VERSION = `v${packageJson.version}`;

const _parseVer = (v) => String(v || '').replace(/^v/i, '').split('.').map((n) => parseInt(n, 10) || 0);
const _isNewerVersion = (candidate, current) => {
  const a = _parseVer(candidate);
  const b = _parseVer(current);
  const len = Math.max(a.length, b.length, 3);
  for (let i = 0; i < len; i++) {
    const av = a[i] || 0;
    const bv = b[i] || 0;
    if (av !== bv) return av > bv;
  }
  return false;
};

// Updates History / Changelog Timeline
const UPDATE_HISTORY = [
  {
    version: 'v1.2.153',
    date: '02 Jan 2027',
    type: 'OTA Update',
    tagColor: '#3b82f6',
    tagBg: '#dbeafe',
    changes: [
      "feat(tracking,b2b2c): add track-contacts extractor, call action, and auto city suffix on new contacts [ota]",
    ],
  },
  {
    version: 'v1.2.152',
    date: '02 Jan 2027',
    type: 'OTA Update',
    tagColor: '#3b82f6',
    tagBg: '#dbeafe',
    changes: [
      "feat(orders): add WhatsApp PDF bundle selector modal and FrightZero option [ota]",
    ],
  },
  {
    version: 'v1.2.151',
    date: '02 Jan 2027',
    type: 'OTA Update',
    tagColor: '#3b82f6',
    tagBg: '#dbeafe',
    changes: [
      "feat(notifs,docgen): sync app badge count with unread notifications and update packing slip layout [ota]",
    ],
  },
  {
    version: 'v1.2.150',
    date: '01 Jan 2027',
    type: 'Native & OTA Release',
    tagColor: '#16a34a',
    tagBg: '#dcfce7',
    changes: [
      "fix(android): add react-native-worklets peer dep required by react-native-reanimated 4.7",
    ],
  },
  {
    version: 'v1.2.149',
    date: '01 Jan 2027',
    type: 'Native & OTA Release',
    tagColor: '#16a34a',
    tagBg: '#dcfce7',
    changes: [
      "feat(deps,uploader): add native Expo/RN deps and bake crop+filter on WebView canvas",
    ],
  },
  {
    version: 'v1.2.148',
    date: '01 Jan 2027',
    type: 'OTA Update',
    tagColor: '#3b82f6',
    tagBg: '#dbeafe',
    changes: [
      "fix(uploader): wait for exact FilterImage layout before captureRef to avoid white border [ota]",
    ],
  },
  {
    version: 'v1.2.147',
    date: '01 Jan 2027',
    type: 'OTA Update',
    tagColor: '#3b82f6',
    tagBg: '#dbeafe',
    changes: [
      "fix(docgen,pdf,orders): tighten packing slip A4 layout, dedupe address, fallback box/product data [ota]",
    ],
  },
  {
    version: 'v1.2.146',
    date: '01 Jan 2027',
    type: 'OTA Update',
    tagColor: '#3b82f6',
    tagBg: '#dbeafe',
    changes: [
      "fix(docgen,pdf): improve packing slip print pagination and PDF margins [ota]",
    ],
  },
  {
    version: 'v1.2.145',
    date: '01 Jan 2027',
    type: 'OTA Update',
    tagColor: '#3b82f6',
    tagBg: '#dbeafe',
    changes: [
      "feat(status): add OffLoad & Out for Pickup statuses and reuse BarcodeScanModal in uploader [ota]",
    ],
  },
  {
    version: 'v1.2.144',
    date: '31 Dec 2026',
    type: 'OTA Update',
    tagColor: '#3b82f6',
    tagBg: '#dbeafe',
    changes: [
      "feat(docgen): default 4up-portrait labels, update print templates, add Label & Docs+Box buttons [ota]",
    ],
  },
  {
    version: 'v1.2.143',
    date: '31 Dec 2026',
    type: 'Native & OTA Release',
    tagColor: '#16a34a',
    tagBg: '#dcfce7',
    changes: [
      "wa: auto-check consignee when client B2B2C_TYPE is CONSIGNEE",
    ],
  },
  {
    version: 'v1.2.142',
    date: '31 Dec 2026',
    type: 'Native & OTA Release',
    tagColor: '#16a34a',
    tagBg: '#dcfce7',
    changes: [
      "wa: external consignor checkbox rule & assign carrier group-first defaults",
    ],
  },
  {
    version: 'v1.2.141',
    date: '31 Dec 2026',
    type: 'Native & OTA Release',
    tagColor: '#16a34a',
    tagBg: '#dcfce7',
    changes: [
      "wa: sync booking/uploader checkboxes by WP_GROUP, old date, edit mode, topay/cod",
    ],
  },
  {
    version: 'v1.2.140',
    date: '31 Dec 2026',
    type: 'OTA Update',
    tagColor: '#3b82f6',
    tagBg: '#dbeafe',
    changes: [
      "fix(ledger): stale empty copy, TB print fields, TOPAY case, unbill payload, dynamic FY & docs [ota]",
    ],
  },
  {
    version: 'v1.2.139',
    date: '31 Dec 2026',
    type: 'OTA Update',
    tagColor: '#3b82f6',
    tagBg: '#dbeafe',
    changes: [
      "fix(aggregators): decouple preview/warehouse/balance calls and show balance errors [ota]",
    ],
  },
  {
    version: 'v1.2.138',
    date: '30 Dec 2026',
    type: 'Native & OTA Release',
    tagColor: '#16a34a',
    tagBg: '#dcfce7',
    changes: [
      "fix(aggregators): add 15s timeout and decouple preview/warehouse/balance init",
    ],
  },
  {
    version: 'v1.2.136',
    date: '30 Dec 2026',
    type: 'OTA Update',
    tagColor: '#3b82f6',
    tagBg: '#dbeafe',
    changes: [
      "Align AssignCarrierModal and aggregator panels with app theme & Button system",
      "Pass user prop through App -> StatusUpdateScreen -> AssignCarrierModal for 2FA/TOTP (useOtpGate)",
      "Fix OTP cancel error handling and add close timer cleanup in AssignCarrierModal",
      "Auto-update CHANGELOG.md and AboutAppPanel history in GitHub Actions workflow",
    ],
  },
  {
    version: 'v1.2.1',
    date: '13 Aug 2026',
    type: 'Native & OTA Release',
    tagColor: '#0284c7',
    tagBg: '#e0f2fe',
    changes: [
      'Assign Carrier mobile screen flow: Tile ➔ List ➔ Pane navigation',
      'Uploads Viewer max-fit layout bounded strictly between Header and Footer',
      'In-app PDF viewer integration via react-native-webview',
      'Native in-app downloads without external browser redirects',
      'Direct 📥 Save action button in viewer header bar',
    ],
  },
  {
    version: 'v1.2.0',
    date: '13 Aug 2026',
    type: 'Native & OTA Release',
    tagColor: '#16a34a',
    tagBg: '#dcfce7',
    changes: [
      'Interactive Status Update modal with Primary & Sub-Status dropdowns',
      'Contact person, attempt day, payment collection & remarks capture',
      'Navigation toolbar update: Uploader in bottom bar, Track in header',
      'Assign Carrier mobile back navigation (‹ Back to Shipments List)',
      'Notification badge count read & clear persistence to PostgreSQL',
      'Uploader header & control bar natural scrolling optimization',
    ],
  },
  {
    version: 'v1.0.11',
    date: '11 Aug 2026',
    type: 'OTA Update',
    tagColor: '#3b82f6',
    tagBg: '#dbeafe',
    changes: [
      'Fixed SQLite date parsing to restore all 732 orders',
      'Enabled automatic 5-minute background count audit & parity recovery',
      'Instant Over-The-Air bundle auto-update without re-installing APK',
    ],
  },
  {
    version: 'v1.0.9',
    date: '11 Aug 2026',
    type: 'Native & OTA',
    tagColor: '#16a34a',
    tagBg: '#dcfce7',
    changes: [
      'Sub-second SQLite batch upsert optimization (bulk Map pre-fetching)',
      'Mobile AppState foreground resume event catch-up listener',
      'Periodic 5-minute client parity audit & targeted recovery',
      'Dynamic versioning alignment from package.json manifest',
    ],
  },
  {
    version: 'v1.0.8',
    date: '11 Aug 2026',
    type: 'Native Replica',
    tagColor: '#2563eb',
    tagBg: '#dbeafe',
    changes: [
      'Durable expo-sqlite native database engine (genie_replica.db)',
      '1-minute overlap safety net catch-up integration',
      'Account-scoped multi-user cache protection & instant rendering',
      'Aligned SHIPMENTS primary key field to id across backend & frontend',
    ],
  },
  {
    version: 'v1.0.3',
    date: '10 Aug 2026',
    type: 'Native & OTA',
    tagColor: '#64748b',
    tagBg: '#f1f5f9',
    changes: [
      'High-resolution Genie app launcher icons & splash branding',
      'Integrated GitHub Releases live API update checker',
      'Notification-style About App panel with changelog timeline',
      'Direct 1-tap APK downloader from GitHub Releases',
    ],
  },
];

export default function AboutAppPanel({ visible, onClose }) {
  const insets = useSafeAreaInsets();
  const [checking, setChecking] = useState(false);
  const [latestRelease, setLatestRelease] = useState(null);
  const [latestOtaVersion, setLatestOtaVersion] = useState(null);
  const [liveHistory, setLiveHistory] = useState([]);
  const [statusMsg, setStatusMsg] = useState(null);

  useEffect(() => {
    if (visible) {
      checkGitHubReleases();
    }
  }, [visible]);

  const checkGitHubReleases = async () => {
    try {
      fetch('https://raw.githubusercontent.com/post4ex/genie-app/main/dist/android-index.json')
        .then((r) => (r.ok ? r.json() : null))
        .then((m) => {
          const otaVer = m?.extra?.expoClient?.version;
          if (otaVer) setLatestOtaVersion(`v${otaVer}`);
        })
        .catch(() => {});

      const res = await fetch('https://api.github.com/repos/post4ex/genie-app/releases?per_page=10');
      if (res.ok) {
        const list = await res.json();
        if (Array.isArray(list) && list.length > 0) {
          const mapped = list.map((rel) => {
            const bodyLines = String(rel.body || '')
              .split('\n')
              .map((l) => l.replace(/^[-*•]\s*/, '').trim())
              .filter((l) => l && !l.startsWith('**Full Changelog'));
            return {
              version: rel.tag_name || rel.name || 'Release',
              date: rel.published_at
                ? new Date(rel.published_at).toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' })
                : '',
              type: 'GitHub Release',
              tagColor: '#0284c7',
              tagBg: '#e0f2fe',
              changes: bodyLines.length ? bodyLines.slice(0, 6) : ['Updated APK & OTA bundle'],
            };
          });
          setLiveHistory(mapped);
          const data = list[0];
          const tag = data.tag_name || CURRENT_VERSION;
          const assets = Array.isArray(data.assets) ? data.assets : [];
          const apkAsset = assets.find(a => String(a?.name || '').endsWith('.apk')) || assets[0];
          const relObj = {
            tag,
            name: data.name || tag,
            url: apkAsset ? apkAsset.browser_download_url : data.html_url,
            publishedAt: data.published_at,
            isNewer: _isNewerVersion(tag, CURRENT_VERSION),
          };
          setLatestRelease(relObj);
          return relObj;
        }
      }
    } catch (e) {
      console.log('GitHub Release check error:', e);
    }
    return null;
  };

  const handleCheckUpdates = async () => {
    setChecking(true);
    setStatusMsg(null);
    try {
      const fetchedRelease = await checkGitHubReleases();

      // Also check Expo OTA updates
      if (Updates.isEnabled) {
        const update = await Updates.checkForUpdateAsync();
        if (update.isAvailable) {
          Alert.alert(
            '🚀 New Over-The-Air Update Available!',
            'An instant update has been downloaded. Restart app now to apply?',
            [
              { text: 'Later', style: 'cancel' },
              {
                text: 'Restart & Update',
                onPress: async () => {
                  await Updates.fetchUpdateAsync();
                  await Updates.reloadAsync();
                },
              },
            ]
          );
          setStatusMsg({ type: 'success', text: 'OTA Update downloaded! Tap restart to apply.' });
          return;
        }
      }

      if (fetchedRelease && fetchedRelease.isNewer) {
        setStatusMsg({ type: 'highlight', text: `New Release ${fetchedRelease.tag} available on GitHub!` });
      } else {
        setStatusMsg({ type: 'success', text: `Genie is running the latest release (${CURRENT_VERSION}).` });
      }
    } catch (err) {
      setStatusMsg({ type: 'info', text: `Genie ${CURRENT_VERSION} is up to date.` });
    } finally {
      setChecking(false);
    }
  };

  const handleDownloadRelease = () => {
    if (latestRelease && latestRelease.url) {
      Linking.openURL(latestRelease.url);
    } else {
      Linking.openURL('https://github.com/post4ex/genie-app/releases/latest');
    }
  };

  return (
    <Modal
      visible={visible}
      transparent
      statusBarTranslucent
      animationType="slide"
      onRequestClose={onClose}
    >
      <View style={styles.overlay}>
        <TouchableOpacity style={styles.backdrop} onPress={onClose} />
        <View style={[styles.sheet, { paddingBottom: Math.max(insets.bottom + 12, 20) }]}>
          {/* Header */}
          <View style={styles.header}>
            <View style={styles.headerTitleRow}>
              <Text style={styles.logoBadgeIcon}>🧞</Text>
              <View>
                <Text style={styles.title}>About Genie App</Text>
                <Text style={styles.subtitle}>Installed: {CURRENT_VERSION} • Expo SDK 58</Text>
              </View>
            </View>
            <TouchableOpacity style={styles.closeBtn} onPress={onClose}>
              <Text style={styles.closeBtnText}>✕</Text>
            </TouchableOpacity>
          </View>

          <View style={{ flex: 1, position: 'relative' }}>
          <ScrollView style={styles.contentScroll} showsVerticalScrollIndicator={false}>
            {/* GitHub Live Release & OTA Action Card */}
            <View style={styles.otaCard}>
              <View style={styles.otaHeaderRow}>
                <View style={{ flex: 1, marginRight: 8 }}>
                  <Text style={styles.otaTitle}>GitHub & OTA Updates</Text>
                  <Text style={styles.otaSubtitle}>
                    {latestRelease
                      ? `Latest OTA: ${latestOtaVersion || CURRENT_VERSION} • APK Release: ${latestRelease.tag}`
                      : 'Checking GitHub Releases & OTA...'}
                  </Text>
                </View>
                <TouchableOpacity
                  style={[styles.checkBtn, checking && styles.checkBtnDisabled]}
                  onPress={handleCheckUpdates}
                  disabled={checking}
                >
                  {checking ? (
                    <ActivityIndicator size="small" color="#ffffff" />
                  ) : (
                    <Text style={styles.checkBtnText}>✨ Check Updates</Text>
                  )}
                </TouchableOpacity>
              </View>

              {/* Direct APK Download Button if New Version Available on GitHub */}
              {latestRelease && (
                <TouchableOpacity style={styles.downloadApkBtn} onPress={handleDownloadRelease}>
                  <Text style={styles.downloadApkBtnText}>
                    📥 Download APK ({latestRelease.tag}) from GitHub
                  </Text>
                </TouchableOpacity>
              )}

              {statusMsg && (
                <View style={[
                  styles.statusBanner,
                  statusMsg.type === 'success' ? styles.statusSuccess :
                  statusMsg.type === 'highlight' ? styles.statusHighlight : styles.statusInfo
                ]}>
                  <Text style={styles.statusBannerText}>{statusMsg.text}</Text>
                </View>
              )}
            </View>

            {/* Updates History Section */}
            <Text style={styles.sectionHeader}>UPDATES & CHANGELOG HISTORY</Text>
            {(liveHistory.length ? liveHistory : UPDATE_HISTORY).map((item, idx) => (
              <View key={idx} style={styles.historyCard}>
                <View style={styles.historyHeader}>
                  <View style={styles.versionBadgeRow}>
                    <Text style={styles.versionNumber}>{item.version}</Text>
                    <View style={[styles.tagBadge, { backgroundColor: item.tagBg }]}>
                      <Text style={[styles.tagText, { color: item.tagColor }]}>{item.type}</Text>
                    </View>
                  </View>
                  <Text style={styles.historyDate}>{item.date}</Text>
                </View>

                <View style={styles.changesList}>
                  {item.changes.map((change, cIdx) => (
                    <Text key={cIdx} style={styles.changeBullet}>
                      • {change}
                    </Text>
                  ))}
                </View>
              </View>
            ))}

            {/* Technical Specs Footer */}
            <View style={styles.footerSpecs}>
              <Text style={styles.footerSpecsText}>Repository: post4ex/genie-app</Text>
              <Text style={styles.footerSpecsText}>Package: com.post4ex.geniereact</Text>
            </View>
          </ScrollView>
          <LoadingOverlay visible={checking} text="Checking for updates..." />
          </View>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  overlay: {
    flex: 1,
    backgroundColor: 'rgba(15, 23, 42, 0.6)',
    justifyContent: 'flex-end',
  },
  backdrop: {
    flex: 1,
  },
  sheet: {
    backgroundColor: '#ffffff',
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    height: '82%',
    maxHeight: '82%',
    paddingHorizontal: 16,
    paddingTop: 14,
    ...(Platform.OS === 'web'
      ? { boxShadow: '0px -4px 24px rgba(0, 0, 0, 0.16)' }
      : { shadowColor: '#000', shadowOffset: { width: 0, height: -4 }, shadowOpacity: 0.16, shadowRadius: 20, elevation: 10 }),
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingBottom: 12,
    borderBottomWidth: 1,
    borderBottomColor: '#e2e8f0',
  },
  headerTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  logoBadgeIcon: {
    fontSize: 28,
  },
  title: {
    fontSize: 17,
    fontWeight: '800',
    color: '#0f172a',
  },
  subtitle: {
    fontSize: 11,
    color: '#64748b',
    marginTop: 1,
  },
  closeBtn: {
    width: 30,
    height: 30,
    borderRadius: 15,
    backgroundColor: '#f1f5f9',
    alignItems: 'center',
    justifyContent: 'center',
  },
  closeBtnText: {
    color: '#64748b',
    fontSize: 13,
    fontWeight: '700',
  },
  contentScroll: {
    paddingVertical: 12,
  },
  // OTA & GitHub Release Card
  otaCard: {
    backgroundColor: '#f8fafc',
    borderRadius: 12,
    padding: 14,
    borderWidth: 1,
    borderColor: '#e2e8f0',
    marginBottom: 16,
  },
  otaHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  otaTitle: {
    fontSize: 14,
    fontWeight: '700',
    color: '#0f172a',
  },
  otaSubtitle: {
    fontSize: 11,
    color: '#64748b',
    marginTop: 2,
  },
  checkBtn: {
    backgroundColor: COLORS.primary,
    paddingVertical: 7,
    paddingHorizontal: 14,
    borderRadius: 8,
  },
  checkBtnDisabled: {
    opacity: 0.6,
  },
  checkBtnText: {
    color: '#ffffff',
    fontSize: 12,
    fontWeight: '700',
  },
  downloadApkBtn: {
    backgroundColor: '#16a34a',
    borderRadius: 8,
    paddingVertical: 9,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 10,
  },
  downloadApkBtnText: {
    color: '#ffffff',
    fontSize: 12,
    fontWeight: '700',
  },
  statusBanner: {
    marginTop: 10,
    padding: 8,
    borderRadius: 6,
  },
  statusSuccess: {
    backgroundColor: '#dcfce7',
  },
  statusHighlight: {
    backgroundColor: '#fef3c7',
  },
  statusInfo: {
    backgroundColor: '#e0f2fe',
  },
  statusBannerText: {
    fontSize: 11.5,
    color: '#0f172a',
    fontWeight: '600',
  },
  // Section Header
  sectionHeader: {
    fontSize: 11,
    fontWeight: '800',
    color: COLORS.primary,
    letterSpacing: 0.5,
    marginBottom: 10,
  },
  // History Cards
  historyCard: {
    backgroundColor: '#ffffff',
    borderRadius: 12,
    padding: 12,
    borderWidth: 1,
    borderColor: '#e2e8f0',
    marginBottom: 10,
  },
  historyHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 8,
    paddingBottom: 6,
    borderBottomWidth: 1,
    borderBottomColor: '#f1f5f9',
  },
  versionBadgeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  versionNumber: {
    fontSize: 14,
    fontWeight: '800',
    color: '#0f172a',
  },
  tagBadge: {
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: 6,
  },
  tagText: {
    fontSize: 10,
    fontWeight: '700',
  },
  historyDate: {
    fontSize: 11,
    color: '#64748b',
  },
  changesList: {
    gap: 4,
  },
  changeBullet: {
    fontSize: 12,
    color: '#334155',
    lineHeight: 17,
  },
  footerSpecs: {
    alignItems: 'center',
    marginTop: 10,
    marginBottom: 20,
  },
  footerSpecsText: {
    fontSize: 10.5,
    color: '#94a3b8',
  },
});
