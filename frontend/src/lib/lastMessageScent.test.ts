import { describe, expect, it, beforeEach } from 'vitest';

import {
  describeMessageScent,
  flattenScent,
  rememberLastMessage,
  resetMessageScent,
  scentSnapshot,
  subscribeScent
} from './lastMessageScent';
import type { MessageItem } from '../bridge/types';

const message = (patch: Partial<MessageItem>): MessageItem => ({
  messageId: 'm1',
  displayName: '小明',
  userCode: 'U1',
  time: '12:00',
  content: '',
  selfMessage: false,
  systemMessage: false,
  ...patch
});

describe('flattenScent', () => {
  it('collapses newlines so a two-line row can never grow a third line', () => {
    expect(flattenScent('第一行\n\n第二行\t 收尾')).toBe('第一行 第二行 收尾');
  });

  it('caps runaway text with an ellipsis instead of letting it truncate silently', () => {
    const long = 'x'.repeat(200);
    const capped = flattenScent(long, 20);
    expect(capped).toHaveLength(20);
    expect(capped.endsWith('…')).toBe(true);
  });

  it('returns an empty string for whitespace-only content', () => {
    expect(flattenScent('   \n ')).toBe('');
  });
});

describe('describeMessageScent', () => {
  it('prefixes the sender only when the caller asks for it (group chats)', () => {
    expect(describeMessageScent(message({ content: '晚点聊' }), { withSender: true })).toBe('小明：晚点聊');
    expect(describeMessageScent(message({ content: '晚点聊' }), { withSender: false })).toBe('晚点聊');
  });

  it('labels a self message as mine instead of repeating my display name', () => {
    expect(describeMessageScent(message({ content: '好', selfMessage: true }), { withSender: true })).toBe('我：好');
  });

  it('describes attachments and images rather than reporting an empty body', () => {
    expect(describeMessageScent(message({ attachment: { attachmentId: 'a', fileName: '账单.pdf', logicalSize: 1 } }), { withSender: false }))
      .toBe('[文件] 账单.pdf');
    expect(describeMessageScent(message({ imageSize: 2048 }), { withSender: false })).toBe('[图片]');
  });

  it('skips system notices and empty bodies so the row keeps its previous scent', () => {
    expect(describeMessageScent(message({ systemMessage: true, content: '小明 加入了频道' }), { withSender: false })).toBeNull();
    expect(describeMessageScent(message({ content: '   ' }), { withSender: false })).toBeNull();
  });
});

describe('last message scent store', () => {
  beforeEach(() => resetMessageScent());

  it('notifies subscribers only when the visible text actually changes', () => {
    let calls = 0;
    const stop = subscribeScent(() => { calls += 1; });
    rememberLastMessage('room:大厅', '你好');
    rememberLastMessage('room:大厅', '你好');
    rememberLastMessage('room:大厅', '在吗');
    stop();
    rememberLastMessage('room:大厅', '走了');
    expect(calls).toBe(2);
  });

  it('exposes a snapshot that React can read without re-deriving the map', () => {
    rememberLastMessage('dm:U2', '收到了');
    expect(scentSnapshot().get('dm:U2')).toBe('收到了');
    expect(scentSnapshot()).toBe(scentSnapshot());
  });

  it('drops the oldest conversation once the store is full', () => {
    rememberLastMessage('dm:old', '旧消息');
    for (let i = 0; i < 200; i += 1) rememberLastMessage(`room:r${i}`, `消息 ${i}`);
    expect(scentSnapshot().has('dm:old')).toBe(false);
    expect(scentSnapshot().size).toBe(200);
  });

  it('ignores empty text instead of blanking an existing scent', () => {
    rememberLastMessage('group:G1', '有内容');
    rememberLastMessage('group:G1', '   ');
    expect(scentSnapshot().get('group:G1')).toBe('有内容');
  });
});
