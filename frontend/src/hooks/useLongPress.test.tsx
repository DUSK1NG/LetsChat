import { act, renderHook, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import { useLongPress, type PressPointerEvent } from './useLongPress';

function pointer(over: Partial<PressPointerEvent> = {}): PressPointerEvent {
  return { pointerType: 'touch', clientX: 10, clientY: 10, target: null, ...over };
}

const DELAY = 30;

describe('useLongPress', () => {
  it('reveals once the finger has been held past the threshold', async () => {
    const onLongPress = vi.fn();
    const { result } = renderHook(() => useLongPress({ onLongPress, delayMs: DELAY }));

    act(() => { result.current.bind.onPointerDown(pointer()); });
    await waitFor(() => expect(onLongPress).toHaveBeenCalledTimes(1));
  });

  it('never fires for a mouse, which already has hover', async () => {
    const onLongPress = vi.fn();
    const { result } = renderHook(() => useLongPress({ onLongPress, delayMs: DELAY }));

    act(() => { result.current.bind.onPointerDown(pointer({ pointerType: 'mouse' })); });
    await new Promise((resolve) => { setTimeout(resolve, DELAY * 3); });
    expect(onLongPress).not.toHaveBeenCalled();
  });

  it('stays silent when the finger travels past the hit slop before the threshold', async () => {
    const onLongPress = vi.fn();
    const { result } = renderHook(() => useLongPress({ onLongPress, delayMs: DELAY }));

    act(() => {
      result.current.bind.onPointerDown(pointer());
      result.current.bind.onPointerMove(pointer({ clientX: 40 }));
    });
    await new Promise((resolve) => { setTimeout(resolve, DELAY * 3); });
    expect(onLongPress).not.toHaveBeenCalled();
  });

  it('tolerates a small wobble inside the slop', async () => {
    const onLongPress = vi.fn();
    const { result } = renderHook(() => useLongPress({ onLongPress, delayMs: DELAY }));

    act(() => {
      result.current.bind.onPointerDown(pointer());
      result.current.bind.onPointerMove(pointer({ clientX: 14, clientY: 12 }));
    });
    await waitFor(() => expect(onLongPress).toHaveBeenCalledTimes(1));
  });

  it('treats pointercancel and leaving the surface as a cancel, not a reveal', async () => {
    const onLongPress = vi.fn();
    const { result } = renderHook(() => useLongPress({ onLongPress, delayMs: DELAY }));

    act(() => { result.current.bind.onPointerDown(pointer()); });
    act(() => { result.current.bind.onPointerCancel(); });
    await new Promise((resolve) => { setTimeout(resolve, DELAY * 3); });

    act(() => { result.current.bind.onPointerDown(pointer()); });
    act(() => { result.current.bind.onPointerLeave(); });
    await new Promise((resolve) => { setTimeout(resolve, DELAY * 3); });
    expect(onLongPress).not.toHaveBeenCalled();
  });

  it('leaves selectable text to the platform', async () => {
    const onLongPress = vi.fn();
    const target = document.createElement('p');
    target.className = 'message-content select-text';
    const ignore = (candidate: EventTarget | null) => candidate instanceof Element && Boolean(candidate.closest('.select-text'));
    const { result } = renderHook(() => useLongPress({ onLongPress, delayMs: DELAY, ignore }));

    act(() => { result.current.bind.onPointerDown(pointer({ target })); });
    await new Promise((resolve) => { setTimeout(resolve, DELAY * 3); });
    expect(onLongPress).not.toHaveBeenCalled();
  });

  it('fires a single reveal even if the finger is still down', async () => {
    const onLongPress = vi.fn();
    const { result } = renderHook(() => useLongPress({ onLongPress, delayMs: DELAY }));

    act(() => { result.current.bind.onPointerDown(pointer()); });
    await waitFor(() => expect(onLongPress).toHaveBeenCalledTimes(1));
    await new Promise((resolve) => { setTimeout(resolve, DELAY * 2); });
    expect(onLongPress).toHaveBeenCalledTimes(1);
  });
});
