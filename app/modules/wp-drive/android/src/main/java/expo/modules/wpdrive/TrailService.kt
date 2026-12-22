package expo.modules.wpdrive

import android.annotation.SuppressLint
import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.app.Service
import android.content.Context
import android.content.BroadcastReceiver
import android.content.Intent
import android.content.pm.ServiceInfo
import android.os.Build
import android.os.IBinder
import androidx.core.app.NotificationCompat
import com.google.android.gms.location.ActivityRecognition
import com.google.android.gms.location.ActivityRecognitionResult
import com.google.android.gms.location.DetectedActivity
import com.google.android.gms.location.LocationCallback
import com.google.android.gms.location.LocationRequest
import com.google.android.gms.location.LocationResult
import com.google.android.gms.location.LocationServices
import com.google.android.gms.location.Priority
import org.json.JSONArray
import org.json.JSONObject

/**
 * Keeps a short rolling trail of positions while you drive (started by "entered vehicle",
 * stopped by "left vehicle" or the car's Bluetooth). About every 5 s, every 2 s when slow, so
 * the JS side can tell where the speed fell to zero. GPS is off when no driving is detected.
 */
class TrailService : Service() {
  private val client by lazy { LocationServices.getFusedLocationProviderClient(this) }
  private val handler = android.os.Handler(android.os.Looper.getMainLooper())
  private var intervalMs = FAST_MS_SLOW
  private val callback = object : LocationCallback() {
    override fun onLocationResult(r: LocationResult) {
      for (l in r.locations) {
        DriveTrail.add(this@TrailService, l.latitude, l.longitude, if (l.hasSpeed()) l.speed.toDouble() else null, l.accuracy.toDouble(), l.time)
        val sp = if (l.hasSpeed()) l.speed else 10f
        val want = if (sp < 4f) FAST_MS_SLOW else MOVING_MS
        if (want != intervalMs) { intervalMs = want; request() }
      }
    }
  }

  override fun onBind(i: Intent?): IBinder? = null

  override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
    if (intent?.action == ACTION_STOP) { stopSelf(); return START_NOT_STICKY }
    handler.removeCallbacksAndMessages(null)
    if (intent?.action == ACTION_FINISH) {
      // Left the car: stop logging, stay alive (foreground) until the notice is due.
      startForegroundCompat()
      try { client.removeLocationUpdates(callback) } catch (_: Exception) {}
      try { ActivityRecognition.getClient(this).removeActivityUpdates(walkIntent(this)) } catch (_: Exception) {}
      val sec = intent.getIntExtra("sec", 0)
      handler.postDelayed({ DriveWatch.fireExitNotice(this); stopSelf() }, sec * 1000L)
      return START_NOT_STICKY
    }
    running = true
    startForegroundCompat()
    request()
    watchWalking()
    return START_STICKY
  }

  @SuppressLint("MissingPermission")
  private fun request() {
    try {
      client.removeLocationUpdates(callback)
      val req = LocationRequest.Builder(Priority.PRIORITY_HIGH_ACCURACY, intervalMs).setMinUpdateIntervalMillis(intervalMs / 2).build()
      client.requestLocationUpdates(req, callback, mainLooper)
    } catch (e: SecurityException) { DriveWatch.log(this, "trail: no location permission"); stopSelf() }
  }

  /** Sampled activity (every 5 s) while driving: "walking" arrives within seconds, long before the vehicle-exit transition. */
  @SuppressLint("MissingPermission")
  private fun watchWalking() {
    try { ActivityRecognition.getClient(this).requestActivityUpdates(5000L, walkIntent(this)) }
    catch (e: SecurityException) { DriveWatch.log(this, "trail: no activity permission") }
  }

  private fun startForegroundCompat() {
    val nm = getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) nm.createNotificationChannel(NotificationChannel(CHANNEL, "Färdspår", NotificationManager.IMPORTANCE_MIN))
    val n: Notification = NotificationCompat.Builder(this, CHANNEL)
      .setSmallIcon(applicationInfo.icon).setContentTitle("WisePark minns var bilen stannar")
      .setPriority(NotificationCompat.PRIORITY_MIN).setOngoing(true).build()
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) startForeground(NOTIF_ID, n, ServiceInfo.FOREGROUND_SERVICE_TYPE_LOCATION)
    else startForeground(NOTIF_ID, n)
  }

  override fun onDestroy() {
    running = false
    handler.removeCallbacksAndMessages(null)
    try { client.removeLocationUpdates(callback) } catch (_: Exception) {}
    try { ActivityRecognition.getClient(this).removeActivityUpdates(walkIntent(this)) } catch (_: Exception) {}
    DriveWatch.log(this, "trail: stopped")
    super.onDestroy()
  }

  companion object {
    private const val CHANNEL = "wp_trail"
    private const val NOTIF_ID = 7103
    private const val FAST_MS_SLOW = 2000L
    private const val MOVING_MS = 5000L
    const val ACTION_STOP = "expo.modules.wpdrive.TRAIL_STOP"
    const val ACTION_FINISH = "expo.modules.wpdrive.TRAIL_FINISH"
    @Volatile private var running = false
    fun isRunning(@Suppress("UNUSED_PARAMETER") c: Context) = running
    fun finishIn(c: Context, sec: Int) {
      try { androidx.core.content.ContextCompat.startForegroundService(c, Intent(c, TrailService::class.java).setAction(ACTION_FINISH).putExtra("sec", sec)) } catch (_: Exception) {}
    }
    fun cancelFinish(c: Context) { /* a new start (entering the vehicle) clears the pending notice in onStartCommand */ }

    fun start(c: Context) {
      DriveTrail.clear(c)
      try { androidx.core.content.ContextCompat.startForegroundService(c, Intent(c, TrailService::class.java)); DriveWatch.log(c, "trail: started") }
      catch (e: Exception) { DriveWatch.log(c, "trail: start failed ${e.message}") }
    }
    fun walkIntent(c: Context): PendingIntent =
      PendingIntent.getBroadcast(c, 4712, Intent(c, WalkReceiver::class.java).setPackage(c.packageName),
        PendingIntent.FLAG_UPDATE_CURRENT or (if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) PendingIntent.FLAG_MUTABLE else 0))
    fun stop(c: Context) { try { c.stopService(Intent(c, TrailService::class.java)) } catch (_: Exception) {} }
  }
}

