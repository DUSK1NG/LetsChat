package dev.dusk1ng.lanchat.ui

/**
 * Motion numbers shared with the desktop frontend, so a press feels the same on both
 * (MotionParityTest reads frontend/src/lib/spring.ts and tokens.css against these).
 */
object LanChatMotion {
    /** spring.ts `press`: stiffness 900, damping 44, mass 1. */
    const val PRESS_STIFFNESS = 900f

    /** ζ = 44 / (2·√900): slightly alive, settles without a visible second bounce. */
    const val PRESS_DAMPING_RATIO = 0.7333f

    /** tokens.css `--glass-press-scale`: glass swells under the finger instead of shrinking. */
    const val GLASS_PRESS_SCALE = 1.04f
}
