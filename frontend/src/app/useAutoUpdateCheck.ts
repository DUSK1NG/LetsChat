import { useCallback, useEffect, useRef, useState } from 'react';

import type { UpdateSource } from '../state/appSettings';
import { desktopUpdateRuntime, type DesktopUpdate } from './runtimeBridge';

export const AUTO_UPDATE_STARTUP_DELAY_MS = 2_500;
export const AUTO_UPDATE_RECHECK_INTERVAL_MS = 6 * 60 * 60 * 1000;

type ParsedVersion = { major: number; minor: number; patch: number; pre: string };

function parseSemver(raw: string): ParsedVersion | null {
  const match = /^v?(\d+)\.(\d+)\.(\d+)(?:-([0-9A-Za-z.-]+))?$/.exec(raw.trim());
  if (!match) return null;
  return {
    major: Number(match[1]),
    minor: Number(match[2]),
    patch: Number(match[3]),
    pre: match[4] ?? ''
  };
}

/** Returns > 0 when `candidate` is strictly newer than `baseline`. */
export function compareVersions(candidate: string, baseline: string): number {
  const left = parseSemver(candidate);
  const right = parseSemver(baseline);
  if (!left || !right) return candidate === baseline ? 0 : 1;
  if (left.major !== right.major) return left.major - right.major;
  if (left.minor !== right.minor) return left.minor - right.minor;
  if (left.patch !== right.patch) return left.patch - right.patch;
  if (left.pre === right.pre) return 0;
  if (!left.pre) return 1;
  if (!right.pre) return -1;
  return left.pre.localeCompare(right.pre, undefined, { numeric: true });
}

export function useAutoUpdateCheck(source: UpdateSource) {
  const [api] = useState(desktopUpdateRuntime);
  const [available, setAvailable] = useState<DesktopUpdate | null>(null);
  const [open, setOpen] = useState(false);

  const sourceRef = useRef(source);
  useEffect(() => {
    sourceRef.current = source;
  }, [source]);

  const dismissedVersionRef = useRef<string | null>(null);
  const lastCheckAtRef = useRef<number>(0);
  const inFlightRef = useRef<boolean>(false);
  const mountedRef = useRef<boolean>(true);
  const needsOnlineRetryRef = useRef<boolean>(false);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  const runSilentCheck = useCallback(async () => {
    if (!api || inFlightRef.current) return;
    inFlightRef.current = true;
    lastCheckAtRef.current = Date.now();
    const primary = sourceRef.current;
    const fallback: UpdateSource = primary === 'github' ? 'mirror' : 'github';
    let found: DesktopUpdate | null = null;
    let succeeded = false;
    try {
      try {
        found = await api.check(primary);
        succeeded = true;
      } catch {
        try {
          found = await api.check(fallback);
          succeeded = true;
        } catch {
          // Automatic checks stay completely silent on offline/timeout/signature errors.
        }
      }
      needsOnlineRetryRef.current = !succeeded;
      if (!succeeded || !mountedRef.current || !found) return;
      const dismissed = dismissedVersionRef.current;
      if (dismissed && compareVersions(found.version, dismissed) <= 0) return;
      setAvailable(found);
      setOpen(true);
    } finally {
      inFlightRef.current = false;
    }
  }, [api]);

  useEffect(() => {
    if (!api) return undefined;

    const startupTimer = window.setTimeout(() => {
      void runSilentCheck();
    }, AUTO_UPDATE_STARTUP_DELAY_MS);

    const periodicTimer = window.setInterval(() => {
      void runSilentCheck();
    }, AUTO_UPDATE_RECHECK_INTERVAL_MS);

    const checkOnResume = () => {
      if (document.visibilityState === 'hidden') return;
      if (lastCheckAtRef.current === 0) return;
      if (Date.now() - lastCheckAtRef.current >= AUTO_UPDATE_RECHECK_INTERVAL_MS) {
        void runSilentCheck();
      }
    };

    const checkOnOnline = () => {
      if (needsOnlineRetryRef.current) {
        void runSilentCheck();
      }
    };

    document.addEventListener('visibilitychange', checkOnResume);
    window.addEventListener('focus', checkOnResume);
    window.addEventListener('online', checkOnOnline);
    return () => {
      window.clearTimeout(startupTimer);
      window.clearInterval(periodicTimer);
      document.removeEventListener('visibilitychange', checkOnResume);
      window.removeEventListener('focus', checkOnResume);
      window.removeEventListener('online', checkOnOnline);
    };
  }, [api, runSilentCheck]);

  const dismiss = useCallback(() => {
    if (available) {
      dismissedVersionRef.current = available.version;
    }
    setOpen(false);
  }, [available]);

  const openForManualUpdate = useCallback((found: DesktopUpdate) => {
    dismissedVersionRef.current = null;
    setAvailable(found);
    setOpen(true);
  }, []);

  const recheckSource = useCallback(async (nextSource: UpdateSource): Promise<DesktopUpdate | null> => {
    if (!api) return null;
    lastCheckAtRef.current = Date.now();
    const found = await api.check(nextSource);
    if (!mountedRef.current) return null;
    if (found) setAvailable(found);
    return found;
  }, [api]);

  return {
    api,
    available,
    open,
    dismiss,
    openForManualUpdate,
    recheckSource
  };
}
