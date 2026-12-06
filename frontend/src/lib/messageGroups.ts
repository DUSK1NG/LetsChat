import type { MessageItem } from '../bridge/types';

/** Spec §6: consecutive messages from one sender within 5 minutes form a group. */
export const groupWindowMinutes = 5;

const dateFormat = new Intl.DateTimeFormat('zh-CN', { year: 'numeric', month: 'long', day: 'numeric' });

export function messageDate(createdAt?: string): string {
  if (!createdAt) return '';
  const timestamp = Date.parse(createdAt);
  return Number.isFinite(timestamp) ? dateFormat.format(timestamp) : '';
}

/** Returns minutes since midnight for a wall-clock time. */
export function minutesOf(time: string): number | null {
  const match = /^(\d{1,2}):(\d{2})$/.exec(time.trim());
  if (!match) return null;
  const hours = Number(match[1]);
  const minutes = Number(match[2]);
  if (hours > 23 || minutes > 59) return null;
  return hours * 60 + minutes;
}

function sameSender(a: MessageItem, b: MessageItem): boolean {
  return !a.systemMessage && !b.systemMessage && a.userCode === b.userCode && a.selfMessage === b.selfMessage;
}

/** The parsed date and minute of one message; parsing them is most of the grouping cost. */
type Clock = { date: string; minutes: number | null };

function clockOf(message: MessageItem): Clock {
  return { date: messageDate(message.createdAt), minutes: minutesOf(message.time) };
}

function joins(a: MessageItem, clockA: Clock, b: MessageItem, clockB: Clock): boolean {
  if (!sameSender(a, b)) return false;
  if (clockA.date && clockB.date && clockA.date !== clockB.date) return false;
  if (clockA.minutes === null || clockB.minutes === null) return true;
  const gap = clockB.minutes - clockA.minutes;
  return gap >= 0 && gap <= groupWindowMinutes;
}

/** Whether b continues a's group. Unknown times fall back to same-sender grouping. A backwards clock (past midnight) starts a new group. */
export function continuesGroup(a: MessageItem | undefined, b: MessageItem): boolean {
  return a !== undefined && joins(a, clockOf(a), b, clockOf(b));
}

export type GroupPosition = {
  /** First message of its group: shows the sender name (group chats, peers). */
  first: boolean;
  /** Last message of its group: carries the tail corner and the avatar. */
  last: boolean;
};

export type MessageLayout = {
  readonly rows: readonly MessageItem[];
  readonly clocks: readonly Clock[];
  /** joined[i]: row i continues the group of row i - 1. */
  readonly joined: readonly boolean[];
  readonly positions: readonly GroupPosition[];
  /** The date divider drawn above each row, or '' for none. */
  readonly dateLabels: readonly string[];
};

/** Whether two rows group the same way: compares every field joins() and clockOf() read. */
function sameGrouping(a: MessageItem, b: MessageItem): boolean {
  return a === b || (a.userCode === b.userCode && a.selfMessage === b.selfMessage && a.systemMessage === b.systemMessage
    && a.time === b.time && a.createdAt === b.createdAt);
}

/**
 * Group positions and date dividers for rows. With the layout of the previous rows, only the rows
 * after the longest unchanged prefix are parsed and grouped again, so appending one message to a long
 * conversation costs a field comparison per row instead of a date format per row.
 */
export function layoutMessages(rows: readonly MessageItem[], previous?: MessageLayout): MessageLayout {
  let kept = 0;
  if (previous) {
    const limit = Math.min(rows.length, previous.rows.length);
    while (kept < limit && sameGrouping(previous.rows[kept], rows[kept])) kept += 1;
  }
  const clocks = previous ? previous.clocks.slice(0, kept) : [];
  const joined = previous ? previous.joined.slice(0, kept) : [];
  const dateLabels = previous ? previous.dateLabels.slice(0, kept) : [];
  let previousDate = '';
  for (let index = kept - 1; index >= 0 && !previousDate; index -= 1) previousDate = clocks[index].date;
  for (let index = kept; index < rows.length; index += 1) {
    const clock = clockOf(rows[index]);
    clocks.push(clock);
    joined.push(index > 0 && joins(rows[index - 1], clocks[index - 1], rows[index], clock));
    if (!clock.date || clock.date === previousDate) dateLabels.push('');
    else {
      dateLabels.push(clock.date);
      previousDate = clock.date;
    }
  }
  // positions[i].last reads joined[i + 1], so the last kept row is laid out again too.
  const reuse = Math.max(0, kept - 1);
  const positions = previous ? previous.positions.slice(0, reuse) : [];
  for (let index = reuse; index < rows.length; index += 1) {
    positions.push({ first: !joined[index], last: index + 1 >= rows.length || !joined[index + 1] });
  }
  return { rows, clocks, joined, positions, dateLabels };
}

export function groupPositions(messages: MessageItem[]): GroupPosition[] {
  return [...layoutMessages(messages).positions];
}

/** Empty text with no attachment renders nothing (spec §6 "修复空气泡"). */
export function isRenderable(message: MessageItem): boolean {
  return Boolean(message.attachment) || message.content.trim().length > 0;
}
