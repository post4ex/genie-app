import React, { useState } from 'react';
import { Alert, StyleSheet, View } from 'react-native';
import Button from './Button';
import { exportTallyPdf, printTallyHtml } from '../utils/tallyPrint';

export default function TallyPrintBar({ title = 'Document', fileName, buildHtml, style }) {
  const [busyMode, setBusyMode] = useState(null); // 'print' | 'pdf' | null

  const run = async (mode) => {
    if (!buildHtml || busyMode) return;
    setBusyMode(mode);
    try {
      const html = await buildHtml();
      if (!html) return;
      if (mode === 'pdf') await exportTallyPdf(title, html, fileName);
      else await printTallyHtml(title, html);
    } catch (err) {
      Alert.alert(mode === 'pdf' ? 'PDF Export Failed' : 'Print Failed', err?.message || 'Unable to generate document.');
    } finally {
      setBusyMode(null);
    }
  };

  return (
    <View style={[styles.row, style]}>
      <Button
        variant="secondary"
        size="sm"
        icon="print"
        label={busyMode === 'print' ? 'Preparing...' : 'Print'}
        loading={busyMode === 'print'}
        disabled={!!busyMode}
        onPress={() => run('print')}
        style={{ flex: 1 }}
      />
      <Button
        variant="primary"
        size="sm"
        icon="download"
        label={busyMode === 'pdf' ? 'Generating...' : 'Export PDF'}
        loading={busyMode === 'pdf'}
        disabled={!!busyMode}
        onPress={() => run('pdf')}
        style={{ flex: 1 }}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', gap: 8, marginTop: 10 },
});
