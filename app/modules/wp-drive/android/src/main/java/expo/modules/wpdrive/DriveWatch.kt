package expo.modules.wpdrive

import android.Manifest
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.os.Build
import androidx.core.app.NotificationCompat
import androidx.core.app.NotificationManagerCompat
import androidx.core.content.ContextCompat
import com.google.android.gms.location.ActivityRecognition
import com.google.android.gms.location.ActivityTransition
import com.google.android.gms.location.ActivityTransitionRequest
import com.google.android.gms.location.DetectedActivity
import org.json.JSONArray

/**
 * Watches "in a vehicle" with Google's Activity Recognition transitions. It works with the app closed:
 * the system calls TransitionReceiver, which posts a local notification. No location permission is used.
 *  - leaving the vehicle, no parking active  -> "don't forget to start the parking"
 *  - entering the vehicle, parking active    -> "don't forget to stop the parking"
 */
object DriveWatch {
  private const val PREFS = "wp_drive"
  private const val CHANNEL = "wp_drive_events"

  private fun prefs(c: Context) = c.getSharedPreferences(PREFS, Context.MODE_PRIVATE)

  fun hasPermission(c: Context): Boolean =
    Build.VERSION.SDK_INT < Build.VERSION_CODES.Q ||
      ContextCompat.checkSelfPermission(c, Manifest.permission.ACTIVITY_RECOGNITION) == PackageManager.PERMISSION_GRANTED

