import { cleanup, fireEvent, render } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { syncInputMotionValue, useInputMotion } from './inputMotion';

function Harness({
  animateText,
  animateCaret,
  clearDissolve = true
}: {
  animateText: boolean;
  animateCaret: boolean;
  clearDissolve?: boolean;
}) {
  useInputMotion({ animateText, animateCaret, clearDissolve });
  return (
    <div>
      <textarea aria-label="message-input" defaultValue="" />
      <textarea aria-label="plain-textarea" defaultValue="" />
      <input aria-label="text-input" type="text" defaultValue="" />
      <input aria-label="search-input" type="search" defaultValue="" />
      <input aria-label="url-input" type="url" defaultValue="" />
      <input aria-label="password-input" type="password" defaultValue="" />
      <input aria-label="readonly-input" type="text" readOnly defaultValue="readonly" />
      <input aria-label="disabled-input" type="text" disabled defaultValue="disabled" />
    </div>
  );
}

function mockFieldGeometry(el: HTMLElement, width = 300, height = 44) {
  Object.defineProperties(el, {
    clientWidth: { configurable: true, value: width },
    clientHeight: { configurable: true, value: height },
    clientLeft: { configurable: true, value: 0 },
    clientTop: { configurable: true, value: 0 }
  });
  el.getBoundingClientRect = () => new DOMRect(20, 40, width, height);
}

