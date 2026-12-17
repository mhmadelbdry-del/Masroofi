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
    public void emptyOrMissingFilesAreRefused() throws Exception {
        assertFalse(UpdateDownload.looksLikeApk(write("empty", new byte[0])));
        assertFalse(UpdateDownload.looksLikeApk(new File("/tmp/definitely-not-here-" + System.nanoTime() + ".apk")));
    }
}
