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

/** The chosen car's Bluetooth disconnected: the engine is off, so you have just left the car. */
class BtReceiver : BroadcastReceiver() {
  override fun onReceive(context: Context, intent: Intent) {
    if (intent.action != android.bluetooth.BluetoothDevice.ACTION_ACL_DISCONNECTED) return
    val addr = DriveWatch.btAddress(context) ?: return
    val dev = if (android.os.Build.VERSION.SDK_INT >= 33)
      intent.getParcelableExtra(android.bluetooth.BluetoothDevice.EXTRA_DEVICE, android.bluetooth.BluetoothDevice::class.java)
    else @Suppress("DEPRECATION") intent.getParcelableExtra<android.bluetooth.BluetoothDevice>(android.bluetooth.BluetoothDevice.EXTRA_DEVICE)
    if (dev?.address != addr) return
    DriveWatch.onTransition(context, false, "bluetooth")
  }
}
