package com.masareefy.app;

/**
 * What the update offer says, with no Android in it so the words can be tested:
 * the version, what it weighs, what is installed, and what changed. Two answers
 * only — update now, or later.
 */
public final class UpdateDialog {

    public static final String TITLE = "هناك نسخة أحدث متوفرة";
    public static final String UPDATE = "تحديث";
    public static final String LATER = "تأجيل";
    private static final int NOTES_LIMIT = 400;

    private UpdateDialog() {
    }

    /** «4.50 — 5 ميجا / عندك دلوقتي 4.49 / الجديد في النسخة: …» */
    public static String message(UpdateCheck.Info info, String installed) {
        StringBuilder text = new StringBuilder();
        text.append("النسخة ").append(info.versionName);
        if (info.apkSize > 0) {
            text.append(" — ").append(Math.max(1, Math.round(info.apkSize / (1024.0 * 1024.0)))).append(" ميجا");
        }
        text.append('\n').append("عندك دلوقتي ").append(installed == null || installed.isEmpty() ? "نسخة أقدم" : installed).append('.');
        String notes = notes(info.notes);
        if (!notes.isEmpty()) {
            text.append('\n').append('\n').append("الجديد في النسخة:").append('\n').append(notes);
        }
        return text.toString();
    }

    /** The release body, flattened to one readable paragraph and cut at a sane length. */
    static String notes(String raw) {
        if (raw == null) {
            return "";
        }
        String flat = raw.replace("\r", " ").replaceAll("\\s+", " ").trim();
        if (flat.length() <= NOTES_LIMIT) {
            return flat;
        }
        return flat.substring(0, NOTES_LIMIT).trim() + "…";
    }
}
