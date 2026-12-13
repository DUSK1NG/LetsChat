package dev.dusk1ng.lanchat.ui

import android.graphics.RenderEffect
import android.graphics.RuntimeShader
import android.os.Build
import androidx.annotation.RequiresApi

/**
 * Rim refraction ("liquid glass") for a glass surface, the Android side of the desktop's
 * frontend/src/lib/glassRefraction.ts: within [depthDp] of the outline the backdrop is sampled up
 * to [strengthDp] further inside, falling off quadratically like the edge of a convex lens, so
 * content sliding under the rim visibly bends while the middle stays flat.
 * LiquidLensParityTest reads the desktop composer's numbers against [COMPOSER].
 *
 * Drawn with an AGSL RuntimeShader, so Android 13 (API 33) and later only; older systems keep
 * the plain frosted glass.
 */
data class LiquidLens(val radiusDp: Float, val depthDp: Float, val strengthDp: Float) {
    @RequiresApi(Build.VERSION_CODES.TIRAMISU)
    fun effect(density: Float, originX: Float, originY: Float, width: Float, height: Float, specular: Int): RenderEffect {
        val shader = RuntimeShader(SHADER)
        shader.setFloatUniform("origin", originX, originY)
        shader.setFloatUniform("size", width, height)
        shader.setFloatUniform("radius", radiusDp * density)
        shader.setFloatUniform("depth", depthDp * density)
        shader.setFloatUniform("strength", strengthDp * density)
        // Premultiplied white of the theme's specular alpha, added (not blended) along the lit rim.
        val a = (specular ushr 24) / 255f
        shader.setFloatUniform("specular", a, a, a, 0f)
        return RenderEffect.createRuntimeShaderEffect(shader, "content")
    }

    companion object {
        /** Composer.tsx `useGlassRefraction({ radius: 22, depth: 14, strength: 10, frost: true })`. */
        @JvmField val COMPOSER = LiquidLens(22f, 14f, 10f)

        @JvmStatic
        fun available(sdkInt: Int, hardwareAccelerated: Boolean): Boolean =
            sdkInt >= Build.VERSION_CODES.TIRAMISU && hardwareAccelerated

        private const val SHADER = """
            uniform shader content;
            uniform float2 origin;
            uniform float2 size;
            uniform float radius;
            uniform float depth;
            uniform float strength;
            uniform half4 specular;

            // Signed distance to a rounded box centred on the origin (negative inside).
            float box(float2 p, float2 b, float r) {
                float2 q = abs(p) - b + r;
                return min(max(q.x, q.y), 0.0) + length(max(q, 0.0)) - r;
            }

            half4 main(float2 coord) {
                float2 halfSize = size * 0.5;
                float2 p = coord - origin - halfSize;
                float r = min(radius, min(halfSize.x, halfSize.y));
                float inset = -box(p, halfSize, r);
                if (inset <= 0.0 || inset >= depth) return content.eval(coord);
                float2 n = normalize(float2(
                    box(p + float2(1.0, 0.0), halfSize, r) - box(p - float2(1.0, 0.0), halfSize, r),
                    box(p + float2(0.0, 1.0), halfSize, r) - box(p - float2(0.0, 1.0), halfSize, r)));
                float t = 1.0 - inset / depth;
                float k = t * t;
                // Sample further inside, as feDisplacementMap does with the desktop's rim map.
                half4 bent = content.eval(coord - n * (k * strength));
                // The rim facing the light (from above, a little from the left) catches a highlight.
                float lit = clamp(dot(-n, normalize(float2(0.35, 1.0))), 0.0, 1.0);
                return bent + specular * half(lit * lit * k);
            }
        """
    }
}
