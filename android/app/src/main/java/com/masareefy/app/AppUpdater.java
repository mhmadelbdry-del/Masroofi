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

import java.io.File;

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
    /** Also read by the background worker, so a version he said «مش دلوقتي» to is never announced. */
    static final String KEY_DECLINED = "declined_version";
    /** The version the background check already told him about: one notification per version. */
    static final String KEY_NOTIFIED = "notified_version";
    /** Set by the update notification's tap: open the app and go straight to the update dialog. */
    static final String EXTRA_UPDATE_REQUEST = "com.masareefy.app.UPDATE_REQUEST";
    private static final String WORK_NAME = "masroufi-update-check";
    private static final String KEY_PENDING = "pending_apk";
    /**
     * Every open asks the feed, so a new build reaches him the next time he opens the
     * app instead of up to six hours later. The minute only stops a rotation or a
     * quick reopen from asking twice.
     */
    private static final long LAUNCH_COOLDOWN_MS = 60L * 1000L;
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

    /** Back in the app after being away: the same check, the same minute's guard. */
    static void checkOnResume(Activity activity) {
        check(activity, false);
    }

    /**
     * The check that runs while the app is closed: WorkManager wakes it about once a
     * day, only with a network, and the battery cost is one HTTPS request. Enqueued as
     * unique work with KEEP, so opening the app a hundred times still leaves one job.
     */
    static void scheduleBackgroundCheck(Context context) {
        try {
            androidx.work.Constraints constraints = new androidx.work.Constraints.Builder()
                    .setRequiredNetworkType(androidx.work.NetworkType.CONNECTED)
                    .build();
            androidx.work.PeriodicWorkRequest request = new androidx.work.PeriodicWorkRequest.Builder(
                    UpdateWorker.class, 24L, java.util.concurrent.TimeUnit.HOURS)
                    .setConstraints(constraints)
                    .setInitialDelay(2L, java.util.concurrent.TimeUnit.HOURS)
                    .build();
            androidx.work.WorkManager.getInstance(context).enqueueUniquePeriodicWork(
                    WORK_NAME, androidx.work.ExistingPeriodicWorkPolicy.KEEP, request);
        } catch (Throwable ignored) {
            // A device that refuses the job still has the launch check and the button.
        }
    }

    /**
     * The newest version we can find: our own feed first, the GitHub API second.
     *
     * Our feed is a small file on the domain the app is served from, so it is a cached
     * CDN request that no shared carrier address can have rate limited. The API stays
     * as the fallback, because a stale deploy or a missing file must never hide an
     * update — the same rule as before, just with a source that cannot answer 403.
     */
    static UpdateCheck.Info fetchLatest(String current) throws java.io.IOException {
        java.io.IOException ownError = null;
        try {
            UpdateCheck.Info own = UpdateFeed.own(UpdateFeed.OWN_URL, current);
            if (own != null) {
                return own;
            }
        } catch (java.io.IOException e) {
            ownError = e;
        }
        try {
            return UpdateFeed.latest(UpdateFeed.RELEASES_URL, current);
        } catch (java.io.IOException apiError) {
            if (ownError != null) {
                throw apiError;
            }
            return null;
        }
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
        final long now = System.currentTimeMillis();
        if (!interactive && !UpdatePolicy.shouldCheckOnLaunch(now, prefs.getLong(KEY_LAST_CHECK, 0L), LAUNCH_COOLDOWN_MS)) {
            return;
        }
        if (busy) {
            return;
        }
        busy = true;
        // Recorded as the attempt starts, so a phone with no network still waits the
        // minute out instead of firing a request on every resume.
        prefs.edit().putLong(KEY_LAST_CHECK, now).apply();
        new Thread(() -> {
            UpdateCheck.Info info = null;
            Exception failure = null;
            try {
                info = fetchLatest(current);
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

    /** The offer the page is showing, so its two buttons can act on it. */
    private static volatile UpdateCheck.Info offered = null;
    /** The version installed when the offer was made, for the page's second line. */
    private static volatile String offeredCurrent = "";
    /** True once the page has the offer, so it is never handed over twice. */
    private static volatile boolean offeredToPage = false;

    /** The page is up: hand over anything found while it was still loading. */
    static void pageReady() {
        flushOffer(AppUpdaterPlugin.instance());
    }

    static void flushOffer(AppUpdaterPlugin bridge) {
        UpdateCheck.Info info = offered;
        if (bridge == null || info == null || offeredToPage) {
            return;
        }
        offeredToPage = true;
        bridge.notifyUpdate(payload(info, offeredCurrent));
    }

    private static com.getcapacitor.JSObject payload(UpdateCheck.Info info, String current) {
        com.getcapacitor.JSObject data = new com.getcapacitor.JSObject();
        data.put("versionName", info.versionName);
        data.put("apkSize", info.apkSize);
        data.put("notes", info.notes);
        data.put("currentVersionName", current);
        return data;
    }

    /**
     * The page's own «تحقق من التحديث» asks through the bridge, so the shell never saw
     * the answer itself. Recording it here is what makes the window's «تحديث» work:
     * without it the offer lived only in the page and the button had nothing to start.
     */
    static void remember(UpdateCheck.Info info, String current) {
        offered = info;
        offeredCurrent = current;
        offeredToPage = true;
    }

    static void acceptOffer(final Activity activity) {
        if (activity == null) {
            return;
        }
        UpdateCheck.Info info = offered;
        offered = null;
        if (info != null) {
            download(activity, info);
            return;
        }
        // Nothing recorded (an older page, or a window left over from a check that has
        // since been cleared): ask the feed again rather than doing nothing at all.
        if (busy) {
            Toast.makeText(activity, "في شغل شغال على التحديث، استنى ثانية", Toast.LENGTH_SHORT).show();
            return;
        }
        busy = true;
        final String current = versionName(activity);
        new Thread(() -> {
            UpdateCheck.Info found = null;
            Exception failure = null;
            try {
                found = fetchLatest(current);
            } catch (Exception e) {
                failure = e;
            }
            final UpdateCheck.Info result = found;
            final Exception error = failure;
            MAIN.post(() -> {
                busy = false;
                if (activity.isFinishing()) {
                    return;
                }
                if (error != null) {
                    Toast.makeText(activity, "مفيش اتصال بالإنترنت دلوقتي، جرّب تاني بعدين", Toast.LENGTH_LONG).show();
                    return;
                }
                if (result == null) {
                    Toast.makeText(activity, "عندك آخر نسخة (" + current + ")", Toast.LENGTH_LONG).show();
                    return;
                }
                download(activity, result);
            });
        }, "masroufi-update-accept").start();
    }

    static void declineOffer(Activity activity) {
        UpdateCheck.Info info = offered;
        offered = null;
        if (info != null && activity != null) {
            decline(activity, info);
        }
    }

    private static void prompt(final Activity activity, final UpdateCheck.Info info, final String current) {
        if (activity.isFinishing()) {
            return;
        }
        // The offer is the page's window and nothing else: same card, corners, font,
        // buttons and dark mode as the rest of the app. The shell only reports what
        // it found. If the page is still loading the offer waits here; the page asks
        // for it on its first handshake, and no system dialog is ever drawn.
        offered = info;
        offeredCurrent = current;
        offeredToPage = false;
        flushOffer(AppUpdaterPlugin.instance());
    }

    private static void decline(Activity activity, UpdateCheck.Info info) {
        prefs(activity).edit().putString(KEY_DECLINED, info.versionName).apply();
    }

    private static void download(final Activity activity, final UpdateCheck.Info info) {
        if (activity.isFinishing()) {
            return;
        }
        // A download is already running: say so instead of doing nothing.
        if (busy) {
            Toast.makeText(activity, "التحميل شغال، استنى لما يخلص", Toast.LENGTH_SHORT).show();
            return;
        }
        // An APK already handed to the installer is reused, but only while it is still
        // on disk. A path left behind by a cancelled or failed install used to block
        // every later update silently, which is exactly how the button looked dead.
        String pending = prefs(activity).getString(KEY_PENDING, null);
        if (pending != null) {
            File ready = new File(pending);
            if (ready.exists() && ready.length() > 0) {
                install(activity, ready);
                return;
            }
            prefs(activity).edit().remove(KEY_PENDING).apply();
        }
        busy = true;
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
                busy = false;
                try {
                    progress.dismiss();
                } catch (Throwable ignored) {
                    // Already gone.
                }
                // Failure means the download really failed: an error, no file, an empty
                // file, a size that disagrees with the feed, or bytes that are not an APK.
                if (error != null
                        || !target.exists()
                        || target.length() == 0
                        || !UpdateDownload.sizeMatches(info.apkSize, target.length())
                        || !UpdateDownload.looksLikeApk(target)) {
                    if (target.exists()) {
                        // A half-written file must never be offered to the installer.
                        //noinspection ResultOfMethodCallIgnored
                        target.delete();
                    }
                    retryDialog(activity, info);
                    return;
                }
                prefs(activity).edit().putString(KEY_PENDING, target.getAbsolutePath()).apply();
                Toast.makeText(activity, "التنزيل خلص، كمّل التثبيت", Toast.LENGTH_SHORT).show();
                install(activity, target);
            });
        }, "masroufi-update-download").start();
    }

    private static void fetch(String url, File target, final java.util.function.IntConsumer percent) throws Exception {
        UpdateDownload.fetch(url, target, percent::accept);
    }

    private static void retryDialog(final Activity activity, final UpdateCheck.Info info) {
        if (activity.isFinishing()) {
            return;
        }
        new AlertDialog.Builder(activity)
                .setTitle("التنزيل ما كمّلش")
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
        Verdict verdict = inspect(activity, apk);
        if (verdict != Verdict.OK) {
            //noinspection ResultOfMethodCallIgnored
            apk.delete();
            prefs(activity).edit().remove(KEY_PENDING).apply();
            boolean wrongKey = verdict == Verdict.WRONG_SIGNER;
            new AlertDialog.Builder(activity)
                    .setTitle(wrongKey ? "التحديث موقّع بمفتاح تاني" : "الملف مش نسخة صالحة")
                    .setMessage(wrongKey
                            ? "الملف اللي نزل موقّع بمفتاح غير مفتاح المصاريفي، ومش هينفع يثبّت فوقه. جرّب تحديث تاني بعدين."
                            : "اللي نزل مش نسخة أحدث من المصاريفي. جرّب تحديث تاني بعدين.")
                    .setPositiveButton("تمام", null)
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

    private enum Verdict {
        OK, WRONG_PACKAGE, WRONG_SIGNER, NOT_NEWER
    }

    /**
     * Android would refuse a wrong signature at install time anyway; checking here means
     * he gets a sentence he understands instead of the system's generic failure after
     * tapping install. The archive's signers must cover every signer the installed app
     * has, so a rotated key (signing lineage) still counts as ours.
     */
    private static Verdict inspect(Activity activity, File apk) {
        try {
            android.content.pm.PackageManager manager = activity.getPackageManager();
            int flags = Build.VERSION.SDK_INT >= Build.VERSION_CODES.P
                    ? android.content.pm.PackageManager.GET_SIGNING_CERTIFICATES
                    : android.content.pm.PackageManager.GET_SIGNATURES;
            android.content.pm.PackageInfo archive = manager.getPackageArchiveInfo(apk.getAbsolutePath(), flags);
            if (archive == null || !activity.getPackageName().equals(archive.packageName)) {
                return Verdict.WRONG_PACKAGE;
            }
            android.content.pm.PackageInfo installed = manager.getPackageInfo(activity.getPackageName(), flags);
            if (!sameSigner(archive, installed)) {
                return Verdict.WRONG_SIGNER;
            }
            return versionCode(archive) > versionCode(installed) ? Verdict.OK : Verdict.NOT_NEWER;
        } catch (Throwable unreadable) {
            return Verdict.WRONG_PACKAGE;
        }
    }

    private static long versionCode(android.content.pm.PackageInfo info) {
        return Build.VERSION.SDK_INT >= Build.VERSION_CODES.P ? info.getLongVersionCode() : info.versionCode;
    }

    private static boolean sameSigner(android.content.pm.PackageInfo archive, android.content.pm.PackageInfo installed) {
        java.util.Set<String> archiveKeys = signerKeys(archive);
        java.util.Set<String> installedKeys = signerKeys(installed);
        return !archiveKeys.isEmpty() && !installedKeys.isEmpty() && archiveKeys.containsAll(installedKeys);
    }

    private static java.util.Set<String> signerKeys(android.content.pm.PackageInfo info) {
        java.util.Set<String> keys = new java.util.HashSet<>();
        try {
            android.content.pm.Signature[] signatures = null;
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P && info.signingInfo != null) {
                signatures = info.signingInfo.hasMultipleSigners()
                        ? info.signingInfo.getApkContentsSigners()
                        : info.signingInfo.getSigningCertificateHistory();
            } else if (info.signatures != null) {
                signatures = info.signatures;
            }
            if (signatures != null) {
                for (android.content.pm.Signature signature : signatures) {
                    String key = fingerprint(signature.toByteArray());
                    if (!key.isEmpty()) {
                        keys.add(key);
                    }
                }
            }
        } catch (Throwable ignored) {
            // No readable signers: treated as not ours.
        }
        return keys;
    }

    private static String fingerprint(byte[] certificate) {
        try {
            java.security.MessageDigest digest = java.security.MessageDigest.getInstance("SHA-256");
            StringBuilder hex = new StringBuilder();
            for (byte b : digest.digest(certificate)) {
                hex.append(String.format("%02x", b));
            }
            return hex.toString();
        } catch (Exception unreadable) {
            return "";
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
