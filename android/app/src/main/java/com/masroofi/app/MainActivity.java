package com.masroofi.app;

import android.os.Bundle;
import android.os.SystemClock;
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

    @Override
    public void onCreate(Bundle savedInstanceState) {
        registerPlugin(BankSmsPlugin.class);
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
        if (backCallback != null) {
            backCallback.remove();
            backCallback = null;
        }
        super.onDestroy();
    }
}
