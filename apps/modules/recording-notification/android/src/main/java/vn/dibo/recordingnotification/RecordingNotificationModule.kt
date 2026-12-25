package vn.dibo.recordingnotification

import android.app.Notification
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.graphics.Color
import android.net.Uri
import android.os.Handler
import android.os.Looper
import expo.modules.kotlin.exception.Exceptions
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import expo.modules.kotlin.records.Field
import expo.modules.kotlin.records.Record

private const val PAUSED_TAG = "recording-paused"
private const val PAUSED_ID = 1

class RecordingNotification : Record {
  @Field val title: String = ""
  @Field val text: String = ""
  @Field val weakText: String = ""

  // Epoch milliseconds, or null when there is no clock or nothing to wait for.
  @Field val timerStart: Double? = null
  @Field val weakAt: Double? = null
  @Field val color: String = "#000000"
  @Field val url: String = ""
}

/**
 * Puts numbers in the notification that expo-location shows while it records. It cannot change that
 * text itself without restarting the location updates, and not at all in the background.
 */
class RecordingNotificationModule : Module() {
  private val handler = Handler(Looper.getMainLooper())

  private val context: Context
    get() = appContext.reactContext ?: throw Exceptions.ReactContextLost()

  private val manager: NotificationManager
    get() = context.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager

  override fun definition() = ModuleDefinition {
    Name("RecordingNotification")

    AsyncFunction("update") { task: String, content: RecordingNotification ->
      update(task, content)
    }

    AsyncFunction("showPaused") { task: String, content: RecordingNotification ->
      showPaused(task, content)
    }

    AsyncFunction("clear") { task: String ->
      clear(task)
    }

    OnDestroy {
      handler.removeCallbacksAndMessages(null)
    }
  }

  @Synchronized
  private fun update(task: String, content: RecordingNotification) {
    handler.removeCallbacksAndMessages(null)
    manager.cancel(PAUSED_TAG, PAUSED_ID)
    if (!changeServiceNotification(task, content, content.text)) return
    // Without a signal the app gets no updates, and JavaScript timers do not run in the background.
    val weakAt = content.weakAt ?: return
    val delay = weakAt.toLong() - System.currentTimeMillis()
    handler.postDelayed({ showWeakSignal(task, content) }, delay.coerceAtLeast(0))
  }

  @Synchronized
  private fun showWeakSignal(task: String, content: RecordingNotification) {
    // Nothing may crash the app here, because that would end the recording.
    runCatching { changeServiceNotification(task, content, content.weakText) }
  }

  @Synchronized
  private fun showPaused(task: String, content: RecordingNotification) {
    clear(task)
    val channel = manager.notificationChannels.firstOrNull { belongsTo(task, it.id) } ?: return
    val builder = Notification.Builder(context, channel.id)
      .setSmallIcon(smallIcon())
      .setColor(Color.parseColor(content.color))
      .setOngoing(true)
    manager.notify(PAUSED_TAG, PAUSED_ID, fill(builder, content, content.text))
  }

  // The system ignores this for the notification of a running service, which goes away with the service.
  @Synchronized
  private fun clear(task: String) {
    handler.removeCallbacksAndMessages(null)
    manager.activeNotifications
      .filter { belongsTo(task, it.notification.channelId) }
      .forEach { manager.cancel(it.tag, it.id) }
  }

  // Returns false when there is none: notifications are off, the user swiped it away, or the service has
  // not started yet.
  private fun changeServiceNotification(task: String, content: RecordingNotification, text: String): Boolean {
    val current = manager.activeNotifications.firstOrNull {
      belongsTo(task, it.notification.channelId) && it.notification.flags and Notification.FLAG_FOREGROUND_SERVICE != 0
    } ?: return false
    val builder = Notification.Builder.recoverBuilder(context, current.notification)
    manager.notify(current.tag, current.id, fill(builder, content, text))
    return true
  }

  private fun fill(builder: Notification.Builder, content: RecordingNotification, text: String): Notification {
    val timerStart = content.timerStart
    return builder
      .setContentTitle(content.title)
      .setContentText(text)
      .setShowWhen(timerStart != null)
      .setUsesChronometer(timerStart != null)
      .setWhen(timerStart?.toLong() ?: System.currentTimeMillis())
      .setOnlyAlertOnce(true)
      // It has no places or account details, so it can be read without unlocking the phone.
      .setVisibility(Notification.VISIBILITY_PUBLIC)
      .setContentIntent(open(content.url))
      .build()
  }

  private fun open(url: String): PendingIntent {
    val intent = Intent(Intent.ACTION_VIEW, Uri.parse(url))
      .setPackage(context.packageName)
      .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_SINGLE_TOP)
    return PendingIntent.getActivity(context, 0, intent, PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE)
  }

  // The same icon as expo-location uses.
  private fun smallIcon(): Int {
    val icon = context.resources.getIdentifier("notification_icon", "drawable", context.packageName)
    return if (icon != 0) icon else context.applicationInfo.icon
  }

  // expo-location names the channel after the app and the task.
  private fun belongsTo(task: String, channelId: String?) = channelId?.endsWith(":$task") == true
}
