package com.masareefy.app;

import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertTrue;

import org.junit.Test;

/** One notification per version, never for a version he declined, never when nothing is new. */
public class UpdatePolicyTest {

    @Test
    public void tellsHimOnceAboutANewerVersion() {
        assertTrue(UpdatePolicy.shouldNotify("4.24", "4.23", "", ""));
        // already told about this one
        assertFalse(UpdatePolicy.shouldNotify("4.24", "4.23", "", "4.24"));
        // a newer one after that is news again
        assertTrue(UpdatePolicy.shouldNotify("4.25", "4.23", "", "4.24"));
    }

    @Test
    public void neverAnnouncesWhatHeDeclined() {
        assertFalse(UpdatePolicy.shouldNotify("4.24", "4.23", "4.24", ""));
        assertFalse(UpdatePolicy.shouldNotify("4.24", "4.23", "4.24", "4.24"));
        assertTrue(UpdatePolicy.shouldNotify("4.25", "4.23", "4.24", ""));
    }

    /** Every open asks; the minute is only there so one open does not ask twice. */
    @Test
    public void everyLaunchChecksTheFeed() {
        long minute = 60_000L;
        // first launch after install: nothing recorded yet
        assertTrue(UpdatePolicy.shouldCheckOnLaunch(1_000L, 0L, minute));
        // reopening the app two hours after the last check still checks
        assertTrue(UpdatePolicy.shouldCheckOnLaunch(2L * 60L * 60L * 1000L, 1_000L, minute));
        // a rotation or an immediate reopen does not
        assertFalse(UpdatePolicy.shouldCheckOnLaunch(1_030L, 1_000L, minute));
        // the next open after the minute does
        assertTrue(UpdatePolicy.shouldCheckOnLaunch(61_000L, 1_000L, minute));
    }

    @Test
    public void silenceWhenThereIsNothingNewer() {
        assertFalse(UpdatePolicy.shouldNotify("4.23", "4.23", "", ""));
        assertFalse(UpdatePolicy.shouldNotify("4.22", "4.23", "", ""));
        assertFalse(UpdatePolicy.shouldNotify("", "4.23", "", ""));
        assertFalse(UpdatePolicy.shouldNotify(null, "4.23", "", ""));
    }
}
