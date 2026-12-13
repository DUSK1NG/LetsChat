import { useEffect, useId, useRef, useState } from 'react';
import {
  type AppSettings,
  type BubbleMotion,
  type CaretMotion,
  type MotionMode,
  type NewTextMotion,
  type ScrollMotion,
  type StatusMotion
} from '../state/appSettings';
import { dissolveAndClearInput } from '../lib/inputMotion';
import { cn } from '../lib/cn';
import { Button } from '../components/ui/button';
import { SegmentedRadio, Switch } from '../components/ui/controls';

type MotionPreviewSectionProps = {
  settings: AppSettings;
  effectiveEffects: boolean;
  onUpdate: <K extends keyof AppSettings>(key: K, value: AppSettings[K]) => void;
};

const CARET_SAMPLE = Array.from('你好，LetsChat！');
const CARET_HOPS = [0, 5, 12, 3, 10, 1];
const REVEAL_SAMPLE = Array.from('新到的字先淡后实');
const BUBBLE_SAMPLES = ['收到啦 ✓', '已加密送达', '明早十点同步'];

const motionModeOptions: { value: MotionMode; label: string }[] = [
  { value: 'system', label: '跟随系统' },
  { value: 'reduced', label: '减弱' },
  { value: 'full', label: '完整' }
];

const caretOptions: { value: CaretMotion; label: string }[] = [
  { value: 'glide-crisp', label: '干脆滑动' },
  { value: 'glide-smooth', label: '绵滑跟随' },
  { value: 'jump', label: '直接跳到' }
];

const revealOptions: { value: NewTextMotion; label: string }[] = [
  { value: 'fade', label: '淡入' },
  { value: 'instant', label: '直接出现' }
];

const bubbleOptions: { value: BubbleMotion; label: string }[] = [
  { value: 'flight', label: '从输入框飞入' },
  { value: 'grow', label: '在原地长出' },
  { value: 'rise', label: '轻盈上浮' },
  { value: 'pop', label: '弹性弹出' }
];

const statusOptions: { value: StatusMotion; label: string }[] = [
  { value: 'sweep', label: '高光扫过' },
  { value: 'wash', label: '流彩渐变' }
];

const scrollMotionOptions: { value: ScrollMotion; label: string }[] = [
  { value: 'smooth', label: '跟随滑动' },
  { value: 'jump', label: '直接跳到' }
];

