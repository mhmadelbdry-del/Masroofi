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

    @Test
    public void silenceWhenThereIsNothingNewer() {
        assertFalse(UpdatePolicy.shouldNotify("4.23", "4.23", "", ""));
        assertFalse(UpdatePolicy.shouldNotify("4.22", "4.23", "", ""));
        assertFalse(UpdatePolicy.shouldNotify("", "4.23", "", ""));
        assertFalse(UpdatePolicy.shouldNotify(null, "4.23", "", ""));
    }
}
