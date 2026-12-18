package com.masareefy.app;

/**
 * When to tell him about a new version, with no Android in it: newer than what is
 * installed, not a version he already said «مش دلوقتي» to, and never twice for the
 * same version. Silence is the default answer.
 */
public final class UpdatePolicy {

    private UpdatePolicy() {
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