export function MotionPreviewSection({ settings, effectiveEffects, onUpdate }: MotionPreviewSectionProps) {
  const reduced = !effectiveEffects;
  const [caretHopIdx, setCaretHopIdx] = useState(0);
  const [caretEdges, setCaretEdges] = useState<number[]>([0]);
  const [revealStep, setRevealStep] = useState(0);
  const [bubbleStep, setBubbleStep] = useState(0);
  const [replayTick, setReplayTick] = useState(0);
  const [sandboxText, setSandboxText] = useState('');
  const measureRef = useRef<HTMLSpanElement>(null);
  const sandboxRef = useRef<HTMLInputElement>(null);
  const sandboxId = useId();

  useEffect(() => {
    const el = measureRef.current;
    if (!el) return;
    const measure = () => {
      const left = el.getBoundingClientRect().left;
      const nextEdges = [0, ...Array.from(el.children).map((child) => Math.max(0, child.getBoundingClientRect().right - left))];
      setCaretEdges(nextEdges);
    };
    measure();
    const observer = typeof ResizeObserver === 'function' ? new ResizeObserver(measure) : null;
    observer?.observe(el);
    return () => observer?.disconnect();
  }, []);

  useEffect(() => {
    if (reduced) return;
    const caretTimer = window.setInterval(() => {
      setCaretHopIdx((prev) => (prev + 1) % CARET_HOPS.length);
    }, 760);
    const revealTimer = window.setInterval(() => {
      setRevealStep((prev) => (prev + 1) % (REVEAL_SAMPLE.length + 8));
    }, 125);
    const bubbleTimer = window.setInterval(() => {
      if (settings.chatSendEnabled) setBubbleStep((prev) => prev + 1);
    }, 1750);
    return () => {
      window.clearInterval(caretTimer);
      window.clearInterval(revealTimer);
      window.clearInterval(bubbleTimer);
    };
  }, [reduced, settings.chatSendEnabled]);

  const caretIndex = reduced ? CARET_SAMPLE.length : CARET_HOPS[caretHopIdx];
  const caretX = caretEdges[caretIndex] ?? 0;
  const revealShown = reduced ? REVEAL_SAMPLE.length : Math.min(revealStep, REVEAL_SAMPLE.length);
  const activeBubbleText = BUBBLE_SAMPLES[bubbleStep % BUBBLE_SAMPLES.length];
  const priorBubbleText = BUBBLE_SAMPLES[(bubbleStep + BUBBLE_SAMPLES.length - 1) % BUBBLE_SAMPLES.length];

  return (
    <>
      <section aria-label="输入与动态效果" className="flex flex-col gap-2">
        <h3 className="px-1 text-small font-medium text-ink-3">输入与动态效果</h3>
        <div className="solid-card flex flex-col overflow-hidden rounded-[20px]">
          <div className="flex min-h-12 flex-wrap items-center justify-between gap-x-4 gap-y-2 border-b border-divider px-4 py-3">
            <span className="text-body font-medium text-ink">动态效果</span>
            <SegmentedRadio
              label="动态效果"
              value={settings.motionMode}
              onValueChange={(value) => onUpdate('motionMode', value)}
              options={motionModeOptions}
            />
          </div>

          <div className="flex flex-col gap-2.5 border-b border-divider px-4 py-3.5">
            <span className="text-body font-medium text-ink">输入光标</span>
            <div
              role="radiogroup"
              aria-label="输入光标"
              className="grid grid-cols-3 gap-2.5 max-[520px]:grid-cols-1"
              style={{ ['--preview-caret-x' as string]: `${caretX}px` }}
            >
              {caretOptions.map((option, idx) => {
                const active = settings.caretMotion === option.value;
                return (
                  <button
                    key={option.value}
                    type="button"
                    role="radio"
                    aria-checked={active}
                    onClick={() => onUpdate('caretMotion', option.value)}
                    className="preview-card press"
                  >
                    <span className="preview-caret-sample" aria-hidden="true">
                      <span className="preview-caret-text" ref={idx === 0 ? measureRef : undefined}>
                        {CARET_SAMPLE.map((ch, i) => (
                          <span key={i} className="preview-caret-piece" data-in="true">
                            {ch}
                          </span>
                        ))}
                      </span>
                      <span
                        className="preview-caret-bar"
                        data-mode={option.value}
                        data-typing="true"
                      />
                    </span>
                    <span className="preview-card-label">{option.label}</span>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="flex flex-col gap-2.5 border-b border-divider px-4 py-3.5">
            <span className="text-body font-medium text-ink">新文字淡入</span>
            <div role="radiogroup" aria-label="新文字淡入" className="grid grid-cols-2 gap-2.5">
              {revealOptions.map((option) => {
                const active = settings.newText === option.value;
                return (
                  <button
                    key={option.value}
                    type="button"
                    role="radio"
                    aria-checked={active}
                    data-fade={option.value === 'fade' ? 'true' : 'false'}
                    onClick={() => onUpdate('newText', option.value)}
                    className="preview-card press"
                  >
                    <span className="preview-reveal-sample" aria-hidden="true">
                      {REVEAL_SAMPLE.map((ch, i) => (
                        <span key={i} className="preview-reveal-piece" data-in={i < revealShown ? 'true' : undefined}>
                          {ch}
                        </span>
                      ))}
                    </span>
                    <span className="preview-card-label">{option.label}</span>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="flex min-h-12 flex-wrap items-center justify-between gap-x-4 gap-y-2 px-4 py-3">
            <span className="text-body font-medium text-ink">清空溶解</span>
            <Switch
              label="清空溶解"
              checked={settings.clearDissolve}
              onCheckedChange={(checked) => onUpdate('clearDissolve', checked)}
            />
          </div>
        </div>
      </section>

      <section aria-label="消息与助手" className="flex flex-col gap-2">
        <h3 className="px-1 text-small font-medium text-ink-3">消息与助手</h3>
        <div className="solid-card flex flex-col overflow-hidden rounded-[20px]">
          <div className="flex min-h-12 flex-wrap items-center justify-between gap-x-4 gap-y-2 border-b border-divider px-4 py-3">
            <span className="text-body font-medium text-ink">消息气泡动画</span>
            <Switch
              label="消息气泡动画"
              checked={settings.chatSendEnabled}
              onCheckedChange={(checked) => onUpdate('chatSendEnabled', checked)}
            />
          </div>

          <div className="border-b border-divider px-4 py-3.5">
            <div
              role="radiogroup"
              aria-label="消息气泡动画曲线"
              className={cn('grid grid-cols-2 gap-2.5', !settings.chatSendEnabled && 'pointer-events-none opacity-50')}
            >
              {bubbleOptions.map((option) => {
                const active = settings.bubbleMotion === option.value;
                return (
                  <button
                    key={option.value}
                    type="button"
                    role="radio"
                    aria-checked={active}
                    disabled={!settings.chatSendEnabled}
                    data-enter={option.value}
                    onClick={() => {
                      onUpdate('bubbleMotion', option.value);
                      setReplayTick((t) => t + 1);
                    }}
                    className="preview-card press disabled:cursor-not-allowed"
                  >
                    <span className="preview-enter-sample" aria-hidden="true">
                      <span className="preview-enter-stack">
                        <span className="preview-enter-bubble preview-enter-bubble--prior" data-standing="true">
                          {priorBubbleText}
                        </span>
                        <span
                          key={`${option.value}-${bubbleStep}-${replayTick}`}
                          className="preview-enter-bubble"
                        >
                          {activeBubbleText}
                        </span>
                      </span>
                      <span className="preview-enter-dock" />
                    </span>
                    <span className="preview-card-label">{option.label}</span>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="flex flex-col gap-2.5 border-b border-divider px-4 py-3.5">
            <span className="text-body font-medium text-ink">回复动效</span>
            <div role="radiogroup" aria-label="回复动效" className="grid grid-cols-2 gap-2.5">
              {statusOptions.map((option) => {
                const active = settings.statusMotion === option.value;
                return (
                  <button
                    key={option.value}
                    type="button"
                    role="radio"
                    aria-checked={active}
                    onClick={() => onUpdate('statusMotion', option.value)}
                    className="preview-card press"
                  >
                    {option.value === 'sweep' ? (
                      <span className="fx-sweep text-[13px] font-semibold text-ink-2" aria-hidden="true">
                        正在生成回复…
                        <span className="sweep-band">
                          <span className="sweep-glyphs" data-text="正在生成回复…" />
                        </span>
                      </span>
                    ) : (
                      <span className="fx-wash text-[13px] font-semibold" aria-hidden="true">正在生成回复…</span>
                    )}
                    <span className="preview-card-label">{option.label}</span>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="flex min-h-12 flex-wrap items-center justify-between gap-x-4 gap-y-2 border-b border-divider px-4 py-3">
            <span className="text-body font-medium text-ink">聊天区滚动动画</span>
            <SegmentedRadio
              label="聊天区滚动动画"
              value={settings.scrollMotion}
              onValueChange={(value) => onUpdate('scrollMotion', value)}
              options={scrollMotionOptions}
            />
          </div>

          <div className="flex flex-col gap-2 px-4 py-3.5">
            <div className="flex items-center justify-between gap-2">
              <label htmlFor={sandboxId} className="text-small font-medium text-ink-2">输入体验</label>
              <Button
                variant="ghost"
                size="sm"
                onClick={() => {
                  dissolveAndClearInput(sandboxRef.current, settings.clearDissolve);
                  setSandboxText('');
                  sandboxRef.current?.focus();
                }}
              >
                清空
              </Button>
            </div>
            <input
              ref={sandboxRef}
              id={sandboxId}
              type="text"
              spellCheck={false}
              value={sandboxText}
              onChange={(event) => setSandboxText(event.target.value)}
              placeholder="输入文字试试…"
              className="w-full rounded-[14px] bg-well px-3.5 py-2 text-body text-ink outline-none placeholder:text-placeholder"
            />
          </div>
        </div>
      </section>
    </>
  );
}
