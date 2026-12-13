import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { usePrefersReducedMotion } from '../lib/motion';

export type ThemePreference = 'system' | 'light' | 'dark';
export type AccentPreset = 'blue' | 'green' | 'violet' | 'orange' | 'rose';
export type ColorCard = 'terracotta' | 'cobalt' | 'parchment' | 'forest' | 'dusk' | 'rose';
export type SizePreference = 'small' | 'medium' | 'large';
export type MotionPreference = 'system' | 'on' | 'off';
export type MotionMode = 'system' | 'reduced' | 'full';
export type CaretMotion = 'glide-crisp' | 'glide-smooth' | 'jump';
export type NewTextMotion = 'fade' | 'instant';
export type BubbleMotion = 'flight' | 'grow' | 'rise' | 'pop';
export type StatusMotion = 'sweep' | 'wash';
export type ScrollMotion = 'smooth' | 'jump';
/** Frosted glass: follow Windows' transparency effects (and the motion setting), or always on. */
export type GlassPreference = 'system' | 'on';
/** Where the desktop app looks for updates: GitHub releases, or the mirror for networks that cannot reach it. */
export type UpdateSource = 'github' | 'mirror';

export type AppSettings = {
  showSendTime: boolean;
  theme: ThemePreference;
  accent: AccentPreset;
  card: ColorCard;
  frost: number;
  glass: GlassPreference;
  messageSize: SizePreference;
  bubbleRadius: SizePreference;
  motionPreference: MotionPreference;
  motionMode: MotionMode;
  newText: NewTextMotion;
  chatSendEnabled: boolean;
  bubbleMotion: BubbleMotion;
  scrollMotion: ScrollMotion;
  caretMotion: CaretMotion;
  clearDissolve: boolean;
  statusMotion: StatusMotion;
  notifEnabled: boolean;
  notifDm: boolean;
  notifGroup: boolean;
  notifPreview: boolean;
  updateSource: UpdateSource;
  mutedConversations: string[];
  autoReceiveOwnDevices: boolean;
};

const STORAGE_KEY = 'lan-chat.settings';
const SETTINGS_EVENT = 'lan-chat-settings-changed';

export const accentPresets: AccentPreset[] = ['blue', 'green', 'violet', 'orange', 'rose'];
export const colorCards: ColorCard[] = ['terracotta', 'cobalt', 'parchment', 'forest', 'dusk', 'rose'];
export const colorCardLabels: Record<ColorCard, string> = {
  terracotta: '暖陶',
  cobalt: '海蓝',
  parchment: '羊皮纸',
  forest: '森林',
  dusk: '暮色',
  rose: '蔷薇'
};

export const cardToAccent: Record<ColorCard, AccentPreset> = {
  terracotta: 'orange',
  cobalt: 'blue',
  parchment: 'orange',
  forest: 'green',
  dusk: 'violet',
  rose: 'rose'
};

export const accentToCard: Record<AccentPreset, ColorCard> = {
  orange: 'terracotta',
  blue: 'cobalt',
  green: 'forest',
  violet: 'dusk',
  rose: 'rose'
};

export function motionModeToPreference(mode: MotionMode): MotionPreference {
  if (mode === 'reduced') return 'off';
  if (mode === 'full') return 'on';
  return 'system';
}

export function preferenceToMotionMode(pref: MotionPreference): MotionMode {
  if (pref === 'off') return 'reduced';
  if (pref === 'on') return 'full';
  return 'system';
}

const defaults: AppSettings = {
  showSendTime: true,
  theme: 'system',
  accent: 'orange',
  card: 'terracotta',
  frost: 38,
  glass: 'system',
  messageSize: 'medium',
  bubbleRadius: 'medium',
  motionPreference: 'system',
  motionMode: 'system',
  newText: 'fade',
  chatSendEnabled: true,
  bubbleMotion: 'flight',
  scrollMotion: 'smooth',
  caretMotion: 'glide-crisp',
  clearDissolve: true,
  statusMotion: 'sweep',
  notifEnabled: true,
  notifDm: true,
  notifGroup: true,
  notifPreview: true,
  updateSource: 'github',
  mutedConversations: [],
  autoReceiveOwnDevices: false
};

