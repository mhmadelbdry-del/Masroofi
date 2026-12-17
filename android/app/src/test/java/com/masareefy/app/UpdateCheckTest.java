package com.masareefy.app;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertNotNull;
import static org.junit.Assert.assertNull;
import static org.junit.Assert.assertTrue;

import org.junit.Test;

import java.io.ByteArrayOutputStream;
import java.io.InputStream;

/** The update decision, tested off the phone: version maths and a real feed payload. */
public class UpdateCheckTest {

    private static String resource(String name) throws Exception {
        InputStream in = UpdateCheckTest.class.getClassLoader().getResourceAsStream(name);
        assertNotNull("missing test resource " + name, in);
        ByteArrayOutputStream out = new ByteArrayOutputStream();
        byte[] buffer = new byte[4096];
        int read;
        while ((read = in.read(buffer)) != -1) {
            out.write(buffer, 0, read);
        }
        in.close();
        return out.toString("UTF-8");
    }

    private static String release(String tag, boolean draft, boolean prerelease, String... assets) {
        StringBuilder list = new StringBuilder();
        for (int i = 0; i < assets.length; i += 2) {
            if (i > 0) {
                list.append(",");
            }
            list.append("{\"name\":\"").append(assets[i])
                    .append("\",\"size\":").append(assets[i + 1])
                    .append(",\"browser_download_url\":\"https://example.test/").append(assets[i]).append("\"}");
        }
        return "{\"tag_name\":\"" + tag + "\",\"draft\":" + draft + ",\"prerelease\":" + prerelease
                + ",\"body\":\"ملاحظات\",\"assets\":[" + list + "]}";
    }

    @Test
    public void newerTagWins() {
        assertTrue(UpdateCheck.compare("4.20", "4.19") > 0);
        assertTrue(UpdateCheck.compare("v4.20", "4.19") > 0);
        assertTrue(UpdateCheck.compare("4.9", "4.10") < 0);
        assertTrue(UpdateCheck.compare("4.20.1", "4.20") > 0);
        assertEquals(0, UpdateCheck.compare("v4.19", "4.19"));
        assertEquals(0, UpdateCheck.compare("4.19.0", "4.19"));
    }

    @Test
    public void unreadableVersionsNeverWin() {
        assertTrue(UpdateCheck.compare("", "4.19") < 0);
        assertTrue(UpdateCheck.compare(null, "4.19") < 0);
        assertTrue(UpdateCheck.compare("nightly", "4.19") < 0);
    }

    @Test
    public void offersTheApkWhenNewer() {
        UpdateCheck.Info info = UpdateCheck.parse(release("v4.20", false, false, "masareefy-4.20-fixed.apk", "3349062"), "4.19");
        assertNotNull(info);
        assertEquals("4.20", info.versionName);
        assertEquals(3349062L, info.apkSize);
        assertTrue(info.apkUrl.endsWith("masareefy-4.20-fixed.apk"));
    }

    @Test
    public void sameOrOlderIsNothing() {
        assertNull(UpdateCheck.parse(release("v4.19", false, false, "a.apk", "1"), "4.19"));
        assertNull(UpdateCheck.parse(release("v4.18", false, false, "a.apk", "1"), "4.19"));
    }

    @Test
    public void draftsAndPrereleasesAreIgnored() {
        assertNull(UpdateCheck.parse(release("v4.21", true, false, "a.apk", "1"), "4.19"));
        assertNull(UpdateCheck.parse(release("v4.21", false, true, "a.apk", "1"), "4.19"));
    }

    @Test
    public void aReleaseWithoutAnApkIsNotAnUpdate() {
        assertNull(UpdateCheck.parse(release("v4.21", false, false, "notes.txt", "12"), "4.19"));
        assertNull(UpdateCheck.parse(release("v4.21", false, false), "4.19"));
    }

    @Test
    public void aBrokenFeedNeverPrompts() {
        assertNull(UpdateCheck.parse("", "4.19"));
        assertNull(UpdateCheck.parse("not json", "4.19"));
        assertNull(UpdateCheck.parse("{\"assets\":[]}", "4.19"));
        assertNull(UpdateCheck.parse(null, "4.19"));
    }

    /** The payload GitHub actually served for v4.19, captured from the live endpoint. */
    @Test
    public void readsTheRealFeedPayload() throws Exception {
        String live = resource("latest-release.json");
        UpdateCheck.Info info = UpdateCheck.parse(live, "4.18");
        assertNotNull(info);
        assertEquals("4.19", info.versionName);
        assertTrue(info.apkUrl.startsWith("https://github.com/mhmadelbdry-del/Masroofi/releases/download/"));
        assertTrue(info.apkSize > 3_000_000L);
        assertNull("the same payload must not offer anything to the version it published", UpdateCheck.parse(live, "4.19"));
    }
}
