import { invoke, isTauri } from '@tauri-apps/api/core';
import { listen, type UnlistenFn } from '@tauri-apps/api/event';

import type { ChatBridgeClient } from '../bridge/types';
import type { DesktopNotificationConversationKind, DesktopNotificationRequest } from '../lib/desktopNotifications';

export type DesktopNotificationClick = {
  conversationKind: DesktopNotificationConversationKind;
  conversationId: string;
};

export type DesktopUiSnapshot = {
  active_room_id: string | null;
  draft_text: string;
  scroll_anchor: string | null;
  drafts?: Record<string, string>;
  page?: string | null;
};

export type DesktopNotificationPrefs = {
  enabled: boolean;
  dm: boolean;
  group: boolean;
  preview: boolean;
  muted: string[];
};

const EMPTY_UI_SNAPSHOT: DesktopUiSnapshot = {
  active_room_id: null,
  draft_text: '',
  scroll_anchor: null,
  drafts: {},
  page: null
};

export async function saveDesktopUiSnapshot(snapshot: DesktopUiSnapshot): Promise<void> {
  if (!isTauri()) return;
  try {
    await invoke<void>('save_ui_snapshot', { snapshot });
  } catch {
    // Ignore transient invoke failures while window is closing/hiding.
  }
}

export async function loadDesktopUiSnapshot(): Promise<DesktopUiSnapshot> {
  if (!isTauri()) return EMPTY_UI_SNAPSHOT;
  try {
    const result = await invoke<DesktopUiSnapshot | null>('load_ui_snapshot');
    if (!result || typeof result !== 'object') return EMPTY_UI_SNAPSHOT;
    return {
      active_room_id: result.active_room_id ?? null,
      draft_text: typeof result.draft_text === 'string' ? result.draft_text : '',
      scroll_anchor: result.scroll_anchor ?? null,
      drafts: result.drafts && typeof result.drafts === 'object' ? result.drafts : {},
      page: result.page ?? null
    };
  } catch {
    return EMPTY_UI_SNAPSHOT;
  }
}

export async function syncDesktopNotificationPrefs(prefs: DesktopNotificationPrefs): Promise<void> {
  if (!isTauri()) return;
  try {
    await invoke<void>('sync_notification_prefs', { prefs });
  } catch {
    // Ignore transient invoke failures.
  }
}

export async function takePendingDesktopNotificationClick(): Promise<DesktopNotificationClick | null> {
  if (!isTauri()) return null;
  try {
    return await invoke<DesktopNotificationClick | null>('take_pending_notification_click');
  } catch {
    return null;
  }
}

export async function sendDesktopNotification(request: DesktopNotificationRequest): Promise<boolean> {
  if (!isTauri()) return false;
  try {
    await invoke<void>('send_desktop_notification', { request });
    return true;
  } catch {
    return false;
  }
}

export function subscribeDesktopNotificationClick(
  handler: (click: DesktopNotificationClick) => void
): Promise<UnlistenFn> | undefined {
  if (!isTauri()) return undefined;
  return listen<DesktopNotificationClick>('chat:notification-click', ({ payload }) => {
    if (payload && payload.conversationKind && payload.conversationId) {
      handler(payload);
    }
  });
}

/** The host registers dropped paths itself and only hands the page a single-use id. */
type Drop = { dropId: string; position: { x: number; y: number } };
type Runtime = {
  OnFileDrop(callback: (x: number, y: number, dropId: string) => void, useDropTarget: boolean): void;
  OnFileDropOff(): void;
  BrowserOpenURL(url: string): void;
};

declare global {
  interface Window {
    runtime?: Runtime;
  }
}

export function installDesktopRuntime(): void {
  let drop: Promise<UnlistenFn> | undefined;
  const stop = () => {
    const subscription = drop;
    drop = undefined;
    void subscription?.then((unlisten) => unlisten());
  };
  window.runtime = {
    OnFileDrop: (callback, useDropTarget) => {
      stop();
      const active = listen<Drop>('chat:drop', ({ payload }) => {
        if (drop !== active) return;
        const { x, y } = payload.position;
        const scale = window.devicePixelRatio;
        const target = document.elementFromPoint(x / scale, y / scale);
        if (!useDropTarget || target?.closest('[data-file-drop]')) callback(x, y, payload.dropId);
      });
      drop = active;
    },
    OnFileDropOff: stop,
    BrowserOpenURL: (url) => { void invoke('chat_open_url', { url }); }
  };
}

export type DesktopUpdate = {
  version: string;
  notes: string | null;
  date: string | null;
  size: number;
  installed: boolean;
  portableUrl: string;
  /** Where this update was found: "github" or "mirror". */
  source?: 'github' | 'mirror';
};

export function desktopUpdateRuntime() {
  if (!isTauri()) return undefined;
  return {
    check: (source: 'github' | 'mirror') => invoke<DesktopUpdate | null>('check_desktop_update', { source }),
    download: (version: string) => invoke<void>('download_desktop_update', { version }),
    install: (version: string) => invoke<void>('install_desktop_update', { version }),
    progress: (update: (received: number) => void) => listen<number>('desktop-update:progress', ({ payload }) => update(payload)),
    openZip: (url: string) => invoke<void>('chat_open_url', { url })
  };
}

export function astrbotSettings<T>(
  endpoint: string, token: string, resource: string, operation: string, id: string, fields: Record<string, string>
): Promise<T> {
  if (!isTauri()) return Promise.reject(new Error('桌面服务未连接'));
  return invoke<T>('astrbot_settings', { endpoint, token, resource, operation, id, fields });
}

export type RuntimeBridgeResolution = {
  bridge?: ChatBridgeClient;
  error?: string;
};

export async function resolveRuntimeBridge(options: {
  hasTransport: boolean;
  isDevelopment: boolean;
  createBridge(): Promise<ChatBridgeClient>;
  createPreviewBridge(): ChatBridgeClient;
}): Promise<RuntimeBridgeResolution> {
  if (!options.hasTransport) {
    return options.isDevelopment
      ? { bridge: options.createPreviewBridge() }
      : { error: '桌面服务未连接' };
  }

  try {
    return { bridge: await options.createBridge() };
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    return options.isDevelopment
      ? { bridge: options.createPreviewBridge() }
      : { error: message || 'Unable to connect to ChatBridge' };
  }
}