const themes: ThemePreference[] = ['system', 'light', 'dark'];
const sizes: SizePreference[] = ['small', 'medium', 'large'];
const motionPreferences: MotionPreference[] = ['system', 'on', 'off'];
const motionModes: MotionMode[] = ['system', 'reduced', 'full'];
const caretMotions: CaretMotion[] = ['glide-crisp', 'glide-smooth', 'jump'];
const newTextMotions: NewTextMotion[] = ['fade', 'instant'];
const bubbleMotions: BubbleMotion[] = ['flight', 'grow', 'rise', 'pop'];
const statusMotions: StatusMotion[] = ['sweep', 'wash'];
const scrollMotions: ScrollMotion[] = ['smooth', 'jump'];
const glassPreferences: GlassPreference[] = ['system', 'on'];
const updateSources: UpdateSource[] = ['github', 'mirror'];

/** Resolves whether UI animations/effects should play, allowing explicit in-app override over OS reduced motion. */
export function resolveEffectiveEffects(
  preference: MotionPreference,
  performanceEffectsEnabled: boolean,
  systemReducedMotion: boolean
): boolean {
  if (!performanceEffectsEnabled) return false;
  if (preference === 'off') return false;
  if (preference === 'on') return true;
  return !systemReducedMotion;
}

/**
 * Whether glass surfaces are frosted (blur + refraction) or drawn solid. "system" follows Windows'
 * transparency effects and the motion gate; "on" keeps the glass either way. The performance
 * profile turning effects off (software rendering, a weak GPU) wins in both.
 */
export function resolveGlass(
  preference: GlassPreference,
  performanceEffectsEnabled: boolean,
  effectsOn: boolean,
  systemReducedTransparency: boolean
): boolean {
  if (!performanceEffectsEnabled) return false;
  if (preference === 'on') return true;
  return effectsOn && !systemReducedTransparency;
}

export const REDUCED_TRANSPARENCY_QUERY = '(prefers-reduced-transparency: reduce)';

/** Reactive effective motion gate shared by App, MessageList, and Settings. */
export function useResolvedEffects(preference: MotionPreference, performanceEffectsEnabled: boolean): boolean {
  const reducedMotion = usePrefersReducedMotion();
  return resolveEffectiveEffects(preference, performanceEffectsEnabled, reducedMotion);
}

function clampFrost(value: unknown): number {
  const num = typeof value === 'number' ? value : Number(value);
  if (!Number.isFinite(num)) return defaults.frost;
  return Math.round(Math.max(0, Math.min(100, num)));
}

function sanitizeBubbleMotion(value: unknown): BubbleMotion {
  if (typeof value === 'string' && bubbleMotions.includes(value as BubbleMotion)) {
    return value as BubbleMotion;
  }
  if (value === 'fly') return 'flight';
  if (value === 'morph') return 'grow';
  return defaults.bubbleMotion;
}

function sanitizeCaretMotion(value: unknown): CaretMotion {
  if (typeof value === 'string' && caretMotions.includes(value as CaretMotion)) {
    return value as CaretMotion;
  }
  if (value === true) return 'glide-crisp';
  if (value === false) return 'jump';
  return defaults.caretMotion;
}

function sanitizeBool(value: unknown, fallback: boolean): boolean {
  return typeof value === 'boolean' ? value : fallback;
}

