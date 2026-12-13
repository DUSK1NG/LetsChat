package dev.dusk1ng.lanchat;

import static org.junit.Assert.assertEquals;

import org.junit.Test;

import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

import dev.dusk1ng.lanchat.ui.LiquidLens;

/** The composer bends what passes under its rim exactly as the desktop composer does. */
public class LiquidLensParityTest {
    // Gradle runs unit tests from android/app.
    private static final Path COMPOSER = Path.of("..", "..", "frontend", "src", "components", "composer", "Composer.tsx");

    @Test
    public void composerRimMatchesTheDesktopComposer() throws IOException {
        String source = new String(Files.readAllBytes(COMPOSER), StandardCharsets.UTF_8);
        Matcher lens = Pattern.compile("useGlassRefraction\\(\\{\\s*radius:\\s*([\\d.]+),\\s*depth:\\s*([\\d.]+),\\s*strength:\\s*([\\d.]+)")
                .matcher(source);
        if (!lens.find()) throw new AssertionError("composer refraction not found");
        assertEquals(Float.parseFloat(lens.group(1)), LiquidLens.COMPOSER.getRadiusDp(), 1e-6);
        assertEquals(Float.parseFloat(lens.group(2)), LiquidLens.COMPOSER.getDepthDp(), 1e-6);
        assertEquals(Float.parseFloat(lens.group(3)), LiquidLens.COMPOSER.getStrengthDp(), 1e-6);
    }
}
