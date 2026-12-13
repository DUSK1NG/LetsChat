import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { useHoverIntent } from './useHoverIntent';

describe('useHoverIntent — 悬停意图', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => { vi.runOnlyPendingTimers(); vi.useRealTimers(); });

  it('waits out the enter delay before revealing', () => {
    const { result } = renderHook(() => useHoverIntent({ enterDelayMs: 120, leaveDelayMs: 180 }));
    act(() => result.current.bind.onPointerEnter({ pointerType: 'mouse' }));
    expect(result.current.hovering).toBe(false);
    act(() => { vi.advanceTimersByTime(119); });
    expect(result.current.hovering).toBe(false);
    act(() => { vi.advanceTimersByTime(1); });
    expect(result.current.hovering).toBe(true);
  });

  it('survives a pass-through: leaving before the delay shows nothing at all', () => {
    const { result } = renderHook(() => useHoverIntent({ enterDelayMs: 120, leaveDelayMs: 180 }));
    act(() => result.current.bind.onPointerEnter({ pointerType: 'mouse' }));
    act(() => { vi.advanceTimersByTime(60); });
    act(() => result.current.bind.onPointerLeave({ pointerType: 'mouse' }));
    act(() => { vi.advanceTimersByTime(400); });
    expect(result.current.hovering).toBe(false);
  });

  it('keeps the actions open while the pointer crosses the gap, then hides', () => {
    const { result } = renderHook(() => useHoverIntent({ enterDelayMs: 0, leaveDelayMs: 180 }));
    act(() => result.current.bind.onPointerEnter({ pointerType: 'mouse' }));
    expect(result.current.hovering).toBe(true);
    act(() => result.current.bind.onPointerLeave({ pointerType: 'mouse' }));
    expect(result.current.hovering).toBe(true);
    act(() => { vi.advanceTimersByTime(180); });
    expect(result.current.hovering).toBe(false);
  });

  it('ignores touch pointers entirely', () => {
    const { result } = renderHook(() => useHoverIntent({ enterDelayMs: 0 }));
    act(() => result.current.bind.onPointerEnter({ pointerType: 'touch' }));
    act(() => { vi.advanceTimersByTime(500); });
    expect(result.current.hovering).toBe(false);
  });

  it('reveals immediately on keyboard focus but not on a plain click focus', () => {
    const { result } = renderHook(() => useHoverIntent({ enterDelayMs: 120 }));
    const plain = { currentTarget: { matches: () => false } };
    act(() => result.current.bind.onFocus(plain));
    act(() => { vi.advanceTimersByTime(500); });
    expect(result.current.hovering).toBe(false);
    const keyboard = { currentTarget: { matches: () => true } };
    act(() => result.current.bind.onFocus(keyboard));
    expect(result.current.hovering).toBe(true);
  });

  it('closes on pointercancel and drop of the surface', () => {
    const { result } = renderHook(() => useHoverIntent({ enterDelayMs: 0, leaveDelayMs: 180 }));
    act(() => result.current.bind.onPointerEnter({ pointerType: 'pen' }));
    expect(result.current.hovering).toBe(true);
    act(() => result.current.bind.onPointerCancel());
    expect(result.current.hovering).toBe(false);
  });

  it('stays inert when disabled', () => {
    const { result } = renderHook(() => useHoverIntent({ enabled: false, enterDelayMs: 0 }));
    act(() => result.current.bind.onPointerEnter({ pointerType: 'mouse' }));
    act(() => { vi.advanceTimersByTime(500); });
    expect(result.current.hovering).toBe(false);
  });
});