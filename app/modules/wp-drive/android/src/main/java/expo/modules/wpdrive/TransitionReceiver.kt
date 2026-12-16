package expo.modules.wpdrive

import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import com.google.android.gms.location.ActivityTransition
import com.google.android.gms.location.ActivityTransitionResult
import com.google.android.gms.location.DetectedActivity

/** Receives the vehicle transitions from Google Play services, also while the app is closed. */
class TransitionReceiver : BroadcastReceiver() {
  override fun onReceive(context: Context, intent: Intent) {
    if (!ActivityTransitionResult.hasResult(intent)) return
    val result = ActivityTransitionResult.extractResult(intent) ?: return
    for (e in result.transitionEvents) {
      if (e.activityType != DetectedActivity.IN_VEHICLE) continue
      DriveWatch.onTransition(context, e.transitionType == ActivityTransition.ACTIVITY_TRANSITION_ENTER)
    }
  }
}

/** After reboot or app update the registration is gone: register again if the user has it on. */
class DriveReceiver : BroadcastReceiver() {
  override fun onReceive(context: Context, intent: Intent) {
    if (DriveWatch.isEnabled(context)) DriveWatch.register(context)
  }
}
