package com.masareefy.app;

import android.content.res.Configuration;

import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

/**
 * The phone's own light/dark setting. The WebView does not always report
 * prefers-color-scheme correctly inside an app, so the page asks here instead.
 */
@CapacitorPlugin(name = "SystemTheme")
public class SystemThemePlugin extends Plugin {
    @PluginMethod
    public void get(PluginCall call) {
        JSObject out = new JSObject();
        out.put("mode", isDark() ? "dark" : "light");
        call.resolve(out);
    }

    boolean isDark() {
        int mode = getContext().getResources().getConfiguration().uiMode & Configuration.UI_MODE_NIGHT_MASK;
        return mode == Configuration.UI_MODE_NIGHT_YES;
    }
}
