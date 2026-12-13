package dev.dusk1ng.lanchat.ui

/**
 * Timing and shape of page changes. Opening a page grows it out of the card that was tapped (a
 * container transform), closing shrinks it back into that card; pages of one level (the home tabs)
 * slide [AXIS_SHIFT_DP] and crossfade instead (a shared axis). ContainerMotion drives the views.
 *
 * Progress `t` runs 0 to 1 from the card to the full page, in both directions, so a closing page
 * passes through the same states in reverse.
 */
object ContainerTransform {
    /** Opening: slow enough that the growth reads, the old 250 ms slide was abrupt. */
    const val EXPAND_MS = 480L

    /** Closing: a little quicker than opening, as going back usually feels. */
    const val COLLAPSE_MS = 420L

    /** How far the page left behind darkens as the container covers it. */
    const val SCRIM = 0.12f

    /** Same-level switch: duration and distance. */
    const val AXIS_MS = 300L
    const val AXIS_SHIFT_DP = 30f

    @JvmStatic
    fun window(t: Float, start: Float, end: Float): Float = ((t - start) / (end - start)).coerceIn(0f, 1f)

    /** The container's left, top, right, bottom at eased progress [g] from [from] to [to], into [out]. */
    @JvmStatic
    fun frame(from: FloatArray, to: FloatArray, g: Float, out: FloatArray) {
        for (i in 0 until 4) out[i] = from[i] + (to[i] - from[i]) * g
    }

    /** The tapped card, drawn over the growing container: it gives way in the first 30%. */
    @JvmStatic
    fun cardAlpha(t: Float): Float = 1f - window(t, 0f, 0.3f)

    /** A cover in the card's colour over the arriving page: it lifts between 15% and 60%. */
    @JvmStatic
    fun coverAlpha(t: Float): Float = 1f - window(t, 0.15f, 0.6f)

    /** The pane leaving a same-level switch. */
    @JvmStatic
    fun axisOutAlpha(t: Float): Float = 1f - window(t, 0f, 0.5f)

    /** The pane arriving; overlaps the leaving one so the bare page never flashes between them. */
    @JvmStatic
    fun axisInAlpha(t: Float): Float = window(t, 0.1f, 0.6f)
}
