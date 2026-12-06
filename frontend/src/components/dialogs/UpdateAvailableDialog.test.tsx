import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import type { DesktopUpdate } from '../../app/runtimeBridge';
import { UpdateAvailableDialog } from './UpdateAvailableDialog';

function createUpdate(patch: Partial<DesktopUpdate> = {}): DesktopUpdate {
  return {
    version: '2.0.2',
    notes: '- 修复群聊发送兼容旧服务端\n- 优化新版本更新弹窗体验',
    date: '2026-12-06T00:00:00Z',
    size: 4 * 1048576,
    installed: true,
    portableUrl: 'https://example.test/LetsChat-Windows-x64.zip',
    source: 'github',
    ...patch
  };
}

function createApi() {
  let progressListener: ((received: number) => void) | undefined;
  return {
    emitProgress(received: number) {
      progressListener?.(received);
    },
    api: {
      check: vi.fn<(_source: 'github' | 'mirror') => Promise<DesktopUpdate | null>>(),
      download: vi.fn<(_version: string) => Promise<void>>(),
      install: vi.fn<(_version: string) => Promise<void>>(),
      progress: vi.fn(async (listener: (received: number) => void) => {
        progressListener = listener;
        return () => {
          progressListener = undefined;
        };
      }),
      openZip: vi.fn<(_url: string) => Promise<void>>()
    }
  };
}

