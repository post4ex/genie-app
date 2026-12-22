import React, { useState, useMemo, useEffect } from 'react';
import {
  StyleSheet,
  Text,
  View,
  ScrollView,
  TouchableOpacity,
  BackHandler,
  Alert,
} from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { COLORS } from '../styles/theme';
import { ROLE_LEVELS } from '../core/config';
import SearchBar from '../components/SearchBar';
import Tray from '../components/Tray';
import Icon, { GradientGlyph, GradientIcon } from '../components/icons';
import GradientText from '../components/GradientText';
import PageHeader from '../components/PageHeader';
import { accentSparkle } from '../components/Tile';
import AboutAppPanel from '../components/AboutAppPanel';

const MENU_THEME = { from: '#6366f1', to: '#8b5cf6' };

// ── Menu Categories and All Application Tiles ────────────────────────────────
const MENU_SECTIONS = [
  {
    id: 'tools',
    title: 'Business & Tools',
    icon: 'tools',
    grad: ['#8b5cf6', '#6366f1'],
    items: [
      { id: 'uploader',  label: 'Doc Uploader', desc: 'Invoices, POD & KYC scans', icon: 'upload', grad: ['#8b5cf6', '#6d28d9'], bg: '#f5f3ff', border: '#ddd6fe' },
      { id: 'complaint', label: 'Raise Ticket', desc: 'Customer support & issues', icon: 'complaint', grad: ['#ef4444', '#dc2626'], bg: '#fef2f2', border: '#fca5a5' },
      { id: 'vault',     label: 'Ledger', desc: 'Accounting & Finance', icon: 'vault', grad: ['#ca8a04', '#f59e0b'], bg: '#fefce8', border: '#fde047' },
    ],
  },
  {
    id: 'admin',
    title: 'Administration & System',
    icon: 'cog-outline',
    grad: ['#0ea5e9', '#6366f1'],
    items: [
      { id: 'admin',     label: 'Masters / Admin', desc: 'Data masters, users & rate cards', icon: 'admin', grad: ['#0ea5e9', '#6366f1'], bg: '#eef2ff', border: '#c7d2fe', minRole: 'CLIENT' },
      { id: 'crm',       label: 'CRM & B2B2C', desc: 'Client accounts & address book', icon: 'crm', grad: ['#a855f7', '#d946ef'], bg: '#fdf4ff', border: '#f5d0fe', targetTab: 'orders' },
      { id: 'about',     label: 'About & OTA', desc: 'App version, changelog & updates', icon: 'about', grad: ['#6366f1', '#4f46e5'], bg: '#f5f3ff', border: '#ddd6fe', action: 'about' },
    ],
  },
];

