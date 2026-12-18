package com.masareefy.app;

import android.content.Intent;
import android.content.res.Configuration;
import android.graphics.Typeface;
import android.graphics.drawable.GradientDrawable;
import android.os.Build;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.os.SystemClock;
import android.view.Gravity;
import android.view.View;
import android.view.ViewGroup;
import android.view.ViewParent;
import android.util.TypedValue;
import android.webkit.WebView;
import android.widget.ImageView;
import android.widget.LinearLayout;
import android.widget.ProgressBar;
import android.widget.TextView;
import android.widget.Toast;

import androidx.activity.OnBackPressedCallback;
import androidx.core.content.res.ResourcesCompat;

import android.graphics.fonts.Font;
import android.graphics.fonts.FontFamily;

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

    /**
     * The page comes from the site, so the first thing the WebView can show is however
     * long the remote document and its scripts take. This cover is drawn from the APK
     * the instant the activity starts, so tapping the icon always produces a frame, and
     * it leaves as soon as the page has painted something of its own.
     */
    private static final long COVER_MAX_MS = 8000L;
    private static final String SPLASH_VERSE = "﴿ وَكَفَىٰ بِٱللَّهِ حَسِیبࣰا ﴾";
    private static final String SPLASH_AUTHOR = "التطبيق بواسطة م محمد البدري";
    private static final String SPLASH_LABEL = "جاري التحميل…";
    /**
     * The page says when it is really on the glass: the splash component marks
     * data-masroofi-splash after its first frame, the app shell marks data-masroofi-app.
     * Waiting for either is exact; the old text test lifted the cover on a paint that
     * was only the page background, which is the cream flash he saw.
     */
    private static final String FIRST_PAINT_PROBE =
            "(function(){try{var d=document.documentElement;if(!d)return false;"
            + "if(d.getAttribute('data-masroofi-painted')==='ready')return true;"
            + "if(d.getAttribute('data-masroofi-splash')==='ready')return true;"
            + "if(d.getAttribute('data-masroofi-app')==='ready')return true;"
            + "return !!document.querySelector('.nav-float');}catch(e){return false}})()";

    private long lastBackPressAt = 0L;
    private OnBackPressedCallback backCallback;
    private View launchCover;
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
        showLaunchCover();
        watchFirstPaint();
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

    private void showLaunchCover() {
        try {
            boolean dark = (getResources().getConfiguration().uiMode & Configuration.UI_MODE_NIGHT_MASK) == Configuration.UI_MODE_NIGHT_YES;
            int background = dark ? 0xFF14120F : 0xFFF3EFE6;
            int foreground = dark ? 0xFFF2ECE2 : 0xFF1C2B2A;
            int muted = dark ? 0xFFB3A89A : 0xFF5D6B68;
            int width = getResources().getDisplayMetrics().widthPixels;
            int markSize = Math.min(Math.round(width * 0.66f), dp(260));

            LinearLayout column = new LinearLayout(this);
            column.setOrientation(LinearLayout.VERTICAL);
            column.setGravity(Gravity.CENTER);
            column.setBackgroundColor(background);
            column.setPadding(dp(24), 0, dp(24), 0);

            ImageView mark = new ImageView(this);
            mark.setImageResource(R.drawable.splash_mark);
            mark.setScaleType(ImageView.ScaleType.FIT_XY);
            GradientDrawable rounded = new GradientDrawable();
            rounded.setColor(0xFF0B3F3C);
            rounded.setCornerRadius(markSize * 0.25f);
            mark.setBackground(rounded);
            mark.setClipToOutline(true);

            TextView verse = coverLine(SPLASH_VERSE, 24f, 32, foreground, R.font.aref_ruqaa_bold, Typeface.SERIF);
            verse.setTypeface(verseTypeface(R.font.aref_ruqaa_bold));
            TextView author = coverLine(SPLASH_AUTHOR, 16f, 24, foreground, R.font.aref_ruqaa_regular, Typeface.SERIF);
            author.setTypeface(verseTypeface(R.font.aref_ruqaa_regular));
            TextView label = coverLine(SPLASH_LABEL, 14f, 20, muted, R.font.plex_arabic_regular, Typeface.SANS_SERIF);

            column.addView(mark, new LinearLayout.LayoutParams(markSize, markSize));
            LinearLayout.LayoutParams verseParams = new LinearLayout.LayoutParams(
                    ViewGroup.LayoutParams.WRAP_CONTENT, ViewGroup.LayoutParams.WRAP_CONTENT);
            // The page's flex gap (16) plus the verse's own mt-2 (8).
            verseParams.topMargin = dp(24);
            column.addView(verse, verseParams);
            LinearLayout.LayoutParams authorParams = new LinearLayout.LayoutParams(
                    ViewGroup.LayoutParams.WRAP_CONTENT, ViewGroup.LayoutParams.WRAP_CONTENT);
            authorParams.topMargin = dp(16);
            column.addView(author, authorParams);
            LinearLayout.LayoutParams labelParams = new LinearLayout.LayoutParams(
                    ViewGroup.LayoutParams.WRAP_CONTENT, ViewGroup.LayoutParams.WRAP_CONTENT);
            labelParams.topMargin = dp(16);
            column.addView(label, labelParams);

            addContentView(column, new ViewGroup.LayoutParams(
                    ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT));
            launchCover = column;
        } catch (Throwable ignored) {
            // A missing cover is only a slower-looking start, never a broken one.
        }
    }

    /**
     * Aref Ruqaa has no glyph for U+08F0 (the open fathatan in «حَسِیبࣰا»); the web app
     * renders that one mark from the phone's own Arabic font. Pinning a bundled fallback
     * makes the cover do the same on every device instead of trusting the font set.
     */
    private Typeface verseTypeface(int primaryFont) {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
            try {
                FontFamily primary = new FontFamily.Builder(new Font.Builder(getResources(), primaryFont).build()).build();
                FontFamily fallback = new FontFamily.Builder(new Font.Builder(getResources(), R.font.plex_arabic_regular).build()).build();
                return new Typeface.CustomFallbackBuilder(primary).addCustomFallback(fallback).build();
            } catch (Throwable ignored) {
                // Falls through to the plain typeface below.
            }
        }
        try {
            Typeface face = ResourcesCompat.getFont(this, primaryFont);
            if (face != null) {
                return face;
            }
        } catch (Throwable ignored) {
            // Nothing to do.
        }
        return Typeface.SERIF;
    }

    /**
     * Sizes are dp, not sp: the page's splash uses CSS pixels, which ignore the phone's
     * font-size setting, so the cover must ignore it too or the type changes size at the
     * handover. The height is the page's line box (Tailwind's line-height for each size),
     * and the text sits centred in it, which is what puts the baselines where the page
     * puts them.
     */
    private TextView coverLine(String text, float sizeDp, int lineBoxDp, int colour, int fontRes, Typeface fallback) {
        TextView line = new TextView(this);
        line.setText(text);
        line.setTextSize(TypedValue.COMPLEX_UNIT_DIP, sizeDp);
        line.setHeight(dp(lineBoxDp));
        line.setGravity(Gravity.CENTER);
        line.setTextColor(colour);
        line.setGravity(Gravity.CENTER);
        line.setIncludeFontPadding(false);
        Typeface face;
        try {
            face = ResourcesCompat.getFont(this, fontRes);
        } catch (Throwable missing) {
            face = null;
        }
        line.setTypeface(face != null ? face : fallback);
        return line;
    }

    /** Leaves on the first frame the page itself paints, or after the cap if it never does. */
    private void watchFirstPaint() {
        final long deadline = SystemClock.uptimeMillis() + COVER_MAX_MS;
        final Runnable[] step = new Runnable[1];
        step[0] = () -> {
            WebView web = currentWebView();
            if (web == null || SystemClock.uptimeMillis() > deadline) {
                hideLaunchCover();
                return;
            }
            try {
                web.evaluateJavascript(FIRST_PAINT_PROBE, value -> {
                    if ("true".equals(value)) {
                        hideLaunchCover();
                        return;
                    }
                    main.postDelayed(step[0], 120L);
                });
            } catch (Throwable probeFailed) {
                hideLaunchCover();
            }
        };
        main.postDelayed(step[0], 120L);
    }

    private void hideLaunchCover() {
        final View cover = launchCover;
        launchCover = null;
        if (cover == null) {
            return;
        }
        try {
            cover.animate().alpha(0f).setDuration(160L).withEndAction(() -> remove(cover)).start();
        } catch (Throwable ignored) {
            remove(cover);
        }
    }

    private void remove(View view) {
        try {
            ViewParent parent = view.getParent();
            if (parent instanceof ViewGroup) {
                ((ViewGroup) parent).removeView(view);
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
