import type { AppSettings } from '../state/appSettings';

export type DesktopNotificationConversationKind = 'room' | 'group' | 'dm';

export type DesktopNotificationRequest = {
  title: string;
  body: string;
  senderName: string;
  senderCode: string;
  conversationKind: DesktopNotificationConversationKind;
  conversationId: string;
  isGroup: boolean;
  showPreview: boolean;
};

export type NotificationEligibilityInput = {
  settings: Pick<AppSettings, 'notifEnabled' | 'notifDm' | 'notifGroup' | 'mutedConversations'>;
  conversationKey: string;
  activeConversationKey: string;
  isGroup: boolean;
  windowFocused: boolean;
  documentHidden: boolean;
};

/**
 * Determines whether an incoming message should trigger a native desktop notification.
 * Only notifies when notifications are enabled for that kind, the conversation is not muted,
 * and either the window is unfocused/hidden or the message arrived in a non-active conversation.
 */
export function shouldEmitDesktopNotification(input: NotificationEligibilityInput): boolean {
  const { settings, conversationKey, activeConversationKey, isGroup, windowFocused, documentHidden } = input;
  if (!settings.notifEnabled) return false;
  if (isGroup ? !settings.notifGroup : !settings.notifDm) return false;
  if (settings.mutedConversations.includes(conversationKey)) return false;
  const inBackground = !windowFocused || documentHidden;
  const isDifferentConversation = conversationKey !== activeConversationKey;
  return inBackground || isDifferentConversation;
}

export function buildNotificationRequest(input: DesktopNotificationRequest): DesktopNotificationRequest {
  const fallbackBody = input.isGroup ? '收到一条新群消息' : '收到一条新消息';
  const cleanBody = input.body.replace(/\s+/g, ' ').trim().slice(0, 160);
  return {
    ...input,
    title: input.title.trim() || 'LetsChat',
    body: input.showPreview && cleanBody ? cleanBody : fallbackBody
  };
}
