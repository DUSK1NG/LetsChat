import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const tauri = vi.hoisted(() => ({
  isTauri: vi.fn(() => false),
  invoke: vi.fn<(command: string, args?: Record<string, unknown>) => Promise<unknown>>(),
  listen: vi.fn(async () => () => undefined)
}));
vi.mock('@tauri-apps/api/core', () => ({ isTauri: tauri.isTauri, invoke: tauri.invoke }));
vi.mock('@tauri-apps/api/event', () => ({ listen: tauri.listen }));

import { createFakeBridge } from '../bridge/chatBridge';
import type { BridgeState, CommandResult } from '../bridge/types';
import { currentRelease } from '../changelog/releaseNotes';
import { App } from './App';

const disconnectedState: BridgeState = {
  schemaVersion: 1,
  connection: { phase: 'idle', statusText: '未连接', retryable: false },
  identity: { displayName: 'Alice', userCode: 'A001', admin: false },
  navigation: { page: 'mode', activeConversation: { kind: 'room', id: 'lobby', title: 'lobby' } },
  rooms: [], directMessages: [], activeMessages: [], members: [],
  permissions: { activeRoomCanManage: false },
  savedConnection: { serverIp: '127.0.0.1', serverPort: 8888, username: 'Alice', userCode: 'A001', caFile: '' },
  hostDefaults: {
    available: true,
    unavailableReason: ''
  }
};