/** Drops unknown values from storage so a hand-edited or older entry cannot break the UI. */
function sanitize(raw: Partial<AppSettings> & Record<string, unknown>, previous?: AppSettings): AppSettings {
  const hasCard = typeof raw.card === 'string' && colorCards.includes(raw.card as ColorCard);
  const hasAccent = typeof raw.accent === 'string' && accentPresets.includes(raw.accent as AccentPreset);
  let card: ColorCard;
  let accent: AccentPreset;
  if (hasCard && hasAccent && previous) {
    // When saving from callers that mutated only one of `card` or `accent`, honor the one that changed.
    if (raw.card !== previous.card) {
      card = raw.card as ColorCard;
      accent = cardToAccent[card];
    } else if (raw.accent !== previous.accent) {
      accent = raw.accent as AccentPreset;
      card = accentToCard[accent];
    } else {
      card = raw.card as ColorCard;
      accent = raw.accent as AccentPreset;
    }
  } else if (hasCard) {
    card = raw.card as ColorCard;
    accent = cardToAccent[card];
  } else if (hasAccent) {
    accent = raw.accent as AccentPreset;
    card = accentToCard[accent];
  } else {
    card = defaults.card;
    accent = defaults.accent;
  }

  const hasMotionMode = typeof raw.motionMode === 'string' && motionModes.includes(raw.motionMode as MotionMode);
  const hasMotionPref = typeof raw.motionPreference === 'string' && motionPreferences.includes(raw.motionPreference as MotionPreference);
  let motionMode: MotionMode;
  let motionPreference: MotionPreference;
  if (hasMotionMode && hasMotionPref && previous) {
    if (raw.motionMode !== previous.motionMode) {
      motionMode = raw.motionMode as MotionMode;
      motionPreference = motionModeToPreference(motionMode);
    } else if (raw.motionPreference !== previous.motionPreference) {
      motionPreference = raw.motionPreference as MotionPreference;
      motionMode = preferenceToMotionMode(motionPreference);
    } else {
      motionMode = raw.motionMode as MotionMode;
      motionPreference = raw.motionPreference as MotionPreference;
    }
  } else if (hasMotionMode) {
    motionMode = raw.motionMode as MotionMode;
    motionPreference = motionModeToPreference(motionMode);
  } else if (hasMotionPref) {
    motionPreference = raw.motionPreference as MotionPreference;
    motionMode = preferenceToMotionMode(motionPreference);
  } else {
    motionMode = defaults.motionMode;
    motionPreference = defaults.motionPreference;
  }

  return {
    showSendTime: raw.showSendTime !== false,
    theme: typeof raw.theme === 'string' && themes.includes(raw.theme as ThemePreference) ? raw.theme as ThemePreference : defaults.theme,
    accent,
    card,
    frost: raw.frost === undefined ? defaults.frost : clampFrost(raw.frost),
    glass: typeof raw.glass === 'string' && glassPreferences.includes(raw.glass as GlassPreference) ? raw.glass as GlassPreference : defaults.glass,
    messageSize: typeof raw.messageSize === 'string' && sizes.includes(raw.messageSize as SizePreference) ? raw.messageSize as SizePreference : defaults.messageSize,
    bubbleRadius: typeof raw.bubbleRadius === 'string' && sizes.includes(raw.bubbleRadius as SizePreference) ? raw.bubbleRadius as SizePreference : defaults.bubbleRadius,
    motionPreference,
    motionMode,
    newText: typeof raw.newText === 'string' && newTextMotions.includes(raw.newText as NewTextMotion) ? raw.newText as NewTextMotion : defaults.newText,
    chatSendEnabled: sanitizeBool(raw.chatSendEnabled, defaults.chatSendEnabled),
    bubbleMotion: sanitizeBubbleMotion(raw.bubbleMotion),
    scrollMotion: typeof raw.scrollMotion === 'string' && scrollMotions.includes(raw.scrollMotion as ScrollMotion) ? raw.scrollMotion as ScrollMotion : defaults.scrollMotion,
    caretMotion: sanitizeCaretMotion(raw.caretMotion),
    clearDissolve: sanitizeBool(raw.clearDissolve, defaults.clearDissolve),
    statusMotion: typeof raw.statusMotion === 'string' && statusMotions.includes(raw.statusMotion as StatusMotion) ? raw.statusMotion as StatusMotion : defaults.statusMotion,
    notifEnabled: sanitizeBool(raw.notifEnabled, defaults.notifEnabled),
    notifDm: sanitizeBool(raw.notifDm, defaults.notifDm),
    notifGroup: sanitizeBool(raw.notifGroup, defaults.notifGroup),
    notifPreview: sanitizeBool(raw.notifPreview, defaults.notifPreview),
    updateSource: typeof raw.updateSource === 'string' && updateSources.includes(raw.updateSource as UpdateSource) ? raw.updateSource as UpdateSource : defaults.updateSource,
    mutedConversations: Array.isArray(raw.mutedConversations)
      ? Array.from(new Set(raw.mutedConversations.filter((key): key is string => typeof key === 'string' && key.trim().length > 0)))
      : defaults.mutedConversations,
    autoReceiveOwnDevices: raw.autoReceiveOwnDevices === true
  };
}

