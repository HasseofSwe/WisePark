package expo.modules.wpdrive

import android.annotation.SuppressLint
import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.Service
import android.content.Context
import android.content.Intent
import android.content.pm.ServiceInfo
import android.os.Build
import android.os.IBinder
import androidx.core.app.NotificationCompat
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
    startForegroundCompat()
    request()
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
    try { client.removeLocationUpdates(callback) } catch (_: Exception) {}
    DriveWatch.log(this, "trail: stopped")
    super.onDestroy()
  }

  companion object {
    private const val CHANNEL = "wp_trail"
    private const val NOTIF_ID = 7103
    private const val FAST_MS_SLOW = 2000L
    private const val MOVING_MS = 5000L
    const val ACTION_STOP = "expo.modules.wpdrive.TRAIL_STOP"

    fun start(c: Context) {
      DriveTrail.clear(c)
      try { androidx.core.content.ContextCompat.startForegroundService(c, Intent(c, TrailService::class.java)); DriveWatch.log(c, "trail: started") }
      catch (e: Exception) { DriveWatch.log(c, "trail: start failed ${e.message}") }
    }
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
  @Synchronized fun clear(c: Context) { prefs(c).edit().remove("trail").apply() }
  fun get(c: Context): String = prefs(c).getString("trail", "[]") ?: "[]"
}
