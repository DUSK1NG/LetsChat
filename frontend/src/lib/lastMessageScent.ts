/* Information scent for the conversation list (交互精度 §信息架构).
 *
 * A row whose second line is "12 人" tells a returning user nothing about what is waiting
 * inside it; the last line of the conversation is the strongest cue for choosing where to go.
 * The bridge does not publish a last-message summary yet (`RoomSummary` and friends carry no
 * preview field), so this module remembers the last message of every conversation the app has
 * actually seen this session. When the bridge grows `lastMessagePreview`, feed it here instead
 * and the sidebar needs no change.
 */

import type { MessageItem } from '../bridge/types';

const MAX_KEYS = 200;
const MAX_CHARS = 96;

const store = new Map<string, string>();
const listeners = new Set<() => void>();
let snapshot: ReadonlyMap<string, string> = new Map();

/** One line, bounded. A row is two lines tall, so embedded newlines must not become a third. */
export function flattenScent(raw: string, max = MAX_CHARS): string {
  const flat = raw.replace(/\s+/g, ' ').trim();
  if (flat.length <= max) return flat;
  return `${flat.slice(0, Math.max(1, max - 1))}…`;
}

/** What the row should say for this message, or null when the message carries no scent. */
export function describeMessageScent(item: MessageItem, options: { withSender: boolean }): string | null {
  if (item.systemMessage) return null;
  const body = item.attachment
    ? `[文件] ${item.attachment.fileName}`
    : item.imageSize || item.imagePeer
      ? '[图片]'
      : flattenScent(item.content);
  if (!body) return null;
  const sender = item.selfMessage ? '我' : options.withSender ? item.displayName : '';
  return sender ? `${sender}：${body}` : body;
}

export function subscribeScent(listener: () => void): () => void {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}

export function scentSnapshot(): ReadonlyMap<string, string> {
  return snapshot;
}

export function rememberLastMessage(key: string, raw: string): void {
  const text = flattenScent(raw);
  if (!key || !text) return;
  if (store.get(key) === text) return;
  // Re-inserting moves the key to the end so eviction drops the conversation nobody touched.
  store.delete(key);
  store.set(key, text);
  while (store.size > MAX_KEYS) {
    const oldest = store.keys().next();
    if (oldest.done) break;
    store.delete(oldest.value);
  }
  snapshot = new Map(store);
  for (const listener of listeners) listener();
}

export function resetMessageScent(): void {
  store.clear();
  snapshot = new Map();
  for (const listener of listeners) listener();
}
