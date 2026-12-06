import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { createFakeBridge } from '../bridge/chatBridge';
import type { BridgeState } from '../bridge/types';
import { SettingsPage } from '../app/SettingsPage';
import { currentRelease } from './releaseNotes';
import { ReleaseNotesCard } from './ReleaseNotesCard';

const sampleState: BridgeState = {
  schemaVersion: 1,
  edition: 'online',
  connection: { phase: 'connected', statusText: '已连接', retryable: false },
  identity: { displayName: 'Alice', userCode: 'A001', admin: false },
  navigation: { page: 'workspace', activeConversation: { kind: 'room', id: 'lobby', title: 'lobby' } },
  rooms: [],
  directMessages: [],
  activeMessages: [],
  members: [],
  permissions: { activeRoomCanManage: false },
  savedConnection: { serverIp: '127.0.0.1', serverPort: 8888, username: 'Alice', userCode: 'A001', caFile: '' }
};

describe('ReleaseNotesCard and About version display', () => {
  afterEach(cleanup);

  it('omits slogan codenames in ReleaseNotesCard and shows clean LetsChat vX.Y.Z with date', () => {
    render(<ReleaseNotesCard open onClose={vi.fn()} />);

    const dialog = screen.getByRole('dialog');
    expect(dialog).toHaveTextContent(`LetsChat v${currentRelease.version}`);
    expect(dialog).toHaveTextContent(currentRelease.date);
    expect(dialog).not.toHaveTextContent('双模合一');
    expect(dialog).not.toHaveTextContent('动效回归');
    expect('codename' in currentRelease).toBe(false);
  });

  it('shows clean LetsChat vX.Y.Z and release date on Settings About without slogan subtitle', () => {
    render(<SettingsPage bridge={createFakeBridge(sampleState)} state={sampleState} onBack={vi.fn()} />);

    fireEvent.click(screen.getByRole('button', { name: '关于' }));
    const about = screen.getByRole('region', { name: 'LetsChat' });
    expect(about).toHaveTextContent(`LetsChat v${currentRelease.version}`);
    expect(about).toHaveTextContent(currentRelease.date);
    expect(about).not.toHaveTextContent('双模合一');
    expect(about).not.toHaveTextContent('动效回归');
  });
});