describe('useInputMotion', () => {
  afterEach(() => {
    cleanup();
    delete document.documentElement.dataset.effects;
    vi.restoreAllMocks();
  });

  function setupDomMocks(getCaretLeft: () => number, onProbeRect?: () => void) {
    vi.spyOn(HTMLElement.prototype, 'getClientRects').mockImplementation(function (this: HTMLElement) {
      if (this.tagName === 'SPAN' && this.parentElement?.classList.contains('input-motion-probe')) {
        onProbeRect?.();
        return [new DOMRect(getCaretLeft(), 4, 8, 18)] as unknown as DOMRectList;
      }
      return [] as unknown as DOMRectList;
    });

    vi.spyOn(window, 'requestAnimationFrame').mockImplementation((cb) => {
      cb(16);
      return 1;
    });
    if (!HTMLElement.prototype.animate) {
      HTMLElement.prototype.animate = vi.fn(() => ({ cancel: vi.fn(), onfinish: null })) as unknown as typeof HTMLElement.prototype.animate;
    } else {
      vi.spyOn(HTMLElement.prototype, 'animate').mockImplementation(() => ({ cancel: vi.fn(), onfinish: null }) as unknown as Animation);
    }
  }

  it('covers all non-password inputs and textareas, uses transform-only positioning, WeakMap cache, and IME fallback', () => {
    const originalMatchMedia = window.matchMedia.bind(window);
    vi.spyOn(window, 'matchMedia').mockImplementation((query) => ({
      ...originalMatchMedia(query),
      matches: query === '(prefers-reduced-motion: reduce)'
    }));
    document.documentElement.dataset.effects = 'on';

    let caretLeft = 10;
    let probeMeasureCount = 0;
    setupDomMocks(() => caretLeft, () => { probeMeasureCount += 1; });

    const { getByLabelText, unmount } = render(<Harness animateText={true} animateCaret={true} />);
    const textarea = getByLabelText('plain-textarea') as HTMLTextAreaElement;
    textarea.style.setProperty('caret-color', 'red', 'important');
    mockFieldGeometry(textarea, 300, 48);

    textarea.focus();
    fireEvent.focusIn(textarea);

    const overlay = document.querySelector<HTMLElement>('.input-motion-overlay');
    expect(overlay).not.toBeNull();
    expect(overlay?.dataset.caret).toBe('true');
    expect(overlay?.dataset.caretState).toBe('idle');
    const probe = overlay?.querySelector<HTMLElement>('.input-motion-probe');
    expect(probe).not.toBeNull();
    const caret = overlay?.querySelector<HTMLElement>('.input-motion-caret');
    expect(caret?.style.transform).toBe('translate(10px, 4px)');
    expect(caret?.style.left).toBe('');
    expect(caret?.style.top).toBe('');

    const countAfterFirst = probeMeasureCount;
    expect(countAfterFirst).toBe(1);

    // Repeating scroll/select with identical value/index/style hits WeakMap cache without re-measuring probe
    fireEvent.select(textarea);
    expect(probeMeasureCount).toBe(countAfterFirst);

    // Move caret and type text
    caretLeft = 42;
    textarea.value = 'hello';
    textarea.selectionStart = 5;
    textarea.selectionEnd = 5;
    fireEvent.input(textarea);
    expect(caret?.style.transform).toBe('translate(42px, 4px)');
    expect(overlay?.dataset.caretState).toBe('gliding');
    expect(probeMeasureCount).toBe(countAfterFirst + 1);

    // Keep smooth caret gliding during IME pinyin composition (only pause text overlay so IME underline stays intact)
    fireEvent.compositionStart(textarea);
    textarea.value = "hello d'h'sa";
    textarea.selectionStart = 12;
    textarea.selectionEnd = 12;
    caretLeft = 64;
    fireEvent.compositionUpdate(textarea);
    expect(overlay?.dataset.caret).toBe('true');
    expect(overlay?.dataset.caretState).toBe('composing');
    expect(caret?.style.transform).toBe('translate(64px, 4px)');
    expect(overlay?.dataset.text).toBe('false');

    textarea.value = 'hello 你好';
    textarea.selectionStart = 8;
    textarea.selectionEnd = 8;
    caretLeft = 74;
    fireEvent.compositionEnd(textarea);
    expect(overlay?.dataset.caret).toBe('true');
    expect(caret?.style.transform).toBe('translate(74px, 4px)');

    // Sync programmatic value change (e.g. conversation switch draft restore)
    textarea.value = 'draft2';
    textarea.selectionStart = 6;
    textarea.selectionEnd = 6;
    caretLeft = 58;
    syncInputMotionValue(textarea);
    expect(caret?.style.transform).toBe('translate(58px, 4px)');

    // Blur restores exact original inline caret-color and priority
    textarea.blur();
    fireEvent.focusOut(textarea);
    expect(document.querySelector('.input-motion-overlay')).toBeNull();
    expect(textarea.style.getPropertyValue('caret-color')).toBe('red');
    expect(textarea.style.getPropertyPriority('caret-color')).toBe('important');

    // Also covers non-password <input> types (text, search, url)
    for (const label of ['text-input', 'search-input', 'url-input']) {
      const input = getByLabelText(label) as HTMLInputElement;
      mockFieldGeometry(input, 240, 36);
      input.focus();
      fireEvent.focusIn(input);
      expect(document.querySelector('.input-motion-overlay'), label).not.toBeNull();
      input.blur();
      fireEvent.focusOut(input);
    }

    unmount();
    expect(document.querySelector('.input-motion-overlay')).toBeNull();
  });

  it('enables smooth caret on password inputs using bullet-only measurement without leaking plaintext, while skipping readonly and disabled inputs', () => {
    let caretLeft = 12;
    setupDomMocks(() => caretLeft);
    const { getByLabelText } = render(<Harness animateText={true} animateCaret={true} />);

    // Password input gets smooth caret with zero plaintext written into overlay DOM
    const password = getByLabelText('password-input') as HTMLInputElement;
    mockFieldGeometry(password, 240, 36);
    password.focus();
    fireEvent.focusIn(password);
    const overlay = document.querySelector<HTMLElement>('.input-motion-overlay');
    expect(overlay).not.toBeNull();
    expect(overlay?.dataset.caret).toBe('true');
    expect(overlay?.dataset.text).toBe('false');

    caretLeft = 48;
    password.value = 'TopSecret123!';
    password.selectionStart = 13;
    password.selectionEnd = 13;
    fireEvent.input(password);
    expect(overlay?.querySelector<HTMLElement>('.input-motion-caret')?.style.transform).toBe('translate(48px, 9px)');
    expect(overlay?.textContent ?? '').not.toContain('TopSecret123!');
    expect(overlay?.dataset.text).toBe('false');
    password.blur();
    fireEvent.focusOut(password);

    // Readonly and disabled inputs are always skipped
    for (const label of ['readonly-input', 'disabled-input']) {
      const el = getByLabelText(label) as HTMLInputElement;
      mockFieldGeometry(el, 240, 36);
      el.focus();
      fireEvent.focusIn(el);
      expect(document.querySelector('.input-motion-overlay'), label).toBeNull();
      expect(el.style.getPropertyValue('caret-color')).not.toBe('transparent');
    }
  });

  it('lays the overlay over an input from its border, not from the clientLeft Chromium reports past the padding', () => {
    document.documentElement.dataset.effects = 'on';
    setupDomMocks(() => 12);
    const { getByLabelText } = render(<Harness animateText={false} animateCaret={true} />);
    const password = getByLabelText('password-input') as HTMLInputElement;
    // What Chromium/WebView2 reports for a 380x40 input with a 1px border and 12px side padding.
    Object.assign(password.style, { borderStyle: 'solid', borderWidth: '1px', paddingLeft: '12px', paddingRight: '12px' });
    Object.defineProperties(password, {
      clientWidth: { configurable: true, value: 354 },
      clientHeight: { configurable: true, value: 38 },
      clientLeft: { configurable: true, value: 13 },
      clientTop: { configurable: true, value: 1 }
    });
    password.getBoundingClientRect = () => new DOMRect(410, 420, 380, 40);
    password.focus();
    fireEvent.focusIn(password);

    const overlay = document.querySelector<HTMLElement>('.input-motion-overlay');
    // The mirror inside repeats the 12px padding, so the overlay must start at the padding edge.
    expect(overlay?.style.left).toBe('411px');
    expect(overlay?.style.width).toBe('378px');
    expect(overlay?.querySelector<HTMLElement>('.input-motion-caret')?.style.transform).toBe('translate(12px, 10px)');
  });

  it('measures an input across its full padding box, so centred text puts the caret where the text is', () => {
    document.documentElement.dataset.effects = 'on';
    setupDomMocks(() => 12);
    const { getByLabelText } = render(<Harness animateText={false} animateCaret={true} />);
    const code = getByLabelText('text-input') as HTMLInputElement;
    Object.assign(code.style, { borderStyle: 'solid', borderWidth: '1px', paddingLeft: '8px', paddingRight: '8px', textAlign: 'center' });
    Object.defineProperties(code, {
      clientWidth: { configurable: true, value: 38 },
      clientHeight: { configurable: true, value: 54 },
      clientLeft: { configurable: true, value: 9 },
      clientTop: { configurable: true, value: 1 }
    });
    code.getBoundingClientRect = () => new DOMRect(480, 400, 56, 56);
    code.focus();
    fireEvent.focusIn(code);

    const probe = document.querySelector<HTMLElement>('.input-motion-probe');
    expect(probe?.style.textAlign).toBe('center');
    expect(probe?.style.width).toBe('54px');
  });

  it('disables itself completely under forced-colors: active', () => {
    const originalMatchMedia = window.matchMedia.bind(window);
    vi.spyOn(window, 'matchMedia').mockImplementation((query) => ({
      ...originalMatchMedia(query),
      matches: query === '(forced-colors: active)'
    }));
    setupDomMocks(() => 10);

    const { getByLabelText } = render(<Harness animateText={true} animateCaret={true} />);
    const textarea = getByLabelText('message-input') as HTMLTextAreaElement;
    mockFieldGeometry(textarea, 300, 48);
    textarea.focus();
    fireEvent.focusIn(textarea);
    expect(document.querySelector('.input-motion-overlay')).toBeNull();
    expect(textarea.style.getPropertyValue('caret-color')).not.toBe('transparent');
  });

  it('does not mount the overlay when both animateText and animateCaret are disabled', () => {
    const { getByLabelText } = render(<Harness animateText={false} animateCaret={false} />);
    const textarea = getByLabelText('message-input') as HTMLTextAreaElement;
    mockFieldGeometry(textarea, 300, 48);
    textarea.focus();
    fireEvent.focusIn(textarea);
    expect(document.querySelector('.input-motion-overlay')).toBeNull();
  });

  it('triggers whole-field dissolve ghost when clearDissolve is true even if animateText is false, and skips it when clearDissolve is false', () => {
    document.documentElement.dataset.effects = 'on';
    setupDomMocks(() => 16);

    const { getByLabelText, rerender } = render(<Harness animateText={false} animateCaret={true} clearDissolve={true} />);
    const input = getByLabelText('text-input') as HTMLInputElement;
    mockFieldGeometry(input, 240, 36);
    input.value = 'hello world';
    input.selectionStart = 11;
    input.selectionEnd = 11;
    input.focus();
    fireEvent.focusIn(input);

    // Clear whole field -> should spawn transient dissolve ghost overlay
    input.value = '';
    input.selectionStart = 0;
    input.selectionEnd = 0;
    fireEvent.input(input);
    expect(document.querySelectorAll('.input-motion-overlay').length).toBeGreaterThanOrEqual(2);

    // Clean up ghost and toggle clearDissolve OFF
    document.querySelectorAll('.input-motion-overlay').forEach((node) => {
      if (!node.querySelector('.input-motion-caret')) node.remove();
    });
    rerender(<Harness animateText={false} animateCaret={true} clearDissolve={false} />);
    input.value = 'second text';
    input.selectionStart = 11;
    input.selectionEnd = 11;
    fireEvent.input(input);

    input.value = '';
    input.selectionStart = 0;
    input.selectionEnd = 0;
    fireEvent.input(input);
    // Only the main caret overlay exists; zero dissolve ghosts spawned
    expect(document.querySelectorAll('.input-motion-overlay').length).toBe(1);
  });

  it('re-aligns overlay position after an animated dialog finishes scaling/translating into place', () => {
    let boxLeft = 360;
    let boxTop = 212;
    setupDomMocks(() => 12);

    const rafQueue: FrameRequestCallback[] = [];
    vi.spyOn(window, 'requestAnimationFrame').mockImplementation((cb) => {
      rafQueue.push(cb);
      return rafQueue.length;
    });
    vi.spyOn(window, 'cancelAnimationFrame').mockImplementation(() => {});

    const { getByLabelText } = render(<Harness animateText={true} animateCaret={true} />);
    const input = getByLabelText('text-input') as HTMLInputElement;
    Object.defineProperties(input, {
      clientWidth: { configurable: true, value: 300 },
      clientHeight: { configurable: true, value: 40 },
      clientLeft: { configurable: true, value: 1 },
      clientTop: { configurable: true, value: 1 },
      scrollLeft: { configurable: true, writable: true, value: 0 },
      scrollTop: { configurable: true, writable: true, value: 0 }
    });
    vi.spyOn(input, 'getBoundingClientRect').mockImplementation(() => ({
      left: boxLeft, top: boxTop, right: boxLeft + 302, bottom: boxTop + 42,
      width: 302, height: 42, x: boxLeft, y: boxTop, toJSON: () => ({})
    }) as DOMRect);

    // Input auto-focuses while dialog is mid-entrance animation (shifted right/down by scale 0.97 + y: 12)
    input.focus();
    fireEvent.focusIn(input);
    const overlay = document.querySelector<HTMLElement>('.input-motion-overlay')!;
    expect(overlay.style.left).toBe('361px');
    expect(overlay.style.top).toBe('213px');

    // Dialog finishes its transform animation and settles at its final viewport coordinates
    boxLeft = 348;
    boxTop = 200;
    let guard = 0;
    while (rafQueue.length > 0 && guard++ < 12) {
      const next = rafQueue.shift()!;
      next(guard * 16);
    }

    expect(overlay.style.left).toBe('349px');
    expect(overlay.style.top).toBe('201px');
  });
});
