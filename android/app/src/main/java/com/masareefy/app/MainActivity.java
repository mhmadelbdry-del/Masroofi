package com.masareefy.app;

import android.content.Intent;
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

    @Override
    public void onCreate(Bundle savedInstanceState) {
        // The launch screen stays up until the page has actually painted. Without this
        // the window sits empty in the gap between the splash and the first frame, which
        // is the blank screen he sees before «نجهّز دفتر البيت».
        final SplashScreen splash = SplashScreen.installSplashScreen(this);
        registerPlugin(BankSmsPlugin.class);
        registerPlugin(SystemThemePlugin.class);
        registerPlugin(BarsPlugin.class);
        registerPlugin(AppInfoPlugin.class);
        registerPlugin(AppUpdaterPlugin.class);
        registerPlugin(BackupPlugin.class);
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
        // The phone's own launch screen is an icon on a blank card and cannot carry the
        // verse or the words, so it is dismissed at once and the shell draws the same
        // launch screen the page does: same cream, same icon, the verse, and the line.
        splash.setKeepOnScreenCondition(() -> false);
        paintShellBackground();
        showLaunchCover();
        acceptFromNotification(getIntent());
        AppUpdater.scheduleBackgroundCheck(this);
        watchForFirstPaint();
        main.postDelayed(this::showOfflineIfStillBlank, OFFLINE_AFTER_MS);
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
    private void watchForFirstPaint() {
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
                try {
                    WebView web = currentWebView();
                    if (web != null) {
                        web.reload();
                    }
                } catch (Throwable ignored) {
                    // Nothing else to try.
                }
                watchForFirstPaint();
                main.postDelayed(this::showOfflineIfStillBlank, OFFLINE_AFTER_MS);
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
            boolean dark = (getResources().getConfiguration().uiMode & Configuration.UI_MODE_NIGHT_MASK) == Configuration.UI_MODE_NIGHT_YES;
            int background = shellColour(dark);
            int foreground = dark ? 0xFFF2ECE2 : 0xFF1C2B2A;
            int muted = dark ? 0xFFA9A093 : 0xFF6B6A63;

            LinearLayout column = new LinearLayout(this);
            column.setOrientation(LinearLayout.VERTICAL);
            column.setGravity(Gravity.CENTER);
            column.setBackgroundColor(background);
            column.setPadding(dp(8), 0, dp(8), 0);

            ImageView icon = new ImageView(this);
            icon.setImageResource(R.drawable.splash_round);
            // The page draws the mark at min(66% of the width, 260px); the shell uses
            // the same size so the two frames are one picture.
            int iconSide = (int) Math.min(getResources().getDisplayMetrics().widthPixels * 0.66f, dp(260));
            LinearLayout.LayoutParams iconParams = new LinearLayout.LayoutParams(iconSide, iconSide);
            column.addView(icon, iconParams);

            final String verse = "\uFD3F\u0020\u0648\u064E\u0645\u064E\u0627\u06E4\u0020\u0623\u064E\u0646\u0641\u064E\u0642\u06E1\u062A\u064F\u0645\u0020\u0645\u0650\u0651\u0646\u0020\u0634\u064E\u06CC\u06E1\u0621\u08F2\u0020\u0641\u064E\u0647\u064F\u0648\u064E\u0020\u06CC\u064F\u062E\u06E1\u0644\u0650\u0641\u064F\u0647\u064F\u06E5\u06D6\u0020\u0648\u064E\u0647\u064F\u0648\u064E\u0020\u062E\u064E\u06CC\u06E1\u0631\u064F\u0020\u0671\u0644\u0631\u064E\u0651\u0020\u0670\u2060\u0632\u0650\u0642\u0650\u06CC\u0646\u064E";
            TextView ayah = new TextView(this);
            ayah.setText(verse);
            ayah.setTextSize(TypedValue.COMPLEX_UNIT_DIP, 18f);
            ayah.setTextColor(foreground);
            ayah.setGravity(Gravity.CENTER);
            ayah.setTextDirection(View.TEXT_DIRECTION_RTL);
            ayah.setSingleLine(true);
            try {
                Typeface quran = Typeface.createFromAsset(getAssets(), "fonts/amiri_quran.ttf");
                ayah.setTypeface(quran);
            } catch (Throwable ignored) {
                // The system face still shows the words.
            }
            LinearLayout.LayoutParams ayahParams = new LinearLayout.LayoutParams(
                    ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT);
            ayahParams.topMargin = dp(24);
            column.addView(ayah, ayahParams);

            TextView author = new TextView(this);
            author.setText("التطبيق بواسطة م محمد البدري");
            try {
                // The very file the page loads for this line (aref-ruqaa-author.woff2),
                // already shipped in the APK before this change.
                author.setTypeface(Typeface.createFromAsset(getAssets(), "fonts/aref_ruqaa_regular.ttf"));
            } catch (Throwable ignored) {
                // The system face still shows the words.
            }
            author.setTextSize(TypedValue.COMPLEX_UNIT_DIP, 16f);
            author.setTextColor(foreground);
            author.setGravity(Gravity.CENTER);
            LinearLayout.LayoutParams authorParams = new LinearLayout.LayoutParams(
                    ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT);
            authorParams.topMargin = dp(16);
            column.addView(author, authorParams);

            TextView label = new TextView(this);
            label.setText("جاري التحميل…");
            try {
                // IBM Plex Sans Arabic, the page's status-line face (plex-arabic-splash).
                label.setTypeface(Typeface.createFromAsset(getAssets(), "fonts/plex_arabic_regular.ttf"));
            } catch (Throwable ignored) {
                // The system face still shows the words.
            }
            label.setTextSize(TypedValue.COMPLEX_UNIT_DIP, 14f);
            label.setTextColor(muted);
            label.setGravity(Gravity.CENTER);
            LinearLayout.LayoutParams labelParams = new LinearLayout.LayoutParams(
                    ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT);
            labelParams.topMargin = dp(16);
            column.addView(label, labelParams);

            // The page centres inside the WebView, which sits between the system bars.
            // The cover spans the whole window, so without these insets its content
            // lands a little higher than the page's and the hand-over jumps.
            column.setOnApplyWindowInsetsListener((view, insets) -> {
                try {
                    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
                        android.graphics.Insets bars = insets.getInsets(android.view.WindowInsets.Type.systemBars());
                        view.setPadding(dp(8), bars.top, dp(8), bars.bottom);
                    } else {
                        //noinspection deprecation
                        view.setPadding(dp(8), insets.getSystemWindowInsetTop(), dp(8), insets.getSystemWindowInsetBottom());
                    }
                } catch (Throwable ignored) {
                    // Centring without the insets is still a launch screen.
                }
                return insets;
            });
            addContentView(column, new ViewGroup.LayoutParams(
                    ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT));
            launchView = column;

            // The page's own widths at 390px: the verse 315, the author line 140.1, the
            // status line 83.1. Measured, not assumed.
            fitLaunchLine(ayah, 315f);
            fitLaunchLine(author, 140.1f);
            fitLaunchLine(label, 83.1f);
        } catch (Throwable ignored) {
            launchView = null;
        }
    }

    /**
     * The page sets these three lines at fixed pixel widths. The shell measures its own
     * line and scales it to the same width, so the hand-over cannot jump — whatever the
     * phone's font size setting or face does to the text.
     */
    private void fitLaunchLine(TextView view, float targetDp) {
        try {
            view.post(() -> {
                try {
                    float current = view.getTextSize();
                    float measured = view.getPaint().measureText(view.getText().toString());
                    if (current <= 0f || measured <= 0f) return;
                    float wanted = dp(Math.round(targetDp));
                    view.setTextSize(TypedValue.COMPLEX_UNIT_PX, current * (wanted / measured));
                } catch (Throwable ignored) {
                    // The default size is close enough.
                }
            });
        } catch (Throwable ignored) {
            // The default size is close enough.
        }
    }

    private void hideLaunchCover() {
        if (launchView == null) return;
        try {
            ViewParent parent = launchView.getParent();
            if (parent instanceof ViewGroup) ((ViewGroup) parent).removeView(launchView);
        } catch (Throwable ignored) {
            // It is only a cover.
        }
        launchView = null;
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
