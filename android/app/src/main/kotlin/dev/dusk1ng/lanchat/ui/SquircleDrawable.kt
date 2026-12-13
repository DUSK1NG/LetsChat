package dev.dusk1ng.lanchat.ui

import android.graphics.Canvas
import android.graphics.ColorFilter
import android.graphics.Outline
import android.graphics.Paint
import android.graphics.Path
import android.graphics.PixelFormat
import android.graphics.Rect
import android.graphics.drawable.Drawable
import android.os.Build

/**
 * A continuous-corner ([SquircleGeometry]) fill, optionally outlined, drawn [inset] px inside its
 * bounds. The inset is how a control looks smaller than the 48dp it can be pressed in: the view
 * keeps its size and touch area, only the shape shrinks. Used as a ripple mask as well, so the
 * press ripple stays inside the visible shape.
 *
 * [radius] in px; when [radiusFraction] > 0 the radius follows the drawn shape's shorter side
 * instead (avatars of every size share one look).
 */
class SquircleDrawable @JvmOverloads constructor(
    private val color: Int,
    private val radius: Float,
    private val insetX: Int = 0,
    private val insetY: Int = 0,
    private val strokeColor: Int = 0,
    private val strokeWidth: Float = 0f,
    private val radiusFraction: Float = 0f,
    /** When non-zero the fill runs from this colour at the top to [color] at the bottom. */
    private val topColor: Int = 0,
) : Drawable() {
    private val fill = Paint(Paint.ANTI_ALIAS_FLAG).apply { color = this@SquircleDrawable.color }
    private val stroke = Paint(Paint.ANTI_ALIAS_FLAG).apply {
        style = Paint.Style.STROKE
        color = strokeColor
        strokeWidth = this@SquircleDrawable.strokeWidth
    }
    private val shape = Path()
    private val outlineShape = Path()

    private fun build(into: Path, inner: Float) {
        into.rewind()
        val b = bounds
        val left = b.left + insetX + inner
        val top = b.top + insetY + inner
        val right = b.right - insetX - inner
        val bottom = b.bottom - insetY - inner
        val r = if (radiusFraction > 0f) Math.min(right - left, bottom - top) * radiusFraction else radius - inner
        SquircleGeometry.path(into, left, top, right, bottom, r, SMOOTHING)
    }

    override fun onBoundsChange(bounds: Rect) {
        build(shape, 0f)
        build(outlineShape, strokeWidth / 2f)
        if (topColor != 0) {
            fill.shader = android.graphics.LinearGradient(0f, bounds.top.toFloat(), 0f, bounds.bottom.toFloat(),
                topColor, color, android.graphics.Shader.TileMode.CLAMP)
        }
    }

    override fun draw(canvas: Canvas) {
        canvas.drawPath(shape, fill)
        if (strokeWidth > 0f) canvas.drawPath(outlineShape, stroke)
    }

    override fun getOutline(outline: Outline) {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) outline.setPath(shape)
        else @Suppress("DEPRECATION") outline.setConvexPath(shape)
    }

    override fun setAlpha(alpha: Int) {
        fill.alpha = Math.round(android.graphics.Color.alpha(color) * alpha / 255f)
        invalidateSelf()
    }

    override fun setColorFilter(colorFilter: ColorFilter?) {
        fill.colorFilter = colorFilter
        invalidateSelf()
    }

    @Deprecated("Deprecated in Java")
    override fun getOpacity(): Int = PixelFormat.TRANSLUCENT

    companion object {
        /** Corner smoothing shared by every control and the surfaces that hold them. */
        const val SMOOTHING = 0.6f
    }
}
