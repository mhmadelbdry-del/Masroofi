package com.masareefy.app;

import android.content.Context;

import androidx.annotation.NonNull;
import androidx.work.Worker;
import androidx.work.WorkerParameters;

/**
 * The check that runs while the app is closed. WorkManager wakes it about once a day,
 * only when there is a network, and it says nothing unless there is a version he has
 * not been told about and has not already declined.
 */
public class UpdateWorker extends Worker {

    public UpdateWorker(@NonNull Context context, @NonNull WorkerParameters parameters) {
        super(context, parameters);
    }

    @NonNull
    @Override
    public Result doWork() {
        try {
            Context context = getApplicationContext();
            String current = AppUpdater.versionName(context);
            UpdateCheck.Info info = UpdateFeed.latest(UpdateFeed.RELEASES_URL, current);
            if (info == null) {
                return Result.success();
            }
            String declined = AppUpdater.prefs(context).getString(AppUpdater.KEY_DECLINED, "");
            String notified = AppUpdater.prefs(context).getString(AppUpdater.KEY_NOTIFIED, "");
            if (!UpdatePolicy.shouldNotify(info.versionName, current, declined, notified)) {
                return Result.success();
            }
            UpdateNotifications.post(context, info.versionName);
            AppUpdater.prefs(context).edit().putString(AppUpdater.KEY_NOTIFIED, info.versionName).apply();
            return Result.success();
        } catch (Throwable offline) {
            // No network, no feed, no notification: the next run tries again.
            return Result.success();
        }
    }
}
