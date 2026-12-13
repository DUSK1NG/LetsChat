import { useEffect } from 'react';
import { ease, scaled } from './motion';

type TextField = HTMLTextAreaElement | HTMLInputElement;
type Spot = { dx: number; dy: number; height: number };
type CacheEntry = { key: string; spot: Spot | null };
type CaretState = 'hidden' | 'idle' | 'gliding' | 'composing';
type HostApi = {
  syncAfterClear: () => void;
  syncValue: (value: string) => void;
};

export type InputMotionOptions = {
  animateText: boolean;
  animateCaret: boolean;
  clearDissolve?: boolean;
};

const graphemes = typeof Intl !== 'undefined' && typeof Intl.Segmenter === 'function' ? new Intl.Segmenter() : null;
const easing = `cubic-bezier(${ease.join(',')})`;
const allowedInputTypes = new Set(['text', 'search', 'url', 'tel', 'email', 'number', 'password', '']);
const textProperties = [
  'direction', 'font-family', 'font-size', 'font-size-adjust', 'font-stretch', 'font-style',
  'font-variant', 'font-weight', 'font-feature-settings', 'font-variation-settings', 'font-kerning',
  'letter-spacing', 'word-spacing', 'line-height', 'text-align', 'text-indent', 'text-transform',
  'tab-size', 'word-break', 'overflow-wrap', 'hyphens',
  'padding-top', 'padding-right', 'padding-bottom', 'padding-left'
] as const;

const plainSpotCache = new WeakMap<TextField, CacheEntry>();
const activeHosts = new WeakMap<TextField, HostApi>();
let faceGeneration = 0;

function isReducedEffects(): boolean {
  return document.documentElement.dataset.effects === 'off' || scaled(1) <= 0;
}

function resolveInkColor(): string {
  const token = getComputedStyle(document.documentElement).getPropertyValue('--text').trim();
  return token || 'currentColor';
}

function deepActiveElement(root: Document | ShadowRoot = document): Element | null {
  let el = root.activeElement;
  while (el?.shadowRoot?.activeElement) el = el.shadowRoot.activeElement;
  return el;
}

function isPasswordField(node: EventTarget | null): boolean {
  return node instanceof HTMLInputElement && (node.type || '').toLowerCase() === 'password';
}

function isSupportedField(node: EventTarget | null): node is TextField {
  if (!(node instanceof HTMLElement)) return false;
  if (node instanceof HTMLTextAreaElement) return !node.readOnly && !node.disabled;
  if (node instanceof HTMLInputElement) {
    if (node.readOnly || node.disabled) return false;
    return allowedInputTypes.has((node.type || 'text').toLowerCase());
  }
  return false;
}

/**
 * The field's padding box, which the mirrors (carrying the field's padding) are laid over.
 * Chromium reports an <input>'s clientLeft / clientWidth for its inner editor, inside the side
 * padding (a 1px border and 12px padding give clientLeft 13); a textarea's are the padding box.
 */
function paddingBox(field: TextField, style: CSSStyleDeclaration) {
  const border = parseFloat(style.borderLeftWidth) || 0;
  const inner = field.clientLeft - border;
  if (inner <= 0) return { left: field.clientLeft, width: field.clientWidth };
  return {
    left: border,
    width: field.clientWidth + (parseFloat(style.paddingLeft) || 0) + (parseFloat(style.paddingRight) || 0)
  };
}

function segmentList(str: string): string[] {
  if (!str) return [];
  if (graphemes) return [...graphemes.segment(str)].map((segment) => segment.segment);
  return Array.from(str);
}

function textRange(mirror: HTMLElement, start: number, end = start): Range {
  const range = document.createRange();
  const walker = document.createTreeWalker(mirror, NodeFilter.SHOW_TEXT);
  let offset = 0;
  let started = false;
  for (let node = walker.nextNode() as Text | null; node; node = walker.nextNode() as Text | null) {
    if (node.length === 0) continue;
    const next = offset + node.length;
    if (!started && start <= next) {
      range.setStart(node, Math.max(0, start - offset));
      started = true;
    }
    if (end <= next) {
      range.setEnd(node, Math.max(0, end - offset));
      return range;
    }
    offset = next;
  }
  return range;
}

