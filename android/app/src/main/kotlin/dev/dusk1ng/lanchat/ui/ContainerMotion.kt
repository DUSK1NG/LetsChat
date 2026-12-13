package dev.dusk1ng.lanchat.ui

import android.animation.Animator
import android.animation.AnimatorListenerAdapter
import android.animation.ValueAnimator
import android.graphics.Canvas
import android.graphics.ColorFilter
import android.graphics.Outline
import android.graphics.Paint
import android.graphics.Picture
import android.graphics.PixelFormat
import android.graphics.RectF
import android.graphics.drawable.Drawable
import android.view.View
import android.view.ViewGroup
import android.view.ViewOutlineProvider
import android.view.animation.LinearInterpolator
import android.view.animation.PathInterpolator

/**
 * Plays a container transform (ContainerTransform) between two full-screen pages stacked at the
 * same origin in one parent. Opening, [moving] is the arriving page: it is clipped to a rounded
 * frame that grows from the tapped card to the screen, under a cover in the card's colour and a
 * picture of the card, both fading. Closing, [moving] is the leaving page and the same states run
 * in reverse into the card on the page underneath. [still] is the other page; it darkens by
 * ContainerTransform.SCRIM while covered.
 *
 * Only the outline and two overlay drawables change per frame, so the pages themselves are not
 * re-recorded and no offscreen layer is made for them.
 */
