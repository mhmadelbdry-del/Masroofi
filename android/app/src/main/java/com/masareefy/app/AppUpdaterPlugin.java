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

    private static volatile AppUpdaterPlugin INSTANCE = null;

    static AppUpdaterPlugin instance() {
        return INSTANCE;
    }

    @Override
    public void load() {
        INSTANCE = this;
        // A launch check can find a version before this bridge exists.
        AppUpdater.flushOffer(this);
    }

    @Override
    protected void handleOnDestroy() {
        if (INSTANCE == this) {
            INSTANCE = null;
        }
    }

    /**
     * The offer the page should draw. It carries words and numbers only.
     *
     * Retained until consumed on purpose. The launch check runs while the shell is
     * still starting, long before the page has registered its listener, and an event
     * sent then with the plain notify is dropped on the floor — which is why the
     * dialog never appeared on an open and he only found a new version by pressing
     * «تحقق من التحديث» himself. With retainUntilConsumed the bridge holds the offer
     * and hands it over the moment the page adds its listener.
     */
    void notifyUpdate(JSObject data) {
        notifyListeners("update-available", data, true);
    }

    /**
     * The page's first handshake. From here on the page owns the update offer, so the
     * shell cancels any fallback and hands over an offer that arrived before it loaded.
     */
    @PluginMethod
    public void ready(final PluginCall call) {
        AppUpdater.pageReady();
        call.resolve();
    }

    /** «تحديث» in the page's window: download now. */
    @PluginMethod
    public void accept(final PluginCall call) {
        final Activity activity = getActivity();
        if (activity != null) {
            activity.runOnUiThread(() -> AppUpdater.acceptOffer(activity));
        }
        call.resolve();
    }

    /** «تأجيل» in the page's window: this version is never offered again. */
    @PluginMethod
    public void decline(final PluginCall call) {
        final Activity activity = getActivity();
        if (activity != null) {
            activity.runOnUiThread(() -> AppUpdater.declineOffer(activity));
        }
        call.resolve();
    }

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
                // The answer is handed to the page, which draws the window. Recording it
                // in the shell too is what lets that window's «تحديث» start the download.
                if (info != null) {
                    AppUpdater.remember(info, current);
                }
                JSObject result = new JSObject();
                result.put("currentVersionName", current);
                result.put("available", info != null);
                if (info != null) {
                    result.put("versionName", info.versionName);
                    result.put("apkSize", info.apkSize);
                    result.put("notes", info.notes);
                }
                call.resolve(result);
            } catch (Exception e) {
                call.reject(e.getMessage() == null ? "update check failed" : e.getMessage());
            }
        }, "masroufi-update-js").start();
    }
}
