import { Download } from 'lucide-react';

import { createCommand } from '../../bridge/chatBridge';
import type { ChatBridgeClient, MessageAttachment } from '../../bridge/types';
import { cn } from '../../lib/cn';
import { classifyFileType, type FileTypeDescriptor } from '../../lib/fileType';

export function formatSize(bytes: number): string {
  if (bytes >= 1024 ** 3) return `${(bytes / 1024 ** 3).toFixed(1)} GiB`;
  if (bytes >= 1024 ** 2) return `${(bytes / 1024 ** 2).toFixed(1)} MiB`;
  if (bytes >= 1024) return `${(bytes / 1024).toFixed(1)} KiB`;
  return `${bytes} B`;
}

function FileTypeGraphic({ style, dimmed, danger }: { style: FileTypeDescriptor; dimmed: boolean; danger: boolean }) {
  const fill = danger ? 'var(--danger-strong)' : dimmed ? 'var(--muted-badge)' : style.accent;
  const corner = danger ? 'var(--danger-border)' : dimmed ? 'var(--border-control)' : style.corner;

  return (
    <span
      aria-hidden="true"
      data-file-type={style.kind}
      className="relative inline-flex size-11 shrink-0 items-center justify-center"
    >
      <svg viewBox="0 0 40 44" width="40" height="44" fill="none" className="block">
        <path
          d="M6 2C3.79086 2 2 3.79086 2 6V38C2 40.2091 3.79086 42 6 42H34C36.2091 42 38 40.2091 38 38V13L27 2H6Z"
          fill={fill}
        />
        <path d="M27 2V10C27 11.6569 28.3431 13 30 13H38L27 2Z" fill={corner} />
        {style.kind === 'excel' && (
          <g stroke="var(--text-on-accent)" strokeOpacity="0.55" strokeWidth="1.4">
            <rect x="9" y="10" width="14" height="10" rx="1.5" />
            <line x1="9" y1="15" x2="23" y2="15" />
            <line x1="16" y1="10" x2="16" y2="20" />
          </g>
        )}
        {style.kind === 'ppt' && (
          <g fill="var(--text-on-accent)" fillOpacity="0.55">
            <rect x="9" y="10" width="15" height="9" rx="1.5" />
            <rect x="12" y="20" width="9" height="1.5" rx="0.75" />
          </g>
        )}
        {(style.kind === 'word' || style.kind === 'text') && (
          <g stroke="var(--text-on-accent)" strokeOpacity="0.65" strokeWidth="1.8" strokeLinecap="round">
            <line x1="9" y1="12" x2="21" y2="12" />
            <line x1="9" y1="16.5" x2="25" y2="16.5" />
            <line x1="9" y1="21" x2="18" y2="21" />
          </g>
        )}
        {style.kind === 'archive' && (
          <g fill="var(--text-on-accent)" fillOpacity="0.7">
            <rect x="17" y="7" width="3" height="3" rx="0.6" />
            <rect x="20" y="10" width="3" height="3" rx="0.6" />
            <rect x="17" y="13" width="3" height="3" rx="0.6" />
            <rect x="20" y="16" width="3" height="3" rx="0.6" />
          </g>
        )}
        {style.kind === 'video' && (
          <path d="M16 11L25 16L16 21V11Z" fill="var(--text-on-accent)" fillOpacity="0.82" />
        )}
        {style.kind === 'audio' && (
          <g stroke="var(--text-on-accent)" strokeOpacity="0.82" strokeWidth="1.8" strokeLinecap="round">
            <line x1="12" y1="14" x2="12" y2="20" />
            <line x1="16.5" y1="11" x2="16.5" y2="22" />
            <line x1="21" y1="13" x2="21" y2="21" />
            <line x1="25.5" y1="15" x2="25.5" y2="19" />
          </g>
        )}
        {style.kind === 'image' && (
          <g fill="var(--text-on-accent)" fillOpacity="0.78">
            <circle cx="13.5" cy="13" r="2.2" />
            <path d="M9 21L15 15.5L19 19L23 14.5L29 21H9Z" />
          </g>
        )}
        {style.kind === 'code' && (
          <path
            d="M14 13L10 17L14 21M22 13L26 17L22 21"
            stroke="var(--text-on-accent)"
            strokeOpacity="0.8"
            strokeWidth="1.8"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        )}
        {style.kind === 'installer' && (
          <path
            d="M14 14L20 11L26 14V20L20 23L14 20V14Z"
            stroke="var(--text-on-accent)"
            strokeOpacity="0.82"
            strokeWidth="1.6"
            strokeLinejoin="round"
          />
        )}
        <text
          x="20"
          y="36"
          textAnchor="middle"
          fill="var(--text-on-accent)"
          fontSize={style.tag.length > 3 ? '8' : '9'}
          fontWeight="700"
          fontFamily="ui-sans-serif, system-ui, sans-serif"
          letterSpacing="0.04em"
        >
          {style.tag}
        </text>
      </svg>
    </span>
  );
}