function MenuScreen({
  user = {},
  onNavigate,
  onTrack,
  onBackHome,
  isActive = true,
}) {
  const [searchQuery, setSearchQuery] = useState('');
  const [aboutModalOpen, setAboutModalOpen] = useState(false);
  const role = user?.ROLE || 'CLIENT';
  const roleVal = ROLE_LEVELS[role] || 0;

  useEffect(() => {
    if (!isActive) return undefined;
    const handleBack = () => {
      if (aboutModalOpen) {
        setAboutModalOpen(false);
        return true;
      }
      if (onBackHome) {
        onBackHome();
        return true;
      }
      return false;
    };
    const sub = BackHandler.addEventListener('hardwareBackPress', handleBack);
    return () => sub.remove();
  }, [isActive, aboutModalOpen, onBackHome]);

  const handleTilePress = (item) => {
    if (item.action === 'track') {
      if (onTrack) onTrack();
      return;
    }
    if (item.action === 'about') {
      setAboutModalOpen(true);
      return;
    }
    if (item.reportName) {
      Alert.alert(item.reportName, `${item.reportName} exports are available in the web console and live sync.`);
      return;
    }
    if (item.targetTab) {
      onNavigate(item.targetTab);
      return;
    }
    if (onNavigate) {
      onNavigate(item.id);
    }
  };

  // Filter sections and items based on search query and permissions
  const filteredSections = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return MENU_SECTIONS.map((sec) => {
      const filteredItems = sec.items.filter((item) => {
        if (item.minRole && roleVal < (ROLE_LEVELS[item.minRole] || 0)) {
          return false;
        }
        if (!q) return true;
        return (
          item.label.toLowerCase().includes(q) ||
          item.desc.toLowerCase().includes(q) ||
          sec.title.toLowerCase().includes(q)
        );
      });
      return { ...sec, items: filteredItems };
    }).filter((sec) => sec.items.length > 0);
  }, [searchQuery, roleVal]);

  return (
    <View style={styles.page}>
      <ScrollView
        style={styles.container}
        contentContainerStyle={styles.scrollContent}
        keyboardShouldPersistTaps="handled"
      >
        {/* Header */}
        <PageHeader
          title="Full Menu & Tools"
          subtitle="Explore all applications, operational modules, tools and reports"
        />

        {/* Global Menu Search Bar */}
        <View style={styles.searchRow}>
          <SearchBar
            placeholder="Search all tools & menus…"
            hints={['Try Reports…', 'Try Ledger…', 'Try Pincode…', 'Try Masters…']}
            value={searchQuery}
            onChangeText={setSearchQuery}
            style={styles.searchInput}
          />
        </View>

        {/* Sections of Tiles wrapped in Trays */}
        {filteredSections.map((section) => (
          <Tray
            key={section.id}
            title={`${section.title} (${section.items.length})`}
            icon={section.icon}
            iconColors={section.grad}
            style={styles.sectionTray}
          >
            <View style={styles.tileGrid}>
              {section.items.map((item) => (
                <TouchableOpacity
                  key={item.id}
                  activeOpacity={0.82}
                  style={[styles.gridTile, { backgroundColor: item.bg }, accentSparkle(item.grad[0], false)]}
                  onPress={() => handleTilePress(item)}
                >
                  <GradientGlyph name={item.icon} size={32} colors={item.grad} />
                  <Text style={styles.gridTileLabel} numberOfLines={1}>{item.label}</Text>
                  <Text style={styles.gridTileDesc} numberOfLines={2}>{item.desc}</Text>
                </TouchableOpacity>
              ))}
            </View>
          </Tray>
        ))}

        {filteredSections.length === 0 && (
          <View style={styles.emptyBox}>
            <GradientGlyph name="magnify" size={38} colors={[MENU_THEME.from, MENU_THEME.to]} />
            <Text style={styles.emptyTitle}>No menu tools found</Text>
            <Text style={styles.emptySub}>No tools or modules matched "{searchQuery}".</Text>
          </View>
        )}
      </ScrollView>

      {/* About App & OTA Modal Sheet */}
      <AboutAppPanel
        visible={aboutModalOpen}
        onClose={() => setAboutModalOpen(false)}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  page: {
    flex: 1,
    backgroundColor: '#f8fafc',
  },
  container: {
    flex: 1,
    backgroundColor: '#f8fafc',
  },
  scrollContent: {
    padding: 14,
    paddingBottom: 40,
  },
  screenHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 4,
    paddingTop: 4,
    marginBottom: 4,
  },
  pageTitleBlock: {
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
    height: 3,
    width: 46,
    borderRadius: 2,
    marginTop: 8,
    alignSelf: 'center',
  },
  pageSubtitle: {
    fontSize: 12,
    color: '#64748b',
    textAlign: 'center',
    marginBottom: 14,
  },
  backIconButton: {
    width: 36,
    height: 36,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 10,
    backgroundColor: '#f1f5f9',
  },
  searchRow: {
    marginBottom: 14,
  },
  searchInput: {
    width: '100%',
  },
  sectionTray: {
    marginBottom: 14,
  },
  tileGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 10,
    paddingTop: 4,
    paddingBottom: 4,
  },
  gridTile: {
    width: '31%',
    minWidth: 100,
    flexGrow: 1,
    borderRadius: 16,
    borderWidth: 1.5,
    padding: 12,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
  },
  gridTileLabel: {
    fontSize: 12,
    fontWeight: '800',
    color: '#1e293b',
    textAlign: 'center',
    marginTop: 2,
  },
  gridTileDesc: {
    fontSize: 10,
    color: '#64748b',
    textAlign: 'center',
    lineHeight: 13,
  },
  emptyBox: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 50,
    paddingHorizontal: 20,
    gap: 6,
  },
  emptyTitle: {
    fontSize: 16,
    fontWeight: '800',
    color: '#1e293b',
  },
  emptySub: {
    fontSize: 12,
    color: '#94a3b8',
    textAlign: 'center',
  },
});

export default React.memo(MenuScreen);
