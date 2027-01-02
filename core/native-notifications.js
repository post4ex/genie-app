import { NativeModules, Platform } from 'react-native';

let _Notifications = null;
function getNotificationsModule() {
  if (Platform.OS === 'web') return null;
  if (_Notifications) return _Notifications;
  try {
    let isExpoGo = false;
    try {
      const ConstantsModule = require('expo-constants');
      const Constants = ConstantsModule?.default || ConstantsModule;
      isExpoGo =
        Constants?.executionEnvironment === 'storeClient' ||
        Constants?.appOwnership === 'expo';
    } catch (_) {
      isExpoGo = false;
    }

    if (isExpoGo) {
      // Expo Go (SDK 53+) removed remote push notifications and throws on expo-notifications auto-registration
      return null;
    }

    _Notifications = require('expo-notifications');
    return _Notifications;
  } catch (e) {
    // Expo Go (SDK 53+) disables remote notifications
    return null;
  }
}

let configured = false;
let permissionGranted = false;
let _configurePromise = null;

/**
 * Configure OS notifications once. The web build intentionally keeps using its
 * existing in-app notification panel and browser service worker.
 */
export async function configureNativeNotifications() {
  if (Platform.OS === 'web') return false;
  if (configured && permissionGranted) return true;
  if (_configurePromise) return _configurePromise;

  const Notifications = getNotificationsModule();
  if (!Notifications) return false;

  _configurePromise = (async () => {
    try {
      Notifications.setNotificationHandler({
        handleNotification: async () => ({
          shouldShowBanner: true,
          shouldShowList: true,
          shouldPlaySound: false,
          shouldSetBadge: true,
        }),
      });

      const current = await Notifications.getPermissionsAsync();
      let status = current.status;
      if (status !== 'granted') {
        const requested = await Notifications.requestPermissionsAsync();
        status = requested.status;
      }
      permissionGranted = status === 'granted';
      configured = permissionGranted;

      if (Platform.OS === 'android' && typeof Notifications.setNotificationChannelAsync === 'function') {
        try {
          await Notifications.setNotificationChannelAsync('genie-updates', {
            name: 'Genie updates',
            importance: Notifications.AndroidImportance?.HIGH ?? 4,
            sound: 'default',
            enableVibrate: true,
            showBadge: true,
          });
        } catch (_) {
          // Expo Go on some Android/ChromeOS builds rejects channel creation; keep permissions intact.
        }
      }
    } catch (error) {
      configured = false;
      permissionGranted = false;
      console.warn('[Notifications] Native permission setup failed:', error?.message || error);
    } finally {
      _configurePromise = null;
    }
    return permissionGranted;
  })();

  return _configurePromise;
}

export async function setAppBadgeCount(count) {
  if (Platform.OS === 'web') return false;
  try {
    const Notifications = getNotificationsModule();
    if (!Notifications || typeof Notifications.setBadgeCountAsync !== 'function') return false;
    const safeCount = Math.max(0, Math.floor(Number(count) || 0));
    await Notifications.setBadgeCountAsync(safeCount);
    return true;
  } catch (error) {
    console.warn('[Notifications] Badge update failed:', error?.message || error);
    return false;
  }
}

export async function presentNativeNotification(notification, badgeCount) {
  if (Platform.OS === 'web') return false;
  try {
    const Notifications = getNotificationsModule();
    if (!Notifications) return false;

    const allowed = await configureNativeNotifications();
    if (!allowed) return false;

    const level = String(notification?.LEVEL || notification?.type || 'INFO').toUpperCase();
    const title = level === 'CRITICAL' ? 'Genie critical alert' : `Genie ${level.toLowerCase()}`;
    const content = {
      title,
      body: String(notification?.MESSAGE || notification?.message || 'New Genie notification'),
      data: {
        notifId: notification?.NOTIF_ID || notification?.id || '',
        reference: notification?.REFERENCE || notification?.reference || '',
        awb: notification?.AWB_NUMBER || notification?.awb || '',
        tileId: notification?.TILE_ID || notification?.tileId || '',
      },
    };
    if (typeof badgeCount === 'number' && Number.isFinite(badgeCount)) {
      content.badge = Math.max(0, Math.floor(badgeCount));
    }
    await Notifications.scheduleNotificationAsync({
      content,
      trigger: null,
    });
    return true;
  } catch (error) {
    console.warn('[Notifications] Present failed:', error?.message || error);
    return false;
  }
}

/**
 * Start native Android Foreground Service for instant Firebase-free notifications
 * (survives swiping the app out of Recents). No-op on Web and Expo Go.
 */
export async function startNativeLiveSync(sessionToken, lastStamp = 0, force = false) {
  if (Platform.OS !== 'android' || !sessionToken) return;
  try {
    if (!force) {
      const AsyncStorage = require('@react-native-async-storage/async-storage').default;
      const mode = await AsyncStorage.getItem('@genie_live_sync_mode');
      if (mode !== 'live') return;
    }
    const mod = NativeModules?.GenieSync;
    if (!mod?.startSync) return;
    await configureNativeNotifications();
    const { API_BASE } = require('./config');
    let stamp = Number(lastStamp || 0);
    if (!stamp) {
      try {
        const { getLastEventStamp } = require('./storage');
        stamp = Number((await getLastEventStamp()) || 0);
      } catch (_) {}
    }
    mod.startSync(String(API_BASE || ''), String(sessionToken), stamp || Date.now());
  } catch (e) {
    console.warn('[Notifications] startNativeLiveSync failed:', e?.message || e);
  }
}

