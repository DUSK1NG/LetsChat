import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';

import type { BridgeCommand, BridgeState, ChatBridgeClient, CommandResult } from '../bridge/types';
import { SettingsPage } from './SettingsPage';

function makeBridge(initial: BridgeState) {
  const commands: BridgeCommand[] = [];
  const resultListeners = new Set<(r: CommandResult) => void>();
  const bridge: ChatBridgeClient = {
    currentStateJson: () => JSON.stringify(initial),
    dispatch: (command) => { commands.push(command); },
    subscribe: () => () => undefined,
    subscribeCommandResult: (fn) => {
      resultListeners.add(fn);
      return () => resultListeners.delete(fn);
    },
    subscribeAttachmentEvents: () => () => undefined,
    subscribeBridgeError: () => () => undefined,
    subscribePresence: () => () => undefined
  };
  const emitResult = (result: CommandResult) => {
    for (const fn of resultListeners) fn(result);
  };
  return { bridge, commands, emitResult };
}

function makeOnlineState(bio = '初始签名'): BridgeState {
  return {
    schemaVersion: 1,
    edition: 'online',
    connection: { phase: 'connected', statusText: '已连接', retryable: false },
    identity: { displayName: 'Alice', userCode: '314159', admin: false, bio },
    navigation: { page: 'settings' },
    rooms: [],
    directMessages: [],
    activeMessages: [],
    members: [],
    permissions: { activeRoomCanManage: false },
    savedConnection: { serverIp: 'chat.example.com', serverPort: 8888, username: 'Alice', userCode: '314159', caFile: '' }
  };
}

describe('SettingsPage AccountSection bio editor', () => {
  afterEach(cleanup);

  it('edits and saves personal bio in online mode with 120-char limit and omits editor in lan mode', () => {
    const { bridge, commands, emitResult } = makeBridge(makeOnlineState('写代码与喝咖啡'));
    const { rerender } = render(<SettingsPage bridge={bridge} state={makeOnlineState('写代码与喝咖啡')} onBack={() => undefined} />);

    const bioInput = screen.getByLabelText('个性签名') as HTMLInputElement;
    expect(bioInput.value).toBe('写代码与喝咖啡');
    expect(screen.getByText('7 / 120')).toBeInTheDocument();

    fireEvent.change(bioInput, { target: { value: '  新签名内容  ' } });
    fireEvent.click(screen.getByRole('button', { name: '保存' }));

    const saveCmd = commands.find((c) => c.type === 'profile.save');
    expect(saveCmd).toBeDefined();
    expect(saveCmd?.payload).toEqual({ displayName: 'Alice', bio: '新签名内容' });

    act(() => emitResult({ id: saveCmd!.id, ok: true }));
    expect(screen.getByText('已保存')).toBeInTheDocument();

    const lanState = { ...makeOnlineState(), edition: 'lan' as const };
    rerender(<SettingsPage bridge={bridge} state={lanState} onBack={() => undefined} />);
    expect(screen.queryByLabelText('个性签名')).not.toBeInTheDocument();
  });
});
