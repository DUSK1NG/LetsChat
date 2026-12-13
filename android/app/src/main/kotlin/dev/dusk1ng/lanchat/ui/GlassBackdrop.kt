package dev.dusk1ng.lanchat.ui

import android.annotation.SuppressLint
import android.content.Context
import android.graphics.BlurMaskFilter
import android.graphics.Canvas
import android.graphics.ColorMatrix
import android.graphics.ColorMatrixColorFilter
import android.graphics.LinearGradient
import android.graphics.Paint
import android.graphics.Path
import android.graphics.PorterDuff
import android.graphics.PorterDuffXfermode
import android.graphics.RenderEffect
import android.graphics.RenderNode
import android.graphics.Shader
import android.os.Build
import android.view.View
import android.view.ViewTreeObserver
import androidx.annotation.RequiresApi

/**
 * The glass behind a floating chat surface (header, composer): what [source] draws under this
 * view, blurred and saturated like the desktop's `backdrop-filter`, under a translucent panel, the
 * meniscus sheen, and a light top / dark bottom rim. Sits as the first child of the surface's slot,
 * with the surface's own controls drawn over it.
 *
 * With a [lens] (Android 13+) the surface is liquid glass: within the lens depth of the outline
 * the backdrop stays sharp and bends inward (ui/LiquidLens.kt), the frosted middle fades in past
 * it, and the panel tint is lighter over the rim so the bend reads through it.
 *
 * [source] must not contain this view. It is re-sampled whenever it has been invalidated (a scroll,
 * a new message, an image loading), checked once per frame before drawing.
 * Where RenderEffect is missing (Android 11 and older) it is a plain frosted card in [fallback].
 */
