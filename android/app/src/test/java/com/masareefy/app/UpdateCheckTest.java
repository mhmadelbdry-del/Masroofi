package com.masareefy.app;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertFalse;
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
                    .append(",\"browser_download_url\":\"https://github.com/mhmadelbdry-del/Masroofi/releases/download/")
                    .append(tag)
                    .append("/")
                    .append(assets[i]).append("\"}");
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


    private static final String OUR_URL =
            "https://github.com/mhmadelbdry-del/Masroofi/releases/download/v4.21/masareefy-4.21-button.apk";

    @Test
    public void onlyOurOwnAssetCounts() {
        assertTrue(UpdateCheck.isOurAsset("masareefy-4.21-button.apk", OUR_URL, "v4.21"));
        // a link that leaves GitHub, or leaves our repository, is not an update
        assertFalse(UpdateCheck.isOurAsset("masareefy-4.21-button.apk", "https://evil.example/masareefy-4.21-button.apk", "v4.21"));
        assertFalse(UpdateCheck.isOurAsset("masareefy-4.21-button.apk", OUR_URL.replace("https://", "http://"), "v4.21"));
        assertFalse(UpdateCheck.isOurAsset("masareefy-4.21-button.apk", OUR_URL.replace("mhmadelbdry-del/Masroofi", "someone/else"), "v4.21"));
        assertFalse(UpdateCheck.isOurAsset("masareefy-4.21-button.apk", OUR_URL.replace("github.com", "github.com.evil.example"), "v4.21"));
        // and a name we did not publish is not an update either
        assertFalse(UpdateCheck.isOurAsset("update.apk", OUR_URL, "v4.21"));
        assertFalse(UpdateCheck.isOurAsset("masareefy-notes.txt", OUR_URL, "v4.21"));
        assertFalse(UpdateCheck.isOurAsset(null, OUR_URL, "v4.21"));
        assertFalse(UpdateCheck.isOurAsset("masareefy-4.21-button.apk", null, "v4.21"));
    }

    /** The file has to sit under the tag the feed named, not under any other tag. */
    @Test
    public void theFileMustComeFromTheReleaseTheFeedNamed() {
        assertTrue(UpdateCheck.isOurAsset("masareefy-4.21-button.apk", OUR_URL, "v4.21"));
        // same repository, same asset name, a different release
        assertFalse(UpdateCheck.isOurAsset("masareefy-4.21-button.apk", OUR_URL.replace("/v4.21/", "/v4.20/"), "v4.21"));
        assertFalse(UpdateCheck.isOurAsset("masareefy-4.21-button.apk", OUR_URL, "v4.22"));
        assertFalse(UpdateCheck.isOurAsset("masareefy-4.21-button.apk", OUR_URL, ""));
        assertFalse(UpdateCheck.isOurAsset("masareefy-4.21-button.apk", OUR_URL, null));
        // and a feed whose asset points at another release is not an update at all
        String payload = "{\"tag_name\":\"v4.22\",\"draft\":false,\"prerelease\":false,\"assets\":["
                + "{\"name\":\"masareefy-4.22.apk\",\"size\":10,\"browser_download_url\":\""
                + OUR_URL.replace("4.21-button", "4.22") + "\"}]}";
        assertNull(UpdateCheck.parse(payload, "4.21"));
    }

    @Test
    public void aForeignAssetIsSkippedNotTaken() {
        String payload = "{\"tag_name\":\"v4.22\",\"draft\":false,\"prerelease\":false,\"assets\":["
                + "{\"name\":\"masareefy-4.22.apk\",\"size\":10,\"browser_download_url\":\"https://evil.example/masareefy-4.22.apk\"},"
                + "{\"name\":\"masareefy-4.22-fixed.apk\",\"size\":3356794,\"browser_download_url\":\""
                + OUR_URL.replace("v4.21", "v4.22").replace("4.21-button", "4.22-fixed") + "\"}]}";
        UpdateCheck.Info info = UpdateCheck.parse(payload, "4.21");
        assertNotNull(info);
        assertEquals("4.22", info.versionName);
        assertTrue(info.apkUrl.startsWith("https://github.com/mhmadelbdry-del/Masroofi/releases/download/"));
        assertTrue(info.apkUrl.endsWith("masareefy-4.22-fixed.apk"));
        assertEquals(3356794L, info.apkSize);
    }

    @Test
    public void aReleaseWithOnlyForeignAssetsOffersNothing() {
        String payload = "{\"tag_name\":\"v4.22\",\"draft\":false,\"prerelease\":false,\"assets\":["
                + "{\"name\":\"masareefy-4.22.apk\",\"size\":10,\"browser_download_url\":\"https://evil.example/masareefy-4.22.apk\"}]}";
        assertNull(UpdateCheck.parse(payload, "4.21"));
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

    /** Our own feed: newer only, and only a link to one of our own release APKs. */
    @Test
    public void readsOurOwnFeed() {
        String feed = "{\"versionName\":\"4.116\",\"apkUrl\":\"https://github.com/mhmadelbdry-del/Masroofi/releases/download/v4.116/masareefy-4.116.apk\",\"apkSize\":5597462,\"notes\":\"\"}";
        UpdateCheck.Info info = UpdateCheck.parseOwn(feed, "4.112");
        assertNotNull(info);
        assertEquals("4.116", info.versionName);
        assertTrue(info.apkUrl.endsWith("masareefy-4.116.apk"));
        // nothing newer
        assertNull(UpdateCheck.parseOwn(feed, "4.116"));
        assertNull(UpdateCheck.parseOwn(feed, "4.120"));
        // a link that is not one of our releases is not an update
        String foreign = "{\"versionName\":\"9.9\",\"apkUrl\":\"https://example.com/masareefy-9.9.apk\"}";
        assertNull(UpdateCheck.parseOwn(foreign, "4.112"));
        // a link for another tag is not this release either
        String wrongTag = "{\"versionName\":\"4.116\",\"apkUrl\":\"https://github.com/mhmadelbdry-del/Masroofi/releases/download/v4.100/masareefy-4.100.apk\"}";
        assertNull(UpdateCheck.parseOwn(wrongTag, "4.112"));
        assertNull(UpdateCheck.parseOwn("not json", "4.112"));
    }
}