export function updateNativeSyncStamp(lastStamp) {
  if (Platform.OS !== 'android' || !lastStamp) return;
  try {
    NativeModules?.GenieSync?.updateStamp?.(Number(lastStamp));
  } catch (_) {}
}

export function stopNativeLiveSync() {
  if (Platform.OS !== 'android') return;
  try {
    NativeModules?.GenieSync?.stopSync?.();
  } catch (_) {}
}

export async function dismissAllNativeNotifications() {
  if (Platform.OS === 'web') return;
  try {
    const Notifications = getNotificationsModule();
    if (Notifications) {
      await Notifications.dismissAllNotificationsAsync?.();
      await Notifications.cancelAllScheduledNotificationsAsync?.();
      await Notifications.setBadgeCountAsync?.(0);
    }
  } catch (_) {}
  if (Platform.OS === 'android') {
    try {
      NativeModules?.GenieSync?.clearAlerts?.();
    } catch (_) {}
  }
}

/**
 * Register device's Expo Push Token with FastAPI backend
 */
export async function registerPushTokenWithServer(sessionToken) {
  if (Platform.OS === 'web' || !sessionToken) return;
  startNativeLiveSync(sessionToken).catch(() => {});
  try {
    const Notifications = getNotificationsModule();
    if (!Notifications) return;

    const allowed = await configureNativeNotifications();
    if (!allowed) return false;

    let pushToken = '';
    let tokenErr = '';
    const deviceToken = await Notifications.getDevicePushTokenAsync?.().catch((err) => {
      tokenErr = err?.message || String(err || '');
      return null;
    });
    if (deviceToken?.data && Platform.OS === 'android') {
      pushToken = `fcm:${deviceToken.data}`;
    } else {
      const expoToken = await Notifications.getExpoPushTokenAsync().catch((err) => {
        if (!tokenErr) tokenErr = err?.message || String(err || '');
        return null;
      });
      if (expoToken?.data) pushToken = expoToken.data;
    }
    if (!pushToken) {
      if (tokenErr) console.warn('[Notifications] Token fetch failed:', tokenErr);
      return false;
    }

    const { API_BASE } = require('./config');
    const res = await fetch(`${API_BASE}/api/registerPushToken`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${sessionToken}`,
      },
      body: JSON.stringify({
        push_token: pushToken,
        platform: Platform.OS,
      }),
    });
    if (!res.ok) return false;
    console.log('[Notifications] Push token registered with backend:', pushToken.slice(0, 25) + '...');
    return true;
  } catch (e) {
    console.warn('[Notifications] Push token register error:', e?.message || e);
    return false;
  }
}

/**
 * Listen for incoming silent push wake notifications and sync delta to SQLite
 */
export function setupPushWakeListener(onWakeCallback) {
  if (Platform.OS === 'web') return () => {};
  try {
    const Notifications = getNotificationsModule();
    if (!Notifications) return () => {};

    const subscription = Notifications.addNotificationReceivedListener(async (notification) => {
      const data = notification?.request?.content?.data;
      if (data?.type === 'event_wake' && typeof onWakeCallback === 'function') {
        console.log('[Notifications] Received silent event_wake push, syncing since:', data.since_ms);
        onWakeCallback(data.since_ms, data.collections);
      }
    });

    return () => {
      subscription.remove();
    };
  } catch (_) {
    return () => {};
  }
}

/**
 * Listen for notification shade taps (both warm/foreground and cold-start launch)
 * and forward order reference/AWB/body so App can open the order + focus tracking.
 */
export function setupNotificationTapListener(onTapCallback) {
  if (Platform.OS === 'web' || typeof onTapCallback !== 'function') return () => {};
  try {
    const Notifications = getNotificationsModule();
    if (!Notifications) return () => {};

    const handledIds = new Set();
    const emitFromResponse = (response) => {
      const req = response?.notification?.request;
      if (!req) return;
      const reqId = req.identifier || '';
      if (reqId && handledIds.has(reqId)) return;
      if (reqId) handledIds.add(reqId);
      const content = req.content || {};
      const data = content.data || {};
      onTapCallback({
        notifId: String(data.notifId || ''),
        reference: String(data.reference || data.ref || ''),
        awb: String(data.awb || ''),
        tileId: String(data.tileId || ''),
        body: String(content.body || ''),
        title: String(content.title || ''),
      });
    };

    const sub = Notifications.addNotificationResponseReceivedListener(emitFromResponse);
    Notifications.getLastNotificationResponseAsync?.()
      .then((last) => { if (last) emitFromResponse(last); })
      .catch(() => {});

    return () => {
      sub?.remove?.();
    };
  } catch (_) {
    return () => {};
  }
}

