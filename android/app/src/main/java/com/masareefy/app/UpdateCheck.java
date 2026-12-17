package com.masareefy.app;

import org.json.JSONArray;
import org.json.JSONObject;

/**
 * The update decision, with no Android in it: read the newest release the same way
 * GitHub publishes it, compare its tag with the version on the phone, and hand back
 * the APK to fetch. Everything here is plain Java so it can be tested off the phone.
 */
public final class UpdateCheck {

    /** What the feed offered, once it is known to be newer than the installed app. */
    public static final class Info {
        public final String versionName;
        public final String apkUrl;
        public final long apkSize;
        public final String notes;

        Info(String versionName, String apkUrl, long apkSize, String notes) {
            this.versionName = versionName;
            this.apkUrl = apkUrl;
            this.apkSize = apkSize;
            this.notes = notes == null ? "" : notes;
        }
    }

    private UpdateCheck() {
    }

    /**
     * "v4.19" or "4.19" → {4, 19}. A suffix such as "-beta" is dropped: the number is
     * what this project bumps, and an unreadable tag must never win a comparison.
     */
    static int[] parts(String raw) {
        if (raw == null) {
            return null;
        }
        String text = raw.trim();
        while (text.startsWith("v") || text.startsWith("V")) {
            text = text.substring(1).trim();
        }
        if (text.isEmpty()) {
            return null;
        }
        String[] chunks = text.split("\\.");
        int[] out = new int[chunks.length];
        for (int i = 0; i < chunks.length; i++) {
            String digits = chunks[i].replaceAll("[^0-9].*$", "");
            if (digits.isEmpty()) {
                if (i == 0) {
                    return null;
                }
                digits = "0";
            }
            try {
                out[i] = Integer.parseInt(digits);
            } catch (NumberFormatException tooBig) {
                return null;
            }
        }
        return out;
    }

    /** -1, 0 or 1. A version that cannot be read counts as older, never newer. */
    public static int compare(String a, String b) {
        int[] left = parts(a);
        int[] right = parts(b);
        if (left == null) {
            return right == null ? 0 : -1;
        }
        if (right == null) {
            return 1;
        }
        int length = Math.max(left.length, right.length);
        for (int i = 0; i < length; i++) {
            int l = i < left.length ? left[i] : 0;
            int r = i < right.length ? right[i] : 0;
            if (l != r) {
                return l > r ? 1 : -1;
            }
        }
        return 0;
    }

    /**
     * The newest release when it is newer than the installed one, otherwise null.
     * A feed that cannot be read, has no APK attached, or is a draft answers null:
     * a broken answer must never turn into an update prompt.
     */
    public static Info parse(String json, String currentVersionName) {
        try {
            JSONObject release = new JSONObject(json);
            if (release.optBoolean("draft", false) || release.optBoolean("prerelease", false)) {
                return null;
            }
            String tag = release.optString("tag_name", "").trim();
            int[] tagParts = parts(tag);
            if (tagParts == null) {
                return null;
            }
            String versionName = tag.replaceFirst("^[vV]", "");
            if (compare(versionName, currentVersionName) <= 0) {
                return null;
            }
            JSONArray assets = release.optJSONArray("assets");
            if (assets == null) {
                return null;
            }
            for (int i = 0; i < assets.length(); i++) {
                JSONObject asset = assets.optJSONObject(i);
                if (asset == null) {
                    continue;
                }
                String name = asset.optString("name", "");
                if (!name.toLowerCase().endsWith(".apk")) {
                    continue;
                }
                String url = asset.optString("browser_download_url", "");
                if (url.isEmpty()) {
                    continue;
                }
                return new Info(versionName, url, asset.optLong("size", 0L), release.optString("body", ""));
            }
            return null;
        } catch (Throwable unreadable) {
            return null;
        }
    }
}
