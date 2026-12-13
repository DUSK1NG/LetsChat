package dev.dusk1ng.lanchat;

import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertTrue;

import org.junit.Test;

import java.time.Instant;
import java.time.ZoneId;

import dev.dusk1ng.lanchat.ui.ChatRhythm;

/** Times appear between messages only when the conversation paused; a run from one sender sits together. */
public class ChatRhythmTest {
    private static final ZoneId ZONE = ZoneId.of("Asia/Taipei");
    private static final Instant NINE = Instant.parse("2026-12-13T01:00:00Z"); // 09:00 local

    @Test
    public void timeMarkOnlyAfterAPauseOrANewDay() {
        assertTrue("first message of the list", ChatRhythm.timeMark(null, NINE, ZONE));
        assertFalse("four minutes later, same talk", ChatRhythm.timeMark(NINE, NINE.plusSeconds(4 * 60), ZONE));
        assertTrue("five minutes later is a pause", ChatRhythm.timeMark(NINE, NINE.plusSeconds(5 * 60), ZONE));
        // 23:58 then 00:01 local: three minutes apart but on another day.
        Instant late = Instant.parse("2026-12-13T15:58:00Z");
        assertTrue("past midnight", ChatRhythm.timeMark(late, late.plusSeconds(3 * 60), ZONE));
    }

    @Test
    public void runContinuesForTheSameSenderWithoutAPause() {
        assertTrue(ChatRhythm.continues("A1", "a1", NINE, NINE.plusSeconds(60)));
        assertFalse("another sender", ChatRhythm.continues("A1", "B2", NINE, NINE.plusSeconds(60)));
        assertFalse("after a pause", ChatRhythm.continues("A1", "A1", NINE, NINE.plusSeconds(5 * 60)));
        assertFalse("nothing before it", ChatRhythm.continues(null, "A1", null, NINE));
    }
}
