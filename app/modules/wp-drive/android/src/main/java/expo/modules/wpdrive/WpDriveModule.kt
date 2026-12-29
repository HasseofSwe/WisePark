package expo.modules.wpdrive

import expo.modules.kotlin.Promise
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

class WpDriveModule : Module() {
  private val ctx get() = appContext.reactContext ?: throw IllegalStateException("no context")

  override fun definition() = ModuleDefinition {
    Name("WpDrive")
    Function("hasPermission") { DriveWatch.hasPermission(ctx) }
    AsyncFunction("start") { promise: Promise ->
      DriveWatch.setEnabled(ctx, true)
      DriveWatch.register(ctx) { ok -> promise.resolve(ok) }
    }
    Function("stop") { DriveWatch.setEnabled(ctx, false); DriveWatch.unregister(ctx) }
    Function("isEnabled") { DriveWatch.isEnabled(ctx) }
    Function("setParkingActive") { on: Boolean -> DriveWatch.setParkingActive(ctx, on) }
    Function("clearAutoParked") { DriveWatch.clearAutoParked(ctx) }
    Function("setTexts") { json: String -> DriveWatch.setTexts(ctx, json) }
    Function("hasBtPermission") { DriveWatch.hasBtPermission(ctx) }
    Function("bondedDevices") { DriveWatch.bondedDevices(ctx) }
    Function("setBtDevice") { address: String?, name: String? -> DriveWatch.setBtDevice(ctx, address, name) }
    Function("getBtDevice") { DriveWatch.btName(ctx) }
    Function("hasBgLocation") { DriveWatch.hasBgLocation(ctx) }
    Function("dismissPark") { DriveWatch.dismissPark(ctx) }
    Function("getTrail") { DriveTrail.get(ctx) }
    Function("getBtAt") { DriveWatch.btAt(ctx).toDouble() }
    Function("setExitDelay") { sec: Int -> DriveWatch.setExitDelay(ctx, sec) }
    Function("setExitGap") { sec: Int -> DriveWatch.setExitGap(ctx, sec) }
    Function("setReminderMin") { min: Int -> DriveWatch.setReminderMin(ctx, min) }
    Function("cancelReminder") { DriveWatch.cancelReminder(ctx, "app") }
    Function("dismissStop") { DriveWatch.dismissStop(ctx) }
    Function("getStopAt") { DriveWatch.stopAt(ctx).toDouble() }
    Function("getLog") { DriveWatch.getLog(ctx) }
    Function("clearLog") { DriveWatch.clearLog(ctx) }
  }
}
