package dev.dusk1ng.lanchat;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertTrue;

import org.junit.Test;

import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

import dev.dusk1ng.lanchat.ui.GlassMaterial;

/** The chat header and composer are the same glass on the phone as on the desktop. */
public class GlassMaterialTest {
    // Gradle runs unit tests from android/app.
    private static final Path TOKENS = Path.of("..", "..", "frontend", "src", "styles", "tokens.css");

    private static String block(String css, String selector) {
        int start = css.indexOf(selector + " {");
        if (start < 0) throw new AssertionError("selector not found: " + selector);
        int end = css.indexOf("\n}", start);
        return css.substring(start, end);
    }

    /** Evaluates `calc(a ± var(--lg-frost, x) * b)` (units dropped, % turned into a fraction). */
    private static double frostCalc(String block, String name, double frost) {
        Matcher match = Pattern.compile(Pattern.quote(name)
                + ":[^;]*?calc\\(([\\d.]+)(%|px)?\\s*([+-])\\s*var\\(--lg-frost[^)]*\\)\\s*\\*\\s*([\\d.]+)(%|px)?\\)")
                .matcher(block);
        if (!match.find()) throw new AssertionError("calc not found: " + name);
        double scale = "%".equals(match.group(2)) ? 0.01 : 1;
        double base = Double.parseDouble(match.group(1)) * scale;
        double step = Double.parseDouble(match.group(4)) * ("%".equals(match.group(5)) ? 0.01 : 1);
        return "+".equals(match.group(3)) ? base + frost * step : base - frost * step;
    }

    @Test
    public void glassNumbersMatchTheWebTokensInBothThemes() throws IOException {
        String css = new String(Files.readAllBytes(TOKENS), StandardCharsets.UTF_8);
        String light = block(css, ":root");
        String dark = block(css, "html[data-theme='dark']");
        Matcher frostMatch = Pattern.compile("--lg-frost:\\s*([\\d.]+)").matcher(light);
        assertTrue(frostMatch.find());
        double frost = Double.parseDouble(frostMatch.group(1));

        assertEquals(frostCalc(light, "--lg-blur", frost), GlassMaterial.BLUR_DP, 1e-3);
        assertEquals(frostCalc(light, "--lg-sat", frost), GlassMaterial.LIGHT.getSaturation(), 1e-3);
        assertEquals(frostCalc(light, "--lg-bright", frost), GlassMaterial.LIGHT.getBrightness(), 1e-3);
        assertEquals(frostCalc(light, "--lg-panel-bg", frost), GlassMaterial.LIGHT.getPanelAlpha(), 1e-3);
        assertEquals(frostCalc(dark, "--lg-sat", frost), GlassMaterial.DARK.getSaturation(), 1e-3);
        assertEquals(frostCalc(dark, "--lg-bright", frost), GlassMaterial.DARK.getBrightness(), 1e-3);
        assertEquals(frostCalc(dark, "--lg-panel-bg", frost), GlassMaterial.DARK.getPanelAlpha(), 1e-3);
    }

    @Test
    public void backdropBlurOnlyWhereRenderEffectCanDrawIt() {
        assertTrue(GlassMaterial.backdropBlur(31, true));
        assertTrue(GlassMaterial.backdropBlur(37, true));
        // Android 9-11 and software layers keep the frosted fill: RenderEffect does not exist there.
        assertFalse(GlassMaterial.backdropBlur(30, true));
        assertFalse(GlassMaterial.backdropBlur(28, true));
        assertFalse(GlassMaterial.backdropBlur(36, false));
    }
}
