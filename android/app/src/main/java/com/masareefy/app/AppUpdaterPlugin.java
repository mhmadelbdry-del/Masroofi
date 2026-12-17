package com.masareefy.app;

import android.app.Activity;

import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

/**
 * The page's way to ask "is there an update?" for a settings row. The launch check
 * and the install flow are native and do not need this; a stale deploy can only
 * ever add a button, never take the updater away.
 */
@CapacitorPlugin(name = "AppUpdater")
public class AppUpdaterPlugin extends Plugin {

    @PluginMethod
    public void check(final PluginCall call) {
        final Activity activity = getActivity();
        if (activity == null) {
            call.reject("no activity");
            return;
        }
        final boolean interactive = Boolean.TRUE.equals(call.getBoolean("interactive", Boolean.FALSE));
        final String current = AppUpdater.versionName(activity);
        new Thread(() -> {
            try {
                UpdateCheck.Info info = UpdateFeed.latest(UpdateFeed.RELEASES_URL, current);
                JSObject result = new JSObject();
                result.put("currentVersionName", current);
                result.put("available", info != null);
                if (info != null) {
                    result.put("versionName", info.versionName);
                    result.put("apkSize", info.apkSize);
                    result.put("notes", info.notes);
                }
                call.resolve(result);
                if (info != null && interactive) {
                    final UpdateCheck.Info offer = info;
                    activity.runOnUiThread(() -> AppUpdater.offer(activity, offer));
                }
            } catch (Exception e) {
                call.reject(e.getMessage() == null ? "update check failed" : e.getMessage());
            }
        }, "masroufi-update-js").start();
    }
}
