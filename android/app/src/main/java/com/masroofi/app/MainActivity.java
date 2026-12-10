package com.masroofi.app;

import android.os.Bundle;
import android.os.SystemClock;
import android.webkit.WebView;
import android.widget.Toast;

import androidx.activity.OnBackPressedCallback;

import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    private static final long EXIT_WINDOW_MS = 2000L;
    // The page closes its own overlays first; only a press it does not use
    // travels back through history, and only a second press at the root exits.
    private static final String BACK_PROBE =
            "(function(){try{return window.__masroofiHandleBack?window.__masroofiHandleBack()===true:false}catch(e){return false}})()";

    private long lastBackPressAt = 0L;

    @Override
    public void onCreate(Bundle savedInstanceState) {
        registerPlugin(BankSmsPlugin.class);
        super.onCreate(savedInstanceState);
        getOnBackPressedDispatcher().addCallback(this, new OnBackPressedCallback(true) {
            @Override
            public void handleOnBackPressed() {
                handleBack();
            }
        });
    }

    private void handleBack() {
        WebView web = getBridge() != null ? getBridge().getWebView() : null;
        if (web == null) {
            exitOrWarn();
            return;
        }
        web.evaluateJavascript(BACK_PROBE, value -> {
            if ("true".equals(value)) return;
            if (web.canGoBack()) {
                web.goBack();
                return;
            }
            exitOrWarn();
        });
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
}
