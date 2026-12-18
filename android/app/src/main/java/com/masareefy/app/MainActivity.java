package com.masareefy.app;

import android.content.Intent;
import android.content.res.Configuration;
import android.os.Build;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.os.SystemClock;
import android.view.View;
import android.view.ViewGroup;
import android.view.ViewParent;
import android.webkit.WebView;
import android.widget.Toast;

import androidx.activity.OnBackPressedCallback;


import com.getcapacitor.Bridge;
import com.getcapacitor.BridgeActivity;

/**
 * The page closes its own overlays first. Only a press the page does not use
 * travels back through history, and only a second press at the root exits.
 * Every step is guarded: a missing bridge, a missing WebView or a dead WebView
 * falls back to the exit prompt instead of taking the app down.
 */
public class MainActivity extends BridgeActivity {
    private static final long EXIT_WINDOW_MS = 2000L;
    private static final String BACK_PROBE =
            "(function(){try{return window.__masroofiHandleBack?window.__masroofiHandleBack()===true:false}catch(e){return false}})()";


    private long lastBackPressAt = 0L;
    private OnBackPressedCallback backCallback;
    private final Handler main = new Handler(Looper.getMainLooper());

    @Override
    public void onCreate(Bundle savedInstanceState) {
        registerPlugin(BankSmsPlugin.class);
        registerPlugin(SystemThemePlugin.class);
        registerPlugin(BarsPlugin.class);
        registerPlugin(AppInfoPlugin.class);
        registerPlugin(AppUpdaterPlugin.class);
        super.onCreate(savedInstanceState);
        // Registered after super.onCreate so the bridge and its dispatcher exist first.
        backCallback = new OnBackPressedCallback(true) {
            @Override
            public void handleOnBackPressed() {
                try {
                    handleBack();
                } catch (Throwable t) {
                    exitOrWarn();
                }
            }
        };
        getOnBackPressedDispatcher().addCallback(this, backCallback);
        paintShellBackground();
        acceptFromNotification(getIntent());
        AppUpdater.scheduleBackgroundCheck(this);
        UpdateNotifications.cancel(this);
        handleUpdateRequest(getIntent());
        // The update offer is the shell's own: it must not wait for the page, and it
        // must keep working when the deployed page is old or the site is unreachable.
        AppUpdater.checkOnLaunch(this);
    }

    /** Back from the «allow this app to install» screen: finish the install already downloaded. */
    @Override
    public void onResume() {
        super.onResume();
        AppUpdater.resumePending(this);
    }

    private int shellColour(boolean dark) {
        return dark ? 0xFF14120F : 0xFFF3EFE6;
    }

    private int dp(int value) {
        return Math.round(value * getResources().getDisplayMetrics().density);
    }

    /** A warm start (the app was already open) arrives here instead of onCreate. */
    @Override
    public void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        setIntent(intent);
        acceptFromNotification(intent);
        handleUpdateRequest(intent);
    }

    /** The update notification's tap: the app opens on the update dialog, not on a silent home screen. */
    private void handleUpdateRequest(Intent intent) {
        try {
            if (intent == null || !intent.getBooleanExtra(AppUpdater.EXTRA_UPDATE_REQUEST, false)) {
                return;
            }
            intent.removeExtra(AppUpdater.EXTRA_UPDATE_REQUEST);
            UpdateNotifications.cancel(this);
            main.postDelayed(() -> AppUpdater.checkNow(this), 700L);
        } catch (Throwable ignored) {
            // Never take the app down because of a notification tap.
        }
    }

    /**
     * «سجّلها» on the notification opens this activity with the queued transaction.
     * The tap is his yes: the entry is marked accepted, the notification goes, and the
     * page is told which transaction to open on when it asks for it.
     */
    private void acceptFromNotification(Intent intent) {
        try {
            if (intent == null || !intent.getBooleanExtra(BankSmsReceiver.EXTRA_ACCEPT, false)) return;
            String id = intent.getStringExtra(BankSmsReceiver.EXTRA_ACCEPT_ID);
            if (id == null || id.isEmpty()) return;
            BankSmsStore.markAccepted(this, id);
            BankSmsReceiver.cancel(this, id);
            BankSmsStore.launch(this, id);
            // Handled once: a rotation or a resume must not open the same transaction again.
            intent.removeExtra(BankSmsReceiver.EXTRA_ACCEPT);
        } catch (Throwable ignored) {
            // Never take the app down because of a notification tap.
        }
    }

    /** Matches the page's own background so a dark phone never flashes a white sheet while loading. */
    private void paintShellBackground() {
        boolean dark = (getResources().getConfiguration().uiMode & Configuration.UI_MODE_NIGHT_MASK) == Configuration.UI_MODE_NIGHT_YES;
        int colour = shellColour(dark);
        try {
            getWindow().getDecorView().setBackgroundColor(colour);
            WebView web = currentWebView();
            if (web != null) web.setBackgroundColor(colour);
        } catch (Throwable ignored) {
            // Cosmetic only.
        }
    }

    /** Android keeps this activity alive across a uiMode change, so pass the new mode to the page. */
    @Override
    public void onConfigurationChanged(Configuration newConfig) {
        super.onConfigurationChanged(newConfig);
        boolean dark = (newConfig.uiMode & Configuration.UI_MODE_NIGHT_MASK) == Configuration.UI_MODE_NIGHT_YES;
        paintShellBackground();
        WebView web = currentWebView();
        if (web == null) return;
        try {
            web.evaluateJavascript(
                "window.__masroofiSystemTheme&&window.__masroofiSystemTheme('" + (dark ? "dark" : "light") + "')",
                null);
        } catch (Throwable ignored) {
            // The page may be gone; nothing to update.
        }
    }

    private WebView currentWebView() {
        Bridge bridge = getBridge();
        if (bridge == null) {
            return null;
        }
        return bridge.getWebView();
    }

    private void handleBack() {
        WebView web = currentWebView();
        if (web == null) {
            exitOrWarn();
            return;
        }
        try {
            web.evaluateJavascript(BACK_PROBE, value -> {
                try {
                    if ("true".equals(value)) {
                        return;
                    }
                    WebView live = currentWebView();
                    if (live == null) {
                        exitOrWarn();
                        return;
                    }
                    if (live.canGoBack()) {
                        live.goBack();
                        return;
                    }
                    exitOrWarn();
                } catch (Throwable t) {
                    exitOrWarn();
                }
            });
        } catch (Throwable t) {
            WebView live = currentWebView();
            if (live != null && live.canGoBack()) {
                live.goBack();
                return;
            }
            exitOrWarn();
        }
    }

    private void exitOrWarn() {
        long now = SystemClock.elapsedRealtime();
        if (lastBackPressAt != 0L && now - lastBackPressAt <= EXIT_WINDOW_MS) {
            lastBackPressAt = 0L;
            finish();
            return;
        }
        lastBackPressAt = now;
        Toast.makeText(this, "اضغط رجوع مرة تانية للخروج", Toast.LENGTH_SHORT).show();
    }

    @Override
    public void onDestroy() {
        main.removeCallbacksAndMessages(null);
        if (backCallback != null) {
            backCallback.remove();
            backCallback = null;
        }
        super.onDestroy();
    }
}