export function getAppSettings(): AppSettings {
  try {
    const saved = window.localStorage.getItem(STORAGE_KEY);
    if (!saved) {
      const showSendTime = window.localStorage.getItem('lan-chat.showSendTime');
      return showSendTime === null ? defaults : { ...defaults, showSendTime: showSendTime !== 'false' };
    }
    return sanitize(JSON.parse(saved) as Partial<AppSettings> & Record<string, unknown>);
  } catch {
    return defaults;
  }
}

export function saveAppSettings(settings: AppSettings) {
  const normalized = sanitize(settings as Partial<AppSettings> & Record<string, unknown>, getAppSettings());
  window.localStorage.setItem(STORAGE_KEY, JSON.stringify(normalized));
  window.localStorage.setItem('lan-chat.showSendTime', String(normalized.showSendTime));
  window.dispatchEvent(new CustomEvent(SETTINGS_EVENT));
}

export function toggleConversationMuted(conversationKey: string): boolean {
  const current = getAppSettings();
  const exists = current.mutedConversations.includes(conversationKey);
  const mutedConversations = exists
    ? current.mutedConversations.filter((key) => key !== conversationKey)
    : [...current.mutedConversations, conversationKey];
  saveAppSettings({ ...current, mutedConversations });
  return !exists;
}

export function useAppSettings() {
  const [settings, setSettings] = useState<AppSettings>(() => getAppSettings());

  useEffect(() => {
    const refresh = () => setSettings(getAppSettings());
    window.addEventListener(SETTINGS_EVENT, refresh);
    window.addEventListener('storage', refresh);
    return () => {
      window.removeEventListener(SETTINGS_EVENT, refresh);
      window.removeEventListener('storage', refresh);
    };
  }, []);

  return settings;
}

/** Mirrors the appearance settings onto `<html>` so tokens.css can switch presets without flash. */
export function useAppearanceAttributes(settings: AppSettings) {
  useLayoutEffect(() => {
    const root = document.documentElement;
    root.dataset.card = settings.card;
    root.dataset.accent = settings.accent;
    root.dataset.messageSize = settings.messageSize;
    root.dataset.bubbleRadius = settings.bubbleRadius;
    root.dataset.newText = settings.newText;
    root.dataset.chatSend = settings.chatSendEnabled ? 'on' : 'off';
    root.dataset.bubbleMotion = settings.bubbleMotion;
    root.dataset.scrollMotion = settings.scrollMotion;
    root.dataset.caretMotion = settings.caretMotion;
    root.dataset.statusMotion = settings.statusMotion;
    root.style.setProperty('--lg-frost', String(clampFrost(settings.frost) / 100));
    root.style.setProperty('--caret-glide-ms', settings.caretMotion === 'glide-smooth' ? '210ms' : '95ms');
  }, [
    settings.card,
    settings.accent,
    settings.frost,
    settings.messageSize,
    settings.bubbleRadius,
    settings.newText,
    settings.chatSendEnabled,
    settings.bubbleMotion,
    settings.scrollMotion,
    settings.caretMotion,
    settings.statusMotion
  ]);
}

/**
 * Resolves the theme preference, keeps `<html data-theme>` in sync (following the OS when set
 * to "system") and returns the resolved theme.
 */
export function useResolvedTheme(preference: ThemePreference): 'dark' | 'light' {
  const media = useMemo(() => (typeof window.matchMedia === 'function' ? window.matchMedia('(prefers-color-scheme: dark)') : null), []);
  const [systemDark, setSystemDark] = useState(() => media?.matches ?? false);
  const firstRunRef = useRef(true);

  useEffect(() => {
    if (!media) return undefined;
    const update = () => setSystemDark(media.matches);
    update();
    media.addEventListener?.('change', update);
    return () => media.removeEventListener?.('change', update);
  }, [media]);

  const resolved = preference === 'system' ? (systemDark ? 'dark' : 'light') : preference;

  useEffect(() => {
    const root = document.documentElement;
    // Cross-fade colours only when the user actually switches theme, never on first paint.
    if (!firstRunRef.current) {
      root.classList.add('theme-transition');
      window.setTimeout(() => root.classList.remove('theme-transition'), 300);
    }
    firstRunRef.current = false;
    root.dataset.theme = resolved;
  }, [resolved]);

  return resolved;
}
