import { useEffect, useState } from 'react';
import { motion } from 'framer-motion';
import { CheckCircle2, Download, ExternalLink, RefreshCw, ShieldCheck } from 'lucide-react';

import type { DesktopUpdate, desktopUpdateRuntime } from '../../app/runtimeBridge';
import type { BridgeState } from '../../bridge/types';
import { currentRelease } from '../../changelog/releaseNotes';
import { LChatMark } from '../brand/LChatBrand';
import { Button } from '../ui/button';
import { SegmentedRadio } from '../ui/controls';
import { Dialog } from '../ui/dialog';
import { ease, useEffectsDisabled } from '../../lib/motion';
import type { UpdateSource } from '../../state/appSettings';

export type UpdateRuntimeApi = NonNullable<ReturnType<typeof desktopUpdateRuntime>>;

export type UpdateAvailableDialogProps = {
  open: boolean;
  update: DesktopUpdate | null;
  currentVersion?: string;
  edition?: BridgeState['edition'];
  source: UpdateSource;
  onSourceChange: (next: UpdateSource) => void;
  onRecheckSource?: (next: UpdateSource) => Promise<DesktopUpdate | null>;
  onDismiss: () => void;
  api?: UpdateRuntimeApi;
};

type DownloadPhase = 'idle' | 'switching' | 'downloading' | 'ready' | 'installing' | 'error';

const sourceOptions: { value: UpdateSource; label: string }[] = [
  { value: 'github', label: 'GitHub 官方源' },
  { value: 'mirror', label: '国内镜像源' }
];

function parseNoteLines(raw: string | null | undefined): string[] {
  if (!raw || !raw.trim()) return ['本次更新包含稳定性与体验优化。'];
  return raw
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line.length > 0)
    .map((line) => line.replace(/^[-*•]\s+/, ''));
}

function formatMiB(bytes: number): string {
  return (Math.max(0, bytes) / 1048576).toFixed(1);
}