/**
 * Standalone typed file attachment card (bubble-free): distinct per-type vector graphic,
 * single-line name, size/type/transfer metadata, and save button.
 */
export function FileCard({
  attachment,
  bridge,
  highlighted = false,
  waiting = false
}: {
  attachment: MessageAttachment;
  bridge: ChatBridgeClient;
  self?: boolean;
  highlighted?: boolean;
  waiting?: boolean;
}) {
  const expired = attachment.status === 'expired';
  const invalid = attachment.status === 'verified-failed';
  const downloading = attachment.status === 'downloading';
  const typeStyle = classifyFileType(attachment.fileName);

  const statusText = expired
    ? '文件已过期（超过 24 小时），请让发送者重新发送'
    : invalid
      ? '校验失败，等待发送者重传'
      : downloading
        ? `正在接收 ${attachment.receivedChunks ?? 0}${attachment.totalChunks ? ` / ${attachment.totalChunks} 块` : ''}`
        : `${typeStyle.label} · 点击保存`;

  return (
    <div
      data-testid={`message-attachment-${attachment.attachmentId}`}
      className={cn(
        'message-attachment group/file flex min-w-[260px] max-w-[340px] items-center gap-3 rounded-[14px] border border-divider bg-surface px-3.5 py-3 text-ink shadow-xs transition-colors',
        !expired && !invalid && 'hover:border-control',
        highlighted && 'ring-2 ring-inset ring-accent',
        waiting && 'opacity-60',
        expired && 'message-attachment--expired opacity-75',
        invalid && 'message-attachment--invalid border-danger-border bg-danger-surface/40'
      )}
    >
      <FileTypeGraphic style={typeStyle} dimmed={expired} danger={invalid} />
      <span className="flex min-w-0 flex-1 flex-col gap-0.5">
        <span className="truncate text-body font-semibold text-ink" title={attachment.fileName}>
          {attachment.fileName}
        </span>
        <span className="num flex flex-wrap items-center gap-x-1.5 text-small text-ink-2">
          {attachment.logicalSize > 0 && <span>{formatSize(attachment.logicalSize)}</span>}
          {attachment.logicalSize > 0 && <span aria-hidden="true">·</span>}
          <span className={cn(invalid && 'text-danger-text', expired && 'text-ink-3')}>
            {statusText}
          </span>
        </span>
      </span>
      <button
        type="button"
        aria-label={`下载 ${attachment.fileName}`}
        title={expired || invalid ? statusText : '下载并保存'}
        disabled={expired || invalid}
        onClick={() => bridge.dispatch(createCommand('attachment.download', { attachmentId: attachment.attachmentId, chunkIndex: 0 }))}
        className="press inline-flex size-9 shrink-0 cursor-pointer items-center justify-center rounded-full bg-hover text-accent-text hover:bg-active disabled:cursor-not-allowed disabled:opacity-45"
      >
        <Download size={18} aria-hidden="true" />
      </button>
    </div>
  );
}