  private fun pending(c: Context): PendingIntent {
    val i = Intent(c, TransitionReceiver::class.java).setPackage(c.packageName)
    val flags = PendingIntent.FLAG_UPDATE_CURRENT or (if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) PendingIntent.FLAG_MUTABLE else 0)
    return PendingIntent.getBroadcast(c, 4711, i, flags)
  }

  fun register(c: Context, onDone: (Boolean) -> Unit = {}) {
    if (!hasPermission(c)) { log(c, "register: no permission"); onDone(false); return }
    val transitions = listOf(ActivityTransition.ACTIVITY_TRANSITION_ENTER, ActivityTransition.ACTIVITY_TRANSITION_EXIT).map {
      ActivityTransition.Builder().setActivityType(DetectedActivity.IN_VEHICLE).setActivityTransition(it).build()
    }
    try {
      ActivityRecognition.getClient(c).requestActivityTransitionUpdates(ActivityTransitionRequest(transitions), pending(c))
        .addOnSuccessListener { log(c, "register: ok"); onDone(true) }
        .addOnFailureListener { log(c, "register: failed ${it.message}"); onDone(false) }
    } catch (e: SecurityException) { log(c, "register: security ${e.message}"); onDone(false) }
  }

  fun unregister(c: Context) {
    try { ActivityRecognition.getClient(c).removeActivityTransitionUpdates(pending(c)) } catch (_: Exception) {}
    log(c, "unregister")
  }

  fun hasBgLocation(c: Context): Boolean =
    Build.VERSION.SDK_INT < Build.VERSION_CODES.Q ||
      ContextCompat.checkSelfPermission(c, Manifest.permission.ACCESS_BACKGROUND_LOCATION) == PackageManager.PERMISSION_GRANTED
  fun dismissPark(c: Context) { NotificationManagerCompat.from(c).cancel(7101) }

  /** Starts the JS task that looks up street and rules and replaces the plain notice. */
  private fun startRichTask(c: Context) {
    if (!hasBgLocation(c)) { log(c, "  rich notice: no background location"); return }
    try {
      c.startService(Intent(c, DriveTaskService::class.java))
      com.facebook.react.HeadlessJsTaskService.acquireWakeLockNow(c)
      log(c, "  rich notice: task started")
    } catch (e: Exception) { log(c, "  rich notice: failed ${e.message}") }
  }

  // --- Bluetooth: the car's Bluetooth disconnecting = engine off, faster than activity recognition ---
  fun hasBtPermission(c: Context): Boolean =
    Build.VERSION.SDK_INT < Build.VERSION_CODES.S ||
      ContextCompat.checkSelfPermission(c, Manifest.permission.BLUETOOTH_CONNECT) == PackageManager.PERMISSION_GRANTED

  /** Paired devices as JSON [{name,address}] (needs the Bluetooth permission). */
  @android.annotation.SuppressLint("MissingPermission")
  fun bondedDevices(c: Context): String {
    val arr = JSONArray()
    if (!hasBtPermission(c)) return arr.toString()
    try {
      val bm = c.getSystemService(Context.BLUETOOTH_SERVICE) as? android.bluetooth.BluetoothManager
      for (d in bm?.adapter?.bondedDevices ?: emptySet()) arr.put(org.json.JSONObject().put("name", d.name ?: d.address).put("address", d.address))
    } catch (_: Exception) {}
    return arr.toString()
  }
  fun setBtDevice(c: Context, address: String?, name: String?) {
    prefs(c).edit().apply { if (address == null) { remove("bt_addr"); remove("bt_name") } else { putString("bt_addr", address); putString("bt_name", name ?: address) } }.apply()
    log(c, "bluetooth car: ${name ?: "none"}")
  }
  fun btName(c: Context): String? = prefs(c).getString("bt_name", null)
  fun btAddress(c: Context): String? = prefs(c).getString("bt_addr", null)

  fun setEnabled(c: Context, on: Boolean) { prefs(c).edit().putBoolean("enabled", on).apply() }
  fun isEnabled(c: Context) = prefs(c).getBoolean("enabled", false)
  /** The user took over (stopped the parking, forgot the spot): no automatic "stop the parking" for the last exit. */
  fun clearAutoParked(c: Context) { prefs(c).edit().remove("auto_parked").apply() }
  fun setParkingActive(c: Context, on: Boolean) {
    prefs(c).edit().putBoolean("active", on).apply()
    if (on) cancelReminder(c, "parking active")
  }

  // ---- Reminder: "Glöm inte starta parkeringen" once more if the first notice was left alone ----
  fun setReminderMin(c: Context, min: Int) { prefs(c).edit().putInt("reminder_min", DriveDecision.clampReminderMin(min)).apply() }
  private fun reminderAlarm(c: Context): PendingIntent =
    PendingIntent.getBroadcast(c, 4714, Intent(c, ReminderReceiver::class.java).setPackage(c.packageName), PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE)
  private fun scheduleReminder(c: Context, kind: String = "park") {
    prefs(c).edit().putString("reminder_kind", kind).apply()
    val min = prefs(c).getInt("reminder_min", 15)
    val delay = DriveDecision.reminderDelayMs(min) ?: return
    val am = c.getSystemService(Context.ALARM_SERVICE) as android.app.AlarmManager
    am.setAndAllowWhileIdle(android.app.AlarmManager.RTC_WAKEUP, System.currentTimeMillis() + delay, reminderAlarm(c))
    log(c, "  reminder in $min min")
  }
  /** Cancels a coming reminder and removes one already shown. */
  fun cancelReminder(c: Context, why: String = "done") {
    try { (c.getSystemService(Context.ALARM_SERVICE) as android.app.AlarmManager).cancel(reminderAlarm(c)) } catch (_: Exception) {}
    try { NotificationManagerCompat.from(c).cancel(7104); NotificationManagerCompat.from(c).cancel(7105) } catch (_: Exception) {}
    // The user says the parking is ended (in the app): the "stop the parking" notice goes too.
    if (why == "app") try { NotificationManagerCompat.from(c).cancel(7102) } catch (_: Exception) {}
    log(c, "  reminder off ($why)")
  }
  /** Is the first notice still waiting in the shade? A swipe, a tap or a button press removes it. */
  private fun noticeStillShown(c: Context): Boolean = try {
    val nm = c.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
    nm.activeNotifications.any { it.id == 7101 || it.tag == "wp-drive-exit" }
  } catch (_: Exception) { true }
  private fun stopNoticeStillShown(c: Context): Boolean = try {
    (c.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager).activeNotifications.any { it.id == 7102 }
  } catch (_: Exception) { true }
  /** "Har du stängt av parkeringen?" once more, if the first one is still in the shade and the user has not answered. */
  private fun fireStopReminder(c: Context) {
    val p = prefs(c)
    val nm = NotificationManagerCompat.from(c)
    if (!p.getBoolean("enabled", false) || !nm.areNotificationsEnabled() || !stopNoticeStillShown(c)) { log(c, "stop reminder skipped"); return }
    val t = texts(c, "stop")
    val launch = c.packageManager.getLaunchIntentForPackage(c.packageName)?.apply { addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TOP) }
    val tap = PendingIntent.getActivity(c, 3, launch, PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE)
    val n = NotificationCompat.Builder(c, CHANNEL)
      .setSmallIcon(c.applicationInfo.icon)
      .setContentTitle(t.first).setContentText(t.second)
      .setPriority(NotificationCompat.PRIORITY_HIGH).setCategory(NotificationCompat.CATEGORY_REMINDER)
      .setAutoCancel(false).setContentIntent(tap).build()
    try { nm.notify(7105, n); log(c, "  notified: stop reminder") } catch (e: SecurityException) { log(c, "  notify denied") }
  }
  fun fireReminder(c: Context) {
    val p = prefs(c)
    if (p.getString("reminder_kind", "park") == "stop") { fireStopReminder(c); return }
    val nm = NotificationManagerCompat.from(c)
    val d = DriveDecision.reminder(p.getBoolean("enabled", false), p.getBoolean("active", false), noticeStillShown(c), nm.areNotificationsEnabled())
    if (d != DriveDecision.Reminder.FIRE) { log(c, d.logLine ?: "reminder skipped"); return }
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
      (c.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager).createNotificationChannel(NotificationChannel(CHANNEL, "Bilresor", NotificationManager.IMPORTANCE_HIGH))
    }
    val o = try { org.json.JSONObject(p.getString("texts", "{}") ?: "{}") } catch (_: Exception) { org.json.JSONObject() }
    val launch = c.packageManager.getLaunchIntentForPackage(c.packageName)?.apply { addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TOP) }
    val tap = PendingIntent.getActivity(c, 2, launch, PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE)
    val done = PendingIntent.getBroadcast(c, 4715, Intent(c, ReminderDoneReceiver::class.java).setPackage(c.packageName), PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE)
    val n = NotificationCompat.Builder(c, CHANNEL)
      .setSmallIcon(c.applicationInfo.icon)
      .setContentTitle(o.optString("reminderTitle", "Glöm inte att parkera"))
      .setContentText(o.optString("reminderBody", "Du klev ur bilen för en stund sedan. Tryck för att se vad som gäller."))
      .setPriority(NotificationCompat.PRIORITY_HIGH).setCategory(NotificationCompat.CATEGORY_REMINDER)
      .setAutoCancel(true).setContentIntent(tap).setDeleteIntent(done)
      .addAction(0, o.optString("doneBtn", "Jag har redan parkerat"), done).build()
    try { nm.notify(7104, n); log(c, "  notified: reminder") } catch (e: SecurityException) { log(c, "  notify denied") }
  }

  fun setTexts(c: Context, json: String) { prefs(c).edit().putString("texts", json).apply() }

  /** Called by TransitionReceiver for each transition. */
  fun onTransition(c: Context, entered: Boolean, source: String = "activity") {
    val p = prefs(c)
    log(c, (if (entered) "event: start driving" else "event: left vehicle") + " ($source)")
    trailOnTransition(c, entered, source)
    // Driving off again ends the previous stop: the next exit is a new one, not a duplicate of the last.
    if (entered) { p.edit().remove("last_park").apply(); cancelReminder(c, "driving again") }
    val kind = if (entered) "stop" else "park"
    val now = System.currentTimeMillis()
    // Leaving the car counts as parking: driving off later gives "stop the parking" even without "I have parked".
    val autoParked = entered && DriveDecision.autoParkedStop(p.getLong("auto_parked", 0L), now)
    if (entered) p.edit().remove("auto_parked").apply()
    val d = DriveDecision.transition(entered, p.getBoolean("enabled", false), p.getBoolean("active", false) || autoParked, p.getLong("last_$kind", 0L), now, gapMs(c))
    if (d.logLine != null) { log(c, d.logLine); return }
    p.edit().putLong("last_$kind", now).apply()
    if (kind == "park") scheduleExitNotice(c, p.getInt("exit_delay_sec", 60)) else { notify(c, kind); scheduleReminder(c, "stop") }
  }

  /** Shortest time between two notices of the same kind (user setting, default 5 min). */
  fun setExitGap(c: Context, sec: Int) { prefs(c).edit().putInt("exit_gap_sec", DriveDecision.clampExitGapSec(sec)).apply() }
  private fun gapMs(c: Context): Long = prefs(c).getInt("exit_gap_sec", 300) * 1000L
  fun setExitDelay(c: Context, sec: Int) { prefs(c).edit().putInt("exit_delay_sec", DriveDecision.clampExitDelaySec(sec)).apply() }
  fun exitDelay(c: Context): Int = prefs(c).getInt("exit_delay_sec", 60)

  /** The "you left the car" notice, after the user's chosen delay (0 = at once). */
  private fun scheduleExitNotice(c: Context, delaySec: Int) {
    cancelExitNotice(c)
    when (DriveDecision.exitWay(delaySec, TrailService.isRunning(c))) {
      DriveDecision.ExitWay.AT_ONCE -> fireExitNotice(c)
      // The trail service is a foreground service: it keeps the process alive for exact short delays.
      DriveDecision.ExitWay.VIA_SERVICE -> { TrailService.finishIn(c, delaySec); log(c, "  notice in $delaySec s (service)") }
      DriveDecision.ExitWay.VIA_ALARM -> {
        val am = c.getSystemService(Context.ALARM_SERVICE) as android.app.AlarmManager
        am.setAndAllowWhileIdle(android.app.AlarmManager.RTC_WAKEUP, System.currentTimeMillis() + delaySec * 1000L, exitAlarm(c))
        log(c, "  notice in $delaySec s (alarm)")
      }
    }
  }
  private fun exitAlarm(c: Context): PendingIntent =
    PendingIntent.getBroadcast(c, 4713, Intent(c, ExitNoticeReceiver::class.java).setPackage(c.packageName), PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE)
  fun cancelExitNotice(c: Context) {
    try { (c.getSystemService(Context.ALARM_SERVICE) as android.app.AlarmManager).cancel(exitAlarm(c)) } catch (_: Exception) {}
    TrailService.cancelFinish(c)
  }

  /** Posts the plain notice and starts the rich one, unless a parking was started meanwhile. */
  fun fireExitNotice(c: Context) {
    val p = prefs(c)
    if (!DriveDecision.shouldFireExitNotice(p.getBoolean("enabled", false), p.getBoolean("active", false))) { log(c, "  notice skipped (off or parking active)"); return }
    notify(c, "park")
    p.edit().putLong("auto_parked", System.currentTimeMillis()).apply()
    startRichTask(c)
    scheduleReminder(c)
  }

  /** Trail on while driving, off when you leave the car. Needs background location and the on switch. */
  private fun trailOnTransition(c: Context, entered: Boolean, source: String) {
    if (!prefs(c).getBoolean("enabled", false) || !hasBgLocation(c)) return
    if (entered) { cancelExitNotice(c); if (!prefs(c).getBoolean("active", false)) TrailService.start(c) }
    else {
      if (source == "bluetooth") prefs(c).edit().putLong("bt_at", System.currentTimeMillis()).apply()
      else prefs(c).edit().remove("bt_at").apply()
    }
  }
  fun btAt(c: Context): Long = prefs(c).getLong("bt_at", 0L)

  private fun notify(c: Context, kind: String) {
    val nm = NotificationManagerCompat.from(c)
    if (!nm.areNotificationsEnabled()) { log(c, "  skipped: notifications off"); return }
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
      val ch = NotificationChannel(CHANNEL, "Bilresor", NotificationManager.IMPORTANCE_HIGH)
      (c.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager).createNotificationChannel(ch)
    }
    val t = texts(c, kind)
    val launch = c.packageManager.getLaunchIntentForPackage(c.packageName)?.apply { addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TOP) }
    val tap = PendingIntent.getActivity(c, 1, launch, PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE)
    val n = NotificationCompat.Builder(c, CHANNEL)
      .setSmallIcon(c.applicationInfo.icon)
      .setContentTitle(t.first).setContentText(t.second)
      .setPriority(NotificationCompat.PRIORITY_HIGH).setCategory(NotificationCompat.CATEGORY_REMINDER)
      .setAutoCancel(false).setContentIntent(tap).build()
    try { nm.notify(if (kind == "park") 7101 else 7102, n); log(c, "  notified: $kind") } catch (e: SecurityException) { log(c, "  notify denied") }
  }

  private fun texts(c: Context, kind: String): Pair<String, String> {
    val sv = Pair(if (kind == "park") "Glöm inte att parkera" else "Har du stängt av parkeringen?",
      if (kind == "park") "Tryck här för att öppna WisePark." else "Tryck här för att öppna din parkeringsapp.")
    val raw = prefs(c).getString("texts", null) ?: return sv
    return try {
      val o = org.json.JSONObject(raw)
      Pair(o.getString("${kind}Title"), o.getString("${kind}Body"))
    } catch (_: Exception) { sv }
  }

  fun log(c: Context, line: String) {
    val p = prefs(c)
    val arr = try { JSONArray(p.getString("log", "[]")) } catch (_: Exception) { JSONArray() }
    val stamp = java.text.SimpleDateFormat("MM-dd HH:mm:ss", java.util.Locale.US).format(java.util.Date())
    arr.put("$stamp $line")
    val keep = JSONArray()
    for (i in maxOf(0, arr.length() - 60) until arr.length()) keep.put(arr.get(i))  // = DriveDecision.trimLog
    p.edit().putString("log", keep.toString()).apply()
  }

  fun getLog(c: Context): String = prefs(c).getString("log", "[]") ?: "[]"
  fun clearLog(c: Context) { prefs(c).edit().remove("log").apply() }
}
