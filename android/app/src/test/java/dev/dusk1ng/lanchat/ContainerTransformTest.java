package dev.dusk1ng.lanchat;

import static org.junit.Assert.assertArrayEquals;
import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertTrue;

import org.junit.Test;

import dev.dusk1ng.lanchat.ui.ContainerTransform;

/**
 * A page opens by growing out of the card that was tapped and closes by shrinking back into it;
 * switching between pages of one level (the home tabs) slides them a short way and crossfades.
 */
public class ContainerTransformTest {
    @Test
    public void openingIsUnhurriedAndClosingSlightlyQuicker() {
        // "速度别太快": the old 250 ms slide read as abrupt; the demo's 380 ms was still too quick.
        assertTrue(ContainerTransform.EXPAND_MS >= 450 && ContainerTransform.EXPAND_MS <= 520);
        assertTrue(ContainerTransform.COLLAPSE_MS >= 380);
        assertTrue(ContainerTransform.COLLAPSE_MS < ContainerTransform.EXPAND_MS);
    }

    @Test
    public void containerRunsFromTheCardToTheScreen() {
        float[] card = {16f, 400f, 344f, 462f};
        float[] screen = {0f, 0f, 360f, 800f};
        float[] out = new float[4];
        ContainerTransform.frame(card, screen, 0f, out);
        assertArrayEquals(card, out, 0.001f);
        ContainerTransform.frame(card, screen, 1f, out);
        assertArrayEquals(screen, out, 0.001f);
        ContainerTransform.frame(card, screen, 0.5f, out);
        assertArrayEquals(new float[]{8f, 200f, 352f, 631f}, out, 0.001f);
    }

    @Test
    public void cardGivesWayToThePageWithoutABlankStretch() {
        assertEquals("the card is there when the motion starts", 1f, ContainerTransform.cardAlpha(0f), 0f);
        assertEquals("and gone well before the end", 0f, ContainerTransform.cardAlpha(0.35f), 0f);
        assertEquals("the page is covered at the start", 1f, ContainerTransform.coverAlpha(0f), 0f);
        assertEquals("and fully shown before the container settles", 0f, ContainerTransform.coverAlpha(0.65f), 0f);
        // Under the card the cover has started to lift, so the container never sits empty.
        assertTrue(ContainerTransform.coverAlpha(0.3f) < 1f);
        assertEquals("the page behind darkens a little, never goes black", 0.12f, ContainerTransform.SCRIM, 0.04f);
    }

    @Test
    public void sameLevelSwitchSlidesAShortWayAndCrossfades() {
        assertEquals(30f, ContainerTransform.AXIS_SHIFT_DP, 0f);
        assertTrue(ContainerTransform.AXIS_MS >= 250 && ContainerTransform.AXIS_MS <= 350);
        assertEquals(1f, ContainerTransform.axisOutAlpha(0f), 0f);
        assertEquals(0f, ContainerTransform.axisOutAlpha(1f), 0f);
        assertEquals(0f, ContainerTransform.axisInAlpha(0f), 0f);
        assertEquals(1f, ContainerTransform.axisInAlpha(1f), 0f);
        // No frame where both panes are nearly invisible (a flash of the bare page).
        for (int step = 0; step <= 20; step++) {
            float t = step / 20f;
            assertTrue("t=" + t, ContainerTransform.axisOutAlpha(t) + ContainerTransform.axisInAlpha(t) >= 0.5f);
        }
    }

    @Test
    public void windowClampsToItsRange() {
        assertEquals(0f, ContainerTransform.window(0.1f, 0.2f, 0.6f), 0f);
        assertEquals(0.5f, ContainerTransform.window(0.4f, 0.2f, 0.6f), 0.0001f);
        assertEquals(1f, ContainerTransform.window(0.9f, 0.2f, 0.6f), 0f);
    }
}
