package com.masareefy.app;

import android.app.Activity;
import android.app.AlertDialog;
import android.app.ProgressDialog;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.PackageInfo;
import android.net.Uri;
import android.os.Build;
import android.os.Handler;
import android.os.Looper;
import android.provider.Settings;
import android.widget.Toast;

import androidx.core.content.FileProvider;

import java.io.BufferedInputStream;
import java.io.File;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.URL;

/**
 * The app updates itself, without a store: it asks GitHub for the newest release,
 * compares it with the version installed, downloads the APK into the app's own cache
 * and hands it to Android's installer. All of it lives in the shell, not the page,
 * because the page comes from the site and a broken or stale deploy must never be
 * able to stop an update from being offered.
 */
final class AppUpdater {

    private static final String PREFS = "masroufi_updater";
    private static final String KEY_LAST_CHECK = "last_check_at";
    private static final String KEY_DECLINED = "declined_version";
    private static final String KEY_PENDING = "pending_apk";
    /** Four checks a day is plenty for a build that ships every few days, and it keeps us far from GitHub's limit. */
    private static final long CHECK_EVERY_MS = 6L * 60L * 60L * 1000L;
    private static final int TIMEOUT_MS = 20000;

    private static final Handler MAIN = new Handler(Looper.getMainLooper());
    private static volatile boolean busy = false;

    private AppUpdater() {
    }

    static SharedPreferences prefs(Context context) {
        return context.getSharedPreferences(PREFS, Context.MODE_PRIVATE);
    }

    /** Called once the shell is up. Quiet unless there is something newer to offer. */
    static void checkOnLaunch(Activity activity) {
        check(activity, false);
    }

    /** His «تحقق من التحديث»: always talks, even when there is nothing new. */
    static void checkNow(Activity activity) {
        check(activity, true);
    }

    private static void check(final Activity activity, final boolean interactive) {
        if (activity == null || activity.isFinishing()) {
            return;
        }
        final String current = versionName(activity);
        final SharedPreferences prefs = prefs(activity);
        if (!interactive && System.currentTimeMillis() - prefs.getLong(KEY_LAST_CHECK, 0L) < CHECK_EVERY_MS) {
            return;
        }
        if (busy) {
            return;
        }
        busy = true;
        new Thread(() -> {
            UpdateCheck.Info info = null;
            Exception failure = null;
            try {
                info = UpdateFeed.latest(UpdateFeed.RELEASES_URL, current);
            } catch (Exception e) {
                failure = e;
            }
            final UpdateCheck.Info found = info;
            final Exception error = failure;
            MAIN.post(() -> {
                busy = false;
                try {
                    if (error != null) {
                        if (interactive) {
                            Toast.makeText(activity, "مفيش اتصال بالإنترنت دلوقتي، جرّب تاني بعدين", Toast.LENGTH_LONG).show();
                        }
                        return;
                    }
                    prefs.edit().putLong(KEY_LAST_CHECK, System.currentTimeMillis()).apply();
                    if (found == null) {
                        if (interactive) {
                            Toast.makeText(activity, "عندك آخر نسخة (" + current + ")", Toast.LENGTH_LONG).show();
                        }
                        return;
                    }
                    if (!interactive && found.versionName.equals(prefs.getString(KEY_DECLINED, ""))) {
                        return;
                    }
                    prompt(activity, found, current);
                } catch (Throwable ignored) {
                    // An update offer must never take the app down.
                }
            });
        }, "masroufi-update-check").start();
    }

    /** Used by the page's own «تحقق من التحديث»: the same prompt the launch check shows. */
    static void offer(Activity activity, UpdateCheck.Info info) {
        prompt(activity, info, versionName(activity));
    }

    private static void prompt(final Activity activity, final UpdateCheck.Info info, final String current) {
        if (activity.isFinishing()) {
            return;
        }
        String size = info.apkSize > 0 ? " (" + Math.max(1, Math.round(info.apkSize / (1024.0 * 1024.0))) + " ميجا)" : "";
        new AlertDialog.Builder(activity)
                .setTitle("فيه نسخة جديدة " + info.versionName)
                .setMessage("عندك " + current + ". النسخة الجديدة جاهزة" + size + ".\nتنزّلها وتثبّتها دلوقتي؟")
                .setPositiveButton("حدّث", (dialog, which) -> download(activity, info))
                .setNegativeButton("مش دلوقتي", (dialog, which) -> prefs(activity)
                        .edit().putString(KEY_DECLINED, info.versionName).apply())
                .setCancelable(true)
                .show();
    }

    private static void download(final Activity activity, final UpdateCheck.Info info) {
        if (activity.isFinishing()) {
            return;
        }
        final ProgressDialog progress = new ProgressDialog(activity);
        progress.setTitle("بنزّل التحديث " + info.versionName);
        progress.setMessage("استنى شوية، التحميل شغال…");
        progress.setProgressStyle(ProgressDialog.STYLE_HORIZONTAL);
        progress.setMax(100);
        progress.setCancelable(false);
        progress.show();

        new Thread(() -> {
            File target = new File(activity.getCacheDir(), "masroofi-" + info.versionName + ".apk");
            Exception failure = null;
            try {
                fetch(info.apkUrl, target, percent -> MAIN.post(() -> {
                    try {
                        progress.setProgress(percent);
                    } catch (Throwable ignored) {
                        // The dialog may be gone.
                    }
                }));
            } catch (Exception e) {
                failure = e;
            }
            final Exception error = failure;
            MAIN.post(() -> {
                try {
                    progress.dismiss();
                } catch (Throwable ignored) {
                    // Already gone.
                }
                if (error != null || !target.exists() || target.length() == 0) {
                    if (target.exists()) {
                        // A half-written file must never be offered to the installer.
                        //noinspection ResultOfMethodCallIgnored
                        target.delete();
                    }
                    retryDialog(activity, info);
                    return;
                }
                prefs(activity).edit().putString(KEY_PENDING, target.getAbsolutePath()).apply();
                install(activity, target);
            });
        }, "masroufi-update-download").start();
    }

