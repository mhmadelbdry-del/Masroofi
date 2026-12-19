package com.masareefy.app;

/**
 * When to tell him about a new version, with no Android in it: newer than what is
 * installed, not a version he already said «مش دلوقتي» to, and never twice for the
 * same version. Silence is the default answer.
 */
public final class UpdatePolicy {

    private UpdatePolicy() {
    }

    /**
     * Whether an app launch may ask the feed. Every open asks — that is the point of
     * this — but a rotation, a quick reopen or coming back from another app inside
     * the same minute must not stack requests on top of each other.
     */
    public static boolean shouldCheckOnLaunch(long now, long lastAttemptAt, long cooldownMs) {
        if (lastAttemptAt <= 0L) {
            return true;
        }
        return now - lastAttemptAt >= cooldownMs;
    }

    public static boolean shouldNotify(String latestVersion, String installedVersion,
                                       String declinedVersion, String notifiedVersion) {
        if (latestVersion == null || latestVersion.trim().isEmpty()) {
            return false;
        }
        if (UpdateCheck.compare(latestVersion, installedVersion) <= 0) {
            return false;
        }
        if (latestVersion.equals(declinedVersion)) {
            return false;
        }
        return !latestVersion.equals(notifiedVersion);
    }
}
