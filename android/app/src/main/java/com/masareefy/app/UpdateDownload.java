package com.masareefy.app;

import java.io.BufferedInputStream;
import java.io.File;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.URL;

/**
 * Downloads the release APK. GitHub answers a release download with a redirect to its
 * file host, so the redirect is followed explicitly and the byte count is checked
 * against what the server promised: a cut-short file is deleted, never handed to the
 * installer. Plain Java, so the same code can be pointed at the real asset off the phone.
 */
public final class UpdateDownload {

    /** Percent, 0..100. Called on the downloading thread. */
    public interface Progress {
        void onPercent(int percent);
    }

    private static final int TIMEOUT_MS = 20000;

    private UpdateDownload() {
    }

    /** Throws on any failure, and never leaves a partial file behind. */
    public static void fetch(String url, File target, Progress progress) throws Exception {
        HttpURLConnection connection = null;
        InputStream in = null;
        FileOutputStream out = null;
        boolean ok = false;
        try {
            connection = open(url, 0);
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
                if (total > 0 && progress != null) {
                    int percent = (int) Math.min(100, done * 100 / total);
                    if (percent != lastPercent) {
                        lastPercent = percent;
                        progress.onPercent(percent);
                    }
                }
            }
            out.flush();
            if (total > 0 && done != total) {
                throw new Exception("download cut short: " + done + " of " + total);
            }
            if (!looksLikeApk(target)) {
                // A page or an error body can answer 200 with a length; only a zip is an APK.
                throw new Exception("downloaded file is not an apk");
            }
            ok = true;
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
            if (!ok && target.exists()) {
                //noinspection ResultOfMethodCallIgnored
                target.delete();
            }
        }
    }

    /**
     * The feed says how big the release file is. A file of another size is not the file
     * we asked for — a cut-short download that still ends up looking like a zip, or an
     * asset swapped under us. Zero means the feed did not say, so there is nothing to check.
     */
    static boolean sizeMatches(long advertised, long actual) {
        return advertised <= 0 || actual == advertised;
    }

    static boolean looksLikeApk(File file) {
        java.io.FileInputStream in = null;
        try {
            in = new java.io.FileInputStream(file);
            byte[] head = new byte[4];
            if (in.read(head) != 4) {
                return false;
            }
            return head[0] == 'P' && head[1] == 'K' && head[2] == 3 && head[3] == 4;
        } catch (Exception unreadable) {
            return false;
        } finally {
            if (in != null) {
                try {
                    in.close();
                } catch (Exception ignored) {
                    // Nothing to do.
                }
            }
        }
    }

    /**
     * Every hop must stay on GitHub: github.com for the release link, and its file
     * hosts for the redirect (GitHub currently answers with release-assets.githubusercontent.com,
     * earlier with objects.githubusercontent.com). A redirect anywhere else is refused.
     */
    static boolean hostAllowed(String url) {
        try {
            java.net.URI uri = new java.net.URI(url);
            if (!"https".equalsIgnoreCase(uri.getScheme())) {
                return false;
            }
            String host = uri.getHost();
            if (host == null) {
                return false;
            }
            host = host.toLowerCase(java.util.Locale.ROOT);
            return host.equals("github.com") || host.endsWith(".githubusercontent.com");
        } catch (Exception unreadable) {
            return false;
        }
    }

    private static HttpURLConnection open(String url, int hop) throws Exception {
        if (hop > 5) {
            throw new Exception("too many redirects");
        }
        if (!hostAllowed(url)) {
            throw new Exception("download host not allowed");
        }
        HttpURLConnection connection = (HttpURLConnection) new URL(url).openConnection();
        connection.setConnectTimeout(TIMEOUT_MS);
        connection.setReadTimeout(TIMEOUT_MS);
        connection.setInstanceFollowRedirects(false);
        connection.setRequestProperty("Accept", "application/octet-stream");
        int code = connection.getResponseCode();
        if (code == 301 || code == 302 || code == 303 || code == 307 || code == 308) {
            String location = connection.getHeaderField("Location");
            connection.disconnect();
            if (location == null || location.isEmpty()) {
                throw new Exception("redirect without a location");
            }
            return open(location, hop + 1);
        }
        return connection;
    }
}