describe('UpdateAvailableDialog', () => {
  beforeEach(() => {
    document.documentElement.dataset.effects = 'on';
  });

  afterEach(() => {
    cleanup();
    delete document.documentElement.dataset.effects;
  });

  it('renders clean version diff, release notes, and zero slogan copy with spring motion', () => {
    const { api } = createApi();
    render(
      <UpdateAvailableDialog
        open
        update={createUpdate()}
        currentVersion="2.0.1"
        source="github"
        onSourceChange={vi.fn()}
        onDismiss={vi.fn()}
        api={api}
      />
    );

    const dialog = screen.getByRole('dialog');
    expect(dialog).toHaveAttribute('data-motion-preset', 'spring');
    expect(dialog).toHaveTextContent('发现新版本 v2.0.2');
    expect(dialog).toHaveTextContent('当前 v2.0.1 → 最新 v2.0.2');
    expect(dialog).toHaveTextContent('修复群聊发送兼容旧服务端');
    expect(dialog).toHaveTextContent('优化新版本更新弹窗体验');
    expect(dialog).not.toHaveTextContent('双模合一');
    expect(dialog).not.toHaveTextContent('动效回归');
    expect(screen.getByRole('button', { name: '立即更新' })).toBeEnabled();
    expect(screen.getByRole('button', { name: '稍后提醒' })).toBeEnabled();
  });

  it('renders immediately in final state without spring delay when effects are disabled', () => {
    document.documentElement.dataset.effects = 'off';
    const { api } = createApi();
    render(
      <UpdateAvailableDialog
        open
        update={createUpdate()}
        currentVersion="2.0.1"
        source="github"
        onSourceChange={vi.fn()}
        onDismiss={vi.fn()}
        api={api}
      />
    );

    const dialog = screen.getByRole('dialog');
    expect(dialog).toHaveAttribute('data-motion-preset', 'instant');
    expect(dialog.querySelector('[data-update-note-item]')).toHaveAttribute('data-motion-instant', 'true');
  });

  it('switches in-place to download progress, signature verified status, and install action', async () => {
    const harness = createApi();
    let resolveDownload: (() => void) | undefined;
    harness.api.download.mockImplementation(() => new Promise<void>((resolve) => {
      resolveDownload = resolve;
    }));
    harness.api.install.mockResolvedValue(undefined);

    render(
      <UpdateAvailableDialog
        open
        update={createUpdate()}
        currentVersion="2.0.1"
        source="github"
        onSourceChange={vi.fn()}
        onDismiss={vi.fn()}
        api={harness.api}
      />
    );

    fireEvent.click(screen.getByRole('button', { name: '立即更新' }));
    await waitFor(() => expect(screen.getByRole('progressbar', { name: '更新下载进度' })).toBeInTheDocument());

    act(() => {
      harness.emitProgress(2 * 1048576);
    });
    expect(screen.getByText('50%')).toBeInTheDocument();
    expect(screen.getByText('2.0 / 4.0 MiB')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: '稍后提醒' })).toBeDisabled();

    await act(async () => {
      resolveDownload?.();
    });

    expect(await screen.findByRole('status')).toHaveTextContent('安装包已通过签名校验');
    const installButton = screen.getByRole('button', { name: '安装并重启' });
    fireEvent.click(installButton);
    await waitFor(() => expect(harness.api.install).toHaveBeenCalledWith('2.0.2'));
  });

  it('shows plain error copy and allows retrying after a failed download', async () => {
    const harness = createApi();
    harness.api.download
      .mockRejectedValueOnce('签名验证失败')
      .mockResolvedValueOnce(undefined);

    render(
      <UpdateAvailableDialog
        open
        update={createUpdate()}
        currentVersion="2.0.1"
        source="mirror"
        onSourceChange={vi.fn()}
        onDismiss={vi.fn()}
        api={harness.api}
      />
    );

    fireEvent.click(screen.getByRole('button', { name: '立即更新' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('签名验证失败');

    const retry = screen.getByRole('button', { name: '重试' });
    fireEvent.click(retry);
    expect(await screen.findByRole('status')).toHaveTextContent('安装包已通过签名校验');
    expect(harness.api.download).toHaveBeenCalledTimes(2);
  });

  it('lets the user switch update source and opens portable ZIP for portable copies', async () => {
    const harness = createApi();
    harness.api.openZip.mockResolvedValue(undefined);
    const onSourceChange = vi.fn();
    const onRecheckSource = vi.fn().mockResolvedValue(createUpdate({ installed: false, source: 'mirror' }));

    render(
      <UpdateAvailableDialog
        open
        update={createUpdate({ installed: false, source: 'github' })}
        currentVersion="2.0.1"
        source="github"
        onSourceChange={onSourceChange}
        onRecheckSource={onRecheckSource}
        onDismiss={vi.fn()}
        api={harness.api}
      />
    );

    fireEvent.click(screen.getByRole('radio', { name: '国内镜像源' }));
    expect(onSourceChange).toHaveBeenCalledWith('mirror');
    await waitFor(() => expect(onRecheckSource).toHaveBeenCalledWith('mirror'));

    fireEvent.click(screen.getByRole('button', { name: '下载新版便携 ZIP' }));
    await waitFor(() => expect(harness.api.openZip).toHaveBeenCalledWith('https://example.test/LetsChat-Windows-x64.zip'));
  });

  it('retries source recheck instead of downloading when switching source fails', async () => {
    const harness = createApi();
    const onSourceChange = vi.fn();
    const onRecheckSource = vi
      .fn()
      .mockRejectedValueOnce(new Error('镜像超时'))
      .mockResolvedValueOnce(createUpdate({ source: 'mirror' }));

    const { rerender } = render(
      <UpdateAvailableDialog
        open
        update={createUpdate({ source: 'github' })}
        currentVersion="2.0.1"
        source="github"
        onSourceChange={onSourceChange}
        onRecheckSource={onRecheckSource}
        onDismiss={vi.fn()}
        api={harness.api}
      />
    );

    fireEvent.click(screen.getByRole('radio', { name: '国内镜像源' }));
    rerender(
      <UpdateAvailableDialog
        open
        update={createUpdate({ source: 'github' })}
        currentVersion="2.0.1"
        source="mirror"
        onSourceChange={onSourceChange}
        onRecheckSource={onRecheckSource}
        onDismiss={vi.fn()}
        api={harness.api}
      />
    );
    expect(await screen.findByRole('alert')).toHaveTextContent('镜像超时');

    fireEvent.click(screen.getByRole('button', { name: '重试' }));
    await waitFor(() => expect(onRecheckSource).toHaveBeenCalledTimes(2));
    expect(harness.api.download).not.toHaveBeenCalled();
  });
});