function spawnWholeDissolveGhost(field: TextField, textValue: string, inkColor: string, enabled: boolean) {
  if (!enabled || isPasswordField(field) || isReducedEffects() || !textValue) return;
  const bounds = field.getBoundingClientRect();
  if (bounds.width <= 0 || bounds.height <= 0) return;
  const curStyle = getComputedStyle(field);
  const isTextarea = field instanceof HTMLTextAreaElement;
  const box = paddingBox(field, curStyle);
  const ghostOverlay = document.createElement('div');
  ghostOverlay.className = 'input-motion-overlay';
  ghostOverlay.setAttribute('aria-hidden', 'true');
  Object.assign(ghostOverlay.style, {
    left: `${bounds.left + box.left}px`,
    top: `${bounds.top + field.clientTop}px`,
    width: `${box.width}px`,
    height: `${field.clientHeight}px`
  });
  const ghostText = document.createElement('div');
  ghostText.className = 'input-motion-exits';
  ghostText.style.color = inkColor;
  ghostText.style.boxSizing = 'border-box';
  for (const property of textProperties) ghostText.style.setProperty(property, curStyle.getPropertyValue(property));
  if (isTextarea) {
    ghostText.style.width = `${field.clientWidth}px`;
    ghostText.style.whiteSpace = field.wrap !== 'off' ? 'pre-wrap' : 'pre';
  } else {
    const padT = parseFloat(curStyle.paddingTop) || 0;
    const padB = parseFloat(curStyle.paddingBottom) || 0;
    const lh = `${Math.max(14, field.clientHeight - padT - padB)}px`;
    ghostText.style.width = `${box.width}px`;
    ghostText.style.height = `${field.clientHeight}px`;
    ghostText.style.whiteSpace = 'pre';
    ghostText.style.lineHeight = lh;
  }
  ghostText.style.transform = `translate(${-field.scrollLeft}px, ${isTextarea ? -field.scrollTop : 0}px)`;
  ghostText.textContent = textValue;
  ghostOverlay.appendChild(ghostText);
  document.body.appendChild(ghostOverlay);
  if (typeof ghostText.animate === 'function') {
    ghostText.animate(
      [
        { opacity: 1, filter: 'blur(0px)', transform: ghostText.style.transform },
        { opacity: 0, filter: 'blur(3px)', transform: `${ghostText.style.transform} translateY(-2px)` }
      ],
      { duration: Math.max(80, scaled(0.28) * 1000), easing: 'ease-out', fill: 'forwards' }
    ).onfinish = () => ghostOverlay.remove();
  } else {
    ghostOverlay.remove();
  }
}

