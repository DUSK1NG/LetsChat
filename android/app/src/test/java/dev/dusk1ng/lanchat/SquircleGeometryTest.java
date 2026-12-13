package dev.dusk1ng.lanchat;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertTrue;

import org.junit.Test;

import dev.dusk1ng.lanchat.ui.SquircleGeometry;

/** Small controls and their containers share one continuous-corner curve. */
public class SquircleGeometryTest {
    private static void assertMeetsBothEdges(SquircleGeometry.Corner corner) {
        // The two transition curves and the arc together span exactly the corner's extent, so each
        // corner leaves the edge where the straight side ends and lands on the next side.
        assertEquals(corner.getExtent(),
                corner.getA() + corner.getB() + corner.getC() + corner.getD() + corner.getArcLength(), 1e-3);
    }

    @Test
    public void smoothCornerReachesFurtherThanItsRadiusAndMeetsTheEdges() {
        SquircleGeometry.Corner wide = SquircleGeometry.corner(12f, 0.6f, 300f, 44f);
        assertEquals(12f * 1.6f, wide.getExtent(), 1e-3);
        assertMeetsBothEdges(wide);

        SquircleGeometry.Corner circular = SquircleGeometry.corner(12f, 0f, 300f, 44f);
        assertEquals(12f, circular.getExtent(), 1e-3);
        assertMeetsBothEdges(circular);
    }

    @Test
    public void smallSquareControlStaysASquircleAndNeverACircle() {
        // A 40 x 40 button: the smoothing gives way before the corners would overlap.
        SquircleGeometry.Corner square = SquircleGeometry.corner(12f, 0.6f, 40f, 40f);
        assertTrue(square.getExtent() <= 20f + 1e-3);
        assertMeetsBothEdges(square);
        assertTrue("still a straight run between corners or a smooth join, not a circle",
                square.getArcDegrees() < 90f);
    }
}
