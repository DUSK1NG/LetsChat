package dev.dusk1ng.lanchat;

import static org.junit.Assert.assertEquals;

import org.junit.Test;

import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

import dev.dusk1ng.lanchat.ui.LanChatMotion;

/** A press must feel the same on the phone as on the desktop: the Compose numbers are read against the web's. */
public class MotionParityTest {
    // Gradle runs unit tests from android/app.
    private static final Path FRONTEND = Path.of("..", "..", "frontend", "src");

    private static String read(String relative) throws IOException {
        return new String(Files.readAllBytes(FRONTEND.resolve(relative)), StandardCharsets.UTF_8);
    }

    private static double number(String text, String regex) {
        Matcher match = Pattern.compile(regex).matcher(text);
        if (!match.find()) throw new AssertionError("not found: " + regex);
        return Double.parseDouble(match.group(1));
    }

    @Test
    public void pressSpringAndGlassSwellMatchTheWebTokens() throws IOException {
        String spring = read("lib/spring.ts");
        double stiffness = number(spring, "press:\\s*\\{\\s*stiffness:\\s*([\\d.]+)");
        double damping = number(spring, "press:\\s*\\{\\s*stiffness:\\s*[\\d.]+,\\s*damping:\\s*([\\d.]+)");
        assertEquals(stiffness, LanChatMotion.PRESS_STIFFNESS, 1e-3);
        assertEquals(damping / (2 * Math.sqrt(stiffness)), LanChatMotion.PRESS_DAMPING_RATIO, 1e-3);

        double swell = number(read("styles/tokens.css"), "--glass-press-scale:\\s*([\\d.]+)");
        assertEquals(swell, LanChatMotion.GLASS_PRESS_SCALE, 1e-6);
    }
}