    private interface Progress {
        void onPercent(int percent);
    }

    private static void fetch(String url, File target, Progress progress) throws Exception {
        HttpURLConnection connection = null;
        InputStream in = null;
        FileOutputStream out = null;
        try {
            connection = (HttpURLConnection) new URL(url).openConnection();
            connection.setConnectTimeout(TIMEOUT_MS);
            connection.setReadTimeout(TIMEOUT_MS);
            connection.setInstanceFollowRedirects(true);
            connection.setRequestProperty("Accept", "application/octet-stream");
            int code = connection.getResponseCode();
            if (code != 200) {
                throw new Exception("apk answered " + code);
            }
            long total = connection.getContentLengthLong();
            in = new BufferedInputStream(connection.getInputStream());
            out = new FileOutputStream(target);
            byte[] buffer = new byte[16 * 1024];
            long done = 0;
            int lastPercent = -1;
            int read;
            while ((read = in.read(buffer)) != -1) {
                out.write(buffer, 0, read);
                done += read;
                if (total > 0) {
                    int percent = (int) Math.min(100, done * 100 / total);
                    if (percent != lastPercent) {
                        lastPercent = percent;
                        progress.onPercent(percent);
                    }
                }
            }
            out.flush();
            if (total > 0 && done != total) {
                throw new Exception("download cut short");
            }
        } finally {
            if (out != null) {
                try {
                    out.close();
                } catch (Exception ignored) {
                    // Nothing to do.
                }
            }
            if (in != null) {
                try {
                    in.close();
                } catch (Exception ignored) {
                    // Nothing to do.
                }
            }
            if (connection != null) {
                connection.disconnect();
            }
        }
    }

    private static void retryDialog(final Activity activity, final UpdateCheck.Info info) {
        if (activity.isFinishing()) {
            return;
        }
        new AlertDialog.Builder(activity)
                .setTitle("التنزيل مافيش")
                .setMessage("التحديث مانزلش كامل. جرّب تاني؟")
                .setPositiveButton("جرّب تاني", (dialog, which) -> download(activity, info))
                .setNegativeButton("بعدين", null)
                .show();
    }

    /**
     * Android will not let a sideloaded app install an APK until he allows it once.
     * We open that exact switch for this app, keep the downloaded file, and install
     * as soon as he comes back with it on.
     */
    private static void install(final Activity activity, final File apk) {
        if (activity.isFinishing()) {
            return;
        }
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O && !activity.getPackageManager().canRequestPackageInstalls()) {
            new AlertDialog.Builder(activity)
                    .setTitle("محتاج إذن التثبيت")
                    .setMessage("افتح الإعدادات واسمح للمصاريفي إنه يثبّت التطبيقات، والتحديث هيكمّل لوحده.")
                    .setPositiveButton("افتح الإعدادات", (dialog, which) -> {
                        try {
                            Intent settings = new Intent(Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES,
                                    Uri.parse("package:" + activity.getPackageName()));
                            activity.startActivity(settings);
                        } catch (Throwable missing) {
                            try {
                                activity.startActivity(new Intent(Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES));
                            } catch (Throwable ignored) {
                                Toast.makeText(activity, "افتح الإعدادات › التطبيقات › مصاريفي › تثبيت تطبيقات غير معروفة", Toast.LENGTH_LONG).show();
                            }
                        }
                    })
                    .setNegativeButton("بعدين", null)
                    .show();
            return;
        }
        try {
            Uri uri = FileProvider.getUriForFile(activity, activity.getPackageName() + ".fileprovider", apk);
            Intent intent = new Intent(Intent.ACTION_VIEW);
            intent.setDataAndType(uri, "application/vnd.android.package-archive");
            intent.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION | Intent.FLAG_ACTIVITY_NEW_TASK);
            activity.startActivity(intent);
            prefs(activity).edit().remove(KEY_PENDING).apply();
        } catch (Throwable failed) {
            Toast.makeText(activity, "تعذر فتح المثبّت", Toast.LENGTH_LONG).show();
        }
    }

    /**
     * Coming back from the permission screen lands here: the APK is already on disk,
     * so the install continues without downloading it again.
     */
    static void resumePending(Activity activity) {
        if (activity == null || activity.isFinishing()) {
            return;
        }
        try {
            String path = prefs(activity).getString(KEY_PENDING, "");
            if (path == null || path.isEmpty()) {
                return;
            }
            File apk = new File(path);
            if (!apk.exists() || apk.length() == 0) {
                prefs(activity).edit().remove(KEY_PENDING).apply();
                return;
            }
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O && !activity.getPackageManager().canRequestPackageInstalls()) {
                return;
            }
            install(activity, apk);
        } catch (Throwable ignored) {
            // Never take the app down on the way back from settings.
        }
    }

    static String versionName(Context context) {
        try {
            PackageInfo info = context.getPackageManager().getPackageInfo(context.getPackageName(), 0);
            return info.versionName == null ? "" : info.versionName;
        } catch (Throwable missing) {
            return "";
        }
    }
}
