import { describe, expect, it } from 'vitest';

import { createHysteresis, PointerIntent, type GestureEvent } from './pointerIntent';

const types = (events: GestureEvent[]) => events.map((event) => event.type);
const at = (x: number, y: number, time: number) => ({ x, y, time });

describe('PointerIntent — 触摸容差', () => {
  it('treats a press that wobbles inside the slop as a tap', () => {
    const intent = new PointerIntent();
    expect(types(intent.down(at(100, 100, 0)))).toEqual(['press']);
    expect(types(intent.move(at(101, 102, 40)))).toEqual([]);
    expect(types(intent.up(at(102, 102, 90)))).toEqual(['tap']);
  });

  it('never taps after travelling past the slop', () => {
    const intent = new PointerIntent();
    intent.down(at(0, 0, 0));
    expect(types(intent.up(at(30, 0, 120)))).toEqual([]);
  });
});

describe('PointerIntent — 手势消歧与滞回', () => {
  it('stays undecided while both axes are inside the hysteresis band', () => {
    const intent = new PointerIntent();
    intent.down(at(0, 0, 0));
    expect(types(intent.move(at(9, 8, 30)))).toEqual([]);
    expect(types(intent.up(at(9, 8, 60)))).toEqual([]);
  });

  it('locks the leading axis and keeps it for the rest of the gesture', () => {
    const intent = new PointerIntent();
    intent.down(at(0, 0, 0));
    const first = intent.move(at(12, 2, 30));
    expect(types(first)).toEqual(['drag-start', 'drag-move']);
    expect(first[0]).toMatchObject({ type: 'drag-start', axis: 'x' });
    // Now the finger drifts vertically: still the same horizontal drag, no re-lock.
    expect(types(intent.move(at(14, 26, 60)))).toEqual(['drag-move']);
  });

  it('reports per-move deltas rather than cumulative offsets', () => {
    const intent = new PointerIntent();
    intent.down(at(0, 0, 0));
    intent.move(at(20, 0, 20));
    const move = intent.move(at(30, 0, 40))[0];
    expect(move).toMatchObject({ type: 'drag-move', deltaX: 10, deltaY: 0 });
  });

  it('ends a drag with a velocity in px/s', () => {
    const intent = new PointerIntent();
    intent.down(at(0, 0, 0));
    intent.move(at(40, 0, 100));
    const end = intent.up(at(60, 0, 120))[0];
    expect(end).toMatchObject({ type: 'drag-end', velocityX: 1000 });
  });
});

describe('PointerIntent — 长按与双击缓冲', () => {
  it('emits one long-press and swallows the following tap', () => {
    const intent = new PointerIntent();
    intent.down(at(10, 10, 0));
    expect(types(intent.sweep(300))).toEqual([]);
    expect(types(intent.sweep(460))).toEqual(['long-press']);
    expect(types(intent.sweep(900))).toEqual([]);
    expect(intent.up(at(10, 10, 950))).toEqual([]);
  });

  it('does not start a long-press once the gesture has become a drag', () => {
    const intent = new PointerIntent();
    intent.down(at(0, 0, 0));
    intent.move(at(40, 0, 100));
    expect(types(intent.sweep(900))).toEqual([]);
  });

  it('upgrades a nearby quick second tap to a double-tap', () => {
    const intent = new PointerIntent();
    intent.down(at(0, 0, 0));
    expect(types(intent.up(at(0, 0, 60)))).toEqual(['tap']);
    intent.down(at(4, 3, 160));
    expect(types(intent.up(at(4, 3, 200)))).toEqual(['double-tap']);
  });

  it('keeps two distant or slow taps as separate taps', () => {
    const intent = new PointerIntent();
    intent.down(at(0, 0, 0));
    intent.up(at(0, 0, 60));
    intent.down(at(200, 0, 120));
    expect(types(intent.up(at(200, 0, 150)))).toEqual(['tap']);
    intent.expireTap(1000);
    intent.down(at(200, 0, 1100));
    expect(types(intent.up(at(200, 0, 1150)))).toEqual(['tap']);
  });
});

describe('PointerIntent — 指针取消', () => {
  it('ends a drag as a cancel and ignores the following up', () => {
    const intent = new PointerIntent();
    intent.down(at(0, 0, 0));
    intent.move(at(40, 0, 100));
    expect(types(intent.cancel(at(40, 0, 110)))).toEqual(['cancel']);
    expect(intent.up(at(40, 0, 120))).toEqual([]);
  });

  it('never turns a cancelled press into a tap', () => {
    const intent = new PointerIntent();
    intent.down(at(5, 5, 0));
    expect(types(intent.cancel(at(5, 5, 20)))).toEqual(['cancel']);
    expect(intent.up(at(5, 5, 30))).toEqual([]);
  });
});

describe('createHysteresis — 滞回机制', () => {
  it('holds its decision inside the band and flips only past the far edge', () => {
    const band = createHysteresis(40, 80);
    expect(band.read(30)).toBe(true);
    expect(band.read(60)).toBe(true);
    expect(band.read(79)).toBe(true);
    expect(band.read(81)).toBe(false);
    expect(band.read(60)).toBe(false);
    expect(band.read(39)).toBe(true);
    band.reset();
    expect(band.value).toBe(false);
  });
});