package expo.modules.wpdrive

import android.content.Intent
import com.facebook.react.HeadlessJsTaskService
import com.facebook.react.bridge.Arguments
import com.facebook.react.jstasks.HeadlessJsTaskConfig

/** Runs the JS task "WpDriveExit" (src/drive-task.ts) while the app is closed. */
class DriveTaskService : HeadlessJsTaskService() {
  override fun getTaskConfig(intent: Intent?): HeadlessJsTaskConfig {
    val data = Arguments.createMap()
    data.putString("mode", intent?.getStringExtra("mode") ?: "exit")
    return HeadlessJsTaskConfig("WpDriveExit", data, 60_000, true)
  }
}
