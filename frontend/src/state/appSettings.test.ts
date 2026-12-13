import { createElement } from 'react';
import { render } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import {
  colorCards,
  getAppSettings,
  resolveEffectiveEffects,
  resolveGlass,
  saveAppSettings,
  toggleConversationMuted,
  useAppearanceAttributes,
  type AppSettings
} from './appSettings';

function AttributesHarness({ settings }: { settings: AppSettings }) {
  useAppearanceAttributes(settings);
  return null;
}

describe('update source setting', () => {
  beforeEach(() => {
    localStorage.clear();
    document.documentElement.removeAttribute('data-card');
    document.documentElement.removeAttribute('data-caret-motion');
    document.documentElement.style.removeProperty('--lg-frost');
    document.documentElement.style.removeProperty('--caret-glide-ms');
  });
  afterEach(() => localStorage.clear());

  it('defaults to the official GitHub source', () => {
    expect(getAppSettings().updateSource).toBe('github');
  });

  it('remembers the mirror source', () => {
    saveAppSettings({ ...getAppSettings(), updateSource: 'mirror' });
    expect(getAppSettings().updateSource).toBe('mirror');
  });

  it('falls back to GitHub for a stored value it does not know', () => {
    localStorage.setItem('lan-chat.settings', JSON.stringify({ updateSource: 'somewhere-else' }));
    expect(getAppSettings().updateSource).toBe('github');
  });

  it('toggles and sanitizes muted conversation keys', () => {
    expect(getAppSettings().mutedConversations).toEqual([]);
    toggleConversationMuted('room:lobby');
    expect(getAppSettings().mutedConversations).toEqual(['room:lobby']);
    toggleConversationMuted('room:lobby');
    expect(getAppSettings().mutedConversations).toEqual([]);

    localStorage.setItem('lan-chat.settings', JSON.stringify({ mutedConversations: ['room:study', '', 42, 'room:study'] }));
    expect(getAppSettings().mutedConversations).toEqual(['room:study']);
  });

  it('defaults autoReceiveOwnDevices to false and persists opt-in cleanly', () => {
    expect(getAppSettings().autoReceiveOwnDevices).toBe(false);
    saveAppSettings({ ...getAppSettings(), autoReceiveOwnDevices: true });
    expect(getAppSettings().autoReceiveOwnDevices).toBe(true);

    localStorage.setItem('lan-chat.settings', JSON.stringify({ autoReceiveOwnDevices: 'yes' }));
    expect(getAppSettings().autoReceiveOwnDevices).toBe(false);
  });

  it('keeps the glass choice apart from motion: "on" outlasts Windows transparency off and reduced motion', () => {
    expect(getAppSettings().glass).toBe('system');
    saveAppSettings({ ...getAppSettings(), glass: 'on' });
    expect(getAppSettings().glass).toBe('on');
    localStorage.setItem('lan-chat.settings', JSON.stringify({ glass: 'sometimes' }));
    expect(getAppSettings().glass).toBe('system');

    // resolveGlass(preference, performanceEffectsEnabled, effectsOn, systemReducedTransparency)
    expect(resolveGlass('system', true, true, false)).toBe(true);
    expect(resolveGlass('system', true, true, true)).toBe(false);
    expect(resolveGlass('system', true, false, false)).toBe(false);
    expect(resolveGlass('on', true, false, true)).toBe(true);
    // The performance profile (software rendering, weak GPU) still wins: blur is what it saves.
    expect(resolveGlass('on', false, true, false)).toBe(false);
  });

  it('persists 3-way motionPreference and resolves effective effects against OS reduced motion', () => {
    expect(getAppSettings().motionPreference).toBe('system');
    saveAppSettings({ ...getAppSettings(), motionPreference: 'on' });
    expect(getAppSettings().motionPreference).toBe('on');
    expect(getAppSettings().motionMode).toBe('full');
    saveAppSettings({ ...getAppSettings(), motionPreference: 'off' });
    expect(getAppSettings().motionPreference).toBe('off');
    expect(getAppSettings().motionMode).toBe('reduced');

    localStorage.setItem('lan-chat.settings', JSON.stringify({ motionPreference: 'invalid' }));
    expect(getAppSettings().motionPreference).toBe('system');

    expect(resolveEffectiveEffects('system', true, false)).toBe(true);
    expect(resolveEffectiveEffects('system', true, true)).toBe(false);
    expect(resolveEffectiveEffects('on', true, true)).toBe(true);
    expect(resolveEffectiveEffects('on', false, true)).toBe(false);
    expect(resolveEffectiveEffects('off', true, false)).toBe(false);
  });

  it('persists 6 neutral color cards, frost 0-100 clamping, motion options, and notification preferences', () => {
    expect(colorCards).toEqual(['terracotta', 'cobalt', 'parchment', 'forest', 'dusk', 'rose']);
    const initial = getAppSettings();
    expect(initial).toMatchObject({
      card: 'terracotta',
      frost: 38,
      motionMode: 'system',
      caretMotion: 'glide-crisp',
      chatSendEnabled: true,
      bubbleMotion: 'flight',
      newText: 'fade',
      clearDissolve: true,
      statusMotion: 'sweep',
      notifEnabled: true,
      notifDm: true,
      notifGroup: true,
      notifPreview: true
    });

    saveAppSettings({
      ...initial,
      card: 'cobalt',
      frost: 75,
      motionMode: 'reduced',
      caretMotion: 'glide-smooth',
      chatSendEnabled: false,
      bubbleMotion: 'grow',
      clearDissolve: false,
      statusMotion: 'wash',
      notifEnabled: true,
      notifDm: false,
      notifGroup: true,
      notifPreview: false
    });

    expect(getAppSettings()).toMatchObject({
      card: 'cobalt',
      accent: 'blue',
      frost: 75,
      motionMode: 'reduced',
      motionPreference: 'off',
      caretMotion: 'glide-smooth',
      chatSendEnabled: false,
      bubbleMotion: 'grow',
      clearDissolve: false,
      statusMotion: 'wash',
      notifEnabled: true,
      notifDm: false,
      notifGroup: true,
      notifPreview: false
    });

    // Legacy migrations & sanitization clamping
    localStorage.setItem('lan-chat.settings', JSON.stringify({
      accent: 'violet',
      frost: 180,
      caretMotion: false,
      bubbleMotion: 'fly',
      statusMotion: 'invalid',
      notifDm: 'nope'
    }));
    expect(getAppSettings()).toMatchObject({
      card: 'dusk',
      accent: 'violet',
      frost: 100,
      caretMotion: 'jump',
      bubbleMotion: 'flight',
      statusMotion: 'sweep',
      notifDm: true
    });

    localStorage.setItem('lan-chat.settings', JSON.stringify({
      frost: -12,
      caretMotion: true,
      bubbleMotion: 'morph'
    }));
    expect(getAppSettings()).toMatchObject({
      frost: 0,
      caretMotion: 'glide-crisp',
      bubbleMotion: 'grow'
    });
  });

  it('mirrors card, frost CSS variable, and caret glide duration onto documentElement', () => {
    const custom: AppSettings = {
      ...getAppSettings(),
      card: 'forest',
      frost: 64,
      caretMotion: 'glide-smooth',
      chatSendEnabled: false,
      statusMotion: 'wash'
    };
    const { unmount } = render(createElement(AttributesHarness, { settings: custom }));
    expect(document.documentElement.dataset.card).toBe('forest');
    expect(document.documentElement.dataset.caretMotion).toBe('glide-smooth');
    expect(document.documentElement.dataset.chatSend).toBe('off');
    expect(document.documentElement.dataset.statusMotion).toBe('wash');
    expect(document.documentElement.style.getPropertyValue('--lg-frost')).toBe('0.64');
    expect(document.documentElement.style.getPropertyValue('--caret-glide-ms')).toBe('210ms');
    unmount();
  });
});
