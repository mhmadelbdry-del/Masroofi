package com.masareefy.app;

/**
 * The message keys the app has already dealt with, newest first, kept as one
 * comma-separated string. A transaction that was recorded or dismissed never
 * asks again: the same message always produces the same key.
 */
public final class BankSmsSeen {
    /** Enough history to cover months of messages without letting the list grow forever. */
    static final int MAX = 500;

    private BankSmsSeen() {}

    public static boolean has(String list, String id) {
        if (list == null || list.isEmpty() || id == null || id.isEmpty()) return false;
        for (String item : list.split(",")) if (item.equals(id)) return true;
        return false;
    }

    /** The list with this id first, without a second copy, and never longer than MAX. */
    public static String add(String list, String id) {
        if (id == null || id.isEmpty()) return list == null ? "" : list;
        StringBuilder kept = new StringBuilder(id);
        int count = 1;
        if (list != null) {
            for (String item : list.split(",")) {
                if (item.isEmpty() || item.equals(id)) continue;
                if (count >= MAX) break;
                kept.append(',').append(item);
                count++;
            }
        }
        return kept.toString();
    }
}
