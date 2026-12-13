import { describe, expect, it } from 'vitest';

import { getAppSettings } from '../state/appSettings';
import { buildNotificationRequest, shouldEmitDesktopNotification } from './desktopNotifications';

describe('desktopNotifications policy', () => {
  it('only emits when window is unfocused/hidden or conversation is not active', () => {
    const settings = { ...getAppSettings(), notifEnabled: true, notifDm: true, notifGroup: true, notifPreview: true };

    expect(shouldEmitDesktopNotification({
      settings,
      conversationKey: 'dm:B002',
      activeConversationKey: 'dm:B002',
      isGroup: false,
      windowFocused: true,
      documentHidden: false
    })).toBe(false);

    expect(shouldEmitDesktopNotification({
      settings,
      conversationKey: 'dm:B002',
      activeConversationKey: 'dm:B002',
      isGroup: false,
      windowFocused: false,
      documentHidden: false
    })).toBe(true);

    expect(shouldEmitDesktopNotification({
      settings,
      conversationKey: 'dm:B002',
      activeConversationKey: 'room:lobby',
      isGroup: false,
      windowFocused: true,
      documentHidden: false
    })).toBe(true);
  });

  it('respects master toggle, dm/group switches, and muted conversations', () => {
    const base = { ...getAppSettings(), notifEnabled: true, notifDm: true, notifGroup: true, mutedConversations: ['room:quiet'] };

    expect(shouldEmitDesktopNotification({
      settings: { ...base, notifEnabled: false },
      conversationKey: 'dm:B002',
      activeConversationKey: 'room:lobby',
      isGroup: false,
      windowFocused: false,
      documentHidden: true
    })).toBe(false);

    expect(shouldEmitDesktopNotification({
      settings: { ...base, notifDm: false },
      conversationKey: 'dm:B002',
      activeConversationKey: 'room:lobby',
      isGroup: false,
      windowFocused: false,
      documentHidden: true
    })).toBe(false);

    expect(shouldEmitDesktopNotification({
      settings: { ...base, notifGroup: false },
      conversationKey: 'room:lobby',
      activeConversationKey: 'dm:B002',
      isGroup: true,
      windowFocused: false,
      documentHidden: true
    })).toBe(false);

    expect(shouldEmitDesktopNotification({
      settings: base,
      conversationKey: 'room:quiet',
      activeConversationKey: 'dm:B002',
      isGroup: true,
      windowFocused: false,
      documentHidden: true
    })).toBe(false);
  });

  it('hides message body when notifPreview is false', () => {
    const visible = buildNotificationRequest({
      title: 'Alice',
      body: '明天的方案文档已同步',
      senderName: 'Alice',
      senderCode: 'A001',
      conversationKind: 'dm',
      conversationId: 'A001',
      isGroup: false,
      showPreview: true
    });
    expect(visible.body).toBe('明天的方案文档已同步');

    const redacted = buildNotificationRequest({
      title: 'Alice',
      body: '机密内容',
      senderName: 'Alice',
      senderCode: 'A001',
      conversationKind: 'dm',
      conversationId: 'A001',
      isGroup: false,
      showPreview: false
    });
    expect(redacted.body).toBe('收到一条新消息');

    const redactedGroup = buildNotificationRequest({
      title: '# lobby',
      body: '机密群内容',
      senderName: 'Carol',
      senderCode: 'C003',
      conversationKind: 'room',
      conversationId: 'lobby',
      isGroup: true,
      showPreview: false
    });
    expect(redactedGroup.body).toBe('收到一条新群消息');
  });
});
