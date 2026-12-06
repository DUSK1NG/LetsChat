import { describe, expect, it } from 'vitest';

import type { MessageItem } from '../bridge/types';
import { continuesGroup, groupPositions, isRenderable, layoutMessages, minutesOf } from './messageGroups';

function msg(id: string, userCode: string, time: string, extra: Partial<MessageItem> = {}): MessageItem {
  return { messageId: id, displayName: userCode, userCode, time, content: id, selfMessage: false, systemMessage: false, ...extra };
}

describe('message grouping', () => {
  it('parses HH:mm and rejects anything else', () => {
    expect(minutesOf('09:05')).toBe(545);
    expect(minutesOf('9:05')).toBe(545);
    expect(minutesOf('24:00')).toBeNull();
    expect(minutesOf('yesterday')).toBeNull();
  });

  it('groups one sender within five minutes and splits after', () => {
    expect(continuesGroup(msg('a', 'B', '10:00'), msg('b', 'B', '10:05'))).toBe(true);
    expect(continuesGroup(msg('a', 'B', '10:00'), msg('b', 'B', '10:06'))).toBe(false);
    expect(continuesGroup(msg('a', 'B', '10:00'), msg('b', 'C', '10:01'))).toBe(false);
    expect(continuesGroup(msg('a', 'B', '23:59'), msg('b', 'B', '00:01'))).toBe(false);
  });

  it('never groups across system messages or between self and peer', () => {
    expect(continuesGroup(msg('a', 'B', '10:00', { systemMessage: true }), msg('b', 'B', '10:00'))).toBe(false);
    expect(continuesGroup(msg('a', 'A', '10:00', { selfMessage: true }), msg('b', 'A', '10:00'))).toBe(false);
  });

  it('marks the first and last message of each group (the last carries the tail)', () => {
    const list = [msg('1', 'B', '10:00'), msg('2', 'B', '10:01'), msg('3', 'B', '10:02'), msg('4', 'C', '10:02')];
    expect(groupPositions(list)).toEqual([
      { first: true, last: false }, { first: false, last: false }, { first: false, last: true }, { first: true, last: true }
    ]);
  });

  it('gives the same layout from a previous layout as from scratch, whatever changed', () => {
    const day1 = '2026-12-01T02:00:00.000Z';
    const day2 = '2026-12-02T02:00:00.000Z';
    const base = [
      msg('1', 'B', '10:00', { createdAt: day1 }), msg('2', 'B', '10:01', { createdAt: day1 }),
      msg('3', 'C', '10:02', { createdAt: day1 }), msg('4', 'C', '10:03', { createdAt: day2 })
    ];
    const changes: MessageItem[][] = [
      [...base, msg('5', 'C', '10:04', { createdAt: day2 })],
      [...base, msg('5', 'B', '10:04', { createdAt: day2 })],
      [...base, msg('5', 'C', '10:04', { createdAt: '2026-12-03T02:00:00.000Z' })],
      [msg('0', 'B', '09:59', { createdAt: day1 }), ...base],
      [base[0], { ...base[1], time: '10:30' }, base[2], base[3]],
      [base[0], { ...base[1], userCode: 'C' }, base[2], base[3]],
      [base[0], base[2], base[3]],
      base.slice(0, 3),
      base.slice(0, 1),
      [],
      [msg('x', 'D', '11:00', { createdAt: day2, systemMessage: true }), msg('y', 'D', '11:00', { createdAt: day2 })]
    ];
    for (const next of changes) {
      const fresh = layoutMessages(next);
      const reused = layoutMessages(next, layoutMessages(base));
      expect(reused.positions, next.map((m) => m.messageId).join()).toEqual(fresh.positions);
      expect(reused.dateLabels, next.map((m) => m.messageId).join()).toEqual(fresh.dateLabels);
    }
    expect(layoutMessages(base).dateLabels).toEqual(['2026年12月1日', '', '', '2026年12月2日']);
  });

  it('does not render an empty bubble', () => {
    expect(isRenderable(msg('1', 'B', '10:00', { content: '   ' }))).toBe(false);
    expect(isRenderable(msg('1', 'B', '10:00', { content: '', attachment: { attachmentId: 'x', fileName: 'a.txt', logicalSize: 1 } }))).toBe(true);
  });
});
