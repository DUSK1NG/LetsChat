import { useCallback, useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { ArrowLeft, Bell, Bot, Info, Palette, Shield, Sparkles, UserRound, Wand2 } from 'lucide-react';

import { createCommand } from '../bridge/chatBridge';
import type { BridgeState, ChatBridgeClient, CommandResult } from '../bridge/types';
import {
  colorCardLabels,
  colorCards,
  REDUCED_TRANSPARENCY_QUERY,
  saveAppSettings,
  useAppSettings,
  useResolvedEffects,
  type AppSettings,
  type GlassPreference,
  type SizePreference,
  type ThemePreference
} from '../state/appSettings';
import { currentRelease } from '../changelog/releaseNotes';
import { LChatMark } from '../components/brand/LChatBrand';
import { Avatar } from '../components/ui/avatar';
import { Button } from '../components/ui/button';
import { SegmentedRadio, Select, Switch } from '../components/ui/controls';
import { useVerticalGlassLens } from '../components/ui/glassLens';
import { IconButton } from '../components/ui/icon-button';
import { useMediaQuery } from '../hooks/useMediaQuery';
import { cn } from '../lib/cn';
import { useGlassRefraction } from '../lib/glassRefraction';
import { DesktopUpdatePanel } from './DesktopUpdatePanel';
import type { DesktopUpdate } from './runtimeBridge';
import { BotPersonaSection } from './BotPersonaSection';
import { BotSettingsSection } from './BotSettingsSection';
import { MotionPreviewSection } from './MotionPreviewSection';
import { MultiBotSection } from './MultiBotSection';
import { RecoveryBackupSection } from './RecoveryBackupSection';

type SettingsPageProps = {
  bridge: ChatBridgeClient;
  state: BridgeState;
  onBack(): void;
  onShowReleaseNotes?(): void;
  onManualUpdateFound?(update: DesktopUpdate): void;
};
type Category = 'account' | 'appearance' | 'motion' | 'notifications' | 'privacy' | 'bot' | 'about';

const performanceDiagnosticsEnabled = import.meta.env.VITE_ENABLE_PERFORMANCE_DIAGNOSTICS !== 'false';

const categories: { id: Category; label: string; icon: ReactNode }[] = [
  { id: 'account', label: '账户', icon: <UserRound size={19} aria-hidden="true" /> },
  { id: 'appearance', label: '外观', icon: <Palette size={19} aria-hidden="true" /> },
  { id: 'motion', label: '动效', icon: <Wand2 size={19} aria-hidden="true" /> },
  { id: 'notifications', label: '通知', icon: <Bell size={19} aria-hidden="true" /> },
  { id: 'privacy', label: '隐私与安全', icon: <Shield size={19} aria-hidden="true" /> },
  { id: 'bot', label: '机器人', icon: <Bot size={19} aria-hidden="true" /> },
  { id: 'about', label: '关于', icon: <Info size={19} aria-hidden="true" /> }
];

const themeOptions: { value: ThemePreference; label: string }[] = [
  { value: 'system', label: '跟随系统' },
  { value: 'light', label: '浅色' },
  { value: 'dark', label: '深色' }
];
const glassOptions: { value: GlassPreference; label: string }[] = [
  { value: 'system', label: '跟随系统' },
  { value: 'on', label: '始终开启' }
];
const messageSizeOptions: { value: SizePreference; label: string }[] = [
  { value: 'small', label: '小' },
  { value: 'medium', label: '中' },
  { value: 'large', label: '大' }
];
const bubbleRadiusOptions: { value: SizePreference; label: string }[] = [
  { value: 'small', label: '小圆角' },
  { value: 'medium', label: '标准' },
  { value: 'large', label: '大圆角' }
];
const frostPresets: { value: number; label: string }[] = [
  { value: 15, label: '通透' },
  { value: 38, label: '标准' },
  { value: 80, label: '厚雾' }
];
const modeLabels: Record<string, string> = { Automatic: '自动', High: '高性能', Balanced: '均衡', 'Power Saving': '省电' };

/** Settings: vertical crystal-clear glass lens navigation on the left, zero-flash content on the right. */
export function SettingsPage({ bridge, state, onBack, onShowReleaseNotes, onManualUpdateFound }: SettingsPageProps) {
  const settings = useAppSettings();
  const effectiveEffects = useResolvedEffects(settings.motionPreference, state.performance?.effectsEnabled !== false);
  const systemReducedTransparency = useMediaQuery(REDUCED_TRANSPARENCY_QUERY);
  // Why the glass is drawn solid right now, when it is.
  const glassHint = state.performance?.effectsEnabled === false ? '性能模式已关闭特效，当前为实色'
    : settings.glass === 'on' ? undefined
    : systemReducedTransparency ? 'Windows 已关闭透明效果，当前为实色'
    : !effectiveEffects ? '动态效果已减弱，当前为实色'
    : undefined;
  const [category, setCategory] = useState<Category>('account');
  const navListRef = useRef<HTMLUListElement>(null);
  const update = useCallback(<K extends keyof AppSettings>(key: K, value: AppSettings[K]) => {
    saveAppSettings({ ...settings, [key]: value });
  }, [settings]);

  const selectCategoryFromEl = useCallback((el: HTMLElement) => {
    const next = el.dataset.cat as Category | undefined;
    if (next) setCategory(next);
  }, []);
  useVerticalGlassLens(navListRef, category, 'button[data-cat]', selectCategoryFromEl);
  const navThumbRef = useGlassRefraction({ radius: 14, depth: 8, strength: 6 });

  const visibleCategories = categories.filter((item) => item.id !== 'bot' || state.edition === 'online');
  const current = visibleCategories.find((item) => item.id === category) ?? visibleCategories[0];

  return (
    <main className="flex h-full w-full overflow-hidden text-ink">
      <nav aria-label="设置分类" className="surface-chrome flex w-[236px] shrink-0 flex-col max-[699px]:w-[72px]">
        <header className="flex h-[54px] shrink-0 items-center gap-2 px-3">
          <IconButton label="返回聊天" onClick={onBack}><ArrowLeft size={20} aria-hidden="true" /></IconButton>
          <h1 className="truncate text-title font-semibold max-[699px]:visually-hidden">设置</h1>
        </header>
        <ul ref={navListRef} className="relative flex flex-col gap-1 px-2 py-1 select-none">
          <span ref={navThumbRef} className="glass-lens-thumb-v" aria-hidden="true" />
          {visibleCategories.map((item) => (
            <li key={item.id}>
              <button
                type="button"
                data-cat={item.id}
                aria-current={item.id === category ? 'page' : undefined}
                aria-label={item.label}
                onClick={() => setCategory(item.id)}
                className={cn(
                  'seg-pill-item press flex h-11 w-full cursor-pointer items-center gap-3.5 rounded-[14px] px-3.5 text-body',
                  item.id === category ? 'font-semibold text-ink' : 'text-ink-3 hover:text-ink-2'
                )}
              >
                <span className={cn('shrink-0', item.id === category ? 'text-accent-text' : 'text-ink-3')}>{item.icon}</span>
                <span className="truncate max-[699px]:visually-hidden">{item.label}</span>
              </button>
            </li>
          ))}
        </ul>
      </nav>
      <section data-testid="settings-scroll-container" aria-label={current.label} className="scroll-thin min-w-0 flex-1 overflow-y-auto bg-bg">
        <div key={category} className="view-enter mx-auto flex w-full max-w-[620px] flex-col gap-5 px-6 py-7">
          <h2 className="text-xl font-semibold tracking-tight">{current.label}</h2>
          {category === 'account' && (
            <AccountSection
              bridge={bridge}
              state={state}
              onSignOut={() => {
                bridge.dispatch(createCommand('session.disconnect', {}));
                onBack();
              }}
            />
          )}
          {category === 'appearance' && (
            <>
              <AppearanceLivePreview settings={settings} />
              <Group title="主题与材质">
                <Row label="外观主题">
                  <SegmentedRadio label="外观主题" value={settings.theme} onValueChange={(value) => update('theme', value)} options={themeOptions} />
                </Row>
                <Row label="主题色" hint={colorCardLabels[settings.card]}>
                  <div role="radiogroup" aria-label="主题色" className="flex items-center gap-3">
                    {colorCards.map((card) => {
                      const active = settings.card === card;
                      return (
                        <button
                          key={card}
                          type="button"
                          role="radio"
                          aria-checked={active}
                          aria-label={colorCardLabels[card]}
                          title={colorCardLabels[card]}
                          onClick={() => update('card', card)}
                          className="swatch-btn"
                          style={{ background: `var(--swatch-${card})` }}
                        />
                      );
                    })}
                  </div>
                </Row>
                <Row label="毛玻璃" hint={glassHint}>
                  <SegmentedRadio label="毛玻璃" value={settings.glass} onValueChange={(value) => update('glass', value)} options={glassOptions} />
                </Row>
                <Row label="毛玻璃毛度">
                  <div className="flex items-center gap-3">
                    <input
                      type="range"
                      min={0}
                      max={100}
                      value={settings.frost}
                      aria-label="毛玻璃毛度"
                      onChange={(event) => update('frost', Number(event.target.value))}
                      className="frost-slider w-[124px]"
                      style={{ ['--pct' as string]: `${settings.frost}%` }}
                    />
                    <span data-testid="frost-readout" className="num min-w-[40px] text-right text-small font-semibold text-accent-text">
                      {settings.frost}%
                    </span>
                  </div>
                </Row>
                <Row label="毛度预设">
                  <div className="seg-pill gap-0.5" role="group" aria-label="毛度预设">
                    {frostPresets.map((preset) => {
                      const active = (preset.value === 15 && settings.frost <= 22)
                        || (preset.value === 38 && settings.frost > 22 && settings.frost <= 65)
                        || (preset.value === 80 && settings.frost > 65);
                      return (
                        <button
                          key={preset.value}
                          type="button"
                          aria-pressed={active}
                          onClick={() => update('frost', preset.value)}
                          className={cn(
                            'press inline-flex h-7 cursor-pointer items-center rounded-[12px] px-3 text-small font-medium transition-colors',
                            active ? 'bg-card font-semibold text-ink shadow-float' : 'text-ink-3 hover:text-ink-2'
                          )}
                        >
                          {preset.label}
                        </button>
                      );
                    })}
                  </div>
                </Row>
              </Group>
              <Group title="聊天">
                <Row label="消息字号">
                  <SegmentedRadio label="消息字号" value={settings.messageSize} onValueChange={(value) => update('messageSize', value)} options={messageSizeOptions} />
                </Row>
                <Row label="气泡圆角">
                  <SegmentedRadio label="气泡圆角" value={settings.bubbleRadius} onValueChange={(value) => update('bubbleRadius', value)} options={bubbleRadiusOptions} />
                </Row>
                <Row label="显示发送时间">
                  <Switch label="显示发送时间" checked={settings.showSendTime} onCheckedChange={(checked) => update('showSendTime', checked)} />
                </Row>
              </Group>
              {performanceDiagnosticsEnabled && <PerformanceSection bridge={bridge} state={state} />}
            </>
          )}
          {category === 'motion' && (
            <MotionPreviewSection settings={settings} effectiveEffects={effectiveEffects} onUpdate={update} />
          )}
          {category === 'notifications' && (
            <Group title="消息通知">
              <Row label="桌面通知">
                <Switch label="桌面通知" checked={settings.notifEnabled} onCheckedChange={(checked) => update('notifEnabled', checked)} />
              </Row>
              <Row label="私聊提醒">
                <Switch label="私聊提醒" checked={settings.notifDm} disabled={!settings.notifEnabled} onCheckedChange={(checked) => update('notifDm', checked)} />
              </Row>
              <Row label="群聊提醒">
                <Switch label="群聊提醒" checked={settings.notifGroup} disabled={!settings.notifEnabled} onCheckedChange={(checked) => update('notifGroup', checked)} />
              </Row>
              <Row label="显示消息预览">
                <Switch label="显示消息预览" checked={settings.notifPreview} disabled={!settings.notifEnabled} onCheckedChange={(checked) => update('notifPreview', checked)} />
              </Row>
            </Group>
          )}
          {category === 'privacy' && <PrivacySection bridge={bridge} state={state} />}
          {category === 'bot' && state.edition === 'online' && (
            <>
              <MultiBotSection key={`multi-${state.identity.userCode}`} bridge={bridge} state={state} />
              <BotSettingsSection key={state.identity.userCode} bridge={bridge} />
              {state.botPersonaSync && <BotPersonaSection key={`persona-${state.identity.userCode}`} bridge={bridge} />}
            </>
          )}
          {category === 'about' && (
            <Group title="LetsChat">
              <div className="flex items-center gap-4 px-4 py-4">
                <LChatMark className="size-12 shrink-0" />
                <span className="flex min-w-0 flex-1 flex-col">
                  <strong className="num text-name font-semibold">LetsChat v{currentRelease.version}</strong>
                  <small className="num text-small text-ink-3">{currentRelease.date}</small>
                </span>
                {onShowReleaseNotes && <Button variant="secondary" onClick={onShowReleaseNotes}><Sparkles size={16} aria-hidden="true" />版本说明</Button>}
              </div>
              <DesktopUpdatePanel edition={state.edition} onUpdateFound={onManualUpdateFound} />
            </Group>
          )}
        </div>
      </section>
    </main>
  );
}

function Group({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section aria-label={title} className="flex flex-col gap-2">
      <h3 className="px-1 text-small font-medium text-ink-3">{title}</h3>
      <div className="solid-card flex flex-col overflow-hidden rounded-[20px]">{children}</div>
    </section>
  );
}

function Row({ label, children, hint }: { label: string; children?: ReactNode; hint?: string }) {
  return (
    <div className="flex min-h-12 flex-wrap items-center justify-between gap-x-4 gap-y-2 border-b border-divider px-4 py-3 last:border-b-0">
      <span className="flex min-w-0 flex-col">
        <span className="text-body font-medium text-ink">{label}</span>
        {hint && <small className="text-small text-ink-3">{hint}</small>}
      </span>
      {children}
    </div>
  );
}

function Value({ children }: { children: ReactNode }) {
  return <span className="num min-w-0 break-all text-right text-body text-ink-2">{children}</span>;
}

function AppearanceLivePreview({ settings }: { settings: AppSettings }) {
  return (
    <section
      data-testid="appearance-live-preview"
      aria-label="实时外观预览"
      className="appearance-preview-stage flex flex-col gap-3 p-3.5"
    >
      <div className="surface-glass flex items-center justify-between gap-2 rounded-[16px] px-3.5 py-2.5">
        <span className="flex min-w-0 items-center gap-2">
          <span className="size-2.5 shrink-0 rounded-full bg-accent" aria-hidden="true" />
          <span className="truncate text-body font-semibold text-ink">设计频道</span>
        </span>
        <span className="num shrink-0 text-small font-medium text-ink-2">
          {colorCardLabels[settings.card]} · 磨砂 {settings.frost}%
        </span>
      </div>
      <div className="flex flex-col gap-2 px-1 pb-0.5">
        <div className="message--peer flex flex-col items-start gap-1">
          {settings.showSendTime && (
            <span data-testid="appearance-preview-time" className="num px-1 text-small text-ink-3">10:24</span>
          )}
          <div className="cirrus-bubble max-w-[82%]">
            今天的浅色通透玻璃和字号看起来很舒服。
          </div>
        </div>
        <div className="message--self flex flex-col items-end gap-1">
          <div className="cirrus-bubble max-w-[82%]">
            收到，毛度和主题色已实时生效。
          </div>
        </div>
      </div>
    </section>
  );
}

function AccountSection({ bridge, state, onSignOut }: { bridge: ChatBridgeClient; state: BridgeState; onSignOut: () => void }) {
  const endpoint = `${state.savedConnection.serverIp || '未设置'}:${state.savedConnection.serverPort || '—'}`;
  const isOnline = state.edition === 'online';
  const serverBio = state.identity.bio ?? '';
  const [bioDraft, setBioDraft] = useState(serverBio);
  const [bioSaving, setBioSaving] = useState(false);
  const [bioFeedback, setBioFeedback] = useState('');
  const [bioError, setBioError] = useState(false);
  const pendingBioCommand = useRef('');
  const bioInputId = useId();

  useEffect(() => {
    setBioDraft(serverBio);
  }, [serverBio]);

  useEffect(() => bridge.subscribeCommandResult((result: CommandResult) => {
    if (result.id !== pendingBioCommand.current) return;
    pendingBioCommand.current = '';
    setBioSaving(false);
    if (result.ok) {
      setBioError(false);
      setBioFeedback('已保存');
    } else {
      setBioError(true);
      setBioFeedback(result.error?.message ?? '保存失败');
    }
  }), [bridge]);

  const saveBio = () => {
    const trimmed = bioDraft.trim().slice(0, 120);
    setBioDraft(trimmed);
    const command = createCommand('profile.save', {
      displayName: state.identity.displayName,
      bio: trimmed
    });
    pendingBioCommand.current = command.id;
    setBioSaving(true);
    setBioError(false);
    setBioFeedback('');
    bridge.dispatch(command);
  };

  return (
    <>
      <div className="solid-card flex items-center gap-3.5 rounded-[20px] px-4 py-4">
        <Avatar name={state.identity.displayName} seed={state.identity.userCode} size={44} />
        <span className="flex min-w-0 flex-col">
          <strong className="truncate text-title font-semibold">{state.identity.displayName}</strong>
          <small className="num text-small text-ink-3">#{state.identity.userCode}{state.identity.admin ? ' · 管理员' : ''}</small>
        </span>
      </div>
      {isOnline && (
        <Group title="个人资料">
          <div className="flex flex-col gap-2 px-4 py-3.5">
            <div className="flex items-center justify-between gap-2">
              <label htmlFor={bioInputId} className="text-body font-medium text-ink">个性签名</label>
              <span className="num text-small text-ink-3">{bioDraft.length} / 120</span>
            </div>
            <div className="flex items-center gap-2">
              <input
                id={bioInputId}
                type="text"
                maxLength={120}
                value={bioDraft}
                onChange={(event) => {
                  setBioDraft(event.target.value);
                  if (bioFeedback) setBioFeedback('');
                }}
                placeholder="写一句个性签名…"
                className="min-w-0 flex-1 rounded-[14px] bg-well px-3.5 py-2 text-body text-ink outline-none placeholder:text-placeholder"
              />
              <Button variant="secondary" disabled={bioSaving} onClick={saveBio}>
                {bioSaving ? '保存中…' : '保存'}
              </Button>
            </div>
            {bioFeedback && (
              <p role={bioError ? 'alert' : 'status'} className={cn('text-small', bioError ? 'text-danger-text' : 'text-ink-2')}>
                {bioFeedback}
              </p>
            )}
          </div>
        </Group>
      )}
      <Group title="连接">
        <Row label="当前身份"><Value>{state.identity.displayName}#{state.identity.userCode}</Value></Row>
        <Row label="连接模式"><Value>{state.edition === 'online' ? '在线' : '局域网'}</Value></Row>
        <Row label="服务器地址"><Value>{endpoint}</Value></Row>
        <Row label="连接状态"><Value>{state.connection.statusText}</Value></Row>
      </Group>
      {state.edition === 'online' ? (
        <section aria-label="危险操作" className="flex flex-col gap-2">
          <h3 className="px-1 text-small font-medium text-danger-text">危险操作</h3>
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-[20px] bg-danger-surface px-4 py-3.5">
            <span className="text-body font-medium text-ink">退出当前账号</span>
            <Button variant="danger-outline" onClick={onSignOut}>退出登录</Button>
          </div>
        </section>
      ) : null}
    </>
  );
}

function PrivacySection({ bridge, state }: {
  bridge: ChatBridgeClient;
  state: BridgeState;
}) {
  const diagnostics = state.diagnostics;
  return (
    <>
      <Group title="连接日志">
        <Row label="记录连接日志">
          <Switch label="记录连接日志" checked={diagnostics?.enabled === true}
            onCheckedChange={(enabled) => bridge.dispatch(createCommand('settings.setConnectionLogging', { enabled }))} />
        </Row>
      </Group>
      <Group title="加密">
        <Row label="传输加密"><Value>TLS</Value></Row>
        <Row label="端到端加密"><span className="text-body font-medium text-online">已开启</span></Row>
      </Group>
      <RecoveryBackupSection bridge={bridge} state={state} />
    </>
  );
}

function PerformanceSection({ bridge, state }: { bridge: ChatBridgeClient; state: BridgeState }) {
  const performance = state.performance;
  const graphics = state.graphics;
  if (!performance || !graphics) {
    return (
      <Group title="性能 / 图形信息">
        <p className="px-4 py-4 text-body text-ink-2">当前没有性能数据。</p>
      </Group>
    );
  }
  const sampled = performance.observedFrameCount > 0;
  return (
    <Group title="性能 / 图形信息">
      <Row label="性能等级">
        <Select label="性能等级" value={performance.mode ?? 'Automatic'} options={Object.entries(modeLabels).map(([value, label]) => ({ value, label }))}
          onValueChange={(mode) => bridge.dispatch(createCommand('settings.setPerformanceMode', { mode }))} />
      </Row>
      <Row label="当前生效"><Value>{modeLabels[performance.effectiveMode] ?? performance.effectiveMode}</Value></Row>
      <Row label="渲染 API"><Value>{graphics.graphicsApi}</Value></Row>
      <Row label="加速状态"><Value>{graphics.hardwareAcceleration ? '硬件加速' : graphics.softwareRendering ? '软件渲染' : '未知'}</Value></Row>
      <Row label="渲染器 / 厂商"><Value>{graphics.renderer} / {graphics.vendor}</Value></Row>
      <Row label="屏幕"><Value>{graphics.resolution}</Value></Row>
      <Row label="刷新率 / DPI"><Value>{graphics.refreshRate > 0 ? `${graphics.refreshRate.toFixed(1)} Hz / ${graphics.dpi.toFixed(1)}` : 'Unknown'}</Value></Row>
      <Row label="自动策略原因"><Value>{performance.automaticReason}</Value></Row>
      <Row label="观测帧率"><Value>{sampled ? `${performance.observedFps.toFixed(1)} FPS` : '等待样本'}</Value></Row>
      <Row label="P95 / 最大帧耗时"><Value>{sampled ? `${performance.observedP95FrameMs.toFixed(2)} / ${performance.observedMaxFrameMs.toFixed(2)} ms` : '--'}</Value></Row>
    </Group>
  );
}