describe('App', () => {
  beforeEach(() => {
    localStorage.clear();
    tauri.isTauri.mockReturnValue(false);
    tauri.invoke.mockReset();
  });
  afterEach(cleanup);

  it('registers an online account with the selected server and user code', () => {
    const bridge = createFakeBridge({ ...disconnectedState, edition: 'online' });
    render(<App bridge={bridge} />);
    fireEvent.click(screen.getByRole('button', { name: 'online-mode' }));
    expect(screen.queryByRole('button', { name: 'local-host-mode' })).not.toBeInTheDocument();
    expect(screen.getByLabelText('密码')).toHaveAttribute('autocomplete', 'current-password');
    fireEvent.click(screen.getByRole('button', { name: '注册账号' }));
    fireEvent.click(screen.getByRole('button', { name: '更改服务器' }));
    fireEvent.change(screen.getByLabelText('服务器地址'), { target: { value: 'chat.example.com' } });
    fireEvent.change(screen.getByLabelText('用户代码'), { target: { value: 'A001' } });
    fireEvent.change(screen.getByLabelText('密码'), { target: { value: 'test-password' } });
    expect(screen.getByLabelText('密码')).toHaveAttribute('autocomplete', 'new-password');
    fireEvent.click(screen.getByRole('button', { name: '注册并登录' }));
    expect(bridge.commands.at(-1)).toMatchObject({ type: 'session.connectOnline', payload: {
      serverIp: 'chat.example.com', serverPort: 8888, username: 'Alice', userCode: 'A001', password: 'test-password', register: true
    } });
  });

  it('shows the saved server instead of asking for it again', () => {
    const state: BridgeState = {
      ...disconnectedState, edition: 'online',
      savedConnection: { ...disconnectedState.savedConnection, serverIp: 'chat.example.com' }
    };
    render(<App bridge={createFakeBridge(state)} />);
    fireEvent.click(screen.getByRole('button', { name: 'online-mode' }));

    expect(screen.queryByLabelText('服务器地址')).not.toBeInTheDocument();
    expect(screen.getByText('chat.example.com:8888')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: '更改服务器' }));
    expect(screen.getByLabelText('服务器地址')).toHaveValue('chat.example.com');
  });

  it('explains why a short online password cannot be submitted', () => {
    render(<App bridge={createFakeBridge({ ...disconnectedState, edition: 'online' })} />);
    fireEvent.click(screen.getByRole('button', { name: 'online-mode' }));

    fireEvent.change(screen.getByLabelText('密码'), { target: { value: 'short' } });

    expect(screen.getByText('密码需 8–72 个 UTF-8 字节，当前为 5 字节。')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: '登录' })).toBeDisabled();
  });

  it('keeps the draft when the settings page is opened and closed', async () => {
    render(<App bridge={createFakeBridge({
      ...disconnectedState,
      connection: { phase: 'connected', statusText: '已连接', retryable: false },
      navigation: { page: 'workspace', activeConversation: { kind: 'room', id: 'lobby', title: 'lobby' } }
    })} />);

    fireEvent.change(screen.getByLabelText('消息输入框'), { target: { value: 'half a thought' } });
    fireEvent.click(screen.getByRole('button', { name: '设置' }));
    fireEvent.click(await screen.findByRole('button', { name: '返回聊天' }));

    expect(screen.getByLabelText('消息输入框')).toHaveValue('half a thought');
  });

  it('keeps a selected host through a scan round that does not report it', () => {
    vi.useFakeTimers();
    try {
      const host = {
        id: 'a'.repeat(64), hostName: 'Alice PC', serverIp: '192.168.8.23', serverPort: 8888,
        fingerprintSha256: 'a'.repeat(64), known: false
      };
      const bridge = createFakeBridge({ ...disconnectedState, lanDiscovery: { scanning: false, hosts: [host] } });
      render(<App bridge={bridge} />);
      fireEvent.click(screen.getByRole('button', { name: 'lan-mode' }));
      fireEvent.click(screen.getByRole('button', { name: 'guest-mode' }));
      fireEvent.click(screen.getByRole('button', { name: 'select-lan-host-Alice PC' }));

      act(() => { bridge.publish({ ...disconnectedState, lanDiscovery: { scanning: true, hosts: [] } }); });

      expect(screen.getByText('暂时没有收到房主广播，正在重新搜索；核对中的选择会保留片刻。')).toBeInTheDocument();
      expect(screen.getByRole('button', { name: 'one-click-join' })).toBeInTheDocument();

      act(() => { vi.advanceTimersByTime(10_100); });

      expect(screen.queryByRole('button', { name: 'one-click-join' })).not.toBeInTheDocument();
      expect(screen.getByRole('button', { name: 'connect-session' })).toBeInTheDocument();
    } finally {
      vi.useRealTimers();
    }
  });

  it('displays room presence as a toast instead of a chat message', async () => {
    const bridge = createFakeBridge({
      ...disconnectedState,
      connection: { phase: 'connected', statusText: '已连接', retryable: false },
      navigation: { page: 'workspace', activeConversation: { kind: 'room', id: 'lobby', title: 'lobby' } }
    });
    render(<App bridge={bridge} />);

    const message = 'Bob#B002 joined the chat';
    act(() => bridge.publishPresence(message));

    expect((await screen.findByText(message)).closest('[data-sonner-toast]')).not.toBeNull();
    expect(within(screen.getByRole('region', { name: '聊天' })).queryByText(message)).not.toBeInTheDocument();
  });

  it('shows two primary dual-mode cards upfront and folds remote and tunnel modes under 更多连接方式', () => {
    render(<App bridge={createFakeBridge(disconnectedState)} />);

    expect(screen.getByRole('button', { name: 'online-mode' })).toBeEnabled();
    expect(screen.getByRole('button', { name: 'lan-mode' })).toBeEnabled();
    expect(screen.queryByRole('button', { name: 'remote-mode' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'tunnel-mode' })).not.toBeInTheDocument();

    const more = screen.getByRole('button', { name: /更多连接方式/ });
    expect(more).toHaveAttribute('aria-expanded', 'false');
    fireEvent.click(more);
    expect(more).toHaveAttribute('aria-expanded', 'true');
    expect(screen.getByRole('button', { name: 'remote-mode' })).toBeEnabled();
    expect(screen.getByRole('button', { name: 'tunnel-mode' })).toBeEnabled();
  });

  it('remembers last chosen mode, supports switching anytime, and shows mode pill in workspace', async () => {
    const bridge = createFakeBridge(disconnectedState);
    const { unmount } = render(<App bridge={bridge} />);

    fireEvent.click(screen.getByRole('button', { name: 'online-mode' }));
    expect(localStorage.getItem('letschat.lastMode')).toBe('online');
    expect(bridge.commands.at(-1)).toMatchObject({ type: 'session.setMode', payload: { mode: 'online' } });
    unmount();

    // Next open remembers online mode and allows switching back to LAN or mode hub.
    const bridge2 = createFakeBridge({ ...disconnectedState, edition: 'online' });
    render(<App bridge={bridge2} />);
    expect(screen.getByRole('heading', { name: '登录' })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: '切换到局域网聊天' }));
    expect(screen.getByRole('heading', { name: '局域网聊天' })).toBeInTheDocument();

    // Connected workspace shows mode pill and allows switching modes.
    act(() => {
      bridge2.publish({
        ...disconnectedState,
        edition: 'lan',
        sessionRole: 'lan-host',
        identity: { displayName: 'Alice', userCode: 'A001', admin: true },
        connection: { phase: 'connected', statusText: '已连接', retryable: false },
        navigation: { page: 'workspace', activeConversation: { kind: 'room', id: 'lobby', title: 'lobby' } }
      });
    });
    const pill = await screen.findByTestId('mode-pill');
    expect(pill).toHaveTextContent('局域网 · 房主');
    fireEvent.keyDown(pill, { key: 'Enter' });
    fireEvent.click(await screen.findByRole('menuitem', { name: '切换到在线模式' }));
    expect(bridge2.commands.at(-1)).toMatchObject({ type: 'session.setMode', payload: { mode: 'online' } });
  });

  it('disables only local hosting when host binary is missing or port is busy and shows step progress when hosting', () => {
    const bridge = createFakeBridge({
      ...disconnectedState,
      hostDefaults: {
        available: false,
        serverMissing: true,
        reason: '未找到本地房主引擎 lan-chat-server.exe，仅禁用创建本地聊天室'
      }
    });
    render(<App bridge={bridge} />);
    fireEvent.click(screen.getByRole('button', { name: 'lan-mode' }));

    expect(screen.getByRole('button', { name: 'local-host-mode' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'guest-mode' })).toBeEnabled();
    expect(screen.getByRole('button', { name: '切换到在线账号登录' })).toBeEnabled();
    expect(screen.getAllByText(/未找到本地房主引擎/).length).toBeGreaterThan(0);
    cleanup();
    localStorage.clear();

    const hostBridge = createFakeBridge({
      ...disconnectedState,
      connection: { phase: 'connecting', statusText: '正在校验证书…', retryable: false }
    });
    render(<App bridge={hostBridge} />);
    fireEvent.click(screen.getByRole('button', { name: 'lan-mode' }));
    fireEvent.click(screen.getByRole('button', { name: 'local-host-mode' }));
    const stepper = screen.getByRole('list', { name: '本地服务启动步骤' });
    expect(stepper).toHaveTextContent('启动本地服务');
    expect(stepper).toHaveTextContent('校验证书');
    expect(stepper).toHaveTextContent('进入大厅');
  });

  it('opens the guest form with a guest identity and dispatches a remote connection', () => {
    const bridge = createFakeBridge(disconnectedState);
    render(<App bridge={bridge} />);
    fireEvent.click(screen.getByRole('button', { name: 'lan-mode' }));
    fireEvent.click(screen.getByRole('button', { name: 'guest-mode' }));

    expect(screen.getByDisplayValue('Bob')).toBeInTheDocument();
    expect(screen.getByDisplayValue('B001')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'connect-session' }));

    expect(bridge.commands.at(-1)).toMatchObject({
      type: 'session.connectRemote',
      payload: { serverIp: '127.0.0.1', serverPort: 8888, username: 'Bob', userCode: 'B001' }
    });
  });

  it('opens a TCP tunnel profile without exposing tunnel secrets', () => {
    const certificateFile = 'C:/chat/certs/host.crt';
    const bridge = createFakeBridge({ ...disconnectedState, savedConnection: { ...disconnectedState.savedConnection, caFile: certificateFile } });
    render(<App bridge={bridge} />);
    fireEvent.click(screen.getByRole('button', { name: /更多连接方式/ }));
    fireEvent.click(screen.getByRole('button', { name: 'tunnel-mode' }));

    expect(screen.getByRole('heading', { name: '通过 TCP 隧道加入' })).toBeInTheDocument();
    expect(screen.getByLabelText('隧道地址')).toBeInTheDocument();
    expect(screen.getByLabelText('端口')).toBeInTheDocument();
    expect(screen.getByText('host.crt')).toBeInTheDocument();
    expect(screen.queryByDisplayValue(certificateFile)).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: '选择公开证书' }));
    expect(bridge.commands.at(-1)).toMatchObject({ type: 'session.chooseCertificate', payload: {} });
    expect(screen.queryByLabelText(/令牌|Token|私钥/)).not.toBeInTheDocument();
  });

  it('uses localhost as the certificate identity for a TCP tunnel endpoint', () => {
    const bridge = createFakeBridge(disconnectedState);
    render(<App bridge={bridge} />);
    fireEvent.click(screen.getByRole('button', { name: /更多连接方式/ }));
    fireEvent.click(screen.getByRole('button', { name: 'tunnel-mode' }));
    fireEvent.change(screen.getByLabelText('隧道地址'), { target: { value: 'frp-bus.com' } });
    fireEvent.change(screen.getByLabelText('端口'), { target: { value: '50440' } });
    fireEvent.click(screen.getByRole('button', { name: 'connect-session' }));

    expect(bridge.commands.at(-1)).toMatchObject({
      type: 'session.connectRemote',
      payload: { serverIp: 'frp-bus.com', serverPort: 50440, tlsServerName: 'localhost' }
    });
  });

  it('keeps automatically scanning for virtual-LAN hosts while the guest page is open', () => {
    vi.useFakeTimers();
    try {
      const bridge = createFakeBridge(disconnectedState);
      render(<App bridge={bridge} />);
      fireEvent.click(screen.getByRole('button', { name: 'lan-mode' }));
      fireEvent.click(screen.getByRole('button', { name: 'guest-mode' }));

      expect(bridge.commands.filter((command) => command.type === 'session.discoverLanHosts')).toHaveLength(1);

      act(() => { vi.advanceTimersByTime(3000); });

      expect(bridge.commands.filter((command) => command.type === 'session.discoverLanHosts')).toHaveLength(2);
    } finally {
      vi.useRealTimers();
    }
  });

  it('identifies virtual-LAN discovery in the guest flow', () => {
    render(<App bridge={createFakeBridge(disconnectedState)} />);
    fireEvent.click(screen.getByRole('button', { name: 'lan-mode' }));
    fireEvent.click(screen.getByRole('button', { name: 'guest-mode' }));

    expect(screen.getByText('自动发现同一局域网或虚拟局域网内的房主')).toBeInTheDocument();
  });

  it('joins a discovered LAN host without exposing an IP or certificate path', () => {
    const bridge = createFakeBridge({
      ...disconnectedState,
      lanDiscovery: {
        scanning: false,
        hosts: [{
          id: 'a'.repeat(64), hostName: 'Alice PC', serverIp: '192.168.8.23', serverPort: 8888,
          fingerprintSha256: 'a'.repeat(64), known: false
        }]
      }
    });
    render(<App bridge={bridge} />);
    fireEvent.click(screen.getByRole('button', { name: 'lan-mode' }));
    fireEvent.click(screen.getByRole('button', { name: 'guest-mode' }));
    fireEvent.click(screen.getByRole('button', { name: 'select-lan-host-Alice PC' }));
    fireEvent.click(screen.getByRole('checkbox'));

    fireEvent.click(screen.getByRole('button', { name: 'one-click-join' }));

    expect(bridge.commands.at(-1)).toMatchObject({
      type: 'session.connectDiscoveredHost',
      payload: { hostId: 'a'.repeat(64), username: 'Bob', userCode: 'B001', fingerprintSha256: 'a'.repeat(64) }
    });
  });

  it('requires a password and submits only the three host credentials', () => {
    const bridge = createFakeBridge(disconnectedState);
    render(<App bridge={bridge} />);
    fireEvent.click(screen.getByRole('button', { name: 'lan-mode' }));
    fireEvent.click(screen.getByRole('button', { name: 'local-host-mode' }));

    const password = screen.getByLabelText('密码');
    const form = password.closest('form')!;
    expect(form.querySelectorAll('input')).toHaveLength(3);
    expect(password).toHaveAttribute('type', 'password');
    expect(password).toBeRequired();

    const start = screen.getByRole('button', { name: 'start-local-host' });
    fireEvent.click(start);
    expect(bridge.commands.some((command) => command.type === 'session.connectLocalHost')).toBe(false);

    fireEvent.change(password, { target: { value: 'test-host-password' } });
    fireEvent.click(start);
    expect(bridge.commands.find((command) => command.type === 'session.connectLocalHost')?.payload).toEqual({
      username: 'Alice', userCode: 'A001', password: 'test-host-password'
    });
  });

  it('switches to the workspace when the bridge publishes a connected state', async () => {
    const bridge = createFakeBridge(disconnectedState);
    render(<App bridge={bridge} />);

    bridge.publish({
      ...disconnectedState,
      connection: { phase: 'connected', statusText: '已连接', retryable: false },
      navigation: { page: 'workspace', activeConversation: { kind: 'room', id: 'lobby', title: 'lobby' } }
    });

    await waitFor(() => expect(screen.getByRole('heading', { name: '# lobby' })).toBeInTheDocument());
    expect(screen.getByTestId('identity-card')).toHaveTextContent('Alice #A001');

    fireEvent.click(screen.getByRole('button', { name: '设置' }));
    expect(await screen.findByRole('heading', { name: '设置' })).toBeInTheDocument();
  });

  it('offers a system/light/dark theme switch that drives data-theme', async () => {
    localStorage.clear();
    document.documentElement.removeAttribute('data-theme');
    const bridge = createFakeBridge({
      ...disconnectedState,
      connection: { phase: 'connected', statusText: '已连接', retryable: false },
      navigation: { page: 'workspace', activeConversation: { kind: 'room', id: 'lobby', title: 'lobby' } }
    });
    render(<App bridge={bridge} />);
    await waitFor(() => expect(screen.getByRole('button', { name: '设置' })).toBeInTheDocument());
    expect(document.documentElement.dataset.theme).toBe('light');
    fireEvent.click(screen.getByRole('button', { name: '设置' }));
    fireEvent.click(await screen.findByRole('button', { name: '外观' }));

    const themes = screen.getByRole('radiogroup', { name: '外观主题' });
    expect(within(themes).getByRole('radio', { name: '跟随系统' })).toHaveAttribute('aria-checked', 'true');
    fireEvent.click(within(themes).getByRole('radio', { name: '深色' }));

    await waitFor(() => expect(document.documentElement.dataset.theme).toBe('dark'));
    expect(within(themes).getByRole('radio', { name: '深色' })).toHaveAttribute('aria-checked', 'true');
    expect(JSON.parse(localStorage.getItem('lan-chat.settings') ?? '{}').theme).toBe('dark');
  });

  it('persists the send-time setting from the settings page', async () => {
    localStorage.clear();
    const bridge = createFakeBridge({
      ...disconnectedState,
      connection: { phase: 'connected', statusText: '已连接', retryable: false },
      navigation: { page: 'workspace', activeConversation: { kind: 'room', id: 'lobby', title: 'lobby' } }
    });
    render(<App bridge={bridge} />);
    await waitFor(() => expect(screen.getByRole('button', { name: '设置' })).toBeInTheDocument());
    fireEvent.click(screen.getByRole('button', { name: '设置' }));
    fireEvent.click(await screen.findByRole('button', { name: '外观' }));
    const sendTime = screen.getByRole('switch', { name: '显示发送时间' });
    expect(sendTime).toHaveAttribute('aria-checked', 'true');
    fireEvent.click(sendTime);

    expect(localStorage.getItem('lan-chat.showSendTime')).toBe('false');
    expect(screen.getByRole('switch', { name: '显示发送时间' })).toHaveAttribute('aria-checked', 'false');
  });

  it('shows the LAN connection mode and endpoint in settings', async () => {
    const bridge = createFakeBridge({
      ...disconnectedState,
      connection: { phase: 'connected', statusText: '已连接', retryable: false },
      navigation: { page: 'workspace', activeConversation: { kind: 'room', id: 'lobby', title: 'lobby' } }
    });
    render(<App bridge={bridge} />);
    await waitFor(() => expect(screen.getByRole('button', { name: '设置' })).toBeInTheDocument());
    fireEvent.click(screen.getByRole('button', { name: '设置' }));

    expect(await screen.findByText('局域网')).toBeInTheDocument();
    expect(screen.getByText('127.0.0.1:8888')).toBeInTheDocument();
  });

  it('syncs the AstrBot OpenAPI key with the account and sends the model API key only to AstrBot', async () => {
    const bridge = createFakeBridge({
      ...disconnectedState,
      edition: 'online',
      connection: { phase: 'connected', statusText: '已连接', retryable: false },
      navigation: { page: 'workspace' }
    });
    const settings = { endpoint: 'https://bot.example.com', source_id: 'source', provider_id: 'model', persona_id: 'persona' };
    const listeners = new Set<(result: CommandResult) => void>();
    vi.spyOn(bridge, 'subscribeCommandResult').mockImplementation((listener) => {
      listeners.add(listener);
      return () => { listeners.delete(listener); };
    });
    const dispatch = vi.spyOn(bridge, 'dispatch').mockImplementation((command) => {
      queueMicrotask(() => listeners.forEach((listener) => listener({
        id: command.id, ok: true, botSettings: { revision: 3, settings, openapiKey: 'test-openapi-key' }
      })));
    });
    const invoke = vi.fn(async (_command: string, args: { operation: string }) => {
      if (args.operation === 'list') return ['default', 'persona', 'xiaojingyu'];
      return args.operation === 'read' ? { api_base: 'https://model.example.com/v1' } : null;
    });
    tauri.isTauri.mockReturnValue(true);
    tauri.invoke.mockImplementation((command, args) => invoke(command, args as { operation: string }));
    try {
      render(<App bridge={bridge} />);
      fireEvent.click(await screen.findByRole('button', { name: '设置' }));
      fireEvent.click(await screen.findByRole('button', { name: '机器人' }));
      await screen.findByText('账号设置已同步');
      expect(screen.getByLabelText('AstrBot 地址')).toHaveValue(settings.endpoint);
      expect(screen.getByLabelText('AstrBot OpenAPI Key')).toHaveValue('test-openapi-key');
      const source = within(screen.getByRole('form', { name: '模型源' }));
      fireEvent.click(source.getByRole('button', { name: '读取配置' }));
      const apiKey = await source.findByLabelText('模型 API Key');
      expect(apiKey).toHaveValue('');
      fireEvent.change(apiKey, { target: { value: 'test-model-key' } });
      fireEvent.click(source.getByRole('button', { name: '保存到 AstrBot' }));
      await source.findByText('已保存到 AstrBot');
      expect(invoke).toHaveBeenLastCalledWith('astrbot_settings', expect.objectContaining({
        token: 'test-openapi-key', operation: 'save', fields: expect.objectContaining({ api_key: 'test-model-key' })
      }));
      fireEvent.click(screen.getByRole('button', { name: '保存到账号' }));
      expect(dispatch).toHaveBeenLastCalledWith(expect.objectContaining({
        type: 'botSettings.save', payload: { revision: 3, content: JSON.stringify(settings), openapiKey: 'test-openapi-key' }
      }));
      await screen.findByText('账号设置已同步');
      const persona = within(screen.getByRole('form', { name: '人格' }));
      const list = persona.getByRole('button', { name: '读取列表' });
      expect(persona.getByLabelText('人格编号')).toHaveValue('persona');
      fireEvent.keyDown(list, { key: 'ArrowDown' });
      const menu = within(await screen.findByRole('menu'));
      expect(await menu.findByRole('menuitem', { name: 'default' })).toBeVisible();
      expect(menu.getByRole('menuitem', { name: 'persona，当前编号' })).toBeVisible();
      fireEvent.click(menu.getByRole('menuitem', { name: 'xiaojingyu' }));
      expect(persona.getByLabelText('人格编号')).toHaveValue('xiaojingyu');
      fireEvent.change(screen.getByLabelText('AstrBot 地址'), { target: { value: 'https://other.example.com' } });
      expect(screen.getByLabelText('AstrBot OpenAPI Key')).toHaveValue('');
    } finally {
      tauri.isTauri.mockReturnValue(false);
      tauri.invoke.mockReset();
    }
  });

  it('reads, saves and deletes account personas, and shows server errors', async () => {
    const bridge = createFakeBridge({
      ...disconnectedState,
      edition: 'online',
      botPersonaSync: true,
      connection: { phase: 'connected', statusText: '已连接', retryable: false },
      navigation: { page: 'workspace' }
    });
    const persona = { persona_id: '工作助手', bot_user_code: 'botaa', system_prompt: '你好', custom_error_message: '' };
    const listeners = new Set<(result: CommandResult) => void>();
    vi.spyOn(bridge, 'subscribeCommandResult').mockImplementation((listener) => {
      listeners.add(listener);
      return () => { listeners.delete(listener); };
    });
    const dispatch = vi.spyOn(bridge, 'dispatch').mockImplementation((command) => {
      const reply: Record<string, Partial<CommandResult>> = {
        'botSettings.get': { ok: true, botSettings: { revision: 1, settings: { endpoint: '', source_id: '', provider_id: '', persona_id: '' } } },
        'botPersona.list': { ok: true, botPersona: { personas: [{ persona_id: '工作助手', bot_user_code: 'botaa', revision: 4 }] } },
        'botPersona.get': { ok: true, botPersona: { revision: 4, persona } },
        'botPersona.save': { ok: false, error: { code: 'command_failed', message: '人格不存在或已在其他设备更新，请重新读取账号人格', source: 'controller', retryable: false } },
        'botPersona.delete': { ok: true, botPersona: { revision: 0 } }
      };
      queueMicrotask(() => listeners.forEach((listener) => listener({ id: command.id, ok: false, ...reply[command.type] })));
    });
    render(<App bridge={bridge} />);
    fireEvent.click(await screen.findByRole('button', { name: '设置' }));
    fireEvent.click(await screen.findByRole('button', { name: '机器人' }));
    const form = within(await screen.findByRole('form', { name: '账号人格' }));
    expect(form.getByRole('button', { name: '从账号删除人格' })).toBeDisabled();
    fireEvent.keyDown(form.getByRole('button', { name: '读取列表' }), { key: 'ArrowDown' });
    fireEvent.click(await within(await screen.findByRole('menu')).findByRole('menuitem', { name: '工作助手（机器人 botaa）' }));
    await waitFor(() => expect(form.getByLabelText('系统提示词')).toHaveValue('你好'));

    // 改成别的编号后删除不可用；改回原编号后仍按已读版本保存。
    fireEvent.change(form.getByLabelText('人格编号'), { target: { value: '别的' } });
    expect(form.getByRole('button', { name: '从账号删除人格' })).toBeDisabled();
    fireEvent.change(form.getByLabelText('人格编号'), { target: { value: '工作助手' } });
    fireEvent.click(form.getByRole('button', { name: '保存人格到账号' }));
    expect(dispatch).toHaveBeenLastCalledWith(expect.objectContaining({
      type: 'botPersona.save', payload: { revision: 4, content: JSON.stringify(persona) }
    }));
    expect(await form.findByText(/已在其他设备更新/)).toBeVisible();

    fireEvent.click(form.getByRole('button', { name: '从账号删除人格' }));
    expect(dispatch).not.toHaveBeenCalledWith(expect.objectContaining({ type: 'botPersona.delete' }));
    fireEvent.click(form.getByRole('button', { name: '确认删除' }));
    expect(dispatch).toHaveBeenLastCalledWith(expect.objectContaining({
      type: 'botPersona.delete', payload: { content: JSON.stringify({ persona_id: '工作助手' }) }
    }));
    await waitFor(() => expect(form.getByLabelText('人格编号')).toHaveValue(''));
  });

  it('shows performance and graphics status and dispatches performance mode changes', async () => {
    const bridge = createFakeBridge({
      ...disconnectedState,
      connection: { phase: 'connected', statusText: '已连接', retryable: false },
      navigation: { page: 'workspace', activeConversation: { kind: 'room', id: 'lobby', title: 'lobby' } },
      performance: {
        mode: 'Balanced', effectiveMode: 'Balanced', effectsEnabled: true,
        animationsEnabled: true, gradientsEnabled: true, animationDurationScale: 0.75,
        observedFrameCount: 24, observedFps: 60, observedP95FrameMs: 16.67,
        observedMaxFrameMs: 22, automaticReason: 'manual-selection'
      },
      graphics: {
        graphicsApi: 'Direct3D 11 / RHI', renderer: 'Unknown', vendor: 'Unknown',
        hardwareAcceleration: true, softwareRendering: false, refreshRate: 60,
        dpi: 96, resolution: '1920 × 1080'
      }
    });
    render(<App bridge={bridge} />);
    await waitFor(() => expect(screen.getByRole('button', { name: '设置' })).toBeInTheDocument());
    fireEvent.click(screen.getByRole('button', { name: '设置' }));
    fireEvent.click(await screen.findByRole('button', { name: '外观' }));

    expect(screen.getByText('Direct3D 11 / RHI')).toBeInTheDocument();
    expect(screen.getByText('60.0 FPS')).toBeInTheDocument();
    const performanceMode = screen.getByRole('combobox', { name: '性能等级' });
    expect(performanceMode).toHaveTextContent('均衡');
    fireEvent.keyDown(performanceMode, { key: 'Enter' });
    fireEvent.click(await screen.findByRole('option', { name: '省电' }));

    expect(bridge.commands.at(-1)).toMatchObject({
      type: 'settings.setPerformanceMode',
      payload: { mode: 'Power Saving' }
    });
  });

  it('keeps the settings content in its own scroll container and dispatches connection log changes', async () => {
    const bridge = createFakeBridge({
      ...disconnectedState,
      connection: { phase: 'connected', statusText: '已连接', retryable: false },
      navigation: { page: 'workspace', activeConversation: { kind: 'room', id: 'lobby', title: 'lobby' } },
      diagnostics: { enabled: true }
    } as BridgeState);
    render(<App bridge={bridge} />);
    await waitFor(() => expect(screen.getByRole('button', { name: '设置' })).toBeInTheDocument());
    fireEvent.click(screen.getByRole('button', { name: '设置' }));

    expect(screen.getByTestId('settings-scroll-container')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: '隐私与安全' }));
    expect(screen.queryByText('日志目录')).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('switch', { name: '记录连接日志' }));
    expect(bridge.commands.at(-1)).toMatchObject({
      type: 'settings.setConnectionLogging',
      payload: { enabled: false }
    });
  });
  it('applies color card, message size and bubble radius presets from the appearance settings', async () => {
    localStorage.clear();
    const bridge = createFakeBridge({
      ...disconnectedState,
      connection: { phase: 'connected', statusText: '已连接', retryable: false },
      navigation: { page: 'workspace', activeConversation: { kind: 'room', id: 'lobby', title: 'lobby' } }
    });
    render(<App bridge={bridge} />);
    await waitFor(() => expect(document.documentElement.dataset.accent).toBe('orange'));
    expect(document.documentElement.dataset.card).toBe('terracotta');
    fireEvent.click(screen.getByRole('button', { name: '设置' }));
    fireEvent.click(screen.getByRole('button', { name: '外观' }));

    fireEvent.click(within(screen.getByRole('radiogroup', { name: '主题色' })).getByRole('radio', { name: '暮色' }));
    fireEvent.click(within(screen.getByRole('radiogroup', { name: '消息字号' })).getByRole('radio', { name: '大' }));
    fireEvent.click(within(screen.getByRole('radiogroup', { name: '气泡圆角' })).getByRole('radio', { name: '小圆角' }));

    await waitFor(() => expect(document.documentElement.dataset.accent).toBe('violet'));
    expect(document.documentElement.dataset.card).toBe('dusk');
    expect(document.documentElement.dataset.messageSize).toBe('large');
    expect(document.documentElement.dataset.bubbleRadius).toBe('small');
    expect(JSON.parse(localStorage.getItem('lan-chat.settings') ?? '{}')).toMatchObject({ card: 'dusk', accent: 'violet', messageSize: 'large', bubbleRadius: 'small' });
  });

  it('persists desktop notification settings and returns to the chat', async () => {
    const bridge = createFakeBridge({
      ...disconnectedState,
      connection: { phase: 'connected', statusText: '已连接', retryable: false },
      navigation: { page: 'workspace', activeConversation: { kind: 'room', id: 'lobby', title: 'lobby' } }
    });
    render(<App bridge={bridge} />);
    await waitFor(() => expect(screen.getByRole('button', { name: '设置' })).toBeInTheDocument());
    fireEvent.click(screen.getByRole('button', { name: '设置' }));
    fireEvent.click(screen.getByRole('button', { name: '通知' }));
    const master = screen.getByRole('switch', { name: '桌面通知' });
    expect(master).toHaveAttribute('aria-checked', 'true');
    fireEvent.click(master);
    expect(master).toHaveAttribute('aria-checked', 'false');

    fireEvent.click(screen.getByRole('button', { name: '返回聊天' }));
    expect(screen.getByRole('heading', { name: '# lobby' })).toBeInTheDocument();
  });

  it('places the online sign-out button inside a dedicated danger zone', async () => {
    const bridge = createFakeBridge({
      ...disconnectedState,
      edition: 'online',
      connection: { phase: 'connected', statusText: '已连接', retryable: false },
      navigation: { page: 'workspace' }
    });
    render(<App bridge={bridge} />);
    fireEvent.click(await screen.findByRole('button', { name: '设置' }));

    const dangerZone = screen.getByRole('region', { name: '危险操作' });
    const signOut = within(dangerZone).getByRole('button', { name: '退出登录' });
    fireEvent.click(signOut);
    expect(bridge.commands.at(-1)).toMatchObject({ type: 'session.disconnect', payload: {} });
  });

  it('silently checks updates after startup delay, pops dialog on newer version, suppresses dismissed version, and re-prompts on higher version', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'Date'] });
    try {
      localStorage.setItem('lan-chat.releaseSeen', currentRelease.version);
      localStorage.setItem('lan-chat.settings', JSON.stringify({ updateSource: 'mirror' }));
      tauri.isTauri.mockReturnValue(true);
      tauri.invoke
        .mockResolvedValueOnce({
          version: '2.0.2',
          notes: '- 修复群聊兼容性',
          date: '2026-12-06T00:00:00Z',
          size: 2 * 1048576,
          installed: true,
          portableUrl: 'https://example.test/LetsChat-2.0.2.zip',
          source: 'mirror'
        })
        .mockResolvedValueOnce({
          version: '2.0.2',
          notes: '- 修复群聊兼容性',
          date: '2026-12-06T00:00:00Z',
          size: 2 * 1048576,
          installed: true,
          portableUrl: 'https://example.test/LetsChat-2.0.2.zip',
          source: 'mirror'
        })
        .mockResolvedValueOnce({
          version: '2.0.3',
          notes: '- 新增更快的同步体验',
          date: '2026-12-07T00:00:00Z',
          size: 2 * 1048576,
          installed: true,
          portableUrl: 'https://example.test/LetsChat-2.0.3.zip',
          source: 'mirror'
        });

      render(<App bridge={createFakeBridge(disconnectedState)} />);

      // Before startup delay (2.5s), no check has been triggered yet.
      expect(tauri.invoke).not.toHaveBeenCalledWith('check_desktop_update', expect.anything());

      await act(async () => {
        await vi.advanceTimersByTimeAsync(2_600);
      });

      expect(tauri.invoke).toHaveBeenCalledWith('check_desktop_update', { source: 'mirror' });
      expect(screen.getByRole('dialog')).toHaveTextContent('发现新版本 v2.0.2');

      // Dismiss v2.0.2 for this session.
      fireEvent.click(screen.getByRole('button', { name: '稍后提醒' }));
      await act(async () => {
        await vi.advanceTimersByTimeAsync(250);
      });
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();

      // After 6 hours of suspend + focus resume, same version 2.0.2 must NOT re-open the dialog.
      vi.setSystemTime(Date.now() + 6 * 60 * 60 * 1000 + 1_000);
      await act(async () => {
        window.dispatchEvent(new Event('focus'));
        await Promise.resolve();
        await Promise.resolve();
      });
      expect(tauri.invoke).toHaveBeenCalledTimes(2);
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();

      // After another 6 hours, higher version 2.0.3 MUST re-open the dialog.
      vi.setSystemTime(Date.now() + 6 * 60 * 60 * 1000 + 1_000);
      await act(async () => {
        window.dispatchEvent(new Event('focus'));
        await Promise.resolve();
        await Promise.resolve();
      });
      expect(tauri.invoke).toHaveBeenCalledTimes(3);
      expect(screen.getByRole('dialog')).toHaveTextContent('发现新版本 v2.0.3');
    } finally {
      vi.useRealTimers();
    }
  });

  it('stays completely silent when automatic startup update check fails', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'Date'] });
    try {
      localStorage.setItem('lan-chat.releaseSeen', currentRelease.version);
      tauri.isTauri.mockReturnValue(true);
      tauri.invoke.mockRejectedValue(new Error('network timeout'));

      render(<App bridge={createFakeBridge(disconnectedState)} />);
      await act(async () => {
        await vi.advanceTimersByTimeAsync(3_000);
      });

      expect(tauri.invoke).toHaveBeenCalledWith('check_desktop_update', { source: 'github' });
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
      expect(screen.queryByText(/network timeout/)).not.toBeInTheDocument();
    } finally {
      vi.useRealTimers();
    }
  });

  it('re-opens the update dialog on manual check in Settings About even after dismissing the same version', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'Date'] });
    try {
      const release = {
        version: '2.0.2',
        notes: '- 优化更新弹窗',
        date: '2026-12-06T00:00:00Z',
        size: 3 * 1048576,
        installed: true,
        portableUrl: 'https://example.test/LetsChat-2.0.2.zip',
        source: 'github'
      };
      localStorage.setItem('lan-chat.releaseSeen', currentRelease.version);
      tauri.isTauri.mockReturnValue(true);
      tauri.invoke.mockResolvedValue(release);

      render(<App bridge={createFakeBridge({
        ...disconnectedState,
        connection: { phase: 'connected', statusText: '已连接', retryable: false },
        navigation: { page: 'workspace', activeConversation: { kind: 'room', id: 'lobby', title: 'lobby' } }
      })} />);

      await act(async () => {
        await vi.advanceTimersByTimeAsync(2_600);
      });
      expect(screen.getByRole('dialog')).toHaveTextContent('发现新版本 v2.0.2');

      fireEvent.click(screen.getByRole('button', { name: '稍后提醒' }));
      await act(async () => {
        await vi.advanceTimersByTimeAsync(250);
      });
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();

      fireEvent.click(screen.getByRole('button', { name: '设置' }));
      fireEvent.click(screen.getByRole('button', { name: '关于' }));
      fireEvent.click(screen.getByRole('button', { name: '检查更新' }));

      await act(async () => {
        await vi.advanceTimersByTimeAsync(50);
      });
      expect(screen.getByRole('dialog')).toHaveTextContent('发现新版本 v2.0.2');
    } finally {
      vi.useRealTimers();
    }
  });

  it('silently falls back to the alternate update source on startup and retries once back online', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'Date'] });
    try {
      const mirrorRelease = {
        version: '2.0.4',
        notes: '- 镜像源回退恢复',
        date: '2026-12-06T00:00:00Z',
        size: 3 * 1048576,
        installed: true,
        portableUrl: 'https://mirror.example.test/LetsChat-Windows-x64.zip',
        source: 'mirror'
      };
      localStorage.setItem('lan-chat.releaseSeen', currentRelease.version);
      tauri.isTauri.mockReturnValue(true);
      tauri.invoke.mockImplementation(async (cmd: string, args?: unknown) => {
        if (cmd === 'check_desktop_update') {
          const src = (args as { source?: string } | undefined)?.source;
          if (src === 'github') throw new Error('github timeout');
          return mirrorRelease;
        }
        return null;
      });

      const { unmount } = render(<App bridge={createFakeBridge(disconnectedState)} />);
      await act(async () => {
        await vi.advanceTimersByTimeAsync(2_600);
      });

      expect(tauri.invoke).toHaveBeenCalledWith('check_desktop_update', { source: 'github' });
      expect(tauri.invoke).toHaveBeenCalledWith('check_desktop_update', { source: 'mirror' });
      expect(screen.getByRole('dialog')).toHaveTextContent('发现新版本 v2.0.4');
      unmount();

      // Offline on startup (both fail) -> silently retries on window 'online'.
      tauri.invoke.mockReset();
      let calls = 0;
      tauri.invoke.mockImplementation(async (cmd: string) => {
        if (cmd === 'check_desktop_update') {
          calls += 1;
          if (calls <= 2) throw new Error('offline');
          return mirrorRelease;
        }
        return null;
      });
      render(<App bridge={createFakeBridge(disconnectedState)} />);
      await act(async () => {
        await vi.advanceTimersByTimeAsync(2_600);
      });
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();

      await act(async () => {
        window.dispatchEvent(new Event('online'));
        await Promise.resolve();
        await Promise.resolve();
      });
      expect(screen.getByRole('dialog')).toHaveTextContent('发现新版本 v2.0.4');
    } finally {
      vi.useRealTimers();
    }
  });
});