@SuppressLint("ViewConstructor")
class GlassBackdrop @JvmOverloads constructor(
    context: Context,
    private val source: View,
    /** Whose background lies under [source]; painted first so the sampled copy is opaque. */
    private val ground: View,
    private val cornerRadius: Float,
    dark: Boolean,
    private val fallback: Int,
    private val outline: Int,
    private val lens: LiquidLens? = null,
    /**
     * The side of this surface flush with the edge of the scrolling area ([FLUSH_TOP] for the
     * header, [FLUSH_BOTTOM] for the composer). Outside the rounded corners on that side the page
     * ground is painted, so a bubble scrolling underneath does not peek out as a sharp wedge
     * there. The corners facing the messages stay open: content passing below them is in view.
     */
    private val flushEdge: Int = FLUSH_NONE,
) : View(context) {
    private val theme = if (dark) GlassMaterial.DARK else GlassMaterial.LIGHT
    private val density = resources.displayMetrics.density
    private val shape = Path()
    /** [shape] pulled in by half a stroke, where the hairline and rim are drawn. */
    private val edge = Path()
    /** [shape] pulled in by the lens depth: the frosted middle of liquid glass. */
    private val middle = Path()
    private val fill = Paint(Paint.ANTI_ALIAS_FLAG)
    private val sheen = Paint(Paint.ANTI_ALIAS_FLAG)
    private val rim = Paint(Paint.ANTI_ALIAS_FLAG).apply {
        style = Paint.Style.STROKE
        strokeWidth = density
    }
    private val softMiddle = Paint(Paint.ANTI_ALIAS_FLAG)
    private val sourceAt = IntArray(2)
    private val selfAt = IntArray(2)
    private val backdrop: Any? = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) Backdrop() else null
    private val resample = ViewTreeObserver.OnPreDrawListener {
        if (source.isDirty) invalidate()
        true
    }

    init {
        importantForAccessibility = IMPORTANT_FOR_ACCESSIBILITY_NO
    }

    // Sized by its slot only: inside a wrap_content slot a plain View would claim the whole AT_MOST
    // height and stretch the slot; this way the slot's controls set the height and FrameLayout's
    // second pass stretches the glass to it.
    override fun onMeasure(widthMeasureSpec: Int, heightMeasureSpec: Int) {
        setMeasuredDimension(resolveSize(0, widthMeasureSpec), resolveSize(0, heightMeasureSpec))
    }

    override fun onAttachedToWindow() {
        super.onAttachedToWindow()
        source.viewTreeObserver.addOnPreDrawListener(resample)
    }

    override fun onDetachedFromWindow() {
        source.viewTreeObserver.removeOnPreDrawListener(resample)
        super.onDetachedFromWindow()
    }

    override fun onSizeChanged(w: Int, h: Int, oldw: Int, oldh: Int) {
        val inset = density / 2
        shape.rewind()
        SquircleGeometry.path(shape, 0f, 0f, w.toFloat(), h.toFloat(), cornerRadius, SquircleDrawable.SMOOTHING)
        edge.rewind()
        SquircleGeometry.path(edge, inset, inset, w - inset, h - inset, cornerRadius - inset, SquircleDrawable.SMOOTHING)
        val depth = (lens?.depthDp ?: 0f) * density
        middle.rewind()
        SquircleGeometry.path(middle, depth, depth, w - depth, h - depth, (cornerRadius - depth).coerceAtLeast(0f), SquircleDrawable.SMOOTHING)
        // The frosted middle and its tint fade in over half the rim, not at a hard line.
        softMiddle.maskFilter = if (depth > 0f) BlurMaskFilter(depth / 2f, BlurMaskFilter.Blur.NORMAL) else null
        sheen.shader = LinearGradient(0f, 0f, 0f, h.toFloat(), theme.meniscus, theme.meniscusStops, Shader.TileMode.CLAMP)
        rim.shader = LinearGradient(0f, 0f, 0f, h.toFloat(),
            intArrayOf(theme.specular, theme.specular and 0x00ffffff, theme.rimBottom and 0x00ffffff, theme.rimBottom),
            floatArrayOf(0f, 0.5f / h * 4 * density, 1f - 0.5f / h * 4 * density, 1f), Shader.TileMode.CLAMP)
    }

    override fun onDraw(canvas: Canvas) {
        if (width == 0 || height == 0) return
        val glass = backdrop
        if (glass != null && GlassMaterial.backdropBlur(Build.VERSION.SDK_INT, canvas.isHardwareAccelerated)) {
            val liquid = lens != null && LiquidLens.available(Build.VERSION.SDK_INT, canvas.isHardwareAccelerated)
            canvas.save()
            canvas.clipPath(shape)
            // The blurred copy thins out toward this view's edges; an opaque base keeps the sharp
            // messages underneath from showing through there.
            fill.color = fallback
            canvas.drawPath(shape, fill)
            (glass as Backdrop).draw(canvas, liquid)
            val panel = (Math.round(theme.panelAlpha * 255) shl 24) or theme.panelRgb
            if (liquid) {
                // Clearer than frosted glass: LIQUID_TINT of its tint in the middle (still enough
                // for the draft to read over the blur), RIM_TINT of it over the rim so the bend
                // shows. Two passes compose to the middle's alpha.
                val middleAlpha = theme.panelAlpha * LIQUID_TINT
                val rimAlpha = theme.panelAlpha * RIM_TINT
                fill.color = (Math.round(rimAlpha * 255) shl 24) or theme.panelRgb
                canvas.drawPath(shape, fill)
                val rest = (middleAlpha - rimAlpha) / (1f - rimAlpha)
                softMiddle.color = (Math.round(rest * 255) shl 24) or theme.panelRgb
                canvas.drawPath(middle, softMiddle)
            } else {
                fill.color = panel
                canvas.drawPath(shape, fill)
            }
            canvas.drawPath(shape, sheen)
            canvas.restore()
            // The desktop separates glass from a light page with a soft drop shadow; a hairline in
            // the palette's outline does that here without a shadow showing through the glass.
            fill.style = Paint.Style.STROKE
            fill.strokeWidth = density
            fill.color = (outline and 0x00ffffff) or ((outline ushr 24) / 2 shl 24)
            canvas.drawPath(edge, fill)
            fill.style = Paint.Style.FILL
            canvas.drawPath(edge, rim)
            coverFlushCorners(canvas)
            return
        }
        fill.color = fallback
        canvas.drawPath(shape, fill)
        fill.style = Paint.Style.STROKE
        fill.strokeWidth = density
        fill.color = outline
        canvas.drawPath(edge, fill)
        fill.style = Paint.Style.FILL
        coverFlushCorners(canvas)
    }

    private fun coverFlushCorners(canvas: Canvas) {
        if (flushEdge == FLUSH_NONE) return
        val page = ground.background ?: return
        canvas.save()
        canvas.clipOutPath(shape)
        val half = height / 2f
        if (flushEdge == FLUSH_TOP) canvas.clipRect(0f, 0f, width.toFloat(), half)
        else canvas.clipRect(0f, half, width.toFloat(), height.toFloat())
        ground.getLocationInWindow(sourceAt)
        getLocationInWindow(selfAt)
        canvas.translate((sourceAt[0] - selfAt[0]).toFloat(), (sourceAt[1] - selfAt[1]).toFloat())
        page.draw(canvas)
        canvas.restore()
    }

    @RequiresApi(Build.VERSION_CODES.S)
    private inner class Backdrop {
        /** What lies under this view (ground, then [source]); drawn by the two passes below. */
        private val content = RenderNode("glass-content")
        private val frosted = RenderNode("glass-frosted")
        private val bent = RenderNode("glass-bent")
        private val tone = ColorMatrixColorFilter(ColorMatrix().apply {
            setSaturation(theme.saturation)
            val b = theme.brightness
            postConcat(ColorMatrix().apply { setScale(b, b, b, 1f) })
        })
        // CSS blur() is a std deviation; RenderEffect takes Skia's legacy radius (sigma = 0.57735 r + 0.5).
        private val sigma = GlassMaterial.BLUR_DP * density
        // Sample past the edges so the blur near them has real pixels to pull in.
        private val margin = Math.round(sigma * 3)
        // The frosted copy is blurred at 1/DOWNSCALE size and drawn back up: a blur this wide hides
        // the lower resolution, and it was the frame's largest GPU cost (three surfaces, ~80 px radius
        // at full size, which kept a 120 Hz screen at 60 while scrolling).
        private val radius = ((sigma / DOWNSCALE - 0.5f) / 0.57735f).coerceAtLeast(1f)
        private val keepInside = Paint(Paint.ANTI_ALIAS_FLAG).apply {
            xfermode = PorterDuffXfermode(PorterDuff.Mode.DST_IN)
        }
        private var lensWidth = 0
        private var lensHeight = 0

        init {
            frosted.setRenderEffect(RenderEffect.createChainEffect(
                RenderEffect.createColorFilterEffect(tone),
                RenderEffect.createBlurEffect(radius, radius, Shader.TileMode.CLAMP)))
        }

        // All three nodes keep their own origin at this view's (-margin, -margin); draw() moves there.
        private fun record() {
            getLocationInWindow(selfAt)
            content.setPosition(0, 0, width + 2 * margin, height + 2 * margin)
            val recording = content.beginRecording()
            try {
                // Without the ground the copy is transparent between bubbles, and the sharp
                // originals under this view would show through the blur.
                ground.getLocationInWindow(sourceAt)
                recording.save()
                recording.translate((sourceAt[0] - selfAt[0] + margin).toFloat(), (sourceAt[1] - selfAt[1] + margin).toFloat())
                ground.background?.draw(recording)
                recording.restore()
                source.getLocationInWindow(sourceAt)
                recording.translate((sourceAt[0] - selfAt[0] + margin).toFloat(), (sourceAt[1] - selfAt[1] + margin).toFloat())
                source.draw(recording)
            } finally {
                content.endRecording()
            }
        }

        private fun pass(node: RenderNode, scale: Int) {
            val w = width + 2 * margin
            val h = height + 2 * margin
            node.setPosition(0, 0, (w + scale - 1) / scale, (h + scale - 1) / scale)
            val recording = node.beginRecording()
            try {
                if (scale != 1) recording.scale(1f / scale, 1f / scale)
                recording.drawRenderNode(content)
            } finally {
                node.endRecording()
            }
        }

        private fun drawFrosted(canvas: Canvas) {
            canvas.save()
            canvas.translate(-margin.toFloat(), -margin.toFloat())
            canvas.scale(DOWNSCALE.toFloat(), DOWNSCALE.toFloat())
            canvas.drawRenderNode(frosted)
            canvas.restore()
        }

        fun draw(canvas: Canvas, liquid: Boolean) {
            record()
            pass(frosted, DOWNSCALE)
            if (!liquid) {
                drawFrosted(canvas)
                return
            }
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU && (lensWidth != width || lensHeight != height)) {
                lensWidth = width
                lensHeight = height
                // The lens works in the node's own coordinates, where this view starts at the margin.
                bent.setRenderEffect(RenderEffect.createChainEffect(
                    lens!!.effect(density, margin.toFloat(), margin.toFloat(), width.toFloat(), height.toFloat(), theme.specular),
                    RenderEffect.createColorFilterEffect(tone)))
            }
            pass(bent, 1)
            canvas.save()
            canvas.translate(-margin.toFloat(), -margin.toFloat())
            canvas.drawRenderNode(bent)
            canvas.restore()
            // The frosted copy only in the middle, faded in over half the rim.
            val layer = canvas.saveLayer(0f, 0f, width.toFloat(), height.toFloat(), null)
            drawFrosted(canvas)
            keepInside.maskFilter = softMiddle.maskFilter
            canvas.drawPath(middle, keepInside)
            canvas.restoreToCount(layer)
        }
    }

    companion object {
        const val FLUSH_NONE = 0
        const val FLUSH_TOP = 1
        const val FLUSH_BOTTOM = 2

        /** The frosted copy is blurred at this fraction of full size. */
        private const val DOWNSCALE = 4

        /** Share of the frosted panel tint kept in a liquid surface's middle. */
        private const val LIQUID_TINT = 0.6f

        /** Share of the frosted panel tint left over a liquid rim. */
        private const val RIM_TINT = 0.15f
    }
}