class ContainerMotion private constructor(
    private val moving: View,
    private val still: View,
    card: RectF,
    private val radius: Float,
    private val picture: Picture?,
    private val pictureWidth: Int,
    coverColor: Int,
    private val opening: Boolean,
    private val done: Runnable,
) {
    private val cardEdges = floatArrayOf(card.left, card.top, card.right, card.bottom)
    private val fullEdges = floatArrayOf(0f, 0f, moving.width.toFloat(), moving.height.toFloat())
    private val frame = cardEdges.copyOf()
    private var corner = radius
    private var cover = 1f
    private var cardShown = 1f
    private var scrim = 0f
    private var finished = false
    private val coverPaint = Paint().apply { color = coverColor or OPAQUE }
    private val shadePaint = Paint()

    private val clip = object : ViewOutlineProvider() {
        override fun getOutline(view: View, outline: Outline) {
            outline.setRoundRect(Math.round(frame[0]), Math.round(frame[1]), Math.round(frame[2]),
                Math.round(frame[3]), corner)
            // Clip only: no shadow from the moving frame.
            outline.alpha = 0f
        }
    }

    private val veil = object : Plain() {
        override fun draw(canvas: Canvas) {
            if (cover > 0f) {
                coverPaint.alpha = Math.round(cover * 255)
                canvas.drawRect(frame[0], frame[1], frame[2], frame[3], coverPaint)
            }
            val card = picture ?: return
            if (cardShown <= 0f || pictureWidth <= 0) return
            val scale = (frame[2] - frame[0]) / pictureWidth
            val layer = canvas.saveLayerAlpha(frame[0], frame[1], frame[2], frame[3], Math.round(cardShown * 255))
            canvas.translate(frame[0], frame[1])
            canvas.scale(scale, scale)
            canvas.drawPicture(card)
            canvas.restoreToCount(layer)
        }
    }

    private val shade = object : Plain() {
        override fun draw(canvas: Canvas) {
            if (scrim <= 0f) return
            shadePaint.color = Math.round(scrim * 255) shl 24
            canvas.drawRect(bounds, shadePaint)
        }
    }

    /** [p] is linear time; the frame eases, the fades follow time so they keep their order. */
    private fun pose(p: Float) {
        val eased = EASE.getInterpolation(p)
        val grown = if (opening) eased else 1f - eased
        val t = if (opening) p else 1f - p
        ContainerTransform.frame(cardEdges, fullEdges, grown, frame)
        corner = radius * (1f - grown)
        cover = ContainerTransform.coverAlpha(t)
        cardShown = ContainerTransform.cardAlpha(t)
        scrim = ContainerTransform.SCRIM * grown
        moving.invalidateOutline()
        veil.invalidateSelf()
        shade.invalidateSelf()
    }

    private fun start(duration: Long): ValueAnimator {
        moving.outlineProvider = clip
        moving.clipToOutline = true
        veil.setBounds(0, 0, moving.width, moving.height)
        moving.overlay.add(veil)
        shade.setBounds(0, 0, still.width, still.height)
        still.overlay.add(shade)
        pose(0f)
        val animator = ValueAnimator.ofFloat(0f, 1f)
        animator.duration = duration
        animator.interpolator = LinearInterpolator()
        animator.addUpdateListener { pose(it.animatedValue as Float) }
        animator.addListener(object : AnimatorListenerAdapter() {
            override fun onAnimationEnd(animation: Animator) {
                // end() on a finished animator replays it; nothing may move after the finish.
                (animation as ValueAnimator).removeAllUpdateListeners()
                finish()
            }
        })
        animator.start()
        return animator
    }

    private fun finish() {
        if (finished) return
        finished = true
        moving.overlay.remove(veil)
        still.overlay.remove(shade)
        moving.clipToOutline = false
        moving.outlineProvider = ViewOutlineProvider.BACKGROUND
        done.run()
    }

    private abstract class Plain : Drawable() {
        override fun setAlpha(alpha: Int) {}
        override fun setColorFilter(colorFilter: ColorFilter?) {}
        @Deprecated("Deprecated in Java")
        override fun getOpacity(): Int = PixelFormat.TRANSLUCENT
    }

    companion object {
        private const val OPAQUE = 0xff000000.toInt()

        /** Standard easing, gentle at both ends: half the travel takes about a third of the time. */
        private val EASE = PathInterpolator(0.4f, 0f, 0.2f, 1f)

        /** Grows [page] (laid out, on top of [behind]) out of [card]; [done] runs once it fills the screen. */
        @JvmStatic
        fun expand(page: View, behind: View, card: RectF, radius: Float, picture: Picture?, pictureWidth: Int,
                   coverColor: Int, done: Runnable): ValueAnimator =
            ContainerMotion(page, behind, card, radius, picture, pictureWidth, coverColor, true, done)
                .start(ContainerTransform.EXPAND_MS)

        /** Shrinks [page] (on top of [under]) into [card] on [under]; [done] runs when it is there. */
        @JvmStatic
        fun collapse(page: View, under: View, card: RectF, radius: Float, picture: Picture?, pictureWidth: Int,
                     coverColor: Int, done: Runnable): ValueAnimator =
            ContainerMotion(page, under, card, radius, picture, pictureWidth, coverColor, false, done)
                .start(ContainerTransform.COLLAPSE_MS)

        /**
         * What [view] draws inside [inset] of its edges (its drawn tile, for a control), recorded
         * for the overlay; null when it cannot be recorded.
         */
        @JvmStatic
        fun snapshot(view: View, inset: Float): Picture? {
            val width = Math.round(view.width - 2 * inset)
            val height = Math.round(view.height - 2 * inset)
            if (width <= 0 || height <= 0) return null
            return try {
                val picture = Picture()
                val canvas = picture.beginRecording(width, height)
                try {
                    canvas.translate(-inset, -inset)
                    view.draw(canvas)
                } finally {
                    picture.endRecording()
                }
                picture
            } catch (error: RuntimeException) {
                null
            }
        }

        /** [view]'s rect in [ancestor]'s coordinates, pulled in by [inset] on each side. */
        @JvmStatic
        fun bounds(view: View, ancestor: View, inset: Float): RectF {
            val at = IntArray(2)
            val base = IntArray(2)
            view.getLocationInWindow(at)
            ancestor.getLocationInWindow(base)
            val left = (at[0] - base[0]).toFloat()
            val top = (at[1] - base[1]).toFloat()
            return RectF(left + inset, top + inset, left + view.width - inset, top + view.height - inset)
        }

        /** The first view under [root] (itself included) with [name] as its transition name. */
        @JvmStatic
        fun find(root: View, name: String): View? {
            if (name == root.transitionName) return root
            if (root !is ViewGroup) return null
            for (index in 0 until root.childCount) {
                val found = find(root.getChildAt(index), name)
                if (found != null) return found
            }
            return null
        }

        /**
         * A same-level switch: [outgoing] slides [shift] px away from [direction] and fades while
         * [incoming] slides in from the other side, overlapping it. [settled] runs at the end, with
         * both panes back at rest; the caller hides the one not selected then.
         */
        @JvmStatic
        fun sharedAxis(outgoing: View, incoming: View, direction: Int, shift: Float, settled: Runnable): ValueAnimator {
            incoming.visibility = View.VISIBLE
            outgoing.visibility = View.VISIBLE
            // The panes do not change while they move: draw each once into a layer and move that.
            outgoing.setLayerType(View.LAYER_TYPE_HARDWARE, null)
            incoming.setLayerType(View.LAYER_TYPE_HARDWARE, null)
            val animator = ValueAnimator.ofFloat(0f, 1f)
            animator.duration = ContainerTransform.AXIS_MS
            animator.interpolator = LinearInterpolator()
            animator.addUpdateListener {
                val p = it.animatedValue as Float
                val eased = EASE.getInterpolation(p)
                outgoing.translationX = -direction * shift * eased
                outgoing.alpha = ContainerTransform.axisOutAlpha(p)
                incoming.translationX = direction * shift * (1f - eased)
                incoming.alpha = ContainerTransform.axisInAlpha(p)
            }
            animator.addListener(object : AnimatorListenerAdapter() {
                private var ended = false
                override fun onAnimationEnd(animation: Animator) {
                    if (ended) return
                    ended = true
                    (animation as ValueAnimator).removeAllUpdateListeners()
                    for (pane in arrayOf(outgoing, incoming)) {
                        pane.setLayerType(View.LAYER_TYPE_NONE, null)
                        pane.translationX = 0f
                        pane.alpha = 1f
                    }
                    settled.run()
                }
            })
            incoming.alpha = 0f
            incoming.translationX = direction * shift
            animator.start()
            return animator
        }
    }
}