function animateEdit(
  field: TextField,
  mirror: HTMLElement,
  exits: HTMLElement,
  previous: string,
  value: string,
  caret: number,
  clearDissolve: boolean,
  repaint: () => void
) {
  if ((mirror.textContent ?? '').replace(/\u200b$/, '') !== previous) {
    mirror.textContent = `${previous}\u200b`;
  }

  let start = 0;
  const limit = Math.min(previous.length, value.length, caret);
  while (start < limit && previous[start] === value[start]) start++;
  let oldEnd = previous.length;
  let newEnd = value.length;
  while (oldEnd > start && newEnd > Math.max(start, caret) && previous[oldEnd - 1] === value[newEnd - 1]) {
    oldEnd--;
    newEnd--;
  }
  if (graphemes) {
    const oldSegments = graphemes.segment(previous);
    const newSegments = graphemes.segment(value);
    start = Math.min(oldSegments.containing(start)?.index ?? start, newSegments.containing(start)?.index ?? start);
    const oldTail = oldSegments.containing(oldEnd);
    const newTail = newSegments.containing(newEnd);
    const extend = Math.max(
      oldTail && oldTail.index < oldEnd ? oldTail.index + oldTail.segment.length - oldEnd : 0,
      newTail && newTail.index < newEnd ? newTail.index + newTail.segment.length - newEnd : 0
    );
    oldEnd += extend;
    newEnd += extend;
  }

  // Whole-field clear dissolve (e.g. Ctrl+A + Backspace)
  if (value.length === 0 && previous.length > 1 && clearDissolve) {
    mirror.textContent = '\u200b';
    exits.replaceChildren();
    spawnWholeDissolveGhost(field, previous, resolveInkColor(), clearDissolve);
    repaint();
    return;
  }

  const edit = textRange(mirror, start, oldEnd);
  if (oldEnd > start) {
    const origin = mirror.getBoundingClientRect();
    const path = [...edit.getClientRects()].filter((rect) => rect.width > 0).map((rect) => (
      `M${rect.left - origin.left} ${rect.top - origin.top}H${rect.right - origin.left}V${rect.bottom - origin.top}H${rect.left - origin.left}Z`
    )).join('');
    if (path) {
      const ghost = mirror.cloneNode(true) as HTMLElement;
      const running = [...mirror.querySelectorAll('span')];
      ghost.querySelectorAll('span').forEach((span, idx) => {
        if (running[idx]) span.style.opacity = getComputedStyle(running[idx]).opacity;
      });
      ghost.style.visibility = 'visible';
      ghost.style.color = resolveInkColor();
      ghost.style.clipPath = `path("${path}")`;
      exits.append(ghost);
      if (typeof ghost.animate === 'function') {
        ghost.animate(
          [
            { opacity: 1, transform: 'translateY(0)' },
            { opacity: 0, transform: 'translateY(-1.5px)' }
          ],
          { duration: Math.max(60, scaled(0.17) * 1000), easing: 'ease-out', fill: 'forwards' }
        ).onfinish = () => {
          ghost.remove();
          repaint();
        };
      } else {
        ghost.remove();
      }
    }
    edit.deleteContents();
  }

  if (newEnd > start) {
    const added = value.slice(start, newEnd);
    const pieces = segmentList(added);
    const at = textRange(mirror, start);
    // Always step out to direct child of mirror so spans never nest inside each other.
    let parent = at.startContainer.parentElement;
    while (parent && parent !== mirror) {
      const nodeLen = at.startContainer.nodeType === Node.TEXT_NODE
        ? (at.startContainer.textContent?.length ?? 0)
        : at.startContainer.childNodes.length;
      if (at.startOffset >= nodeLen) at.setStartAfter(parent);
      else if (at.startOffset === 0) at.setStartBefore(parent);
      else break;
      parent = at.startContainer.parentElement;
    }
    const frag = document.createDocumentFragment();
    const created: { node: HTMLSpanElement; ch: string; delay: number }[] = [];
    pieces.forEach((ch, idx) => {
      const span = document.createElement('span');
      span.textContent = ch;
      frag.appendChild(span);
      created.push({ node: span, ch, delay: Math.min(idx * 8, 80) });
    });
    at.insertNode(frag);
    const duration = Math.max(80, scaled(0.22) * 1000);
    created.forEach(({ node: span, ch, delay }) => {
      if (typeof span.animate === 'function') {
        span.animate(
          [{ opacity: 0.06 }, { opacity: 1 }],
          { duration, delay, easing, fill: 'backwards' }
        ).onfinish = () => {
          if (span.isConnected) {
            span.replaceWith(document.createTextNode(ch));
            mirror.normalize();
            repaint();
          }
        };
      } else if (span.isConnected) {
        span.replaceWith(document.createTextNode(ch));
      }
    });
  }
}

type FramePlan =
  | { ok: false }
  | {
    ok: true;
    bounds: DOMRect;
    clientWidth: number;
    clientHeight: number;
    clientLeft: number;
    clientTop: number;
    scrollLeft: number;
    scrollTop: number;
    isTextarea: boolean;
    value: string;
    index: number;
    inkColor: string;
    spot: Spot | null;
  };

