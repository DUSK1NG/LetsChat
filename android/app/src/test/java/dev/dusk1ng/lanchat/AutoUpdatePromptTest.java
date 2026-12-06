package dev.dusk1ng.lanchat;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertNotNull;
import static org.junit.Assert.assertNull;
import static org.junit.Assert.assertTrue;

import org.json.JSONObject;
import org.junit.Test;
import org.junit.runner.RunWith;
import org.robolectric.RobolectricTestRunner;

import java.io.File;
import java.io.IOException;
import java.net.URI;
import java.nio.charset.StandardCharsets;
import java.util.HashMap;
import java.util.Map;
import java.util.function.LongConsumer;

@RunWith(RobolectricTestRunner.class)
public class AutoUpdatePromptTest {
    private static final String OFFICIAL =
            "https://github.com/DUSK1NG/LetsChat/releases/download/v2.0.2/LetsChat-Android-arm64.apk";
    private static final String MIRRORED = "https://dl.dusk1ng.dev/" + OFFICIAL;
    private static final URI CHANNEL = URI.create(UpdateController.CHANNEL);

    private final Map<URI, byte[]> served = new HashMap<>();
    private final UpdateController.Http http = new UpdateController.Http() {
        @Override public byte[] getBytes(URI uri, int maxBytes) throws IOException {
            byte[] body = served.get(uri);
            if (body == null) throw new IOException("network unreachable");
            return body;
        }

        @Override public void download(URI uri, File target, long maxBytes, LongConsumer progress) throws IOException {
            throw new IOException("unused");
        }
    };

    private void serve(String version, String notes) throws Exception {
        String json = new JSONObject()
                .put("version", version)
                .put("notes", notes)
                .put("platforms", new JSONObject().put("android-arm64", new JSONObject()
                        .put("url", OFFICIAL)
                        .put("mirror_url", MIRRORED)
                        .put("signature", MinisignVectors.PAYLOAD_SIGNATURE)
                        .put("size", 5000)))
                .toString();
        served.put(CHANNEL, json.getBytes(StandardCharsets.UTF_8));
    }

    @Test
    public void silentCheckSwallowsNetworkFailureWithoutThrowing() {
        UpdateController controller = new UpdateController(http, MinisignVectors.PUBLIC_KEY, "2.0.1", null);
        AutoUpdatePrompt prompt = new AutoUpdatePrompt();

        UpdateController.Available found = prompt.checkSilent(controller, UpdateSource.GITHUB, 1_000L);

        assertNull(found);
        assertFalse(prompt.shouldCheck(1_000L + 60_000L, false));
        assertTrue(prompt.shouldCheck(1_000L + AutoUpdatePrompt.RECHECK_INTERVAL_MS, false));
    }

    @Test
    public void silentCheckTriggersPromptForNewerVersionAndSuppressesDismissedVersion() throws Exception {
        serve("2.0.2", "修复群聊并优化更新提示");
        UpdateController controller = new UpdateController(http, MinisignVectors.PUBLIC_KEY, "2.0.1", null);
        AutoUpdatePrompt prompt = new AutoUpdatePrompt();

        UpdateController.Available first = prompt.checkSilent(controller, UpdateSource.GITHUB, 1_000L);
        assertNotNull(first);
        assertEquals("2.0.2", first.release().version());

        // After user taps "稍后提醒", the same version must not re-trigger silent prompt.
        prompt.dismiss("2.0.2");
        assertNull(prompt.checkSilent(controller, UpdateSource.GITHUB, 1_000L + AutoUpdatePrompt.RECHECK_INTERVAL_MS));

        // Manual check still allows prompting for the dismissed version.
        assertTrue(prompt.shouldPrompt("2.0.2", true));

        // Higher version 2.0.3 triggers the silent prompt again.
        serve("2.0.3", "进一步优化性能");
        UpdateController.Available higher = prompt.checkSilent(
                controller, UpdateSource.GITHUB, 1_000L + 2 * AutoUpdatePrompt.RECHECK_INTERVAL_MS);
        assertNotNull(higher);
        assertEquals("2.0.3", higher.release().version());
    }

    @Test
    public void silentCheckFallsBackBetweenGithubAndMirrorWhenPrimaryFails() throws Exception {
        String json = new JSONObject()
                .put("version", "2.0.4")
                .put("notes", "自动切换更新源")
                .put("platforms", new JSONObject().put("android-arm64", new JSONObject()
                        .put("url", OFFICIAL)
                        .put("mirror_url", MIRRORED)
                        .put("signature", MinisignVectors.PAYLOAD_SIGNATURE)
                        .put("size", 5000)))
                .toString();
        URI mirrorChannel = UpdateMirror.manifestEndpoint(UpdateSource.MIRROR, CHANNEL, UpdateMirror.Prefix.of(null));

        // Primary GitHub fails -> falls back silently to Mirror.
        served.clear();
        served.put(mirrorChannel, json.getBytes(StandardCharsets.UTF_8));
        UpdateController controller = new UpdateController(http, MinisignVectors.PUBLIC_KEY, "2.0.1", null);
        AutoUpdatePrompt prompt = new AutoUpdatePrompt();
        UpdateController.Available fromMirror = prompt.checkSilent(controller, UpdateSource.GITHUB, 1_000L);
        assertNotNull(fromMirror);
        assertEquals(UpdateSource.MIRROR, fromMirror.source());

        // Primary Mirror fails -> falls back silently to GitHub.
        served.clear();
        served.put(CHANNEL, json.getBytes(StandardCharsets.UTF_8));
        AutoUpdatePrompt second = new AutoUpdatePrompt();
        UpdateController.Available fromGithub = second.checkSilent(controller, UpdateSource.MIRROR, 1_000L);
        assertNotNull(fromGithub);
        assertEquals(UpdateSource.GITHUB, fromGithub.source());
    }
}
