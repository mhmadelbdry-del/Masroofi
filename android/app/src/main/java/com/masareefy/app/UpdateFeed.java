package com.masareefy.app;

import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.URL;

/**
 * The only network call of the updater: ask GitHub for the newest release of this
 * repository and let {@link UpdateCheck} decide. No Android here either, so the same
 * code that runs on the phone can be pointed at the live feed from a plain JVM.
 */
public final class UpdateFeed {

    public static final String RELEASES_URL =
            "https://api.github.com/repos/mhmadelbdry-del/Masroofi/releases/latest";
    /** Our own feed, on the domain the app is served from: written at build time. */
    public static final String OWN_URL = "https://masroofi-lac.vercel.app/version.json";
    private static final int TIMEOUT_MS = 15000;
    private static final int MAX_BYTES = 512 * 1024;

    private UpdateFeed() {
    }

    /** Our own version.json. Null when there is nothing newer, throws when unreadable. */
    public static UpdateCheck.Info own(String url, String currentVersionName) throws IOException {
        return read(url, currentVersionName, true);
    }

    /** Null when there is nothing newer; throws only when the feed could not be read. */
    public static UpdateCheck.Info latest(String url, String currentVersionName) throws IOException {
        return read(url, currentVersionName, false);
    }

    private static UpdateCheck.Info read(String url, String currentVersionName, boolean ownFeed) throws IOException {
        HttpURLConnection connection = null;
        try {
            connection = (HttpURLConnection) new URL(url).openConnection();
            connection.setConnectTimeout(TIMEOUT_MS);
            connection.setReadTimeout(TIMEOUT_MS);
            connection.setRequestProperty("Accept", "application/vnd.github+json");
            connection.setRequestProperty("User-Agent", "Masroofi/" + currentVersionName);
            int code = connection.getResponseCode();
            if (code != 200) {
                throw new IOException("release feed answered " + code);
            }
            String body = text(connection.getInputStream());
            return ownFeed
                    ? UpdateCheck.parseOwn(body, currentVersionName)
                    : UpdateCheck.parse(body, currentVersionName);
        } finally {
            if (connection != null) {
                connection.disconnect();
            }
        }
    }

    static String text(InputStream stream) throws IOException {
        if (stream == null) {
            throw new IOException("empty release feed");
        }
        ByteArrayOutputStream out = new ByteArrayOutputStream();
        byte[] buffer = new byte[8192];
        int total = 0;
        int read;
        while ((read = stream.read(buffer)) != -1) {
            total += read;
            if (total > MAX_BYTES) {
                throw new IOException("release feed too large");
            }
            out.write(buffer, 0, read);
        }
        return out.toString("UTF-8");
    }
}
