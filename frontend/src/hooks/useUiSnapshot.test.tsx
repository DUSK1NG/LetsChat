import { act, cleanup, render } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

const invokeMock = vi.fn();
const isTauriMock = vi.fn(() => true);

vi.mock('@tauri-apps/api/core', () => ({
  invoke: (...args: unknown[]) => invokeMock(...args),
  isTauri: () => isTauriMock()
}));

import { restoreUiSnapshot, takePendingNotificationClick, useSyncUiSnapshot, type UiSnapshot } from './useUiSnapshot';

function SnapshotHarness({ snapshot }: { snapshot: UiSnapshot }) {
  useSyncUiSnapshot(snapshot);
  return null;
}

describe('useUiSnapshot', () => {
  afterEach(() => {
    cleanup();
    invokeMock.mockReset();
    isTauriMock.mockReturnValue(true);
    vi.useRealTimers();
  });

  it('restores UI snapshot and pending notification click from Rust state in Tauri', async () => {
    invokeMock
      .mockResolvedValueOnce({
        active_room_id: 'dm:314159',
        draft_text: '草稿内容',
        scroll_anchor: 'msg-9',
        drafts: { 'dm:314159': '草稿内容' },
        page: 'workspace'
      })
      .mockResolvedValueOnce({ conversationKind: 'dm', conversationId: '314159' });

    const snap = await restoreUiSnapshot();
    expect(snap.active_room_id).toBe('dm:314159');
    expect(snap.draft_text).toBe('草稿内容');

    const pending = await takePendingNotificationClick();
    expect(pending).toEqual({ conversationKind: 'dm', conversationId: '314159' });
  });

  it('debounces save_ui_snapshot calls and flushes immediately on pagehide', () => {
    vi.useFakeTimers();
    invokeMock.mockResolvedValue(undefined);

    const snap: UiSnapshot = {
      active_room_id: 'dm:314159',
      draft_text: 'hello',
      scroll_anchor: 'm-1',
      drafts: { 'dm:314159': 'hello' },
      page: 'workspace'
    };
    render(<SnapshotHarness snapshot={snap} />);
    expect(invokeMock).not.toHaveBeenCalled();

    act(() => {
      vi.advanceTimersByTime(300);
    });
    expect(invokeMock).toHaveBeenCalledWith('save_ui_snapshot', { snapshot: snap });

    invokeMock.mockClear();
    window.dispatchEvent(new Event('pagehide'));
    expect(invokeMock).toHaveBeenCalledWith('save_ui_snapshot', { snapshot: snap });
  });

  it('no-ops cleanly outside Tauri runtime', async () => {
    isTauriMock.mockReturnValue(false);
    const snap = await restoreUiSnapshot();
    expect(snap.active_room_id).toBeNull();
    expect(await takePendingNotificationClick()).toBeNull();
    expect(invokeMock).not.toHaveBeenCalled();
  });
});
