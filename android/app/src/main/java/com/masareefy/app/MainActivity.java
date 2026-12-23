package com.masareefy.app;

import android.content.Intent;

import java.io.File;
import android.content.res.Configuration;
import android.os.Build;
import android.os.Bundle;
import android.widget.ImageView;
import android.widget.TextView;
import android.widget.LinearLayout;
import android.widget.Button;
import android.view.Gravity;
import android.util.TypedValue;
import android.graphics.Typeface;
import android.os.Handler;
import android.os.Looper;
import android.os.SystemClock;
import android.view.View;
import android.view.ViewGroup;
import android.view.ViewParent;
import android.webkit.WebView;
import android.widget.Toast;

import androidx.activity.OnBackPressedCallback;
import androidx.core.splashscreen.SplashScreen;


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
    /** How long the page gets before the shell says the network is missing. */
    private static final long OFFLINE_AFTER_MS = 8000L;
    /** The launch screen may not outstay the offline card, which takes over at eight seconds. */
    private static final long SPLASH_MAX_MS = 8000L;
    /**
     * The page comes from the site. If it has not painted by now, one reload that
     * skips the cache is worth more than a cover that never lifts: a stale service
     * worker or a half-finished download is the usual reason a load never lands.
     */
    private static final long STALL_RELOAD_MS = 8000L;
    /** Only after the reload has also failed does the offline card take over. */
    private static final long OFFLINE_CARD_MS = 24000L;
    /** How often the page is asked whether it has painted: often enough to hand over on the frame. */
    private static final long PAINT_POLL_MS = 100L;
    private static final String PAINT_PROBE =
            "(function(){try{"
            + "var d=document.documentElement,b=document.body;"
            + "if(d&&d.getAttribute('data-masroufi-painted')==='ready')return true;"
            // The page's own launch screen says «جاري التحميل» / «نجهّز دفتر البيت».
            // It is not inside <main>, so waiting for the app shell kept the phone's
            // icon-only launch screen on top of it for the whole load. Hand over as
            // soon as that screen is on the glass.
            // The page writes this as data-masroofi-splash (two o's, after the repo);
            // both spellings are read so a page from either build hands over.
            + "if(d&&(d.getAttribute('data-masroofi-splash')==='ready'||d.getAttribute('data-masroufi-splash')==='ready'))return true;"
            + "if(!b||!document.getElementsByTagName('main').length)return false;"
            + "return (b.innerText||'').trim().length>0;"
            + "}catch(e){return false}})()";
    private static final String BACK_PROBE =
            "(function(){try{return window.__masroofiHandleBack?window.__masroofiHandleBack()===true:false}catch(e){return false}})()";


    private final long launchedAt = SystemClock.elapsedRealtime();
    private long lastBackPressAt = 0L;
    private View offlineCard;
    private View launchView;
    private boolean pagePainted;
    private OnBackPressedCallback backCallback;
    private final Handler main = new Handler(Looper.getMainLooper());

    /**
     * A new build must be the first thing the WebView loads. The page and its chunks are
     * kept on disk by the WebView cache and by the service worker, and a cached shell wins
     * over a fresh deploy: on the phone an update then changes nothing until the app is
     * reinstalled. So the shell records the version it last ran, and when the installed
     * versionName differs it deletes the WebView's HTTP cache and its service-worker store
     * from disk before the bridge is created, then loads the site clean.
     */
    private void clearWebCacheOnNewVersion() {
        try {
            String version = getPackageManager().getPackageInfo(getPackageName(), 0).versionName;
            android.content.SharedPreferences prefs =
                    getSharedPreferences("masroofi-shell", MODE_PRIVATE);
            if (version != null && version.equals(prefs.getString("lastVersion", ""))) {
                return;
            }
            File data = getFilesDir() == null ? null : getFilesDir().getParentFile();
            if (data != null) {
                File webview = new File(data, "app_webview");
                deleteTree(new File(webview, "Default/HTTP Cache"));
                deleteTree(new File(webview, "Default/Code Cache"));
                deleteTree(new File(webview, "Default/Service Worker"));
                deleteTree(new File(webview, "Service Worker"));
                deleteTree(new File(webview, "Default/Cache"));
            }
            if (version != null) {
                prefs.edit().putString("lastVersion", version).apply();
            }
        } catch (Throwable ignored) {
            // A cache that cannot be cleared must not stop the app from starting.
        }
    }

    private void deleteTree(File target) {
        try {
            if (target == null || !target.exists()) {
                return;
            }
            File[] children = target.listFiles();
            if (children != null) {
                for (File child : children) {
                    deleteTree(child);
                }
            }
            //noinspection ResultOfMethodCallIgnored
            target.delete();
        } catch (Throwable ignored) {
            // Best effort: one locked file must not abort the rest of the clear.
        }
    }

    @Override
    public void onCreate(Bundle savedInstanceState) {
        // The launch screen stays up until the page has actually painted. Without this
        // the window sits empty in the gap between the splash and the first frame, which
        // is the blank screen he sees before «نجهّز دفتر البيت».
        // Before anything loads: a new version starts from an empty WebView cache.
        clearWebCacheOnNewVersion();
        final SplashScreen splash = SplashScreen.installSplashScreen(this);
        registerPlugin(BankSmsPlugin.class);
        registerPlugin(SystemThemePlugin.class);
        registerPlugin(BarsPlugin.class);
        registerPlugin(AppInfoPlugin.class);
        registerPlugin(AppUpdaterPlugin.class);
        registerPlugin(BackupPlugin.class);
        super.onCreate(savedInstanceState);
        // The splash and the page must not grow with the phone's font size setting:
        // both WebViews keep text at 100%.
        try {
            WebView main = currentWebView();
            if (main != null) main.getSettings().setTextZoom(100);
        } catch (Throwable ignored) {
            // The cover sets its own zoom.
        }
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
        // The phone's own launch screen is an icon on a blank card and cannot carry the
        // verse or the words, so it is dismissed at once and the shell draws the same
        // launch screen the page does: same cream, same icon, the verse, and the line.
        splash.setKeepOnScreenCondition(() -> false);
        paintShellBackground();
        showLaunchCover();
        acceptFromNotification(getIntent());
        AppUpdater.scheduleBackgroundCheck(this);
        askForNotificationPermissionOnce();
        watchForFirstPaint();
        main.postDelayed(this::reloadIfStillBlank, STALL_RELOAD_MS);
        main.postDelayed(this::showOfflineIfStillBlank, OFFLINE_CARD_MS);
        UpdateNotifications.cancel(this);
        handleUpdateRequest(getIntent());
        // The update offer is the shell's own: it must not wait for the page, and it
        // must keep working when the deployed page is old or the site is unreachable.
        AppUpdater.checkOnLaunch(this);
    }

    /**
     * Android 13 and later drop every notification until the app is allowed to post
     * them. The daily "there is a new version" notice is the only one the updater has,
     * so the permission is asked for once, on the first open, and never again: a «no»
     * leaves the in-app dialog as the way a version is announced.
     */
    private void askForNotificationPermissionOnce() {
        try {
            if (Build.VERSION.SDK_INT < 33) {
                return;
            }
            if (checkSelfPermission(android.Manifest.permission.POST_NOTIFICATIONS)
                    == android.content.pm.PackageManager.PERMISSION_GRANTED) {
                return;
            }
            android.content.SharedPreferences prefs =
                    getSharedPreferences("masroufi_updater", MODE_PRIVATE);
            if (prefs.getBoolean("asked_notification_permission", false)) {
                return;
            }
            prefs.edit().putBoolean("asked_notification_permission", true).apply();
            requestPermissions(new String[]{android.Manifest.permission.POST_NOTIFICATIONS}, 4711);
        } catch (Throwable ignored) {
            // A device that refuses the prompt keeps the in-app dialog.
        }
    }

    /** Back from the «allow this app to install» screen: finish the install already downloaded. */
    @Override
    public void onResume() {
        super.onResume();
        AppUpdater.resumePending(this);
        // Coming back to the app is an open too: a version that shipped while it was
        // in the background is offered here, not at the next cold start.
        AppUpdater.checkOnResume(this);
    }

    private int shellColour(boolean dark) {
        return dark ? 0xFF14120F : 0xFFF3EFE6;
    }

    private int dp(int value) {
        return Math.round(value * getResources().getDisplayMetrics().density);
    }

    /**
     * The page comes from the site, so a phone without a network would sit on an empty
     * cream window. This card only appears if nothing has painted after eight seconds,
     * and leaves the moment the page does paint.
     */
    private boolean polling = false;

    /**
     * One reload, without the cache, when the first paint never arrives. It runs once
     * per launch: a page that still will not come up is a network problem, and the
     * offline card is the honest answer for that.
     */
    private void reloadIfStillBlank() {
        if (pagePainted || isFinishing()) {
            return;
        }
        try {
            WebView web = currentWebView();
            if (web == null) {
                return;
            }
            try {
                web.clearCache(true);
            } catch (Throwable ignored) {
                // Clearing the cache is a bonus; the reload is the point.
            }
            String url = web.getUrl();
            if (url == null || url.isEmpty()) {
                web.reload();
            } else {
                String clean = url.split("\\?")[0];
                web.loadUrl(clean + "?fresh=" + System.currentTimeMillis());
            }
        } catch (Throwable ignored) {
            // A dead WebView is the offline card's business.
        }
    }

    private void watchForFirstPaint() {
        if (polling) {
            return;
        }
        polling = true;
        final Runnable[] step = new Runnable[1];
        step[0] = () -> {
            WebView web = currentWebView();
            if (web == null) {
                main.postDelayed(step[0], 700L);
                return;
            }
            try {
                web.evaluateJavascript(PAINT_PROBE, value -> {
                    if ("true".equals(value)) {
                        pagePainted = true;
                        polling = false;
                        hideOfflineCard();
                        hideLaunchCover();
                        return;
                    }
                    main.postDelayed(step[0], PAINT_POLL_MS);
                });
            } catch (Throwable ignored) {
                main.postDelayed(step[0], PAINT_POLL_MS);
            }
        };
        main.postDelayed(step[0], PAINT_POLL_MS);
    }

    private void showOfflineIfStillBlank() {
        if (pagePainted || offlineCard != null || isFinishing()) {
            return;
        }
        try {
            boolean dark = (getResources().getConfiguration().uiMode & Configuration.UI_MODE_NIGHT_MASK) == Configuration.UI_MODE_NIGHT_YES;
            int background = dark ? 0xFF14120F : 0xFFF3EFE6;
            int foreground = dark ? 0xFFF2ECE2 : 0xFF1C2B2A;

            LinearLayout column = new LinearLayout(this);
            column.setOrientation(LinearLayout.VERTICAL);
            column.setGravity(Gravity.CENTER);
            column.setBackgroundColor(background);
            column.setPadding(dp(24), 0, dp(24), 0);

            TextView message = new TextView(this);
            message.setText("مفيش اتصال بالإنترنت، جرّب تاني");
            message.setTextSize(TypedValue.COMPLEX_UNIT_DIP, 16f);
            message.setTextColor(foreground);
            message.setGravity(Gravity.CENTER);
            try {
                Typeface plex = Typeface.createFromAsset(getAssets(), "fonts/plex_arabic_regular.ttf");
                message.setTypeface(plex);
            } catch (Throwable ignored) {
                // System font is fine for one line.
            }

            Button retry = new Button(this);
            retry.setText("إعادة المحاولة");
            retry.setAllCaps(false);
            LinearLayout.LayoutParams retryParams = new LinearLayout.LayoutParams(
                    ViewGroup.LayoutParams.WRAP_CONTENT, ViewGroup.LayoutParams.WRAP_CONTENT);
            retryParams.topMargin = dp(20);
            retry.setOnClickListener(v -> {
                hideOfflineCard();
                pagePainted = false;
                polling = false;
                try {
                    WebView web = currentWebView();
                    if (web != null) {
                        web.reload();
                    }
                } catch (Throwable ignored) {
                    // Nothing else to try.
                }
                watchForFirstPaint();
                main.postDelayed(this::reloadIfStillBlank, STALL_RELOAD_MS);
                main.postDelayed(this::showOfflineIfStillBlank, OFFLINE_CARD_MS);
            });

            column.addView(message);
            column.addView(retry, retryParams);
            addContentView(column, new ViewGroup.LayoutParams(
                    ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT));
            offlineCard = column;
        } catch (Throwable ignored) {
            // A missing card is only a blank window, never a crash.
        }
    }

    private void hideOfflineCard() {
        final View card = offlineCard;
        offlineCard = null;
        if (card == null) {
            return;
        }
        try {
            ViewParent parent = card.getParent();
            if (parent instanceof ViewGroup) {
                ((ViewGroup) parent).removeView(card);
            }
        } catch (Throwable ignored) {
            // Already gone.
        }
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
    /**
     * The launch screen the page draws, drawn here too: the page takes a moment to
     * arrive from the site, and the phone's own splash is an icon on an empty card.
     * Everything is guarded; if any of it fails the shell simply shows no cover.
     */
    private void showLaunchCover() {
        if (launchView != null) return;
        try {
            boolean dark = (getResources().getConfiguration().uiMode
                    & Configuration.UI_MODE_NIGHT_MASK) == Configuration.UI_MODE_NIGHT_YES;
            // The page's launch screen, loaded from the APK by a WebView: the same engine,
            // the same fonts, the same layout as the page that follows it, so the two
            // cannot differ. No image, no text drawn by the shell.
            WebView cover = new WebView(this);
            try {
                cover.setBackgroundColor(shellColour(dark));
                android.webkit.WebSettings settings = cover.getSettings();
                settings.setJavaScriptEnabled(false);
                // The page's own text zoom, so a phone with a larger system font scales
                // both screens the same way.
                settings.setTextZoom(100);
                cover.setVerticalScrollBarEnabled(false);
                cover.setHorizontalScrollBarEnabled(false);
                cover.setOverScrollMode(View.OVER_SCROLL_NEVER);
            } catch (Throwable ignored) {
                // Defaults are close enough.
            }
            cover.loadUrl("file:///android_asset/splash/" + (dark ? "splash-dark.html" : "splash.html"));
            // The cover goes into the page's own parent with the page's own layout
            // parameters, so it has exactly the page's bounds — same insets for the
            // status and navigation bars — and its content centres where the page's does.
            View page = currentWebView();
            ViewGroup holder = page != null && page.getParent() instanceof ViewGroup
                    ? (ViewGroup) page.getParent() : null;
            if (holder != null) {
                holder.addView(cover, page.getLayoutParams());
            } else {
                addContentView(cover, new ViewGroup.LayoutParams(
                        ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT));
            }
            launchView = cover;
        } catch (Throwable ignored) {
            launchView = null;
        }
    }

    private void hideLaunchCover() {
        if (launchView == null) return;
        View cover = launchView;
        launchView = null;
        try {
            ViewParent parent = cover.getParent();
            if (parent instanceof ViewGroup) ((ViewGroup) parent).removeView(cover);
        } catch (Throwable ignored) {
            // It is only a cover.
        }
        try {
            if (cover instanceof WebView) ((WebView) cover).destroy();
        } catch (Throwable ignored) {
            // The system reclaims it anyway.
        }
    }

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
