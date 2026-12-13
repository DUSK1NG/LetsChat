package dev.dusk1ng.lanchat.ui

import android.animation.ValueAnimator
import android.content.Context
import android.view.View
import androidx.compose.animation.core.animateFloatAsState
import androidx.compose.animation.core.snap
import androidx.compose.animation.core.spring
import androidx.compose.foundation.Image
import androidx.compose.foundation.clickable
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.interaction.collectIsPressedAsState
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.GenericShape
import androidx.compose.ui.graphics.asComposePath
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.remember
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.ColorFilter
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.platform.ComposeView
import androidx.compose.ui.platform.ViewCompositionStrategy
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.role
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.unit.dp
import androidx.compose.ui.viewinterop.AndroidView
import dev.dusk1ng.lanchat.R

/**
 * The floating "back to the latest message" control over the conversation, in the same glass
 * language as the desktop one: a glass disc ([backdrop], a [GlassBackdrop]) that swells under the
 * finger on the shared press spring, and simply appears pressed-less when system animations are off.
 */
@Composable
fun JumpToLatestButton(label: String, icon: Color, backdrop: View, animate: Boolean, onClick: () -> Unit) {
    val interaction = remember { MutableInteractionSource() }
    val pressed by interaction.collectIsPressedAsState()
    val scale by animateFloatAsState(
        targetValue = if (pressed && animate) LanChatMotion.GLASS_PRESS_SCALE else 1f,
        animationSpec = if (animate) {
            spring(dampingRatio = LanChatMotion.PRESS_DAMPING_RATIO, stiffness = LanChatMotion.PRESS_STIFFNESS)
        } else {
            snap()
        },
        label = "glass press",
    )
    // Pressed anywhere in the 48dp box; drawn as the 40dp tile every other control uses.
    Box(
        contentAlignment = Alignment.Center,
        modifier = Modifier
            .size(48.dp)
            .semantics {
                contentDescription = label
                role = Role.Button
            }
            .clickable(interactionSource = interaction, indication = null, onClick = onClick),
    ) {
        Box(
            contentAlignment = Alignment.Center,
            modifier = Modifier
                .size(40.dp)
                .graphicsLayer {
                    scaleX = scale
                    scaleY = scale
                }
                .clip(ControlShape),
        ) {
            AndroidView(factory = { backdrop }, modifier = Modifier.size(40.dp))
            Image(
                painter = painterResource(R.drawable.ic_jump_latest),
                contentDescription = null,
                colorFilter = ColorFilter.tint(icon),
            )
        }
    }
}

/** The controls' continuous corner (MainActivity CONTROL_RADIUS 12dp on a 40dp tile). */
private val ControlShape = GenericShape { size, _ ->
    val outline = android.graphics.Path()
    SquircleGeometry.path(outline, 0f, 0f, size.width, size.height, size.minDimension * 0.3f, SquircleDrawable.SMOOTHING)
    addPath(outline.asComposePath())
}

/** Java entry point: a ComposeView hosting the button, dropped in where the old ImageButton was. */
object JumpToLatest {
    @JvmStatic
    fun create(context: Context, label: String, backdrop: View, icon: Int, onClick: Runnable): ComposeView =
        ComposeView(context).apply {
            setViewCompositionStrategy(ViewCompositionStrategy.DisposeOnViewTreeLifecycleDestroyed)
            setContent {
                JumpToLatestButton(
                    label = label,
                    icon = Color(icon),
                    backdrop = backdrop,
                    animate = ValueAnimator.areAnimatorsEnabled(),
                    onClick = { onClick.run() },
                )
            }
        }
}
