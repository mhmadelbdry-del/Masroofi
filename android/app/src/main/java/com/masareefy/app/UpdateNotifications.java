package com.masareefy.app;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.os.Build;

/** The one notification a new version is allowed to produce. */
final class UpdateNotifications {

    private static final String CHANNEL_ID = "app_updates";
    private static final int NOTIFICATION_ID = 0x4D53; // "MS"

    private UpdateNotifications() {
    }

    static void post(Context context, String versionName) {
        try {
            NotificationManager manager = (NotificationManager) context.getSystemService(Context.NOTIFICATION_SERVICE);
            if (manager == null) {
                return;
            }
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                NotificationChannel channel = new NotificationChannel(
                        CHANNEL_ID, "تحديثات مصاريفي", NotificationManager.IMPORTANCE_DEFAULT);
                channel.setDescription("إشعار لما تنزل نسخة جديدة من التطبيق");
                manager.createNotificationChannel(channel);
            }
            Intent open = new Intent(context, MainActivity.class);
            open.putExtra(AppUpdater.EXTRA_UPDATE_REQUEST, true);
            open.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_CLEAR_TOP);
            int flags = PendingIntent.FLAG_UPDATE_CURRENT;
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
                flags |= PendingIntent.FLAG_IMMUTABLE;
            }
            PendingIntent tap = PendingIntent.getActivity(context, NOTIFICATION_ID, open, flags);

            Notification.Builder builder = Build.VERSION.SDK_INT >= Build.VERSION_CODES.O
                    ? new Notification.Builder(context, CHANNEL_ID)
                    : new Notification.Builder(context);
            builder.setSmallIcon(android.R.drawable.stat_notify_sync)
                    .setContentTitle("فيه نسخة جديدة من مصاريفي")
                    .setContentText("نسخة " + versionName + " جاهزة — اضغط تحديث")
                    .setAutoCancel(true)
                    .setOnlyAlertOnce(true)
                    .setContentIntent(tap);
            manager.notify(NOTIFICATION_ID, builder.build());
        } catch (Throwable ignored) {
            // A notification that cannot be posted must never break the check.
        }
    }

    static void cancel(Context context) {
        try {
            NotificationManager manager = (NotificationManager) context.getSystemService(Context.NOTIFICATION_SERVICE);
            if (manager != null) {
                manager.cancel(NOTIFICATION_ID);
            }
        } catch (Throwable ignored) {
            // Nothing to cancel.
        }
    }
}
