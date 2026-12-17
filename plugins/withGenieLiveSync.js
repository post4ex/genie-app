// plugins/withGenieLiveSync.js — Expo Config Plugin for Firebase-free Android
// Foreground Service + Boot Receiver + React Native NativeModule bridge.
// Runs during `npx expo prebuild --clean --platform android` so generated
// native code survives clean prebuilds in GitHub Actions.

const fs = require('fs');
const path = require('path');
const {
  withAndroidManifest,
  withDangerousMod,
  withMainApplication,
} = require('@expo/config-plugins');

const PACKAGE_NAME = 'com.post4ex.geniereact';
const PACKAGE_DIR = PACKAGE_NAME.replace(/\./g, '/');

const GENIE_SYNC_SERVICE_KT = `package ${PACKAGE_NAME}

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.app.Service
import android.app.NotificationManager
import android.content.Context
import android.content.Intent
import android.os.Build
import android.os.IBinder
import androidx.core.app.NotificationCompat
import org.json.JSONArray
import org.json.JSONObject
import java.io.BufferedReader
import java.io.InputStreamReader
import java.net.HttpURLConnection
import java.net.URL
import java.util.concurrent.atomic.AtomicBoolean
import kotlin.concurrent.thread

class GenieSyncService : Service() {
  companion object {
    const val PREFS_NAME = "GenieSyncPrefs"
    const val KEY_API_BASE = "apiBase"
    const val KEY_TOKEN = "token"
    const val KEY_LAST_STAMP = "lastStamp"
    const val KEY_ENABLED = "enabled"

    private const val BG_CHANNEL_ID = "genie-sync-bg"
    private const val ALERT_CHANNEL_ID = "genie-updates"
    const val FG_NOTIF_ID = 41001
  }

  private val running = AtomicBoolean(false)
  private var workerThread: Thread? = null
  @Volatile private var activeConn: HttpURLConnection? = null

  override fun onCreate() {
    super.onCreate()
    ensureChannels()
  }

  override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
    val prefs = getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
    val enabled = prefs.getBoolean(KEY_ENABLED, false)
    val token = prefs.getString(KEY_TOKEN, "") ?: ""
    val apiBase = prefs.getString(KEY_API_BASE, "") ?: ""

    if (!enabled || token.isBlank() || apiBase.isBlank()) {
      stopSelf()
      return START_NOT_STICKY
    }

    startForeground(FG_NOTIF_ID, buildForegroundNotification())

    if (running.compareAndSet(false, true)) {
      workerThread = thread(start = true, name = "GenieSseSync") {
        runLoop()
      }
    }
    return START_STICKY
  }

  override fun onDestroy() {
    running.set(false)
    try { activeConn?.disconnect() } catch (_: Throwable) {}
    workerThread?.interrupt()
    workerThread = null
    super.onDestroy()
  }

  override fun onBind(intent: Intent?): IBinder? = null

  private fun ensureChannels() {
    if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return
    val nm = getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager

    if (nm.getNotificationChannel(BG_CHANNEL_ID) == null) {
      val bg = NotificationChannel(
        BG_CHANNEL_ID,
        "Genie Background Sync",
        NotificationManager.IMPORTANCE_MIN
      ).apply {
        description = "Keeps live Genie notifications active without Firebase"
        setShowBadge(false)
        setSound(null, null)
        enableVibration(false)
      }
      nm.createNotificationChannel(bg)
    }

    val existingAlert = nm.getNotificationChannel(ALERT_CHANNEL_ID)
    if (existingAlert == null) {
      val alert = NotificationChannel(
        ALERT_CHANNEL_ID,
        "Genie updates",
        NotificationManager.IMPORTANCE_HIGH
      ).apply {
        description = "Live shipment and operational notifications"
        enableVibration(true)
      }
      nm.createNotificationChannel(alert)
    }
  }

  private fun resolveSmallIcon(): Int {
    val resId = resources.getIdentifier("notification_icon", "drawable", packageName)
    return if (resId != 0) resId else applicationInfo.icon
  }

  private fun buildForegroundNotification(): Notification {
    val launchIntent = packageManager.getLaunchIntentForPackage(packageName)
    val pi = if (launchIntent != null) {
      PendingIntent.getActivity(
        this, 0, launchIntent,
        PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
      )
    } else null

    return NotificationCompat.Builder(this, BG_CHANNEL_ID)
      .setSmallIcon(resolveSmallIcon())
      .setColor(0xFF9C2007.toInt())
      .setContentTitle("Genie Live Sync")
      .setContentText("Listening for instant updates")
      .setPriority(NotificationCompat.PRIORITY_MIN)
      .setOngoing(true)
      .setSilent(true)
      .setContentIntent(pi)
      .build()
  }

  private fun showAlertNotification(title: String, body: String, notifId: Int) {
    val nm = getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
    val launchIntent = packageManager.getLaunchIntentForPackage(packageName)?.apply {
      flags = Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TOP
    }
    val pi = if (launchIntent != null) {
      PendingIntent.getActivity(
        this, notifId, launchIntent,
        PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
      )
    } else null

    val notif = NotificationCompat.Builder(this, ALERT_CHANNEL_ID)
      .setSmallIcon(resolveSmallIcon())
      .setColor(0xFF9C2007.toInt())
      .setContentTitle(title)
      .setContentText(body)
      .setStyle(NotificationCompat.BigTextStyle().bigText(body))
      .setPriority(NotificationCompat.PRIORITY_HIGH)
      .setDefaults(NotificationCompat.DEFAULT_ALL)
      .setAutoCancel(true)
      .setContentIntent(pi)
      .build()

    nm.notify(notifId, notif)
  }

  private fun runLoop() {
    while (running.get()) {
      val prefs = getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
      val enabled = prefs.getBoolean(KEY_ENABLED, false)
      val token = prefs.getString(KEY_TOKEN, "") ?: ""
      val apiBase = (prefs.getString(KEY_API_BASE, "") ?: "").trimEnd('/')
      if (!enabled || token.isBlank() || apiBase.isBlank()) break

      try {
        pullDeltaAndNotify(apiBase, token)
        connectSse(apiBase, token)
      } catch (_: Throwable) {
      }

      if (running.get()) {
        try { Thread.sleep(5000L) } catch (_: InterruptedException) { break }
      }
    }
  }

  private fun connectSse(apiBase: String, token: String) {
    val url = URL("$apiBase/api/events")
    val conn = (url.openConnection() as HttpURLConnection).apply {
      requestMethod = "GET"
      connectTimeout = 15000
      readTimeout = 70000
      setRequestProperty("Authorization", "Bearer $token")
      setRequestProperty("Accept", "text/event-stream")
      setRequestProperty("Cache-Control", "no-cache")
    }
    activeConn = conn
    try {
      val code = conn.responseCode
      if (code != 200) {
        try { Thread.sleep(15000L) } catch (_: InterruptedException) {}
        return
      }
      val reader = BufferedReader(InputStreamReader(conn.inputStream))
      while (running.get()) {
        val line = reader.readLine() ?: break
        if (!line.startsWith("data:")) continue
        val raw = line.substring(5).trim()
        if (raw.isEmpty() || raw == "ping" || raw == "connected") continue
        handleSsePayload(apiBase, token, raw)
      }
    } finally {
      activeConn = null
      try { conn.disconnect() } catch (_: Throwable) {}
    }
  }

  private fun handleSsePayload(apiBase: String, token: String, raw: String) {
    try {
      val obj = JSONObject(raw)
      val type = obj.optString("type", "")
      if (type == "connected" || type == "ping" || type == "heartbeat") return

      val directMsg = obj.optString("MESSAGE", obj.optString("message", ""))
      if (type == "notification" && directMsg.isNotBlank()) {
        val level = obj.optString("LEVEL", obj.optString("level", "INFO")).uppercase()
        val title = if (level == "CRITICAL") "Genie critical alert" else "Genie \${level.lowercase()}"
        val nid = obj.optString("NOTIF_ID", "").hashCode().let { if (it == 0) (System.currentTimeMillis() % 100000).toInt() else it }
        showAlertNotification(title, directMsg, nid)
        return
      }
      pullDeltaAndNotify(apiBase, token)
    } catch (_: Throwable) {
      pullDeltaAndNotify(apiBase, token)
    }
  }

  private fun pullDeltaAndNotify(apiBase: String, token: String) {
    val prefs = getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
    val lastStamp = prefs.getLong(KEY_LAST_STAMP, 0L)
    if (lastStamp <= 0L) return

    val url = URL("$apiBase/api/fetchEvents?since_ms=$lastStamp")
    val conn = (url.openConnection() as HttpURLConnection).apply {
      requestMethod = "GET"
      connectTimeout = 12000
      readTimeout = 15000
      setRequestProperty("Authorization", "Bearer $token")
    }
    try {
      if (conn.responseCode != 200) return
      val body = conn.inputStream.bufferedReader().use { it.readText() }
      val json = JSONObject(body)
      val events: JSONArray = json.optJSONArray("data") ?: return
      var maxTs = lastStamp
      val notifList = mutableListOf<JSONObject>()

      for (i in 0 until events.length()) {
        val ev = events.optJSONObject(i) ?: continue
        val ts = ev.optLong("TIME_STAMP", 0L)
        if (ts > maxTs) maxTs = ts
        val col = ev.optString("COLLECTION", "")
        val act = ev.optString("ACTION", "").lowercase()
        if (col == "NOTIFICATIONS" && (act == "create" || act == "insert")) {
          notifList.add(ev)
        }
      }

      if (maxTs > lastStamp) {
        prefs.edit().putLong(KEY_LAST_STAMP, maxTs + 1L).apply()
      }

      if (notifList.isNotEmpty()) {
        val latest = notifList.last()
        val dataObj = latest.optJSONObject("DATA") ?: latest.optJSONObject("data") ?: JSONObject()
        val level = dataObj.optString("LEVEL", "INFO").uppercase()
        val title = if (level == "CRITICAL") "Genie critical alert" else "Genie \${level.lowercase()}"
        val msg = if (notifList.size == 1) {
          dataObj.optString("MESSAGE", "New Genie notification")
        } else {
          "You have \${notifList.size} new Genie updates."
        }
        val nid = dataObj.optString("NOTIF_ID", "").hashCode().let { if (it == 0) (System.currentTimeMillis() % 100000).toInt() else it }
        showAlertNotification(title, msg, nid)
      }
    } catch (_: Throwable) {
    } finally {
      try { conn.disconnect() } catch (_: Throwable) {}
    }
  }
}
`;