/** The rolling trail: the last ~10 minutes of points, kept in SharedPreferences. */
object DriveTrail {
  private const val MAX = 300
  private fun prefs(c: Context) = c.getSharedPreferences("wp_drive", Context.MODE_PRIVATE)
  @Synchronized fun add(c: Context, lat: Double, lng: Double, speed: Double?, acc: Double, t: Long) {
    val arr = try { JSONArray(prefs(c).getString("trail", "[]")) } catch (_: Exception) { JSONArray() }
    arr.put(JSONObject().put("lat", lat).put("lng", lng).put("speed", speed ?: JSONObject.NULL).put("accuracy", acc).put("t", t))
    val keep = JSONArray()
    for (i in maxOf(0, arr.length() - MAX) until arr.length()) keep.put(arr.get(i))
    prefs(c).edit().putString("trail", keep.toString()).apply()
  }
  /** Speed of the latest point in m/s (0 when unknown or no trail). */
  fun lastSpeed(c: Context): Double {
    val arr = try { JSONArray(prefs(c).getString("trail", "[]")) } catch (_: Exception) { return 0.0 }
    if (arr.length() == 0) return 0.0
    val o = arr.getJSONObject(arr.length() - 1)
    return if (o.isNull("speed")) 0.0 else o.getDouble("speed")
  }
  @Synchronized fun clear(c: Context) { prefs(c).edit().remove("trail").apply() }
  fun get(c: Context): String = prefs(c).getString("trail", "[]") ?: "[]"
}

/** Walking detected while the trail runs and the car is slow: you have left the car. Notify at once. */
class WalkReceiver : BroadcastReceiver() {
  override fun onReceive(context: Context, intent: Intent) {
    if (!ActivityRecognitionResult.hasResult(intent)) return
    val r = ActivityRecognitionResult.extractResult(intent) ?: return
    val walking = r.probableActivities.any {
      (it.type == DetectedActivity.WALKING || it.type == DetectedActivity.ON_FOOT || it.type == DetectedActivity.RUNNING) && it.confidence >= 70
    }
    if (!walking || DriveTrail.lastSpeed(context) > 2.5) return
    DriveWatch.onTransition(context, false, "walking")
  }
}

/** Fires the exit notice when the delay ran out and no foreground service carried it. */
class ExitNoticeReceiver : BroadcastReceiver() {
  override fun onReceive(context: Context, intent: Intent) { DriveWatch.fireExitNotice(context) }
}

/** The reminder alarm went off. */
class ReminderReceiver : BroadcastReceiver() {
  override fun onReceive(context: Context, intent: Intent) { DriveWatch.fireReminder(context) }
}

/** "Jag har redan parkerat" on the reminder, or the reminder swiped away: no more reminders. */
class ReminderDoneReceiver : BroadcastReceiver() {
  override fun onReceive(context: Context, intent: Intent) {
    DriveWatch.cancelReminder(context, "user")
    androidx.core.app.NotificationManagerCompat.from(context).cancel(7101)
    androidx.core.app.NotificationManagerCompat.from(context).cancel("wp-drive-exit", 0)
  }
}
