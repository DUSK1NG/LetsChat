package dev.dusk1ng.lanchat.ui

import android.os.Build

/**
 * One theme's glass, from the desktop tokens.css at `--lg-frost: 0.38`
 * (GlassMaterialTest evaluates the web's calc() expressions against these).
 */
data class GlassTheme(
    /** `--lg-sat` as a factor. */
    val saturation: Float,
    /** `--lg-bright`. */
    val brightness: Float,
    /** Alpha of `--lg-panel-bg` over [panelRgb]. */
    val panelAlpha: Float,
    val panelRgb: Int,
    /** `--lg-specular`: the 1px light line along the top edge. */
    val specular: Int,
    /** `--lg-rim-bot`: the 1px line along the bottom edge. */
    val rimBottom: Int,
    /** `--lg-meniscus` stops (colour, position). */
    val meniscus: IntArray,
    val meniscusStops: FloatArray,
)

object GlassMaterial {
    private const val FROST = 0.38f

    /** `--lg-blur`: 4px + frost x 24px, a CSS std deviation in dp. */
    const val BLUR_DP = 4f + FROST * 24f

    @JvmField
    val LIGHT = GlassTheme(
        saturation = 1.70f - FROST * 0.20f,
        brightness = 1.01f + FROST * 0.02f,
        panelAlpha = 0.56f + FROST * 0.36f,
        panelRgb = 0xffffff,
        specular = 0xf0ffffff.toInt(),
        rimBottom = 0x0d161616,
        meniscus = intArrayOf(0x7affffff, 0x14ffffff, 0x33ffffff),
        meniscusStops = floatArrayOf(0f, 0.46f, 1f),
    )

    @JvmField
    val DARK = GlassTheme(
        saturation = 1.50f - FROST * 0.15f,
        brightness = 0.96f - FROST * 0.06f,
        panelAlpha = 0.48f + FROST * 0.34f,
        panelRgb = 0x121216,
        specular = 0x11ffffff,
        rimBottom = 0x73000000,
        meniscus = intArrayOf(0x08ffffff, 0x00000000, 0x3d000000),
        meniscusStops = floatArrayOf(0f, 0.40f, 1f),
    )

    /** RenderEffect (API 31) draws the blur; older systems and software layers keep a frosted fill. */
    @JvmStatic
    fun backdropBlur(sdkInt: Int, hardwareAccelerated: Boolean): Boolean =
        sdkInt >= Build.VERSION_CODES.S && hardwareAccelerated
}
