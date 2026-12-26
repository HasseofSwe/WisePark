import expo.modules.wpdrive.DriveDecision
import expo.modules.wpdrive.DriveDecision.ExitWay
import expo.modules.wpdrive.DriveDecision.Reminder
import expo.modules.wpdrive.DriveDecision.Transition
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertNull

class DriveDecisionTest {
  private val gap = 300_000L
  private val now = 10_000_000L
  private fun t(entered: Boolean, enabled: Boolean = true, active: Boolean = false, last: Long = 0, n: Long = now, g: Long = gap) =
    DriveDecision.transition(entered, enabled, active, last, n, g)

  // --- stepping out of the car ---
  @Test fun leaveWithNoParkingSchedulesNotice() = assertEquals(Transition.SCHEDULE_PARK, t(false))
  @Test fun leaveWhenFeatureOffIsSkipped() = assertEquals(Transition.SKIP_OFF, t(false, enabled = false))
  @Test fun leaveWhileParkingActiveIsSkipped() = assertEquals(Transition.SKIP_ALREADY_ACTIVE, t(false, active = true))
  @Test fun secondLeaveInsideGapIsBlocked() = assertEquals(Transition.SKIP_TOO_SOON, t(false, last = now - 60_000))
  @Test fun secondLeaveAfterGapIsAllowed() = assertEquals(Transition.SCHEDULE_PARK, t(false, last = now - 301_000))
  @Test fun exactlyAtGapIsAllowed() = assertEquals(Transition.SCHEDULE_PARK, t(false, last = now - gap))
  @Test fun gapZeroNeverBlocks() = assertEquals(Transition.SCHEDULE_PARK, t(false, last = now, g = 0))
  @Test fun repeatedStepOutRegression() {
    // Driving off clears last_park, so the next exit (even 1 minute later) is a new stop.
    assertEquals(Transition.SCHEDULE_PARK, t(false, last = 0, n = now + 60_000))
  }

  // --- getting into the car ---
  @Test fun enterWithParkingActiveNotifiesStop() = assertEquals(Transition.NOTIFY_STOP, t(true, active = true))
  @Test fun enterWithNoParkingIsSkipped() = assertEquals(Transition.SKIP_NO_PARKING, t(true, active = false))
  @Test fun enterWhenOffIsSkipped() = assertEquals(Transition.SKIP_OFF, t(true, enabled = false, active = true))
  @Test fun enterInsideGapIsBlocked() = assertEquals(Transition.SKIP_TOO_SOON, t(true, active = true, last = now - 1000))
  @Test fun everySkipHasALogLine() {
    for (s in listOf(Transition.SKIP_OFF, Transition.SKIP_NO_PARKING, Transition.SKIP_ALREADY_ACTIVE, Transition.SKIP_TOO_SOON))
      assert(s.logLine != null)
    assertNull(Transition.SCHEDULE_PARK.logLine); assertNull(Transition.NOTIFY_STOP.logLine)
  }

  // --- delay before the notice ---
  @Test fun zeroDelayFiresAtOnce() = assertEquals(ExitWay.AT_ONCE, DriveDecision.exitWay(0, true))
  @Test fun negativeDelayFiresAtOnce() = assertEquals(ExitWay.AT_ONCE, DriveDecision.exitWay(-5, false))
  @Test fun delayUsesServiceWhenRunning() = assertEquals(ExitWay.VIA_SERVICE, DriveDecision.exitWay(60, true))
  @Test fun delayUsesAlarmOtherwise() = assertEquals(ExitWay.VIA_ALARM, DriveDecision.exitWay(60, false))
  @Test fun exitNoticeNotFiredWhenOffOrParked() {
    assertEquals(true, DriveDecision.shouldFireExitNotice(true, false))
    assertEquals(false, DriveDecision.shouldFireExitNotice(false, false))
    assertEquals(false, DriveDecision.shouldFireExitNotice(true, true))
  }

  // --- the second reminder ---
  @Test fun reminderFiresWhenNoticeStillInShade() = assertEquals(Reminder.FIRE, DriveDecision.reminder(true, false, true, true))
  @Test fun reminderSkippedWhenNoticeSwipedAway() = assertEquals(Reminder.SKIP_HANDLED, DriveDecision.reminder(true, false, false, true))
  @Test fun reminderSkippedWhenParkingStarted() = assertEquals(Reminder.SKIP_OFF_OR_ACTIVE, DriveDecision.reminder(true, true, true, true))
  @Test fun reminderSkippedWhenFeatureOff() = assertEquals(Reminder.SKIP_OFF_OR_ACTIVE, DriveDecision.reminder(false, false, true, true))
  @Test fun reminderSkippedWhenNotificationsOff() = assertEquals(Reminder.SKIP_NOTIFS_OFF, DriveDecision.reminder(true, false, true, false))
  @Test fun reminderOffMeansNoAlarm() { assertNull(DriveDecision.reminderDelayMs(0)); assertNull(DriveDecision.reminderDelayMs(-1)) }
  @Test fun reminderDelayInMs() = assertEquals(15 * 60_000L, DriveDecision.reminderDelayMs(15))

  // --- clamps ---
  @Test fun clamps() {
    assertEquals(240, DriveDecision.clampReminderMin(9999)); assertEquals(0, DriveDecision.clampReminderMin(-3))
    assertEquals(86400, DriveDecision.clampExitGapSec(10_000_000)); assertEquals(0, DriveDecision.clampExitGapSec(-1))
    assertEquals(21600, DriveDecision.clampExitDelaySec(99_999)); assertEquals(60, DriveDecision.clampExitDelaySec(60))
  }
  @Test fun logKeepsNewest60() {
    val l = (1..100).map { "l$it" }
    val k = DriveDecision.trimLog(l)
    assertEquals(60, k.size); assertEquals("l41", k.first()); assertEquals("l100", k.last())
    assertEquals(3, DriveDecision.trimLog(listOf("a", "b", "c")).size)
  }

  // --- leaving the car counts as parking by itself ---
  @Test fun autoParkedNeverIsFalse() = assertEquals(false, DriveDecision.autoParkedStop(0, now))
  @Test fun autoParkedTooShortIsFalse() = assertEquals(false, DriveDecision.autoParkedStop(now - 5 * 60_000, now))
  @Test fun autoParkedAfterTenMinutesIsTrue() = assertEquals(true, DriveDecision.autoParkedStop(now - 10 * 60_000, now))
  @Test fun autoParkedTooOldIsFalse() = assertEquals(false, DriveDecision.autoParkedStop(now - 13 * 3600_000L, now))
}
