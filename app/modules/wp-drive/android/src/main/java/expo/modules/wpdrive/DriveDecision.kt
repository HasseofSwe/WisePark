package expo.modules.wpdrive

/**
 * Pure decision logic for the exit/stop notices. No Android classes here, so it can be unit tested on a plain JVM
 * (see app/modules/wp-drive/jvmtest). DriveWatch reads the settings and acts on what these functions return.
 */
object DriveDecision {
  enum class Transition(val logLine: String?) {
    SKIP_OFF("  skipped: off"),
    SKIP_NO_PARKING("  skipped: no parking active"),
    SKIP_ALREADY_ACTIVE("  skipped: parking already active"),
    SKIP_TOO_SOON("  skipped: too soon"),
    NOTIFY_STOP(null),   // entered the car with parking active: "stop the parking"
    SCHEDULE_PARK(null), // left the car with no parking: "start the parking" (after the user's delay)
  }

  /**
   * [lastSameKindMs] is the time of the last notice of the same kind (0 = never). When the user drives off, the caller
   * must already have cleared the "park" time, because driving off ends the previous stop.
   */
  fun transition(entered: Boolean, enabled: Boolean, parkingActive: Boolean, lastSameKindMs: Long, nowMs: Long, gapMs: Long): Transition {
    if (!enabled) return Transition.SKIP_OFF
    if (entered && !parkingActive) return Transition.SKIP_NO_PARKING
    if (!entered && parkingActive) return Transition.SKIP_ALREADY_ACTIVE
    if (nowMs - lastSameKindMs < gapMs) return Transition.SKIP_TOO_SOON
    return if (entered) Transition.NOTIFY_STOP else Transition.SCHEDULE_PARK
  }

  /**
   * Leaving the car counts as parking by itself: driving off again later (after [MIN_STAY_MS], within [MAX_STAY_MS])
   * gives "stop the parking" even if the user never tapped "I have parked".
   */
  const val MIN_STAY_MS = 10 * 60_000L
  const val MAX_STAY_MS = 12 * 3600_000L
  fun autoParkedStop(autoAtMs: Long, nowMs: Long): Boolean = autoAtMs > 0 && nowMs - autoAtMs in MIN_STAY_MS..MAX_STAY_MS

  enum class ExitWay { AT_ONCE, VIA_SERVICE, VIA_ALARM }
  fun exitWay(delaySec: Int, trailServiceRunning: Boolean): ExitWay = when {
    delaySec <= 0 -> ExitWay.AT_ONCE
    trailServiceRunning -> ExitWay.VIA_SERVICE
    else -> ExitWay.VIA_ALARM
  }

  /** The plain "you left the car" notice is skipped when the feature is off or a parking is already running. */
  fun shouldFireExitNotice(enabled: Boolean, parkingActive: Boolean) = enabled && !parkingActive

  enum class Reminder(val logLine: String?) {
    FIRE(null),
    SKIP_OFF_OR_ACTIVE("reminder skipped (off or parking active)"),
    SKIP_HANDLED("reminder skipped (notice already handled)"),
    SKIP_NOTIFS_OFF("reminder skipped: notifications off"),
  }
  fun reminder(enabled: Boolean, parkingActive: Boolean, noticeStillShown: Boolean, notificationsEnabled: Boolean): Reminder = when {
    !enabled || parkingActive -> Reminder.SKIP_OFF_OR_ACTIVE
    !noticeStillShown -> Reminder.SKIP_HANDLED
    !notificationsEnabled -> Reminder.SKIP_NOTIFS_OFF
    else -> Reminder.FIRE
  }

  fun clampReminderMin(min: Int) = min.coerceIn(0, 240)
  fun clampExitGapSec(sec: Int) = sec.coerceIn(0, 24 * 3600)
  fun clampExitDelaySec(sec: Int) = sec.coerceIn(0, 6 * 3600)
  /** 0 or less = no reminder. */
  fun reminderDelayMs(min: Int): Long? = if (min <= 0) null else min * 60_000L

  /** Keeps only the newest [keep] log lines. */
  fun trimLog(lines: List<String>, keep: Int = 60): List<String> = lines.takeLast(keep)
}
