package com.masareefy.app;

/** Validation for the activation form: chosen senders plus the account, and nothing else. */
public final class BankSmsConfig {
    public static final int MAX_SENDERS = 20;
    public static final int MAX_SENDER_LENGTH = 40;
    public static final int MAX_OWNER_LENGTH = 300;

    private BankSmsConfig() {}

    /**
     * Returns the reason code for a rejected form, or null when it can be saved.
     * The category is optional: the expense's category is chosen on the confirmation card.
     */
    public static String validate(String[] senders, String owner, String category) {
        if (senders == null || senders.length == 0) return "NO_SENDERS";
        if (senders.length > MAX_SENDERS) return "TOO_MANY_SENDERS";
        if (owner == null || owner.trim().isEmpty() || owner.length() > MAX_OWNER_LENGTH) return "BAD_OWNER";
        if (category != null && !category.isEmpty() && !category.matches("[a-fA-F0-9-]{36}")) return "BAD_CATEGORY";
        int kept = 0;
        for (String sender : senders) {
            if (sender == null) continue;
            String trimmed = sender.trim();
            if (trimmed.isEmpty()) continue;
            if (trimmed.length() > MAX_SENDER_LENGTH || trimmed.contains("*")) return "BAD_SENDER";
            kept++;
        }
        return kept == 0 ? "NO_SENDERS" : null;
    }

    /** The senders as they should be stored: trimmed, blank entries dropped, order kept. */
    public static String[] clean(String[] senders) {
        if (senders == null) return new String[0];
        int count = 0;
        for (String sender : senders) {
            if (sender == null) continue;
            String trimmed = sender.trim();
            if (trimmed.isEmpty()) continue;
            if (trimmed.length() > MAX_SENDER_LENGTH || trimmed.contains("*")) continue;
            count++;
        }
        String[] out = new String[count];
        int index = 0;
        for (String sender : senders) {
            if (sender == null) continue;
            String trimmed = sender.trim();
            if (trimmed.isEmpty()) continue;
            if (trimmed.length() > MAX_SENDER_LENGTH || trimmed.contains("*")) continue;
            out[index++] = trimmed;
        }
        return out;
    }
}