function motionForField(
  field: TextField,
  animateText: boolean,
  animateCaret: boolean,
  clearDissolve: boolean,
  isForcedColors: () => boolean
) {
  const overlay = document.createElement('div');
  overlay.className = 'input-motion-overlay';
  overlay.setAttribute('aria-hidden', 'true');
  const exits = overlay.appendChild(document.createElement('div'));
  exits.className = 'input-motion-exits';
  const mirror = overlay.appendChild(document.createElement('div'));
  mirror.className = 'input-motion-text';
  // Persistent reusable measurement mirror (Guide §3.3 & §6 #2 — never recreated per frame).
  const probeMirror = overlay.appendChild(document.createElement('div'));
  probeMirror.className = 'input-motion-probe';
  const caret = overlay.appendChild(document.createElement('span'));
  caret.className = 'input-motion-caret';
  document.body.append(overlay);

  const inlineColor = field.style.getPropertyValue('color');
  const inlineColorPriority = field.style.getPropertyPriority('color');
  const inlineCaret = field.style.getPropertyValue('caret-color');
  const inlineCaretPriority = field.style.getPropertyPriority('caret-color');
  const initialInk = resolveInkColor();
  mirror.style.color = initialInk;
  exits.style.color = initialInk;
  caret.style.backgroundColor = 'var(--accent)';

  let frame = 0;
  let scheduled = false;
  let settleFrame = 0;
  let cancelTransitionFrame = 0;
  let glideSettleTimer = 0;
  let disposed = false;
  let inView = true;
  let composing = false;
  let preComposeValue = field.value;
  let canPaint = false;
  let hasCaret = false;
  let caretState: CaretState = 'hidden';
  let textPainted = false;
  let caretPainted = false;
  let previous = field.value;
  let caretPlaced = false;
  let lastTransform = '';
  let lastStyleSig = '';
  let endKeyed = false;
  let blink: Animation | undefined;

  const setCaretState = (next: CaretState) => {
    caretState = next;
    overlay.dataset.caretState = next;
  };
  setCaretState('hidden');

  const wantsTextFade = () => animateText && !composing && !isPasswordField(field) && !isReducedEffects() && !isForcedColors();

  // Guide §3.6 Route A: square-wave 500ms solid hold -> 1060ms blink; solid opacity: 1 under reduced motion.
  const blinkCaret = () => {
    blink?.cancel();
    blink = undefined;
    if (isReducedEffects()) {
      caret.style.opacity = '1';
      return;
    }
    caret.style.opacity = '';
    if (typeof caret.animate === 'function') {
      blink = caret.animate(
        [{ opacity: 1 }, { opacity: 1, offset: 0.5 }, { opacity: 0, offset: 0.5 }, { opacity: 0 }],
        { duration: 1060, delay: 500, iterations: Infinity }
      );
    }
  };

  const repaint = () => {
    const text = canPaint && wantsTextFade() && Boolean(mirror.firstElementChild || exits.firstChild);
    overlay.dataset.text = String(text);
    if (text !== textPainted) {
      textPainted = text;
      field.style.setProperty('color', text && field.value ? 'transparent' : inlineColor, text && field.value ? 'important' : inlineColorPriority);
    } else if (text) {
      field.style.setProperty('color', field.value ? 'transparent' : inlineColor, field.value ? 'important' : inlineColorPriority);
    }
    if (hasCaret !== caretPainted || textPainted) {
      caretPainted = hasCaret;
      field.style.setProperty(
        'caret-color',
        hasCaret ? 'transparent' : inlineCaret,
        (hasCaret || textPainted) ? 'important' : inlineCaretPriority
      );
    }
    overlay.dataset.caret = String(hasCaret);
  };

  const syncMirrorsStyle = (
    isTextarea: boolean,
    curStyle: CSSStyleDeclaration,
    clientWidth: number,
    clientHeight: number,
    styleVals: string[]
  ): string => {
    const textareaWrap = field instanceof HTMLTextAreaElement ? field.wrap : '';
    const sig = `${isTextarea ? 1 : 0}|${clientWidth}|${clientHeight}|${textareaWrap}|${styleVals.join('\0')}`;
    if (sig === lastStyleSig) return sig;
    lastStyleSig = sig;
    for (let i = 0; i < textProperties.length; i++) {
      const p = textProperties[i];
      const v = styleVals[i];
      mirror.style.setProperty(p, v);
      exits.style.setProperty(p, v);
      probeMirror.style.setProperty(p, v);
    }
    for (const el of [mirror, exits, probeMirror]) el.style.boxSizing = 'border-box';
    if (isTextarea) {
      const ws = textareaWrap !== 'off' ? 'pre-wrap' : 'pre';
      for (const el of [mirror, exits, probeMirror]) {
        el.style.width = `${clientWidth}px`;
        el.style.height = 'auto';
        el.style.whiteSpace = ws;
        el.style.lineHeight = curStyle.lineHeight;
      }
    } else {
      const padT = parseFloat(curStyle.paddingTop) || 0;
      const padB = parseFloat(curStyle.paddingBottom) || 0;
      const lh = `${Math.max(14, clientHeight - padT - padB)}px`;
      // The whole padding box, so text-align (centred code boxes) lays the mirror out like the field.
      for (const el of [mirror, exits, probeMirror]) {
        el.style.width = `${clientWidth}px`;
        el.style.height = `${clientHeight}px`;
        el.style.whiteSpace = 'pre';
        el.style.lineHeight = lh;
      }
    }
    return sig;
  };

  // Guide §3.3: tail-span measurement with WeakMap cache (password fields measure bullet masks only & clear probe immediately).
  const measureCaretCached = (value: string, index: number, styleSig: string, curStyle: CSSStyleDeclaration, password: boolean): Spot | null => {
    const measuredValue = password ? '\u2022'.repeat(value.length) : value;
    const cacheKey = `${faceGeneration}\0${endKeyed ? 1 : 0}\0${password ? 1 : 0}\0${index}\0${measuredValue}\0${styleSig}`;
    const hit = plainSpotCache.get(field);
    if (hit && hit.key === cacheKey) return hit.spot;

    probeMirror.textContent = '';
    const beforeNode = document.createTextNode(measuredValue.slice(0, index));
    const tail = document.createElement('span');
    tail.textContent = measuredValue.slice(index) || '\u200b';
    probeMirror.append(beforeNode, tail);

    const box = probeMirror.getBoundingClientRect();
    let rect: { left: number; top: number; height: number } | undefined = tail.getClientRects()[0];
    if (!rect) {
      if (password) probeMirror.textContent = '';
      plainSpotCache.set(field, { key: cacheKey, spot: null });
      return null;
    }
    // Edge case #1: after soft-wrap / End key, verify previous char line.
    if (endKeyed && index > 0 && measuredValue[index - 1] !== '\n') {
      const r = document.createRange();
      r.setStart(beforeNode, index - 1);
      r.setEnd(beforeNode, index);
      const rects = [...r.getClientRects()];
      const last = rects[rects.length - 1];
      if (last && last.top < rect.top - 1) {
        rect = { left: last.right, top: last.top, height: last.height };
      }
    }
    if (password) probeMirror.textContent = '';
    const height = rect.height > 0 ? rect.height : (parseFloat(curStyle.lineHeight) || parseFloat(curStyle.fontSize) * 1.4 || 18);
    const spot: Spot = { dx: rect.left - box.left, dy: rect.top - box.top, height };
    plainSpotCache.set(field, { key: cacheKey, spot });
    return spot;
  };

  // Guide §3.7: Strict Read phase -> Write phase inside a single rAF.
  const readPlan = (): FramePlan => {
    if (disposed || document.hidden || isForcedColors() || !inView) return { ok: false };
    const { clientHeight, clientTop, scrollLeft, scrollTop, selectionStart, selectionEnd } = field;
    const ok = deepActiveElement() === field
      && field.clientWidth > 0
      && clientHeight > 0
      && selectionStart !== null
      && selectionStart === selectionEnd
      && isSupportedField(field);
    if (!ok) return { ok: false };

    const bounds = field.getBoundingClientRect();
    if (bounds.bottom <= 0 || bounds.top >= window.innerHeight || bounds.right <= 0 || bounds.left >= window.innerWidth) {
      return { ok: false };
    }
    const curStyle = getComputedStyle(field);
    const { left: clientLeft, width: clientWidth } = paddingBox(field, curStyle);
    const styleVals = textProperties.map((p) => curStyle.getPropertyValue(p));
    const isTextarea = field instanceof HTMLTextAreaElement;
    const password = isPasswordField(field);
    const value = field.value;
    const index = selectionEnd;
    const inkColor = resolveInkColor();
    const styleSig = syncMirrorsStyle(isTextarea, curStyle, clientWidth, clientHeight, styleVals);
    const spot = animateCaret ? measureCaretCached(value, index, styleSig, curStyle, password) : null;
    return {
      ok: true,
      bounds,
      clientWidth,
      clientHeight,
      clientLeft,
      clientTop,
      scrollLeft,
      scrollTop,
      isTextarea,
      value,
      index,
      inkColor,
      spot
    };
  };

  const writePlan = (plan: FramePlan, play: boolean) => {
    if (disposed) return;
    canPaint = plan.ok;
    hasCaret = false;
    if (!plan.ok) {
      caretPlaced = false;
      if (glideSettleTimer) { window.clearTimeout(glideSettleTimer); glideSettleTimer = 0; }
      setCaretState(composing ? 'composing' : 'hidden');
      blink?.cancel();
      blink = undefined;
      repaint();
      mirror.textContent = '';
      exits.replaceChildren();
      if (!composing) previous = field.value;
      return;
    }

    const { bounds, clientWidth, clientHeight, clientLeft, clientTop, scrollLeft, scrollTop, isTextarea, value, index, inkColor, spot } = plan;
    mirror.style.color = inkColor;
    exits.style.color = inkColor;
    Object.assign(overlay.style, {
      left: `${bounds.left + clientLeft}px`,
      top: `${bounds.top + clientTop}px`,
      width: `${clientWidth}px`,
      height: `${clientHeight}px`
    });
    overlay.style.setProperty('--input-motion-offset', `translate(${-scrollLeft}px, ${isTextarea ? -scrollTop : 0}px)`);

    // 1. Update caret transform & height FIRST so text animation can never interrupt caret glide.
    if (animateCaret && spot && spot.height > 0) {
      const caretX = Math.round(Math.max(0, Math.min(clientWidth - 2, spot.dx - scrollLeft)));
      const caretH = Math.round(Math.max(12, spot.height));
      const rawY = isTextarea ? (spot.dy - scrollTop) : Math.max(0, (clientHeight - caretH) / 2);
      const clipTop = Math.max(0, Math.round(rawY));
      const clipBottom = Math.min(clientHeight, Math.round(rawY + caretH));
      const visibleH = clipBottom - clipTop;

      if (visibleH >= 1) {
        hasCaret = true;
        const transform = `translate(${caretX}px, ${clipTop}px)`;
        caret.style.height = `${visibleH}px`;

        if (!caretPlaced) {
          // Guide §3.4: First-frame instant placement via next-frame transitionProperty restore (zero forced reflow).
          caret.style.transitionProperty = 'none';
          caret.style.transform = transform;
          caretPlaced = true;
          lastTransform = transform;
          setCaretState(composing ? 'composing' : 'idle');
          if (cancelTransitionFrame) cancelAnimationFrame(cancelTransitionFrame);
          cancelTransitionFrame = requestAnimationFrame(() => {
            cancelTransitionFrame = 0;
            if (!disposed) caret.style.transitionProperty = '';
          });
          blinkCaret();
        } else if (transform !== lastTransform) {
          caret.style.transform = transform;
          lastTransform = transform;
          setCaretState(composing ? 'composing' : (isReducedEffects() ? 'idle' : 'gliding'));
          if (glideSettleTimer) window.clearTimeout(glideSettleTimer);
          if (!composing && !isReducedEffects()) {
            glideSettleTimer = window.setTimeout(() => {
              glideSettleTimer = 0;
              if (!disposed && caretState === 'gliding') setCaretState('idle');
            }, 240);
          }
          blinkCaret();
        } else if (composing) {
          setCaretState('composing');
        }
      } else {
        caretPlaced = false;
        setCaretState('hidden');
      }
    } else {
      caretPlaced = false;
      setCaretState(composing ? 'composing' : 'hidden');
    }

    // 2. Update text fade-in/out safely inside try/catch (strictly skipped for password fields & IME preedit).
    if (isPasswordField(field)) {
      mirror.textContent = '';
      exits.replaceChildren();
      previous = '';
    } else if (composing) {
      mirror.textContent = '';
      exits.replaceChildren();
    } else {
      if (!mirror.firstChild) mirror.textContent = `${previous}\u200b`;
      if (value !== previous) {
        if (play && value.length === 0 && previous.length > 1 && clearDissolve && !isReducedEffects()) {
          mirror.textContent = '\u200b';
          exits.replaceChildren();
          spawnWholeDissolveGhost(field, previous, inkColor, true);
        } else if (play && wantsTextFade()) {
          try {
            animateEdit(field, mirror, exits, previous, value, index, clearDissolve, repaint);
          } catch {
            mirror.textContent = `${value}\u200b`;
          }
        } else {
          mirror.textContent = `${value}\u200b`;
        }
        previous = value;
      }
    }
    repaint();
  };

  const runFrame = (play: boolean) => {
    const plan = readPlan();
    writePlan(plan, play);
  };

  const schedule = () => {
    if (disposed || scheduled) return;
    scheduled = true;
    frame = requestAnimationFrame(() => {
      scheduled = false;
      frame = 0;
      runFrame(true);
    });
  };

  const events = new AbortController();
  const signal = events.signal;
  for (const event of ['input', 'selectionchange', 'select', 'keyup', 'click', 'scroll'] as const) {
    field.addEventListener(event, schedule, { signal });
  }
  field.addEventListener('beforeinput', () => { endKeyed = false; }, { signal });
  field.addEventListener('keydown', (event: Event) => {
    const keyEvent = event as KeyboardEvent;
    if (keyEvent.key === 'Shift' || keyEvent.key === 'Control' || keyEvent.key === 'Meta' || keyEvent.key === 'Alt') return;
    endKeyed = keyEvent.key === 'End' && !keyEvent.shiftKey;
  }, { signal });
  field.addEventListener('pointerdown', () => { endKeyed = false; }, { signal });
  field.addEventListener('compositionstart', () => {
    composing = true;
    preComposeValue = isPasswordField(field) ? '' : previous;
    schedule();
  }, { signal });
  field.addEventListener('compositionupdate', schedule, { signal });
  field.addEventListener('compositionend', () => {
    composing = false;
    if (!isPasswordField(field)) {
      previous = preComposeValue;
      mirror.textContent = `${preComposeValue}\u200b`;
    }
    schedule();
  }, { signal });

  document.addEventListener('selectionchange', () => {
    if (deepActiveElement() === field) schedule();
  }, { signal });
  document.addEventListener('scroll', schedule, { capture: true, passive: true, signal });
  document.addEventListener('transitionend', schedule, { capture: true, passive: true, signal });
  document.addEventListener('animationend', schedule, { capture: true, passive: true, signal });
  document.addEventListener('visibilitychange', schedule, { signal });
  window.addEventListener('resize', schedule, { signal });
  const onFontsLoaded = () => {
    faceGeneration += 1;
    plainSpotCache.delete(field);
    schedule();
  };
  if (document.fonts && typeof document.fonts.addEventListener === 'function') {
    document.fonts.addEventListener('loadingdone', onFontsLoaded, { signal });
  }
  const resize = typeof ResizeObserver === 'function' ? new ResizeObserver(schedule) : null;
  const visibility = typeof IntersectionObserver === 'function'
    ? new IntersectionObserver(([entry]) => {
      inView = entry.isIntersecting;
      const { boundingClientRect: box, intersectionRect: visible } = entry;
      overlay.style.clipPath = !inView || entry.intersectionRatio === 1
        ? ''
        : `inset(${visible.top - box.top}px ${box.right - visible.right}px ${box.bottom - visible.bottom}px ${visible.left - box.left}px)`;
      schedule();
    }, { threshold: [0, 0.25, 0.5, 0.75, 1] })
    : null;
  resize?.observe(field);
  visibility?.observe(field);

  previous = field.value;
  preComposeValue = field.value;
  runFrame(false);

  // Follow ancestor entrance transforms (e.g. Radix Dialog scale 0.97 -> 1 / translateY) until the field box settles.
  const rectSignature = () => {
    const r = field.getBoundingClientRect();
    return `${Math.round(r.left * 2)}|${Math.round(r.top * 2)}|${Math.round(r.width * 2)}|${Math.round(r.height * 2)}`;
  };
  let settleLastSig = rectSignature();
  let settleStable = 0;
  let settleRemaining = 36;
  const tickSettle = () => {
    settleFrame = 0;
    if (disposed || deepActiveElement() !== field || settleRemaining <= 0) return;
    settleRemaining -= 1;
    const nextSig = rectSignature();
    const r = field.getBoundingClientRect();
    const scaledMismatch = field.offsetWidth > 0 && Math.abs(r.width - field.offsetWidth) > 0.5;
    if (nextSig !== settleLastSig) {
      settleLastSig = nextSig;
      settleStable = 0;
      runFrame(false);
    } else if (!scaledMismatch) {
      settleStable += 1;
      if (settleStable >= 4) return;
    }
    settleFrame = requestAnimationFrame(tickSettle);
  };
  settleFrame = requestAnimationFrame(tickSettle);

  activeHosts.set(field, {
    syncAfterClear() {
      previous = '';
      preComposeValue = '';
      mirror.textContent = '\u200b';
      exits.replaceChildren();
      plainSpotCache.delete(field);
      runFrame(false);
    },
    syncValue(val: string) {
      previous = val;
      preComposeValue = val;
      mirror.textContent = `${val}\u200b`;
      exits.replaceChildren();
      plainSpotCache.delete(field);
      runFrame(false);
    }
  });

  return () => {
    disposed = true;
    events.abort();
    resize?.disconnect();
    visibility?.disconnect();
    if (frame) cancelAnimationFrame(frame);
    if (settleFrame) cancelAnimationFrame(settleFrame);
    if (cancelTransitionFrame) cancelAnimationFrame(cancelTransitionFrame);
    if (glideSettleTimer) window.clearTimeout(glideSettleTimer);
    blink?.cancel();
    overlay.getAnimations?.({ subtree: true }).forEach((animation) => animation.cancel());
    // Guide §3.1 & §6 #12: restore exact original inline color & caret-color + priority.
    field.style.setProperty('color', inlineColor, inlineColorPriority);
    field.style.setProperty('caret-color', inlineCaret, inlineCaretPriority);
    activeHosts.delete(field);
    overlay.remove();
  };
}

