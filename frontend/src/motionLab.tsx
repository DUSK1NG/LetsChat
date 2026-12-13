// 动效试验台（demo）：把 LetsChat 已落地的动效原语摊开，供人手动测试手感。
// 只走 vite dev（`/motion-lab.html`），不进生产构建；import 的都是真实实现，不是复制品。
import { useCallback, useEffect, useRef, useState, type PointerEvent as ReactPointerEvent, type ReactNode } from 'react';
import { createRoot } from 'react-dom/client';

import './styles/global.css';
import { Dialog } from './components/ui/dialog';
import { useLongPress } from './hooks/useLongPress';
import { presenceExitMs } from './lib/motion';
import { usePresence } from './lib/presence';
import { createSpring, springPresets, type SpringHandle } from './lib/spring';
import {
  canWaveTransition,
  centerOrigin,
  lastPointerOrigin,
  runWaveTransition,
  trackWavePointer,
  waveRadiusFrom,
} from './lib/waveTransition';

type Theme = 'light' | 'dark';
type EffectsMode = 'auto' | 'on' | 'off';

function Section({ id, title, lead, children }: { id: string; title: string; lead: string; children: ReactNode }) {
  return (
    <section id={id} className="flex flex-col gap-4 rounded-[14px] border border-divider bg-card p-5 shadow-card">
      <header className="flex flex-col gap-1">
        <h2 className="text-title font-semibold text-ink">{title}</h2>
        <p className="text-small text-ink-2">{lead}</p>
      </header>
      {children}
    </section>
  );
}

/* ---------- 1. 波扩散转场 ---------- */

type WaveScreen = 'home' | 'lan' | 'settings';

const WAVE_SCREENS: Record<WaveScreen, { title: string; body: string }> = {
  home: { title: '选择模式', body: '局域网聊天 / 在线聊天。切屏用 View Transitions，以点击点为圆心展开。' },
  lan: { title: '加入局域网聊天室', body: '波从你按下的那个位置长出来，不是从屏幕中心。' },
  settings: { title: '设置', body: '再切回去看反向：新屏从原点展开，旧屏轻微退后并模糊。' },
};

function WaveDemo() {
  const [screen, setScreen] = useState<WaveScreen>('home');
  const [reading, setReading] = useState<string>('尚未切换');
  const supported = canWaveTransition();

  useEffect(() => { trackWavePointer(); }, []);

  const go = (next: WaveScreen) => {
    const origin = lastPointerOrigin() ?? centerOrigin();
    const radius = waveRadiusFrom(origin, window.innerWidth, window.innerHeight);
    setReading(`原点 (${Math.round(origin.x)}, ${Math.round(origin.y)}) · 半径 ${radius}px · ${screen} → ${next}`);
    runWaveTransition(() => setScreen(next));
  };

  return (
    <Section id="wave" title="1 · 波扩散转场（View Transitions API）"
      lead="点按钮时先记指针坐标，再用 startViewTransition 包住换屏；不支持的浏览器、减弱动效、关闭动效三路都直接换屏。">
      <div className="flex flex-wrap gap-2">
        {(['home', 'lan', 'settings'] as WaveScreen[]).map((name) => (
          <button key={name} type="button" data-testid={`wave-${name}`}
            className="press cursor-pointer rounded-full border border-divider bg-well px-4 py-2 text-small text-ink hover:bg-hover disabled:opacity-50"
            aria-pressed={screen === name} onClick={() => go(name)}>
            {WAVE_SCREENS[name].title}
          </button>
        ))}
      </div>
      <div key={screen} className="view-enter rounded-[12px] border border-divider bg-sidebar p-4" data-testid="wave-screen">
        <p className="text-body font-medium text-ink">{WAVE_SCREENS[screen].title}</p>
        <p className="pt-1 text-small text-ink-2">{WAVE_SCREENS[screen].body}</p>
      </div>
      <dl className="grid gap-1 text-small text-ink-2">
        <div className="flex gap-2"><dt className="text-ink-3">API</dt><dd className="num">{supported ? 'startViewTransition 可用' : '不可用 → 直接换屏'}</dd></div>
        <div className="flex gap-2"><dt className="text-ink-3">上次</dt><dd className="num" data-testid="wave-reading">{reading}</dd></div>
      </dl>
    </Section>
  );
}

