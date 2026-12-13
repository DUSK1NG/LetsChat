import { useEffect, useRef } from 'react';

import {
  loadDesktopUiSnapshot,
  saveDesktopUiSnapshot,
  syncDesktopNotificationPrefs,
  takePendingDesktopNotificationClick,
  type DesktopNotificationClick,
  type DesktopUiSnapshot
} from '../app/runtimeBridge';
import type { AppSettings } from '../state/appSettings';

export type UiSnapshot = DesktopUiSnapshot;

/** 首屏挂载时从 Rust State 恢复会话与草稿（非 Tauri 环境返回空快照）。 */
export async function restoreUiSnapshot(): Promise<UiSnapshot> {
  return loadDesktopUiSnapshot();
}

/** 若 WebView2 因点击 Windows 原生通知被重建，则取回待跳转的目标会话。 */
export async function takePendingNotificationClick(): Promise<DesktopNotificationClick | null> {
  return takePendingDesktopNotificationClick();
}

/** 切换会话、编辑草稿或窗口隐藏前防抖同步快照到 Rust 内存状态。 */
export function useSyncUiSnapshot(snapshot: UiSnapshot, enabled = true): void {
  const latestRef = useRef(snapshot);
  latestRef.current = snapshot;
  const serializedDrafts = JSON.stringify(snapshot.drafts ?? {});

  useEffect(() => {
    if (!enabled) return undefined;
    const flush = () => {
      void saveDesktopUiSnapshot(latestRef.current);
    };
    const timer = window.setTimeout(flush, 300);
    const onVisibility = () => {
      if (document.hidden) flush();
    };
    document.addEventListener('visibilitychange', onVisibility);
    window.addEventListener('pagehide', flush);
    return () => {
      window.clearTimeout(timer);
      document.removeEventListener('visibilitychange', onVisibility);
      window.removeEventListener('pagehide', flush);
    };
  }, [enabled, snapshot.active_room_id, snapshot.draft_text, snapshot.scroll_anchor, snapshot.page, serializedDrafts]);
}

/** 同步通知偏好到 Rust 侧，确保 WebView2 销毁后后台原生通知仍严格遵守设置。 */
export function useSyncNotificationPrefs(settings: AppSettings, enabled = true): void {
  const { notifEnabled, notifDm, notifGroup, notifPreview, mutedConversations } = settings;
  useEffect(() => {
    if (!enabled) return;
    void syncDesktopNotificationPrefs({
      enabled: notifEnabled,
      dm: notifDm,
      group: notifGroup,
      preview: notifPreview,
      muted: mutedConversations
    });
  }, [enabled, notifEnabled, notifDm, notifGroup, notifPreview, mutedConversations]);
}
