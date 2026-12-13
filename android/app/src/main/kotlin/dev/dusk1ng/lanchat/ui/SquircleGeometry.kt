package dev.dusk1ng.lanchat.ui

import android.graphics.Path
import kotlin.math.cos
import kotlin.math.min
import kotlin.math.sin
import kotlin.math.sqrt
import kotlin.math.tan

/**
 * Continuous ("squircle") corners: the straight side eases into the bend over a short curve
 * instead of meeting a circular arc head-on, so a corner reads softer without the control
 * turning into a circle. Same construction as Figma's corner smoothing.
 *
 * Per corner: from where the straight edge ends, a cubic eases in over a + b + c along the edge
 * (and d across it), a circular arc of [Corner.arcDegrees] turns the middle, and a mirrored cubic
 * eases out onto the next edge. [Corner.extent] is how far from the corner point the curve
 * reaches along each edge.
 */
object SquircleGeometry {
    data class Corner(
        val radius: Float,
        val extent: Float,
        val a: Float,
        val b: Float,
        val c: Float,
        val d: Float,
        val arcLength: Float,
        val arcDegrees: Float,
        /** Angle, from the edge, of the arc's tangent where the easing curve hands over to it. */
        val transitionDegrees: Float,
    )

    private fun rad(degrees: Float) = Math.toRadians(degrees.toDouble())

    @JvmStatic
    fun corner(radius: Float, smoothing: Float, width: Float, height: Float): Corner {
        val limit = min(width, height) / 2f
        val r = min(radius, limit)
        // Smoothing pushes the curve further along each edge; on a small control it gives way
        // before neighbouring corners would overlap.
        val s = if (r <= 0f) 0f else min(smoothing, limit / r - 1f).coerceAtLeast(0f)
        val extent = min((1f + s) * r, limit)
        val arcDegrees = 90f * (1f - s)
        val arcLength = (sin(rad(arcDegrees / 2f)) * r * sqrt(2.0)).toFloat()
        val alpha = (90f - arcDegrees) / 2f
        val toArc = (r * tan(rad(alpha / 2f))).toFloat()
        val beta = 45f * s
        val c = (toArc * cos(rad(beta))).toFloat()
        val d = (c * tan(rad(beta))).toFloat()
        val b = (extent - arcLength - c - d) / 3f
        val a = 2f * b
        return Corner(r, extent, a, b, c, d, arcLength, arcDegrees, alpha)
    }

    /** Appends a closed continuous-corner rectangle, clockwise from the top edge. */
    @JvmStatic
    fun path(into: Path, left: Float, top: Float, right: Float, bottom: Float, radius: Float, smoothing: Float) {
        val w = right - left
        val h = bottom - top
        if (w <= 0f || h <= 0f) return
        val k = corner(radius, smoothing, w, h)
        // (corner point, direction travelled into the corner, direction leaving it)
        val corners = arrayOf(
            floatArrayOf(right, top, 1f, 0f, 0f, 1f),
            floatArrayOf(right, bottom, 0f, 1f, -1f, 0f),
            floatArrayOf(left, bottom, -1f, 0f, 0f, -1f),
            floatArrayOf(left, top, 0f, -1f, 1f, 0f),
        )
        // Cubic stand-in for the circular middle arc, tangent to both easing curves.
        val handle = (4.0 / 3.0 * tan(rad(k.arcDegrees / 4f)) * k.radius).toFloat()
        val t = rad(k.transitionDegrees)
        val along = cos(t).toFloat()
        val across = sin(t).toFloat()
        corners.forEachIndexed { index, q ->
            val (cx, cy, ux, uy, vx, vy) = Six(q)
            fun x(u: Float, v: Float) = cx + ux * u + vx * v
            fun y(u: Float, v: Float) = cy + uy * u + vy * v
            val u0 = -k.extent
            if (index == 0) into.moveTo(x(u0, 0f), y(u0, 0f)) else into.lineTo(x(u0, 0f), y(u0, 0f))
            val u1 = u0 + k.a + k.b + k.c
            into.cubicTo(x(u0 + k.a, 0f), y(u0 + k.a, 0f), x(u0 + k.a + k.b, 0f), y(u0 + k.a + k.b, 0f), x(u1, k.d), y(u1, k.d))
            val u2 = u1 + k.arcLength
            val v2 = k.d + k.arcLength
            into.cubicTo(
                x(u1 + handle * along, k.d + handle * across), y(u1 + handle * along, k.d + handle * across),
                x(u2 - handle * across, v2 - handle * along), y(u2 - handle * across, v2 - handle * along),
                x(u2, v2), y(u2, v2),
            )
            val u3 = u2 + k.d
            into.cubicTo(x(u3, v2 + k.c), y(u3, v2 + k.c), x(u3, v2 + k.b + k.c), y(u3, v2 + k.b + k.c), x(u3, v2 + k.a + k.b + k.c), y(u3, v2 + k.a + k.b + k.c))
        }
        into.close()
    }

    private class Six(private val q: FloatArray) {
        operator fun component1() = q[0]
        operator fun component2() = q[1]
        operator fun component3() = q[2]
        operator fun component4() = q[3]
        operator fun component5() = q[4]
        operator fun component6() = q[5]
    }
}
