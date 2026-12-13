package dev.dusk1ng.lanchat;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertNotEquals;
import static org.junit.Assert.assertNull;

import org.junit.Test;

import java.time.Instant;

/**
 * Re-rendering the conversation puts an already built text row back instead of building it
 * again, as long as what the row shows is unchanged (the row signature).
 */
public class MessageRowReuseTest {
    private static final Instant SENT = Instant.parse("2026-12-01T01:00:00Z");

    private static MainActivity.ChatMessage text(String body, String delivery, long revision) {
        return new MainActivity.ChatMessage("m1", "alice", "Alice", body, 0, SENT, delivery, revision, false, null);
    }

    @Test
    public void sameTextRowKeepsItsSignatureAndAnyVisibleChangeBreaksIt() {
        String base = MainActivity.rowSignature(text("hi", "delivered", 0), true, false, 600, false);
        assertEquals(base, MainActivity.rowSignature(text("hi", "delivered", 0), true, false, 600, false));
        // Delivery, an edit, the text, the bubble width and the theme are all drawn into the row.
        assertNotEquals(base, MainActivity.rowSignature(text("hi", "sending", 0), true, false, 600, false));
        assertNotEquals(base, MainActivity.rowSignature(text("hi", "delivered", 1), true, false, 600, false));
        assertNotEquals(base, MainActivity.rowSignature(text("hi!", "delivered", 0), true, false, 600, false));
        assertNotEquals(base, MainActivity.rowSignature(text("hi", "delivered", 0), true, false, 480, false));
        assertNotEquals(base, MainActivity.rowSignature(text("hi", "delivered", 0), true, false, 600, true));
    }

    @Test
    public void groupNameOnlyCountsForOtherPeoplesRows() {
        MainActivity.ChatMessage renamed = new MainActivity.ChatMessage("m1", "alice", "Alice Chen", "hi", 0, SENT, "", 0, false, null);
        assertNotEquals(MainActivity.rowSignature(text("hi", "", 0), false, true, 600, false),
            MainActivity.rowSignature(renamed, false, true, 600, false));
        assertEquals(MainActivity.rowSignature(text("hi", "", 0), true, true, 600, false),
            MainActivity.rowSignature(renamed, true, true, 600, false));
    }

    @Test
    public void imageFileAndRecalledRowsAreAlwaysRebuilt() {
        assertNull(MainActivity.rowSignature(new MainActivity.ChatMessage("m2", "alice", "Alice", "", 1200, SENT, "", 0, false, null), false, false, 600, false));
        assertNull(MainActivity.rowSignature(new MainActivity.ChatMessage("m3", "alice", "Alice", "hi", 0, SENT, "", 0, true, null), false, false, 600, false));
    }
}
