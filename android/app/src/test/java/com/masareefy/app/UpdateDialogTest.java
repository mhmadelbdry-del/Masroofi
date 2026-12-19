package com.masareefy.app;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertTrue;

import org.junit.Test;

import java.nio.file.Files;
import java.nio.file.Paths;

/** The offer's words: the version, its size, what is installed, and what changed. */
public class UpdateDialogTest {

    @Test
    public void saysWhatIsNewAndWhatHeHas() throws Exception {
        UpdateCheck.Info info = new UpdateCheck.Info(
                "4.50",
                "https://github.com/mhmadelbdry-del/Masroofi/releases/download/v4.50/masareefy-4.50.apk",
                5427975L,
                "التطبيق بقى بيتحقق من التحديث أول ما يفتح.\nوحوار التحديث بيوري الجديد.");
        String message = UpdateDialog.message(info, "4.49");
        assertEquals(
                "النسخة 4.50 — 5 ميجا\n"
                        + "عندك دلوقتي 4.49.\n"
                        + "\n"
                        + "الجديد في النسخة:\n"
                        + "التطبيق بقى بيتحقق من التحديث أول ما يفتح. وحوار التحديث بيوري الجديد.",
                message);
        assertEquals("هناك نسخة أحدث متوفرة", UpdateDialog.TITLE);
        assertEquals("تحديث", UpdateDialog.UPDATE);
        assertEquals("تأجيل", UpdateDialog.LATER);
        // Kept for the mock-up image that shows the shape of the dialog.
        Files.write(Paths.get(System.getProperty("java.io.tmpdir"), "update-dialog-strings.txt"),
                (UpdateDialog.TITLE + "\n---\n" + message + "\n---\n" + UpdateDialog.UPDATE + "\n" + UpdateDialog.LATER).getBytes("UTF-8"));
    }

    @Test
    public void longNotesAreCutAndMissingNotesAreSkipped() {
        StringBuilder longBody = new StringBuilder();
        for (int i = 0; i < 200; i++) {
            longBody.append("سطر ");
        }
        String cut = UpdateDialog.notes(longBody.toString());
        assertTrue(cut.length() <= 401);
        assertTrue(cut.endsWith("…"));
        assertEquals("", UpdateDialog.notes(null));
        String noNotes = UpdateDialog.message(new UpdateCheck.Info("4.50", "x", 0, null), "4.49");
        assertEquals("النسخة 4.50\nعندك دلوقتي 4.49.", noNotes);
    }
}
