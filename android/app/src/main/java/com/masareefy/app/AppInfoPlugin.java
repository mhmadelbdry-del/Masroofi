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
 *
 * `pushConfigured` says whether this APK carries Firebase settings at all (the
 * google-services plugin writes the `google_app_id` string). The push plugin
 * calls FirebaseMessaging.getInstance() with no guard, so asking it to register
 * in a build without those settings kills the process — the web layer reads this
 * flag first and stays away.
 */
@CapacitorPlugin(name = "AppInfo")
public class AppInfoPlugin extends Plugin {

    private boolean hasGoogleServices() {
        try {
            return getContext().getResources()
                    .getIdentifier("google_app_id", "string", getContext().getPackageName()) != 0;
        } catch (Throwable ignored) {
            return false;
        }
    }

    @PluginMethod
    public void get(PluginCall call) {
        JSObject out = new JSObject();
        try {
            PackageInfo info = getContext().getPackageManager()
                    .getPackageInfo(getContext().getPackageName(), 0);
            out.put("versionName", info.versionName == null ? "" : info.versionName);
            out.put("versionCode", info.getLongVersionCode());
            out.put("packageName", getContext().getPackageName());
            out.put("pushConfigured", hasGoogleServices());
        } catch (Throwable ignored) {
            out.put("versionName", "");
            out.put("versionCode", 0);
            out.put("packageName", getContext().getPackageName());
            out.put("pushConfigured", hasGoogleServices());
        }
        call.resolve(out);
    }
}