const GENIE_BOOT_RECEIVER_KT = `package ${PACKAGE_NAME}

import android.content.BroadcastReceiver
import android.app.NotificationManager
import android.content.Context
import android.content.Intent
import android.os.Build

class GenieBootReceiver : BroadcastReceiver() {
  override fun onReceive(context: Context, intent: Intent?) {
    if (intent?.action != Intent.ACTION_BOOT_COMPLETED) return
    val prefs = context.getSharedPreferences(GenieSyncService.PREFS_NAME, Context.MODE_PRIVATE)
    val enabled = prefs.getBoolean(GenieSyncService.KEY_ENABLED, false)
    val token = prefs.getString(GenieSyncService.KEY_TOKEN, "") ?: ""
    val apiBase = prefs.getString(GenieSyncService.KEY_API_BASE, "") ?: ""
    if (!enabled || token.isBlank() || apiBase.isBlank()) return

    val svc = Intent(context, GenieSyncService::class.java)
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
      context.startForegroundService(svc)
    } else {
      context.startService(svc)
    }
  }
}
`;

const GENIE_SYNC_MODULE_KT = `package ${PACKAGE_NAME}

import android.app.NotificationManager
import android.content.Context
import android.content.Intent
import android.os.Build
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.bridge.ReactContextBaseJavaModule
import com.facebook.react.bridge.ReactMethod

class GenieSyncModule(private val reactCtx: ReactApplicationContext) : ReactContextBaseJavaModule(reactCtx) {
  override fun getName(): String = "GenieSync"

  @ReactMethod
  fun startSync(apiBase: String, token: String, lastStamp: Double) {
    val prefs = reactCtx.getSharedPreferences(GenieSyncService.PREFS_NAME, Context.MODE_PRIVATE)
    val editor = prefs.edit()
      .putString(GenieSyncService.KEY_API_BASE, apiBase)
      .putString(GenieSyncService.KEY_TOKEN, token)
      .putBoolean(GenieSyncService.KEY_ENABLED, true)
    if (lastStamp > 0) {
      editor.putLong(GenieSyncService.KEY_LAST_STAMP, lastStamp.toLong())
    }
    editor.apply()

    val intent = Intent(reactCtx, GenieSyncService::class.java)
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
      reactCtx.startForegroundService(intent)
    } else {
      reactCtx.startService(intent)
    }
  }

  @ReactMethod
  fun updateStamp(lastStamp: Double) {
    if (lastStamp <= 0) return
    val prefs = reactCtx.getSharedPreferences(GenieSyncService.PREFS_NAME, Context.MODE_PRIVATE)
    val cur = prefs.getLong(GenieSyncService.KEY_LAST_STAMP, 0L)
    val next = lastStamp.toLong()
    if (next > cur) {
      prefs.edit().putLong(GenieSyncService.KEY_LAST_STAMP, next).apply()
    }
  }

  @ReactMethod
  fun stopSync() {
    val prefs = reactCtx.getSharedPreferences(GenieSyncService.PREFS_NAME, Context.MODE_PRIVATE)
    prefs.edit().putBoolean(GenieSyncService.KEY_ENABLED, false).remove(GenieSyncService.KEY_TOKEN).apply()
    reactCtx.stopService(Intent(reactCtx, GenieSyncService::class.java))
  }

  @ReactMethod
  fun clearAlerts() {
    try {
      val nm = reactCtx.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
      if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
        val active = nm.activeNotifications
        var hasFg = false
        for (sbn in active) {
          if (sbn.id == GenieSyncService.FG_NOTIF_ID) {
            hasFg = true
          } else {
            nm.cancel(sbn.tag, sbn.id)
          }
        }
        if (!hasFg) nm.cancelAll()
      } else {
        nm.cancelAll()
      }
    } catch (_: Throwable) {}
  }
}
`;

