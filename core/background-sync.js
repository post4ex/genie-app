import { Platform } from 'react-native';
import * as TaskManager from 'expo-task-manager';
import * as BackgroundFetch from 'expo-background-fetch';
import { getSession, getLastEventStamp, setLastEventStamp } from './storage';
import { pullDeltaSince } from './sync';
import { presentNativeNotification } from './native-notifications';

export const BACKGROUND_SYNC_TASK = 'POST4EX_BACKGROUND_SYNC_TASK';

function isExpoGo() {
  try {
    const ConstantsModule = require('expo-constants');
    const Constants = ConstantsModule?.default || ConstantsModule;
    return (
      Constants?.executionEnvironment === 'storeClient' ||
      Constants?.appOwnership === 'expo'
    );
  } catch (_) {
    return false;
  }
}

// Define the Headless Background Task
// Executes in background without UI thread when phone is locked or app is minimized
TaskManager.defineTask(BACKGROUND_SYNC_TASK, async () => {
  try {
    if (Platform.OS === 'web') {
      return BackgroundFetch.BackgroundFetchResult.NoData;
    }

    const rawSession = await getSession();
    const token = typeof rawSession === 'object' && rawSession !== null ? (rawSession.token || rawSession.jwt || '') : rawSession;
    if (!token) {
      console.log('[BackgroundSync] skipped — no active session token');
      return BackgroundFetch.BackgroundFetchResult.NoData;
    }

    const lastStamp = await getLastEventStamp();
    if (!lastStamp || lastStamp <= 0) {
      console.log('[BackgroundSync] skipped — lastEventStamp is 0');
      return BackgroundFetch.BackgroundFetchResult.NoData;
    }

    console.log('[BackgroundSync] executing silent delta pull since:', lastStamp);
    const result = await pullDeltaSince(token, lastStamp);

    if (result && result.events && result.events.length > 0) {
      const maxTs = Math.max(...result.events.map((e) => Number(e.TIME_STAMP) || 0));
      if (maxTs > 0) {
        await setLastEventStamp(maxTs);
      }

      // Check if any new notifications were received to alert user
      const notifs = result.events.filter((e) => e.COLLECTION === 'NOTIFICATIONS' && (e.ACTION === 'create' || e.ACTION === 'insert'));
      if (notifs.length > 0) {
        const latest = notifs[notifs.length - 1];
        const row = latest?.DATA || latest?.data || {};
        await presentNativeNotification({
          NOTIF_ID: row.NOTIF_ID || latest.ROW_KEY || '',
          LEVEL: row.LEVEL || 'INFO',
          MESSAGE: notifs.length === 1
            ? (row.MESSAGE || 'New Genie notification')
            : `You have ${notifs.length} new Genie updates.`,
        }).catch(() => {});
      }

      console.log(`[BackgroundSync] successfully synced ${result.events.length} background events into SQLite`);
      return BackgroundFetch.BackgroundFetchResult.NewData;
    }

    return BackgroundFetch.BackgroundFetchResult.NoData;
  } catch (error) {
    console.warn('[BackgroundSync] task failed:', error?.message || error);
    return BackgroundFetch.BackgroundFetchResult.Failed;
  }
});

/**
 * Register periodic background fetch with Android WorkManager / iOS BackgroundTasks
 */
export async function registerBackgroundSync() {
  if (Platform.OS === 'web' || isExpoGo()) return;
  try {
    const isRegistered = await TaskManager.isTaskRegisteredAsync(BACKGROUND_SYNC_TASK);
    if (!isRegistered) {
      await BackgroundFetch.registerTaskAsync(BACKGROUND_SYNC_TASK, {
        minimumInterval: 5 * 60,  // 5 minutes (in seconds)
        stopOnTerminate: false,   // Continue running after app process terminated
        startOnBoot: true,        // Auto-start task when phone reboots
      });
      console.log('[BackgroundSync] successfully registered 5-minute background fetch task');
    }
  } catch (error) {
    console.warn('[BackgroundSync] registration error:', error?.message || error);
  }
}

/**
 * Unregister background fetch task (e.g. on user logout)
 */
export async function unregisterBackgroundSync() {
  if (Platform.OS === 'web' || isExpoGo()) return;
  try {
    const isRegistered = await TaskManager.isTaskRegisteredAsync(BACKGROUND_SYNC_TASK);
    if (isRegistered) {
      await BackgroundFetch.unregisterTaskAsync(BACKGROUND_SYNC_TASK);
      console.log('[BackgroundSync] unregistered background fetch task');
    }
  } catch (error) {
    console.warn('[BackgroundSync] unregister error:', error?.message || error);
  }
}