/** Syncs programmatic field value swaps (e.g. switching conversation drafts) so text diffing never glitches. */
export function syncInputMotionValue(field: TextField | null) {
  if (!field) return;
  activeHosts.get(field)?.syncValue(field.value);
}

/** Plays the whole-field dissolve ghost animation before clearing a field programmatically. */
export function dissolveAndClearInput(field: TextField | null, enabled = true) {
  if (!field) return;
  if (field.value) spawnWholeDissolveGhost(field, field.value, resolveInkColor(), enabled);
  activeHosts.get(field)?.syncAfterClear();
}

/** One overlay follows the focused non-password input or textarea across the entire app. */
export function useInputMotion({ animateText, animateCaret, clearDissolve = true }: InputMotionOptions): void {

  useEffect(() => {
    if (!animateText && !animateCaret && !clearDissolve) return;
    const forcedColors = typeof window.matchMedia === 'function' ? window.matchMedia('(forced-colors: active)') : null;
    const isForcedColors = () => Boolean(forcedColors?.matches);

    // Lightweight clear-dissolve-only watcher (mounts zero persistent overlay while idle).
    if (!animateText && !animateCaret && clearDissolve) {
      const tracked = new WeakMap<TextField, string>();
      const events = new AbortController();
      const signal = events.signal;
      document.addEventListener('focusin', (event) => {
        const target = typeof event.composedPath === 'function' ? event.composedPath()[0] : event.target;
        if (isSupportedField(target)) tracked.set(target, target.value);
      }, { signal });
      document.addEventListener('input', (event) => {
        const target = typeof event.composedPath === 'function' ? event.composedPath()[0] : event.target;
        if (!isSupportedField(target)) return;
        const prev = tracked.get(target) ?? '';
        const next = target.value;
        tracked.set(target, next);
        if (!isForcedColors() && !isReducedEffects() && prev.length > 1 && next.length === 0) {
          spawnWholeDissolveGhost(target, prev, resolveInkColor(), true);
        }
      }, { signal });
      return () => events.abort();
    }

    let stop: (() => void) | undefined;
    let currentField: TextField | null = null;
    let focusOutFrame = 0;
    let focusOutScheduled = false;

    const attach = (node: EventTarget | null) => {
      if (focusOutScheduled) {
        cancelAnimationFrame(focusOutFrame);
        focusOutFrame = 0;
        focusOutScheduled = false;
      }
      const next = !isForcedColors() && isSupportedField(node) && node.clientWidth > 0 ? node : null;
      if (next === currentField && stop) return;
      stop?.();
      currentField = next;
      stop = next ? motionForField(next, animateText, animateCaret, clearDissolve, isForcedColors) : undefined;
    };

    const refresh = () => attach(deepActiveElement());
    const events = new AbortController();
    const signal = events.signal;

    document.addEventListener('focusin', (event) => {
      const target = typeof event.composedPath === 'function' ? event.composedPath()[0] : event.target;
      attach(target);
    }, { signal });

    // Guide §3.7: 1-frame focusout settle prevents toolbar-click flicker while guaranteeing cleanup on blur.
    document.addEventListener('focusout', () => {
      if (focusOutScheduled) cancelAnimationFrame(focusOutFrame);
      focusOutScheduled = true;
      focusOutFrame = requestAnimationFrame(() => {
        focusOutScheduled = false;
        focusOutFrame = 0;
        const next = deepActiveElement();
        if (next !== currentField) attach(next);
      });
    }, { signal });

    window.addEventListener('focus', refresh, { signal });
    window.addEventListener('blur', () => attach(null), { signal });
    forcedColors?.addEventListener?.('change', refresh, { signal });
    refresh();

    return () => {
      if (focusOutFrame) cancelAnimationFrame(focusOutFrame);
      events.abort();
      stop?.();
      stop = undefined;
      currentField = null;
    };
  }, [animateText, animateCaret, clearDissolve]);
}
