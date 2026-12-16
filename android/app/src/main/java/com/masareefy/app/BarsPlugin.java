package com.masareefy.app;

import android.graphics.Color;
import android.os.Build;
import android.view.View;
import android.view.Window;
import android.view.WindowInsets;
import android.webkit.WebView;

import androidx.core.view.WindowCompat;
import androidx.core.view.WindowInsetsControllerCompat;

import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

/**
 * Paints the phone's own bars in the colour of the app surface that touches them.
 *
 * Up to Android 14 the system still lets us set the bar colours directly. From
 * Android 15 (API 35) the window is always edge to edge and setStatusBarColor is
 * ignored, so there the bars are transparent and whatever the page draws behind
 * them is what the user sees. This plugin therefore does both: it colours the
 * bars where the platform allows it, and it reports how far the WebView reaches
 * under them so the page can pad its header with the same colour.
 */
@CapacitorPlugin(name = "Bars")
public class BarsPlugin extends Plugin {

    @PluginMethod
    public void apply(PluginCall call) {
        final int statusColour = parse(call.getString("statusBar", "#f3efe6"), 0xFFF3EFE6);
        final int navColour = parse(call.getString("navBar", null), statusColour);
        final boolean darkIcons = Boolean.TRUE.equals(call.getBoolean("darkIcons", false));

        getActivity().runOnUiThread(() -> {
            JSObject out = new JSObject();
            try {
                Window window = getActivity().getWindow();
                View decor = window.getDecorView();

                if (Build.VERSION.SDK_INT < 35) {
                    window.setStatusBarColor(statusColour);
                    window.setNavigationBarColor(navColour);
                }
                WindowInsetsControllerCompat controller =
                        WindowCompat.getInsetsController(window, decor);
                if (controller != null) {
                    controller.setAppearanceLightStatusBars(darkIcons);
                    controller.setAppearanceLightNavigationBars(darkIcons);
                }
                decor.setBackgroundColor(statusColour);

                WebView web = getBridge() == null ? null : getBridge().getWebView();
                if (web != null) web.setBackgroundColor(statusColour);

                // How far the page reaches under the bars, in dp. Zero when the
                // WebView already sits below them, so the page pads only when needed.
                float density = getActivity().getResources().getDisplayMetrics().density;
                int statusHeight = 0;
                int navHeight = 0;
                WindowInsets insets = decor.getRootWindowInsets();
                if (insets != null) {
                    if (Build.VERSION.SDK_INT >= 30) {
                        statusHeight = insets.getInsets(WindowInsets.Type.statusBars()).top;
                        navHeight = insets.getInsets(WindowInsets.Type.navigationBars()).bottom;
                    } else {
                        statusHeight = insets.getSystemWindowInsetTop();
                        navHeight = insets.getSystemWindowInsetBottom();
                    }
                }
                int overlapTop = 0;
                int overlapBottom = 0;
                if (web != null && web.getHeight() > 0) {
                    int[] location = new int[2];
                    web.getLocationOnScreen(location);
                    overlapTop = Math.max(0, statusHeight - location[1]);
                    int windowHeight = decor.getHeight();
                    int webBottom = location[1] + web.getHeight();
                    if (windowHeight > 0) {
                        overlapBottom = Math.max(0, webBottom - (windowHeight - navHeight));
                    }
                }
                out.put("insetTop", overlapTop / density);
                out.put("insetBottom", overlapBottom / density);
            } catch (Throwable ignored) {
                out.put("insetTop", 0);
                out.put("insetBottom", 0);
            }
            call.resolve(out);
        });
    }

    private static int parse(String value, int fallback) {
        if (value == null || value.isEmpty()) return fallback;
        try {
            return Color.parseColor(value);
        } catch (Throwable ignored) {
            return fallback;
        }
    }
}
