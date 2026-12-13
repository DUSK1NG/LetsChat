import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { createFakeBridge } from '../bridge/chatBridge';
import type { BridgeState } from '../bridge/types';
import { getAppSettings } from '../state/appSettings';
import { TooltipProvider } from '../components/ui/tooltip';
import { SettingsPage } from './SettingsPage';

const baseState: BridgeState = {
  schemaVersion: 1,
  connection: { phase: 'connected', statusText: '已连接', retryable: false },
  identity: { displayName: 'Bob', userCode: 'B001', admin: true },
  navigation: { page: 'workspace', activeConversation: { kind: 'room', id: 'lobby', title: 'lobby' } },
  rooms: [],
  directMessages: [],
  activeMessages: [],
  members: [],
  permissions: { activeRoomCanManage: false },
  savedConnection: { serverIp: 'chat.example.com', serverPort: 8888, username: 'Bob', userCode: 'B001', caFile: '' }
};

describe('SettingsPage UI/UX v2', () => {
  beforeEach(() => {
    localStorage.clear();
  });
  afterEach(() => {
    cleanup();
    localStorage.clear();
  });

  it('provides 6 neutral color cards and 0-100 frost controls in Appearance', () => {
    const bridge = createFakeBridge(baseState);
    render(
      <TooltipProvider>
        <SettingsPage bridge={bridge} state={baseState} onBack={vi.fn()} />
      </TooltipProvider>
    );

    const nav = screen.getByRole('navigation', { name: '设置分类' });
    expect(nav.querySelector('.glass-lens-thumb-v')).not.toBeNull();

    fireEvent.click(screen.getByRole('button', { name: '外观' }));

    const cardGroup = screen.getByRole('radiogroup', { name: '主题色' });
    for (const label of ['暖陶', '海蓝', '羊皮纸', '森林', '暮色', '蔷薇']) {
      expect(within(cardGroup).getByRole('radio', { name: label })).toBeInTheDocument();
    }
    fireEvent.click(within(cardGroup).getByRole('radio', { name: '森林' }));
    expect(getAppSettings().card).toBe('forest');
    expect(getAppSettings().accent).toBe('green');

    const slider = screen.getByRole('slider', { name: '毛玻璃毛度' });
    fireEvent.change(slider, { target: { value: '80' } });
    expect(getAppSettings().frost).toBe(80);
    expect(screen.getByTestId('frost-readout')).toHaveTextContent('80%');

    fireEvent.click(screen.getByRole('button', { name: '通透' }));
    expect(getAppSettings().frost).toBe(15);

    const glass = screen.getByRole('radiogroup', { name: '毛玻璃' });
    fireEvent.click(within(glass).getByRole('radio', { name: '始终开启' }));
    expect(getAppSettings().glass).toBe('on');

    // Live material & bubble preview reacts immediately inside Appearance
    const preview = screen.getByTestId('appearance-live-preview');
    expect(preview.querySelector('.surface-glass')).not.toBeNull();
    expect(preview.querySelectorAll('.cirrus-bubble').length).toBeGreaterThanOrEqual(2);
    expect(within(preview).getByTestId('appearance-preview-time')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('switch', { name: '显示发送时间' }));
    expect(getAppSettings().showSendTime).toBe(false);
    expect(within(preview).queryByTestId('appearance-preview-time')).toBeNull();
  });

  it('provides a dedicated Motion category with live preview pickers for caret, text reveal, bubble curves, and bot status', () => {
    const bridge = createFakeBridge(baseState);
    render(
      <TooltipProvider>
        <SettingsPage bridge={bridge} state={baseState} onBack={vi.fn()} />
      </TooltipProvider>
    );

    fireEvent.click(screen.getByRole('button', { name: '动效' }));

    fireEvent.click(screen.getByRole('radio', { name: '绵滑跟随' }));
    expect(getAppSettings().caretMotion).toBe('glide-smooth');

    fireEvent.click(screen.getByRole('radio', { name: '在原地长出' }));
    expect(getAppSettings().bubbleMotion).toBe('grow');

    fireEvent.click(screen.getByRole('radio', { name: '流彩渐变' }));
    expect(getAppSettings().statusMotion).toBe('wash');
    expect(screen.getByRole('radiogroup', { name: '回复动效' })).toBeInTheDocument();

    fireEvent.click(screen.getByRole('switch', { name: '清空溶解' }));
    expect(getAppSettings().clearDissolve).toBe(false);

    fireEvent.click(screen.getByRole('switch', { name: '消息气泡动画' }));
    expect(getAppSettings().chatSendEnabled).toBe(false);
    expect(screen.getByRole('radio', { name: '在原地长出' })).toBeDisabled();
  });

  it('provides desktop notification toggles without a test notification button in Notifications', () => {
    const bridge = createFakeBridge(baseState);
    render(
      <TooltipProvider>
        <SettingsPage bridge={bridge} state={baseState} onBack={vi.fn()} />
      </TooltipProvider>
    );

    fireEvent.click(screen.getByRole('button', { name: '通知' }));

    expect(screen.getByRole('switch', { name: '桌面通知' })).toHaveAttribute('aria-checked', 'true');
    fireEvent.click(screen.getByRole('switch', { name: '私聊提醒' }));
    expect(getAppSettings().notifDm).toBe(false);

    fireEvent.click(screen.getByRole('switch', { name: '群聊提醒' }));
    expect(getAppSettings().notifGroup).toBe(false);

    fireEvent.click(screen.getByRole('switch', { name: '显示消息预览' }));
    expect(getAppSettings().notifPreview).toBe(false);

    expect(screen.queryByRole('button', { name: '发送测试通知' })).toBeNull();

    // Turning off master notification switch disables sub-switches
    fireEvent.click(screen.getByRole('switch', { name: '桌面通知' }));
    expect(getAppSettings().notifEnabled).toBe(false);
    expect(screen.getByRole('switch', { name: '私聊提醒' })).toBeDisabled();
  });
});
