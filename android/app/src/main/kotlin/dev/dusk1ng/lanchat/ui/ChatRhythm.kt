package dev.dusk1ng.lanchat.ui

import java.time.Duration
import java.time.Instant
import java.time.ZoneId

/**
 * When the chat shows a time and when messages sit together. A time appears only where the talk
 * paused for [PAUSE] or a day began, instead of under every message; consecutive messages from one
 * sender with no pause between them form a run, drawn close together.
 */
object ChatRhythm {
    @JvmField val PAUSE: Duration = Duration.ofMinutes(5)

    /** Whether a time mark goes before the message sent at [current]. */
    @JvmStatic
    fun timeMark(previous: Instant?, current: Instant, zone: ZoneId): Boolean {
        if (previous == null) return true
        if (previous.atZone(zone).toLocalDate() != current.atZone(zone).toLocalDate()) return true
        return Duration.between(previous, current) >= PAUSE
    }

    /** Whether the message at [current] by [author] continues the run before it. */
    @JvmStatic
    fun continues(previousAuthor: String?, author: String, previous: Instant?, current: Instant?): Boolean {
        if (previousAuthor == null || previous == null || current == null) return false
        if (!previousAuthor.equals(author, ignoreCase = true)) return false
        return Duration.between(previous, current) < PAUSE
    }
}
