package dev.dusk1ng.lanchat;

import java.io.IOException;

/**
 * Coordinates automatic silent update checks and session-scoped dismissal so users are prompted
 * once per announced release without intrusive error popups on offline or failed background checks.
 */
final class AutoUpdatePrompt {
    static final long STARTUP_DELAY_MS = 2_500L;
    static final long RECHECK_INTERVAL_MS = 6L * 60L * 60L * 1000L;

    private long lastCheckAtMs = -1L;
    private String dismissedVersion;

    synchronized boolean shouldCheck(long nowMs, boolean manual) {
        if (manual) return true;
        return lastCheckAtMs < 0L || (nowMs - lastCheckAtMs) >= RECHECK_INTERVAL_MS;
    }

    synchronized boolean shouldPrompt(String version, boolean manual) {
        if (version == null || version.isEmpty()) return false;
        if (manual || dismissedVersion == null) return true;
        return UpdateManifest.isNewer(version, dismissedVersion);
    }

    synchronized void dismiss(String version) {
        if (version != null && !version.isEmpty()) {
            dismissedVersion = version;
        }
    }

    synchronized String dismissedVersion() {
        return dismissedVersion;
    }

    /**
     * Performs a silent update check. Failures are swallowed so background checks never disturb
     * the user; returns the available release only when it should be shown in a prompt.
     */
    UpdateController.Available checkSilent(UpdateController controller, UpdateSource source, long nowMs) {
        synchronized (this) {
            lastCheckAtMs = nowMs;
        }
        UpdateSource fallback = source == UpdateSource.GITHUB ? UpdateSource.MIRROR : UpdateSource.GITHUB;
        UpdateController.Available found = tryCheck(controller, source);
        if (found == null) {
            found = tryCheck(controller, fallback);
        }
        if (found == null) return null;
        return shouldPrompt(found.release().version(), false) ? found : null;
    }

    private static UpdateController.Available tryCheck(UpdateController controller, UpdateSource source) {
        try {
            return controller.check(source);
        } catch (IOException | RuntimeException ignored) {
            return null;
        }
    }
}
