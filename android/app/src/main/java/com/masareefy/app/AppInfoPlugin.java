package com.masareefy.app;

import android.content.pm.PackageInfo;

import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

/**
 * The version of the app that is actually installed. Reading it from the package
 * manager means the number shown inside the app cannot drift from the APK.
 */
@CapacitorPlugin(name = "AppInfo")
public class AppInfoPlugin extends Plugin {

    @PluginMethod
    public void get(PluginCall call) {
        JSObject out = new JSObject();
        try {
            PackageInfo info = getContext().getPackageManager()
                    .getPackageInfo(getContext().getPackageName(), 0);
            out.put("versionName", info.versionName == null ? "" : info.versionName);
            out.put("versionCode", info.getLongVersionCode());
            out.put("packageName", getContext().getPackageName());
        } catch (Throwable ignored) {
            out.put("versionName", "");
            out.put("versionCode", 0);
            out.put("packageName", getContext().getPackageName());
        }
        call.resolve(out);
    }
}