/** Spring-animated modal shown automatically when a newer signed release is available. */
export function UpdateAvailableDialog({
  open,
  update,
  currentVersion = currentRelease.version,
  edition,
  source,
  onSourceChange,
  onRecheckSource,
  onDismiss,
  api
}: UpdateAvailableDialogProps) {
  const reduced = useEffectsDisabled();
  const [phase, setPhase] = useState<DownloadPhase>('idle');
  const [received, setReceived] = useState(0);
  const [error, setError] = useState('');
  const [errorAction, setErrorAction] = useState<'download' | 'switch' | null>(null);

  const version = update?.version ?? '';
  const [trackedVersion, setTrackedVersion] = useState(version);
  if (trackedVersion !== version) {
    setTrackedVersion(version);
    setPhase('idle');
    setReceived(0);
    setError('');
    setErrorAction(null);
  }

  useEffect(() => {
    if (!open && phase !== 'downloading' && phase !== 'installing') {
      setPhase('idle');
      setReceived(0);
      setError('');
      setErrorAction(null);
    }
  }, [open, phase]);

  if (!update) return null;

  const busy = phase === 'downloading' || phase === 'installing' || phase === 'switching';
  const noteItems = parseNoteLines(update.notes);
  const totalBytes = Math.max(1, update.size);
  const clampedReceived = Math.min(received, totalBytes);
  const percent = Math.min(100, Math.round((clampedReceived / totalBytes) * 100));
  const releaseDate = update.date ? update.date.slice(0, 10) : '';
  const subtitle = releaseDate
    ? `当前 v${currentVersion} → 最新 v${update.version} · ${releaseDate}`
    : `当前 v${currentVersion} → 最新 v${update.version}`;

  const recheckSelectedSource = async (target: UpdateSource) => {
    if (!onRecheckSource || busy) return;
    setError('');
    setErrorAction(null);
    setPhase('switching');
    try {
      await onRecheckSource(target);
      setPhase('idle');
    } catch (failure) {
      setError(String(failure));
      setErrorAction('switch');
      setPhase('error');
    }
  };

  const switchSource = async (next: UpdateSource) => {
    if (busy || next === source) return;
    onSourceChange(next);
    await recheckSelectedSource(next);
  };

  const startDownload = async () => {
    if (!api || busy) return;
    setError('');
    setErrorAction(null);
    setReceived(0);
    setPhase('downloading');
    let unlisten: (() => void) | undefined;
    try {
      unlisten = await api.progress((bytes) => setReceived(bytes));
      await api.download(update.version);
      setReceived(update.size);
      setPhase('ready');
    } catch (failure) {
      setError(String(failure));
      setErrorAction('download');
      setPhase('error');
    } finally {
      unlisten?.();
    }
  };

  const startInstall = async () => {
    if (!api || busy) return;
    setError('');
    setErrorAction(null);
    setPhase('installing');
    try {
      await api.install(update.version);
    } catch (failure) {
      setError(String(failure));
      setErrorAction('download');
      setPhase('error');
    }
  };

  const openPortable = async () => {
    if (!api || busy) return;
    setError('');
    setErrorAction(null);
    try {
      await api.openZip(update.portableUrl);
    } catch (failure) {
      setError(String(failure));
      setErrorAction('download');
      setPhase('error');
    }
  };

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => { if (!next && !busy) onDismiss(); }}
      title={`发现新版本 v${update.version}`}
      headerLeading={<LChatMark className="size-10 shrink-0" />}
      description={<span className="num">{subtitle}</span>}
      dismissible={!busy}
      motionPreset="spring"
      className="max-w-[460px]"
    >
      <div data-testid="update-available-dialog" className="flex flex-col gap-4">
        <section aria-label="更新说明" className="flex flex-col gap-2">
          <div className="flex items-center justify-between text-small text-ink-2">
            <h2 className="font-medium text-ink">更新说明</h2>
            <span className="num">{formatMiB(update.size)} MiB</span>
          </div>
          <div className="scroll-thin max-h-[200px] overflow-y-auto overscroll-contain rounded-md border border-divider bg-bg px-4 py-3">
            <ul className="flex flex-col gap-2">
              {noteItems.map((line, index) => (
                <motion.li
                  key={`${index}-${line}`}
                  data-update-note-item=""
                  data-motion-instant={reduced ? 'true' : undefined}
                  initial={reduced ? false : { opacity: 0, y: 6 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={reduced ? { duration: 0 } : { duration: 0.2, ease, delay: 0.08 + 0.035 * index }}
                  className="flex items-start gap-2 text-body text-ink"
                >
                  <span aria-hidden="true" className="mt-2 size-1.5 shrink-0 rounded-full bg-accent" />
                  <span className="min-w-0 break-words">{line}</span>
                </motion.li>
              ))}
            </ul>
          </div>
        </section>

        <div className="flex flex-col gap-2 rounded-md border border-divider bg-sidebar px-3 py-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-small text-ink-2">更新源</span>
            <SegmentedRadio
              label="更新源"
              value={source}
              onValueChange={(next) => { void switchSource(next); }}
              options={sourceOptions}
            />
          </div>
          <p className="flex items-center gap-1.5 text-small text-ink-3">
            <ShieldCheck size={14} aria-hidden="true" className="shrink-0 text-accent-text" />
            <span>{phase === 'switching' ? '正在切换更新源…' : '下载完成后会通过内置公钥自动校验签名。'}</span>
          </p>
        </div>

        {phase === 'downloading' && (
          <div className="flex flex-col gap-2 rounded-md border border-divider bg-bg px-3 py-3">
            <div className="flex items-center justify-between gap-2 text-small">
              <span className="font-medium text-ink">
                {clampedReceived >= update.size ? '正在校验签名…' : '正在下载更新包…'}
              </span>
              <span className="num text-ink-2">{percent}%</span>
            </div>
            <progress
              aria-label="更新下载进度"
              value={clampedReceived}
              max={totalBytes}
              className="h-2 w-full overflow-hidden rounded-full accent-accent"
            />
            <span className="num text-right text-small text-ink-3">
              {formatMiB(clampedReceived)} / {formatMiB(update.size)} MiB
            </span>
          </div>
        )}

        {phase === 'ready' && (
          <div role="status" className="flex flex-col gap-1 rounded-md border border-divider bg-bg px-3 py-3 text-small">
            <span className="flex items-center gap-1.5 font-medium text-online">
              <CheckCircle2 size={15} aria-hidden="true" />
              安装包已通过签名校验
            </span>
            <span className="text-ink-2">
              应用将退出并在安装后重新打开。{edition === 'lan' ? '开房中的成员会断开。' : ''}
            </span>
          </div>
        )}

        {phase === 'error' && error && (
          <p role="alert" className="rounded-md border border-danger-border bg-danger-surface px-3 py-2.5 text-small text-danger-text">
            {error}
          </p>
        )}

        <div className="flex flex-wrap items-center justify-end gap-2 pt-1">
          <Button variant="ghost" disabled={busy} onClick={onDismiss}>稍后提醒</Button>
          {update.installed ? (
            phase === 'ready' ? (
              <Button variant="primary" disabled={busy} onClick={() => void startInstall()}>安装并重启</Button>
            ) : phase === 'installing' ? (
              <Button variant="primary" disabled>正在启动安装程序…</Button>
            ) : phase === 'error' ? (
              <Button
                variant="primary"
                disabled={busy || (errorAction === 'switch' ? !onRecheckSource : !api)}
                onClick={() => void (errorAction === 'switch' ? recheckSelectedSource(source) : startDownload())}
              >
                <RefreshCw size={15} aria-hidden="true" />重试
              </Button>
            ) : (
              <Button variant="primary" disabled={busy || !api} onClick={() => void startDownload()}>
                <Download size={15} aria-hidden="true" />
                {phase === 'downloading' ? '正在下载…' : '立即更新'}
              </Button>
            )
          ) : (
            <Button variant="primary" disabled={busy || !api} onClick={() => void openPortable()}>
              <ExternalLink size={15} aria-hidden="true" />下载新版便携 ZIP
            </Button>
          )}
        </div>
      </div>
    </Dialog>
  );
}