const GENIE_SYNC_PACKAGE_KT = `package ${PACKAGE_NAME}

import com.facebook.react.ReactPackage
import com.facebook.react.bridge.NativeModule
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.uimanager.ViewManager

class GenieSyncPackage : ReactPackage {
  override fun createNativeModules(reactContext: ReactApplicationContext): List<NativeModule> =
    listOf(GenieSyncModule(reactContext))

  override fun createViewManagers(reactContext: ReactApplicationContext): List<ViewManager<*, *>> =
    emptyList()
}
`;

function ensurePermission(manifest, perm) {
  manifest['uses-permission'] = manifest['uses-permission'] || [];
  const exists = manifest['uses-permission'].some((p) => p?.$?.['android:name'] === perm);
  if (!exists) {
    manifest['uses-permission'].push({ $: { 'android:name': perm } });
  }
}

module.exports = function withGenieLiveSync(config) {
  config = withAndroidManifest(config, (mod) => {
    const manifest = mod.modResults.manifest;
    [
      'android.permission.FOREGROUND_SERVICE',
      'android.permission.FOREGROUND_SERVICE_DATA_SYNC',
      'android.permission.RECEIVE_BOOT_COMPLETED',
      'android.permission.WAKE_LOCK',
      'android.permission.POST_NOTIFICATIONS',
    ].forEach((p) => ensurePermission(manifest, p));

    const app = manifest.application?.[0];
    if (app) {
      app.service = app.service || [];
      if (!app.service.some((s) => s?.$?.['android:name'] === '.GenieSyncService')) {
        app.service.push({
          $: {
            'android:name': '.GenieSyncService',
            'android:exported': 'false',
            'android:foregroundServiceType': 'dataSync',
          },
        });
      }

      app.receiver = app.receiver || [];
      if (!app.receiver.some((r) => r?.$?.['android:name'] === '.GenieBootReceiver')) {
        app.receiver.push({
          $: {
            'android:name': '.GenieBootReceiver',
            'android:exported': 'false',
          },
          'intent-filter': [
            {
              action: [{ $: { 'android:name': 'android.intent.action.BOOT_COMPLETED' } }],
            },
          ],
        });
      }
    }
    return mod;
  });

  config = withMainApplication(config, (mod) => {
    let contents = mod.modResults.contents;
    if (!contents.includes('GenieSyncPackage()')) {
      if (contents.includes('PackageList(this).packages.apply {')) {
        contents = contents.replace(
          'PackageList(this).packages.apply {',
          'PackageList(this).packages.apply {\n              add(GenieSyncPackage())'
        );
      } else if (contents.includes('PackageList(this).packages')) {
        contents = contents.replace(
          'PackageList(this).packages',
          'PackageList(this).packages.toMutableList().apply { add(GenieSyncPackage()) }'
        );
      }
    }
    mod.modResults.contents = contents;
    return mod;
  });

  config = withDangerousMod(config, [
    'android',
    async (mod) => {
      const targetDir = path.join(mod.modRequest.platformProjectRoot, 'app', 'src', 'main', 'java', PACKAGE_DIR);
      fs.mkdirSync(targetDir, { recursive: true });
      fs.writeFileSync(path.join(targetDir, 'GenieSyncService.kt'), GENIE_SYNC_SERVICE_KT, 'utf8');
      fs.writeFileSync(path.join(targetDir, 'GenieBootReceiver.kt'), GENIE_BOOT_RECEIVER_KT, 'utf8');
      fs.writeFileSync(path.join(targetDir, 'GenieSyncModule.kt'), GENIE_SYNC_MODULE_KT, 'utf8');
      fs.writeFileSync(path.join(targetDir, 'GenieSyncPackage.kt'), GENIE_SYNC_PACKAGE_KT, 'utf8');
      return mod;
    },
  ]);

  return config;
};