/* ---------- 2. 弹簧滑轨（可中断 / 速度连续 / 拖拽接管） ---------- */

const TABS = ['概览', '动态', '设置', '关于'];

function SpringLensDemo() {
  const trackRef = useRef<HTMLDivElement>(null);
  const thumbRef = useRef<HTMLDivElement>(null);
  const readoutRef = useRef<HTMLSpanElement>(null);
  const springRef = useRef<SpringHandle | null>(null);
  const xRef = useRef(0);
  const targetRef = useRef(0);
  const dragRef = useRef<{ id: number; startX: number; offset: number; lastX: number; lastT: number; velocity: number } | null>(null);
  const [active, setActive] = useState(0);
  const [dragging, setDragging] = useState(false);

  const geometry = useCallback(() => {
    const width = trackRef.current ? trackRef.current.clientWidth : 0;
    const step = Math.max(1, (width - 8) / TABS.length);
    return { step, max: 4 + step * (TABS.length - 1) };
  }, []);

  const paint = useCallback((x: number, v: number, target: number) => {
    const thumb = thumbRef.current;
    if (thumb) thumb.style.transform = `translate3d(${x.toFixed(2)}px, 0, 0)`;
    if (readoutRef.current) readoutRef.current.textContent = `${x.toFixed(1)}px · v ${Math.round(v)} px/s · → ${target.toFixed(1)}px`;
  }, []);

  const spin = useCallback((target: number, velocity: number) => {
    targetRef.current = target;
    // 减弱动效：弹簧在 JS 里跑，CSS 的 reduce 规则管不到它，必须显式落位。
    if (typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      springRef.current?.stop();
      springRef.current = null;
      xRef.current = target;
      paint(target, 0, target);
      return;
    }
    const running = springRef.current;
    if (running) {
      // 只有松手落位需要显式带速度；点选时让 retarget 自己继承当前速度（与 glassLens 的用法一致）。
      running.retarget(target, velocity !== 0 ? { velocity } : undefined);
      paint(xRef.current, running.state().v, target);
      return;
    }
    springRef.current = createSpring({
      from: xRef.current,
      velocity,
      to: target,
      config: springPresets.snappy,
      onUpdate: (x, v) => { xRef.current = x; paint(x, v, targetRef.current); },
      onComplete: (x) => { xRef.current = x; springRef.current = null; paint(x, 0, targetRef.current); },
    });
  }, [paint]);

  const select = useCallback((index: number) => {
    const { step } = geometry();
    setActive(index);
    spin(4 + step * index, 0);
  }, [geometry, spin]);

  useEffect(() => {
    const { step } = geometry();
    xRef.current = 4 + step * active;
    paint(xRef.current, 0, xRef.current);
    const observer = typeof ResizeObserver === 'function'
      ? new ResizeObserver(() => { const next = geometry(); spin(4 + next.step * active, 0); })
      : null;
    if (observer && trackRef.current) observer.observe(trackRef.current);
    return () => {
      observer?.disconnect();
      springRef.current?.stop();
      springRef.current = null;
    };
    // active 变化不需要重跑：位置由 select 自己驱动（这里只负责首帧与尺寸变化）。
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const onPointerDown = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (dragRef.current) return;
    springRef.current?.stop();
    springRef.current = null;
    event.currentTarget.setPointerCapture(event.pointerId);
    dragRef.current = {
      id: event.pointerId,
      startX: event.clientX,
      offset: xRef.current,
      lastX: xRef.current,
      lastT: performance.now(),
      velocity: 0,
    };
    setDragging(true);
  };

  const onPointerMove = (event: ReactPointerEvent<HTMLDivElement>) => {
    const drag = dragRef.current;
    if (!drag || drag.id !== event.pointerId) return;
    const { max } = geometry();
    const x = Math.min(max, Math.max(0, drag.offset + (event.clientX - drag.startX)));
    const now = performance.now();
    const dt = Math.max(1, now - drag.lastT);
    drag.velocity = ((x - drag.lastX) / dt) * 1000;
    drag.lastX = x;
    drag.lastT = now;
    xRef.current = x;
    paint(x, drag.velocity, x);
  };

  const endDrag = (event: ReactPointerEvent<HTMLDivElement>) => {
    const drag = dragRef.current;
    if (!drag || drag.id !== event.pointerId) return;
    dragRef.current = null;
    setDragging(false);
    if (event.currentTarget.hasPointerCapture(event.pointerId)) event.currentTarget.releasePointerCapture(event.pointerId);
    const { step } = geometry();
    const nearest = Math.min(TABS.length - 1, Math.max(0, Math.round((xRef.current - 4) / step)));
    setActive(nearest);
    spin(4 + step * nearest, drag.velocity);
  };

  return (
    <Section id="lens" title="2 · 弹簧滑轨：可中断、速度连续、可被手指接管"
      lead="自研弹簧独占 transform（squeeze 走 CSS scale）。滑行途中再点一次目标，速度带过去；按住拖动立即接管，松手带着当前速度落位。">
      <div
        ref={trackRef}
        data-testid="lens-track"
        data-dragging={dragging ? 'true' : undefined}
        className="relative flex h-11 w-full touch-none select-none items-center rounded-full border border-divider bg-well p-1"
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={endDrag}
        onPointerCancel={endDrag}
      >
        <div
          ref={thumbRef}
          data-testid="lens-thumb"
          aria-hidden="true"
          className="pointer-events-none absolute left-0 top-1 h-9 rounded-full border border-divider bg-card shadow-card"
          style={{ width: `calc((100% - 8px) / ${TABS.length})` }}
        />
        <div className="relative z-10 grid w-full" style={{ gridTemplateColumns: `repeat(${TABS.length}, minmax(0, 1fr))` }}>
          {TABS.map((label, index) => (
            <button
              key={label}
              type="button"
              data-testid={`lens-tab-${index}`}
              aria-pressed={active === index}
              onClick={() => select(index)}
              className="press h-9 cursor-pointer rounded-full text-small font-medium text-ink-2 aria-pressed:text-ink"
            >
              {label}
            </button>
          ))}
        </div>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <button type="button" data-testid="lens-interrupt"
          className="press cursor-pointer rounded-full border border-divider bg-well px-3 py-1.5 text-small text-ink hover:bg-hover"
          onClick={() => select(Math.min(TABS.length - 1, active + 1))}>
          滑行中再追一格
        </button>
        <span className="text-small text-ink-3">读数</span>
        <span ref={readoutRef} data-testid="lens-readout" className="num text-small text-ink-2">0px</span>
      </div>
      <p className="text-small text-ink-3">提示：按住透镜左右拖是「接管」，松手速度会被弹簧继承；滑行途中点「再追一格」看速度被带到新目标上（不会先停一下）。</p>
    </Section>
  );
}

/* ---------- 3. 浮层编舞（CSS 承载，usePresence 只管何时卸载） ---------- */

function ChoreographyDemo() {
  const [dialogOpen, setDialogOpen] = useState(false);
  const [springOpen, setSpringOpen] = useState(false);
  const [panelOpen, setPanelOpen] = useState(true);
  const [bannerOn, setBannerOn] = useState(false);
  const [quote, setQuote] = useState(false);
  const [emojiOpen, setEmojiOpen] = useState(false);
  const [typed, setTyped] = useState('');
  const [staggerKey, setStaggerKey] = useState(0);

  const panel = usePresence(panelOpen, presenceExitMs());
  const banner = usePresence(bannerOn, presenceExitMs(0.2));
  const quoteBar = usePresence(quote, presenceExitMs(0.2));
  const emoji = usePresence(emojiOpen, presenceExitMs());
  const send = usePresence(typed.length > 0, presenceExitMs(0.13));

  return (
    <Section id="surfaces" title="3 · 浮层编舞：入场/退场全由 data-state 驱动"
      lead="没有动画库。元素的 open/closing 状态对应 app.css 里的 keyframes，usePresence 只负责退场动画播完再从 DOM 拿掉。">
      <div className="flex flex-wrap gap-2">
        <button type="button" data-testid="open-dialog" className="press cursor-pointer rounded-full bg-accent-strong px-4 py-2 text-small font-medium text-on-accent" onClick={() => setDialogOpen(true)}>默认 Dialog</button>
        <button type="button" data-testid="open-spring-dialog" className="press cursor-pointer rounded-full border border-divider bg-well px-4 py-2 text-small text-ink hover:bg-hover" onClick={() => setSpringOpen(true)}>弹簧 Dialog</button>
        <button type="button" data-testid="toggle-panel" className="press cursor-pointer rounded-full border border-divider bg-well px-4 py-2 text-small text-ink hover:bg-hover" onClick={() => setPanelOpen((v) => !v)}>信息面板</button>
        <button type="button" data-testid="toggle-banner" className="press cursor-pointer rounded-full border border-divider bg-well px-4 py-2 text-small text-ink hover:bg-hover" onClick={() => setBannerOn((v) => !v)}>连接横幅</button>
        <button type="button" data-testid="toggle-quote" className="press cursor-pointer rounded-full border border-divider bg-well px-4 py-2 text-small text-ink hover:bg-hover" onClick={() => setQuote((v) => !v)}>引用条</button>
        <button type="button" data-testid="toggle-emoji" className="press cursor-pointer rounded-full border border-divider bg-well px-4 py-2 text-small text-ink hover:bg-hover" onClick={() => setEmojiOpen((v) => !v)}>表情浮层</button>
        <button type="button" data-testid="replay-stagger" className="press cursor-pointer rounded-full border border-divider bg-well px-4 py-2 text-small text-ink hover:bg-hover" onClick={() => setStaggerKey((v) => v + 1)}>重放列表入场</button>
      </div>

      <div className="relative flex min-h-[168px] gap-3 overflow-hidden rounded-[12px] border border-divider bg-sidebar p-3">
        <div className="flex-1 text-small text-ink-3">浮层舞台（右边缘是信息面板，顶部是连接横幅）</div>
        {banner.mounted && (
          <div role="status" data-testid="lab-banner" data-state={banner.phase}
            className="connection-banner absolute left-3 right-3 top-3 rounded-[10px] border border-divider bg-card px-3 py-2 text-small text-ink shadow-card">
            连接不稳定，正在重试…
          </div>
        )}
        {panel.mounted && (
          <aside data-testid="lab-panel" data-state={panel.phase}
            className="info-panel absolute right-0 top-0 flex h-full w-[180px] flex-col gap-2 border-l border-divider bg-card p-3 text-small text-ink-2">
            <p className="text-body font-medium text-ink">频道信息</p>
            <p>2 名成员，2 人在线</p>
            <p className="text-ink-3">入场 20px 位移 + 淡入 260ms</p>
          </aside>
        )}
      </div>

      <div className="relative flex flex-col gap-2 rounded-[12px] border border-divider bg-sidebar p-3">
        {quoteBar.mounted && (
          <div data-testid="lab-quote" data-state={quoteBar.phase}
            className="composer-quote rounded-[10px] border-l-2 border-accent bg-well px-3 py-2 text-small text-ink-2">
            引用：这条消息会被带进输入框
          </div>
        )}
        <div className="flex items-center gap-2" data-testid="lab-composer">
          <input
            className="min-w-0 flex-1 rounded-full border border-divider bg-input px-3 py-2 text-small text-ink placeholder:text-ink-3"
            placeholder="输入点什么，发送键会从 0.85 弹出来"
            value={typed}
            data-testid="lab-input"
            onChange={(event) => setTyped(event.target.value)}
          />
          <div className="relative">
            <button type="button" data-testid="lab-emoji-btn" className="press size-9 cursor-pointer rounded-full border border-divider bg-well text-small text-ink" onClick={() => setEmojiOpen((v) => !v)}>🙂</button>
            {emoji.mounted && (
              <div role="dialog" data-testid="lab-emoji" data-state={emoji.phase} inert={emoji.phase !== 'open' || undefined}
                className="emoji-popover absolute bottom-11 right-0 grid w-[132px] grid-cols-4 gap-1 rounded-[12px] border border-divider bg-card p-2 shadow-dialog">
                {['👍', '❤️', '😂', '🎉'].map((glyph) => (
                  <span key={glyph} className="grid size-7 place-items-center text-body">{glyph}</span>
                ))}
              </div>
            )}
          </div>
          {send.mounted && (
            <span data-testid="lab-send" data-state={send.phase} className="composer-send grid size-9 place-items-center rounded-full bg-accent-strong text-small text-on-accent">↑</span>
          )}
        </div>
      </div>

      <ul key={staggerKey} className="flex flex-col gap-1">
        {['第一条', '第二条', '第三条', '第四条'].map((label, index) => (
          <li
            key={label}
            className="stagger-item rounded-[8px] border border-divider bg-well px-3 py-1.5 text-small text-ink-2"
            style={{ animationDelay: `${(0.08 + 0.035 * index).toFixed(3)}s` }}
          >
            {label} · 延迟 {(0.08 + 0.035 * index).toFixed(3)}s
          </li>
        ))}
      </ul>

      <Dialog open={dialogOpen} onOpenChange={setDialogOpen} title="默认入场" description="dialog-rise：12px 上浮 + 0.97 缩放，260ms">
        <p className="text-small text-ink-2">按 Esc 或用右上角关闭，看 dialog-sink 的退场（120ms，期间 inert 不可点）。</p>
      </Dialog>
      <Dialog open={springOpen} onOpenChange={setSpringOpen} title="弹簧入场" motionPreset="spring" description="dialog-pop：320ms var(--ease-spring)">
        <p className="text-small text-ink-2">高优先级提示用的预设，过冲更明显。</p>
      </Dialog>
    </Section>
  );
}

/* ---------- 4. 手感：按压物理 + 触屏长按 ---------- */

function TouchDemo() {
  const [revealed, setRevealed] = useState(false);
  const [pressScale, setPressScale] = useState('1');
  const bubbleRef = useRef<HTMLDivElement>(null);
  const { bind: press } = useLongPress({ onLongPress: () => setRevealed(true), delayMs: 380 });

  useEffect(() => {
    const close = (event: PointerEvent) => {
      if (bubbleRef.current && !bubbleRef.current.contains(event.target as Node)) setRevealed(false);
    };
    document.addEventListener('pointerdown', close, true);
    return () => document.removeEventListener('pointerdown', close, true);
  }, []);

  const readScale = (element: HTMLElement) => {
    window.setTimeout(() => setPressScale(getComputedStyle(element).scale || '1'), 120);
  };

  return (
    <Section id="touch" title="4 · 手感：按压缩放进 CSS，长按只在触屏成立"
      lead="按压由 --press-scale 直接写 scale 属性（不抢 transform）；长按 380ms 展开操作条，鼠标不参与——鼠标已经有悬停。">
      <div className="flex flex-wrap items-center gap-3">
        <button
          type="button"
          data-testid="press-button"
          className="press cursor-pointer rounded-full bg-accent-strong px-4 py-2 text-small font-medium text-on-accent"
          onPointerDown={(event) => readScale(event.currentTarget)}
          onPointerUp={() => setPressScale('1')}
        >
          按住我看 scale
        </button>
        <span className="num text-small text-ink-2" data-testid="press-readout">computed scale: {pressScale}</span>
      </div>
      <div className="relative w-fit" ref={bubbleRef}>
        {revealed && (
          <div data-testid="lab-actions" className="absolute bottom-full left-0 mb-2 flex gap-1 rounded-full border border-divider bg-card px-2 py-1 text-small text-ink shadow-dialog">
            <button type="button" className="press cursor-pointer rounded-full px-2 py-1 hover:bg-hover" onClick={() => setRevealed(false)}>复制</button>
            <button type="button" className="press cursor-pointer rounded-full px-2 py-1 hover:bg-hover" onClick={() => setRevealed(false)}>回复</button>
            <button type="button" className="press cursor-pointer rounded-full px-2 py-1 hover:bg-hover" onClick={() => setRevealed(false)}>撤回</button>
          </div>
        )}
        <div
          data-testid="lab-bubble"
          className="max-w-[280px] select-none rounded-[14px] border border-divider bg-well px-4 py-3 text-body text-ink"
          style={{ touchAction: 'pan-y' }}
          onPointerDown={press.onPointerDown}
          onPointerMove={press.onPointerMove}
          onPointerUp={press.onPointerUp}
          onPointerCancel={press.onPointerCancel}
          onPointerLeave={press.onPointerLeave}
        >
          这条消息在手机上长按 380ms 会展开操作条，滑动超过容差则取消。
        </div>
      </div>
      <p className="text-small text-ink-3">鼠标按不出操作条是正确行为。要用手机测：DevTools → 设备工具栏（触屏），或访问局域网地址。</p>
    </Section>
  );
}

/* ---------- 5. 已实测的数字（不是承诺，是验收记录） ---------- */

const MEASURED: Array<[string, string]> = [
  ['信息面板入场', 'translate 20px → 0，opacity 0 → 1，260ms（34ms 时仍 20px/0.00，137ms 时 1.85px/0.91）'],
  ['信息面板退场', 'info-slide-out 120ms，330ms 内节点移除'],
  ['Dialog 入场', 'dialog-rise 260ms，scale 0.97 → 1，遮罩 150ms 淡入'],
  ['Dialog 退场', 'dialog-sink 120ms，期间 inert=true（点不到、聚焦不到）'],
  ['表情浮层', 'emoji-pop 260ms → emoji-unpop 120ms，inert 同步切换'],
  ['发送键', 'send-pop 200ms，105ms 处过冲到 scale 1.0126（真弹簧曲线，不是线性）'],
  ['引用条', 'quote-rise 260ms，opacity 0 → 0.27 → 0.66 → 0.91 → 1'],
  ['透镜弹簧', 'snappy 档 ζ≈0.73；中途改目标时上一帧 +18.86px、下一帧 −1.32px（无零速停顿）'],
  ['主包', '958.07 kB → 795.26 kB（gzip 300.11 → 245.51 kB），framer-motion 已从 src 清零'],
  ['测试', '53 文件 / 413 例通过；tsc6 --noEmit 与 eslint 均 0 问题'],
];

const CONTROLS: Array<{ label: string; hint: string }> = [
  { label: '波扩散', hint: 'View Transitions' },
  { label: '弹簧滑轨', hint: '可中断 / 速度连续' },
  { label: '浮层编舞', hint: 'data-state + keyframes' },
  { label: '手感', hint: '按压 / 长按' },
];

function Lab() {
  const [theme, setTheme] = useState<Theme>('light');
  const [effects, setEffects] = useState<EffectsMode>('auto');
  const [reduced, setReduced] = useState(false);

  useEffect(() => {
    document.documentElement.dataset.theme = theme;
  }, [theme]);

  useEffect(() => {
    if (effects === 'auto') delete document.documentElement.dataset.effects;
    else document.documentElement.dataset.effects = effects;
  }, [effects]);

  useEffect(() => {
    const query = window.matchMedia('(prefers-reduced-motion: reduce)');
    const sync = () => setReduced(query.matches);
    sync();
    query.addEventListener('change', sync);
    return () => query.removeEventListener('change', sync);
  }, []);

  return (
    <div className="min-h-screen bg-canvas text-ink">
      <div className="mx-auto flex w-full max-w-[900px] flex-col gap-5 px-4 py-8">
        <header className="flex flex-col gap-4 rounded-[16px] border border-divider bg-card p-5 shadow-card">
          <div className="flex flex-col gap-1">
            <h1 className="text-title font-semibold">LetsChat · 动效试验台</h1>
            <p className="text-small text-ink-2">这里跑的是仓库里的真实实现（<code className="rounded bg-code px-1">lib/waveTransition</code>、<code className="rounded bg-code px-1">lib/spring</code>、<code className="rounded bg-code px-1">lib/presence</code>、<code className="rounded bg-code px-1">components/ui/dialog</code>），不是另写一份复刻。</p>
          </div>
          <div className="flex flex-wrap items-center gap-4">
            <div className="flex items-center gap-2" role="group" aria-label="主题">
              <span className="text-small text-ink-3">主题</span>
              {(['light', 'dark'] as Theme[]).map((name) => (
                <button key={name} type="button" data-testid={`theme-${name}`} aria-pressed={theme === name}
                  className="press cursor-pointer rounded-full border border-divider px-3 py-1.5 text-small text-ink aria-pressed:bg-active hover:bg-hover"
                  onClick={() => setTheme(name)}>{name === 'light' ? '浅色' : '深色'}</button>
              ))}
            </div>
            <div className="flex items-center gap-2" role="group" aria-label="动效开关">
              <span className="text-small text-ink-3">动效</span>
              {(['auto', 'on', 'off'] as EffectsMode[]).map((name) => (
                <button key={name} type="button" data-testid={`effects-${name}`} aria-pressed={effects === name}
                  className="press cursor-pointer rounded-full border border-divider px-3 py-1.5 text-small text-ink aria-pressed:bg-active hover:bg-hover"
                  onClick={() => setEffects(name)}>{name === 'auto' ? '跟随系统' : name === 'on' ? '始终开启' : '关闭'}</button>
              ))}
            </div>
            <p className="num text-small text-ink-3" data-testid="reduced-state">系统 prefers-reduced-motion: {reduced ? 'reduce' : 'no-preference'}</p>
          </div>
          <nav className="flex flex-wrap gap-2 border-t border-divider pt-3">
            {CONTROLS.map((item, index) => (
              <a key={item.label} href={`#${['wave', 'lens', 'surfaces', 'touch'][index]}`}
                className="press rounded-full border border-divider bg-well px-3 py-1.5 text-small text-ink-2 hover:bg-hover hover:text-ink">
                {item.label} <span className="text-ink-3">· {item.hint}</span>
              </a>
            ))}
          </nav>
        </header>

        <WaveDemo />
        <SpringLensDemo />
        <ChoreographyDemo />
        <TouchDemo />

        <Section id="numbers" title="5 · 已实测的数字" lead="来自无界面 Chrome 的 computed style 采样与 vite build 产物，逐条写进了 docs/interaction-craft.md §13.16。">
          <dl className="grid gap-1.5">
            {MEASURED.map(([name, value]) => (
              <div key={name} className="flex flex-col gap-0.5 border-b border-divider pb-1.5 last:border-0">
                <dt className="text-small font-medium text-ink">{name}</dt>
                <dd className="num text-small text-ink-2">{value}</dd>
              </div>
            ))}
          </dl>
        </Section>

        <footer className="pb-4 text-small text-ink-3">
          深/浅主题与窄屏都要能看：把窗口拖到 360px 宽，或开 DevTools 设备模拟；减弱动效开关在系统设置里改，页面会实时反映。
        </footer>
      </div>
    </div>
  );
}

const container = document.getElementById('root');
if (container) createRoot(container).render(<Lab />);
