package com.masareefy.app;

import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertTrue;

import org.junit.Test;

import java.io.File;
import java.io.FileOutputStream;
import java.nio.charset.StandardCharsets;

/** The download refuses anything that is not an APK, so the installer never sees a web page. */
public class UpdateDownloadTest {

    private static File write(String name, byte[] bytes) throws Exception {
        File file = File.createTempFile(name, ".bin");
        file.deleteOnExit();
        FileOutputStream out = new FileOutputStream(file);
        out.write(bytes);
        out.close();
        return file;
    }

    /** The feed's size is the contract: another size is a failed download, not a new file. */
    @Test
    public void theFileMustBeTheSizeTheFeedPromised() {
        assertTrue(UpdateDownload.sizeMatches(5427979L, 5427979L));
        // cut short, or an asset swapped for a different one
        assertFalse(UpdateDownload.sizeMatches(5427979L, 5427978L));
        assertFalse(UpdateDownload.sizeMatches(5427979L, 0L));
        assertFalse(UpdateDownload.sizeMatches(5427979L, 6000000L));
        // a feed that did not say has nothing to check against
        assertTrue(UpdateDownload.sizeMatches(0L, 1234L));
    }

    @Test
    public void aZipIsAnApk() throws Exception {
        File apk = write("real", new byte[]{'P', 'K', 3, 4, 20, 0, 0, 0});
        assertTrue(UpdateDownload.looksLikeApk(apk));
    }

    @Test
    public void aWebPageIsNotAnApk() throws Exception {
        File page = write("page", "<!doctype html><html><body>404</body></html>".getBytes(StandardCharsets.UTF_8));
        assertFalse(UpdateDownload.looksLikeApk(page));
    }

    @Test
    public void redirectsStayOnGithub() {
        assertTrue(UpdateDownload.hostAllowed("https://github.com/mhmadelbdry-del/Masroofi/releases/download/v4.21/x.apk"));
        assertTrue(UpdateDownload.hostAllowed("https://release-assets.githubusercontent.com/github-production-release-asset/1/x?sp=r"));
        assertTrue(UpdateDownload.hostAllowed("https://objects.githubusercontent.com/x"));
        assertFalse(UpdateDownload.hostAllowed("https://evil.example/x.apk"));
        assertFalse(UpdateDownload.hostAllowed("https://github.com.evil.example/x.apk"));
        assertFalse(UpdateDownload.hostAllowed("http://github.com/x.apk"));
        assertFalse(UpdateDownload.hostAllowed("not a url"));
    }

    @Test
    public void emptyOrMissingFilesAreRefused() throws Exception {
        assertFalse(UpdateDownload.looksLikeApk(write("empty", new byte[0])));
        assertFalse(UpdateDownload.looksLikeApk(new File("/tmp/definitely-not-here-" + System.nanoTime() + ".apk")));
    }
}
