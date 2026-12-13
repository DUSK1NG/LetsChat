# 交互与体验工艺规范（Interaction Craft）

> 本文件是 `docs/project/steering/design-language.md` 的手感与认知层补充：设计语言管"长什么样"，这里管"摸起来什么样、错的时候怎么活、用户脑子里在算什么"。
> 每一条术语都必须落到一条**可执行规则**（含数值或判据）和一个**代码落点**；没有落点的条目写成"待办"，不写空话。

## 0. 读法

- **状态**三档：`已实现`（有代码且有测试或可复现测量）、`部分`（有机制但缺校准/缺接入）、`缺失`（有意不做或尚未做，见 §14）。
- **规则**一栏是可判定的：写数值、写阈值、写"不得"。评审时逐条打勾，不辩论品味。
- 新增交互前先在这里找到对应术语；找不到就说明这是一次新范式，需要先在 §1 立规。

## 1. 七条不可协商的约定

1. **一切延迟都必须可被意图取消。** 任何 `setTimeout` 驱动的显隐，进入/离开成对存在，且指针进入必须取消离开定时器。反例：悬停条 150ms 消失但进入不清定时器 → 指针来回抖动时会闪。
2. **一切位置都必须有锚。** 内容变化时用户正在看的那一行不得移动（滚动锚定、空间连续性、对象恒常性三者是一件事的三种说法）。
3. **一切耗时都必须有收口。** 命令 15s 超时、流式 240ms 渐显、上传六态终态；没有终态的状态机不允许上线。
4. **一切动效都必须服从 `html[data-effects]`。** 通过 `lib/motion.ts` 的 `scaled()/effectsDisabled()` 取时长，不得在组件里写死 `300ms`。
5. **一切颜色都来自令牌。** 颜色字面量被 ESLint 拦截；对比度正文 ≥ 4.5:1、大字与图形 ≥ 3:1。
6. **触摸与键盘不是降级路径。** `hover:none` 下不得存在只靠悬停才能到达的功能；`:focus-visible` 必须与悬停等价。
7. **焦点与占位符是内容，不是装饰。** 焦点指示器对外圈的对比度 ≥ 3:1（WCAG 1.4.11，取 `--focus-ring` 而非 `--accent`），占位符若承担说明职责按正文 ≥ 4.5:1 要求。

## 2. 操作手感与交互精度

| 术语 | 规则 | 落点 | 状态 |
| --- | --- | --- | --- |
| 触摸容差 touch slop | 指针位移 < 8px 的一律视为按压而非拖拽；`up` 时位移 ≤ 8px 才合成 tap；长按与滑动互斥（滑动 > 8px 即取消长按） | `lib/pointerIntent.ts` `intentDefaults.slopPx`；`hooks/useLongPress.ts`；`components/ui/glassLens.ts:113` | 部分（手势层已统一，消息区仍是原生滚动） |
| 滞回机制 hysteresis | 任何"接近/离开"判定都用双阈值，且 exit > enter；禁止单阈值 | `lib/pointerIntent.ts` `createHysteresis()`；`components/chat/MessageList.tsx:17-18`（贴底 40px 锁 / 80px 解） | 已实现 |
| 输入缓冲 input buffering | 发送单飞行（pendingIdRef）+ 15s 超时；IME 合成期（`isComposing` / keyCode 229）不得触发提交 | `components/composer/Composer.tsx:88-89,256-263`；`lib/inputMotion.ts:582` | 部分（无按帧合并与背压队列） |
| 手势消歧 gesture disambiguation | 越过 slop 后按"领先轴 - 次轴 ≥ 6px"锁定单轴，锁定后本次手势不得改轴 | `lib/pointerIntent.ts` `hysteresisPx`；`styles/app.css:221` `.seg-pill{touch-action:pan-y}` | 已实现（新增统一层） |
| 指针捕获 pointer capture | 拖拽一旦成立必须 `setPointerCapture`，并在 `lostpointercapture` 与 `pointercancel` 双路径收尾；捕获失败静默降级 | `components/ui/glassLens.ts:117`；`components/shell/ResizeHandle.tsx:33` | 已实现 |
| 指针取消 pointercancel | 取消**绝不**合成 tap/double-tap，并清空已缓冲的 tap；取消后到达的 `up` 必须被忽略 | `lib/pointerIntent.ts` `cancel()`/`up()` 守卫；`glassLens.ts:157` | 已实现 |
| 触觉反馈 haptics | 桌面 WebView2 无 `navigator.vibrate`，不做会静默失效的调用；Android 端只在"长按成立/撤回成功"两处震动，且跟随系统触感开关 | — | 缺失（有意） |
| 惯性滚动 momentum | 交给系统滚动层，不自行实现衰减；程序化滚动只允许一条控制器（`glideToBottom`），避免与原生 smooth 打架 | `components/chat/MessageList.tsx:36-90` | 已实现（委托原生） |
| 滚动吸附 scroll snap | 不做 CSS scroll-snap：虚拟列表 + 变高行会让吸附点抖动。唯一的"吸附"是透镜释放后取最近项 | `glassLens.ts:138-151` | 缺失（有意，见 §14） |
| 橡皮筋效应 rubber-banding | 不做自定义回弹：边界回弹由原生 overscroll 提供，容器一律 `overscroll-behavior: contain` 切断链式滚动 | `styles/app.css:460`；`components/ui/dialog.tsx:69,76,91` | 缺失（有意） |
| 悬停意图 hover intent | 进入延迟 110ms、离开宽限 150ms；穿行不留痕；touch 指针完全忽略；`:focus-visible` 无延迟；鼠标长按不得触发触屏操作条 | `hooks/useHoverIntent.ts`；`MessageBubble.tsx`（`HOVER_ENTER_MS=110`） | 已实现（CDP 实测：60ms false / 150ms true / 离开 120ms 仍 true / 280ms false） |

## 3. 响应速度与动效

| 术语 | 规则 | 落点 | 状态 |
| --- | --- | --- | --- |
| 感知延迟 perceived latency | 提交即渲染乐观气泡（≤1 帧）；等待态必须可见（waiting 图标 + 60% 透明度）；>15s 视为失败并给重试 | `app/WorkspacePage.tsx:331-338`；`MessageBubble.tsx:448-478` | 已实现 |
| 帧间隔稳定性 frame pacing | 逐帧采样 rAF 间隔，>1000ms 的帧记一次掉帧；弹簧积分固定 1/240 子步、单帧 dt 上限 1/15s（长停顿不得瞬移） | `performance/frameTelemetry.ts`；`lib/spring.ts:69-89` | 部分（遥测已接，自研弹簧未接 UI） |
| 弹簧动画 spring | 统一四档预设，禁止逐组件手调 stiffness；时长由 `--dur-*` 与 `scaled()` 决定 | `lib/spring.ts` `springPresets`；`ui/glassLens.ts`（snappy 档 + `retarget` + 拖拽接管）；`MessageList.tsx:93`、`ui/dialog.tsx:26`（framer 侧） | 已实现（透镜位置由自研弹簧驱动，快速连点时 `retarget` 保留速度；framer 侧仍用其自带弹簧）。坑：Select 变更曾把整个几何 effect 一起重跑，ResizeObserver 的**首次观测**回调走 snap 分支，弹簧刚出生就被打死——透镜实际是瞬移的；修法 = 几何 effect 与选中项解耦 + 忽略首次观测 |
| 可中断动画 interruptible | 滚动类动画必须能被 wheel/touchstart/pointerdown/PageUp/ArrowUp/Home/Space 打断；打断即停，不留惯性尾巴 | `MessageList.tsx:49-73` | 已实现 |
| 速度连续性 velocity continuity | 重定向时携带当前速度，禁止归零重启（framer `animate` 默认会归零，这是自研 `createSpring` 存在的唯一理由） | `lib/spring.ts:142-148` `retarget()` | 部分（库就绪，尚无消费者） |
| 对象恒常性 object constancy | 列表项以 `messageId` 为 key；删除时把行克隆到退出层再 `animationend` 清理，禁止原地复用导致"变脸" | `MessageBubble.tsx:522-534`；`MessageList.tsx:459-519` | 已实现 |
| 空间连续性 spatial continuity | 条目增删用 translate 补偿（`--cirrus-row-offset`），阶梯 0.06/0.055s；发送气泡从 `--send-x/--send-y` 原点起飞；**整屏换屏**用 View Transition 波扩散：新画面以点击点为圆心 `clip-path: circle()` 展开到覆盖最远角（`--wave-x/y/r`），旧画面 `scale(.985)` 内收并失焦，快照内部不再重放入场动画（`html[data-wave='on'] .view-enter{animation:none}`） | `MessageList.tsx:427-539`；`styles/app.css:466-471`；`lib/waveTransition.ts`；`app/App.tsx` 的 `navigate()`；`app/WorkspacePage.tsx` 的 `switchPhoneView()`；`styles/app.css` 的 `@keyframes wave-reveal / wave-push-out` | 已实现 |
| 乐观更新 optimistic update | 先入 outbox 并渲染，服务端回推同 id 即剪除；失败回退且保留重试入口 | `app/WorkspacePage.tsx:352-369,417-439` | 已实现 |
| 渐进式渲染 progressive rendering | 虚拟列表 overscan 10；离屏行 `content-visibility:auto` + `contain-intrinsic-size`；重面板（emoji、搜索）首次打开才动态 import | `MessageList.tsx:193-202`；`styles/app.css:466`；`ui/EmojiPopover.tsx:41` | 已实现 |

## 4. 状态管理与体验连续性

| 术语 | 规则 | 落点 | 状态 |
| --- | --- | --- | --- |
| 滚动锚定 scroll anchoring | 不依赖 CSS `overflow-anchor`：自己 pin 贴底元素、总高变化后再 pin、上行加载保持可视锚点 | `MessageList.tsx:241-273,330-368` | 已实现 |
| 滚动位置恢复 scroll restore | 切回会话必须回到离开时的那一行；持久化键 = `会话 key + messageId`，恢复优先级 未读分隔 > 锚点 > 贴底 | `MessageList.tsx`（`restoreAnchorId` / `reportAnchor` / 恢复 `useLayoutEffect`）、`app/App.tsx`（`scrollAnchor` 状态与快照消费 + `restoreAnchor`）、`hooks/useUiSnapshot.ts` | 已实现（锚点 = 视口顶部那条消息；在底部时为空 = 重开贴底；`align:'start'`，精度到一条消息高；验收 §13.11） |
| 状态持久化 persistence | 只持久化"用户做过的选择"（设置、主题、侧栏宽、筛选、草稿），不持久化派生状态；写入前过白名单 sanitize | `state/appSettings.ts:256-270`；`ResizeHandle.tsx:13-19` | 已实现 |
| 状态恢复 restore | 恢复只做一次，且必须等连接就绪（connected/reconnecting）；保存 300ms 防抖，`pagehide` 立即 flush | `App.tsx:113-135`；`useUiSnapshot.ts:36-46` | 已实现 |
| 焦点管理 focus management | 打开浮层把焦点交给其中第一个可操作元素；关闭必须归还触发元素（`requestAnimationFrame` 后 focus）；圈闭由 Radix 提供 | `ui/dialog.tsx:29,73`；`ChatHeader.tsx:69-73`；`Composer.tsx:123-127` | 已实现 |
| 任务恢复延迟 task-resume latency | 恢复预算 ≤ 1 帧（快照读取同步）+ 1 次快照（Rust 侧）；超过 300ms 必须给骨架，不得白屏 | `App.tsx:113-135` | 部分（不含滚动位置与焦点） |

## 5. 软件架构与可靠性

| 术语 | 规则 | 落点 | 状态 |
| --- | --- | --- | --- |
| 优雅降级 graceful degradation | 一条 `data-effects="off"` 全链降级；无 backdrop-filter 用实色替代；`forced-colors` 隐藏动画层；渲染异常落错误页而非白屏 | `lib/motion.ts:19-26`；`app.css:447-453`；`ErrorBoundary.tsx:41-52` | 已实现 |
| 渐进增强 progressive enhancement | 能力探测后再用：WAAPI、`DOMMatrixReadOnly`、`Intl.Segmenter`、`:has()` 均有回退分支；新增 API 必须先探测 | `lib/inputMotion.ts:19`；`glassLens.ts:138` | 已实现 |
| 本地优先 local-first | 真源在本地 Rust：网络只作传输，读模型可以离线；前端不得把服务端当唯一真源 | `bridge/chatBridge.ts:97-132` | 部分（消息无前端读模型） |
| 离线优先 offline-first | 断连发送进 outbox（`deliveryState:'waiting'`，灰色待发），重连 FIFO 冲刷；队列必须持久化才算达标 | `Composer.tsx:212-219`；`WorkspacePage.tsx:321-329` | 部分（队列未持久化） |
| 幂等性 idempotency | 分块事件按 `receivedIndexes` 去重；outbox 用 messageId + commandId 双键，重复到达直接 no-op | `bridge/attachmentEvents.ts:76`；`WorkspacePage.tsx:352-369` | 已实现 |
| 竞态条件 race conditions | 单飞行 + `flushingIds` 防重入；过期响应靠递增序号/`cancelled` 旗标丢弃，不靠时间猜 | `WorkspacePage.tsx:373-415`；`EmojiPopover.tsx:113-115` | 部分（无请求序号语义） |
| 最终一致性 eventual consistency | 乐观项与推送按 id 收敛，同一消息只出现一次；未确认项在重连后按 FIFO 重放 | `WorkspacePage.tsx:373-439` | 已实现 |
| 有限状态机 FSM | 有状态迁移的地方写显式联合类型 + 纯函数 reducer，禁止用布尔组合表示阶段 | `bridge/types.ts:99-121`；`bridge/attachmentEvents.ts:50-120`（上传六态） | 已实现（无库，等价物） |

## 6. 人机交互与认知

| 术语 | 规则 | 落点 | 状态 |
| --- | --- | --- | --- |
| 直接操纵 direct manipulation | 能拖就不点、能按住就不弹窗；透镜按压缩胀、侧栏宽度可拖、引用可点跳原文 | `FilterTabs.tsx:20`；`glassLens.ts:125-129`；`ResizeHandle.tsx:33` | 部分（消息本身不可拖排/滑回） |
| 自然映射 natural mapping | 空间方向与结果方向一致：滚到底 → 新消息在下方；回到顶部 → "加载更早"在上方 | `MessageList.tsx:330-368` | 已实现 |
| 可供性 affordance | 可点的东西必须有 `cursor-pointer` + `press` 类 + `aria-label`；`hover:none` 下不得隐藏唯一入口 | `ConversationRow.tsx:32`；`MessageBubble.tsx`（`useLongPress` 380ms 展开操作条、外部 `pointerdown` 收起） | 已实现（触屏操作条由长按驱动，不再 `hidden`） |
| 执行鸿沟 gulf of execution | 用户想做的事到能做的动作 ≤ 1 步：复制/回复/撤回/回应都在气泡旁，不进二级菜单 | `MessageBubble.tsx:498-517` | 已实现 |
| 评估鸿沟 gulf of evaluation | 每个操作必须在 1s 内给出可见反馈（CommandFeedback / toast / 投递勾） | `components/CommandFeedback.tsx`；`MessageBubble.tsx:448-478` | 已实现 |
| 模式错误 mode error | 有模式的界面必须显示当前模式并禁用模式外动作；破坏性操作二次确认 | `ui/menu.tsx:36`；`ui/dialog.tsx:36,63` | 部分（LAN/在线切换无能力禁用提示） |
| 认知卸载 cognitive offloading | 系统记住用户记不住的东西：草稿按会话留存、引用自动带入、未读与成员数行内可见 | `WorkspacePage.tsx:174-179,192-195`；`ConversationRow.tsx:52-68` | 部分（快捷键仍需背诵，缺命令面板） |
| 认知黏滞性 cognitive stickiness | 用户停在旧心智模型上时，用同一位置、同一措辞迁移；重命名/改版必须保留原位置与旧文案的可发现性 | `ChatHeader.tsx:56-61` | 部分 |
| 过早承诺 premature commitment | 提交前一切可退（引用可 Esc 清除、草稿不丢）；提交后至少可撤销（撤回 + 本地删除） | `Composer.tsx:292-297` | 部分（发送即入 outbox，不可拦截） |

## 7. 信息架构与导航

| 术语 | 规则 | 落点 | 状态 |
| --- | --- | --- | --- |
| 信息气味 information scent | 列表行必须能回答"点进去有什么"：未读数、成员数、私密/AI/免打扰、在线状态；缺最后一条消息摘要 | `ConversationRow.tsx:26-72`（第二行 = 摘要，原人数退到 `title`）；`lib/lastMessageScent.ts`；`hooks` 侧 `lib/useMessageScent.ts` | 部分（本轮补上"最后一条消息"摘要，来源是本次运行见过消息的会话；桥接层出 `lastMessagePreview` 之前，重开应用这些行会退回人数） |
| 信息觅食 information foraging | 搜索必须在 1 屏内收敛（筛选 tab × 文本 query 组合）；搜索框只在会话数 ≥6 时出现，避免常驻噪声 | `ConversationSidebar.tsx:38,49,78-89`；`conversations.ts:11-27` | 已实现 |
| 渐进式披露 progressive disclosure | 低频、重、危险的东西后置：思考过程折叠、历史分页、低频操作进 ⋮、面板可开合 | `MessageBubble.tsx:254-260`；`WorkspacePage.tsx:510-519` | 已实现 |
| 分面导航 faceted navigation | 多个维度可叠加且互不清空；每个面显示命中数 | `FilterTabs.tsx:7-11`；`conversations.ts:11-27` | 部分（无多选面、计数未消费） |
| 语义距离 semantic distance | 操作紧贴其对象：气泡操作条距气泡 ≤ 8px（`-top-1` + `pr-2`），不放到顶栏 | `MessageBubble.tsx:493-497` | 已实现 |

## 8. 视觉感知与注意力

| 术语 | 规则 | 落点 | 状态 |
| --- | --- | --- | --- |
| 变化盲视 change blindness | 状态变化不得依赖"用户会注意到"：投递状态给图标 + 文案 + aria-live；未读给数字角标 | `MessageBubble.tsx:448-478` | 已实现 |
| 无意视盲 inattentional blindness | 新消息到达时，若用户不在底部，不抢滚动，只给"N 条新消息"胶囊 | `MessageList.tsx`（newCount 分支） | 已实现 |
| 注意力捕获 attentional capture | 动效只允许出现在"用户自己触发的动作"和"必须被看见的到达"上；滚动中禁止入场动画 | `MessageList.tsx:459-475`（历史消息不重放入场） | 已实现 |
| 凸显效应 salience | 一屏只允许一个最高强调（accent-strong）；危险色只用于失败/删除 | `styles/tokens.css`（`--accent-strong`/`--danger`） | 已实现 |
| 图底关系 figure-ground | 浮层必须靠 `shadow-float`/`surface-glass` 与背景分离；正文对比度 ≥4.5:1 | `app.css:451`；`MessageBubble.tsx:498` | 已实现 |
| 视觉重量 visual weight | 同一层级用同一字号+字重；气泡内正文 0.875rem 不与元信息 0.75rem 混级 | `tokens.css:131-134` | 已实现 |
| 视觉节奏 visual rhythm | 组间距 > 行间距：同组 0、跨组 ≥ 8px；日期分隔 36px 高 | `MessageList.tsx:196`（`dateLabels → +36`） | 已实现 |
| 感知均匀性 perceptual uniformity | 深浅主题使用同一对比阶梯（3 级文本色），不靠肉眼各自调；相邻档的明度差应大致等比，不得出现断崖 | `tokens.css:59-63,243-246` | 部分（浅色 5.36:1 → 3.47:1 为断崖；两套主题都缺第 4 档） |

## 9. 人体工学

| 术语 | 规则 | 落点 | 状态 |
| --- | --- | --- | --- |
| 菲茨定律 Fitts's law | 目标 ≥ 32px（图标按钮 size-8）；贴边元素（发送、贴底）利用屏幕边缘的无限宽度 | `MessageBubble.tsx:489`；`Composer` 发送键 | 已实现 |
| 导引定律 steering law | 需要穿过窄通道的操作（透镜滑块）不得放在滚动容器内；通道高度 ≥ 28px | `FilterTabs.tsx:20`；`glassLens.ts` | 已实现 |

## 10. 视觉工艺与字体排版

| 术语 | 规则 | 落点 | 状态 |
| --- | --- | --- | --- |
| 光学对齐 optical alignment | 图标与文字混排时用 `items-center` + 微调 `translate-y`，不用 `baseline` 硬对齐；圆角容器内文字左内距 ≥ 图标边形距 | `styles/app.css`（`.message-meta` 等） | 部分（无系统性补偿，逐处手调） |
| 光学居中 optical centering | 图标容器内图标须做视觉居中（(容器-字形)/2 向下取整），禁止直接 `place-items:center` 后不检查 | `MessageBubble.tsx`（`size-8` 容器 + 16px 图标 = 几何居中，字形未超调补偿） | 部分 |
| 光学尺寸 optical size | 小字号下加字重补偿（12px 用 medium），大字号减字重；但字号下限不得低于 11px，否则补偿也救不回可读性 | `tokens.css:131-134` | 部分（全仓 14 处 px 字号，含 10.5/11/11.5px 下限） |
| 字形超调 overshoot | 圆形/尖角字形超出对齐框的部分不参与布局测量，用负 margin 抵消 | — | 部分（当前无超调补偿，靠系统字体光学特性） |
| 基线对齐 baseline alignment | 同一行内多字号文本 `items-baseline`，不混用 `items-center` | `ChatHeader.tsx:95`；`MessageBubble.tsx:232`（`items-baseline`） | 部分（全仓仅这两处，其余混排仍 `items-center`） |
| 等宽数字 tabular numerals | 一切会变化的数字（未读数、时间、进度）必须 `font-variant-numeric: tabular-nums`，禁止比例数字导致跳动 | `styles/app.css:138` `.num`；`MessageBubble.tsx:232,354`；`ApprovalBanner.tsx:63`；`ConnectPages.tsx:527` | 已实现（本轮补齐待处理条数与重试倒计时两处） |
| 字偶间距 kerning | 启用 `font-kerning: normal`；中文标点用 `text-spacing-trim: trim-start` 收行首空白；中英混排 `text-autospace: normal` | `app.css:101`（kerning）；`text-spacing-trim` / `text-autospace` 见 §15 待办 | 部分（tracking 仍四套并存：0.18em/0.2em×2/0.25em，入房码需统一并补尾字距） |

## 11. 无障碍与包容性设计

| 术语 | 规则 | 落点 | 状态 |
| --- | --- | --- | --- |
| 动态字号 dynamic type | 字号走 rem + 用户设置（`--message-font-size`），不做 px 硬编码正文；系统字体放大 200% 不得裁切 | `tokens.css:131-134`；`app.css:483` | 部分（`--message-font-size` 被覆写成 13px/16px，放大不跟随） |
| 情境性能力受限 situational impairment | 强光、单手、移动中：触摸目标 ≥32px、对比度留余量、动效可关、静音可切 | `appSettings.ts`（bubbleMotion/scrollMotion/effects） | 已实现 |

## 12. AI 交互设计

| 术语 | 规则 | 落点 | 状态 |
| --- | --- | --- | --- |
| 混合主动性 mixed-initiative | AI 不得抢话：流式输出可被用户中断（停止按钮），插入用户消息时不打断已有回复 | `MessageBubble.tsx`（stop 分支）；`MessageList.tsx:191` `hasActiveStream` | 部分 |
| 可调节自主性 adjustable autonomy | 每个 AI 会话给出明确的"自动/需确认"档位，且档位可见、可随时改 | `state/appSettings.ts`（预留） | 缺失 |
| 信任校准 trust calibration | 回复必须标出不确定性来源：AI 非加密、思考过程可展开、撤回/失败可见；禁止把未验证当已确认 | `ConversationRow.tsx:46-50`（AI 标记）；`MessageBubble.tsx:254` | 部分 |

## 13. 验收清单（可程序化测量）

1. 悬停 `data-actions-visible`：进入 60ms 内仍为 `false`，110ms 后 `true`，离开 100ms 内保持 `true`，160ms 后 `false`。
2. 手势：`pointerIntent` 单测 13 例全绿（tap/drag/轴锁/长按/双击/取消/滞回）。
3. 无裁切：`document.documentElement.scrollWidth <= clientWidth`，且每个 `.message-bubble` 的 `scrollWidth <= clientWidth + 1`（深浅主题 × 窄屏 360px 各测一次）。
4. 对比度：正文/次要文本对背景 ≥4.5:1，图标/边框 ≥3:1。
5. 减弱动效：`html[data-effects=off]` 下所有 `transition-duration` 计算值为 0，且无 `animation` 运行。
6. 焦点：Tab 到气泡内按钮时操作条可见且可点（`focus-within` + `:focus-visible`）。
7. 焦点可见度：聚焦输入框后 `.composer-surface` 的 `box-shadow` 环颜色 = `--focus-ring`，且该色对外圈背景 ≥ 3:1（实测浅 #a1472c/白 6.08:1、深 #e49478/底部 6.79:1）。
8. 占位符：`--placeholder` 合成到实际底色后 ≥ 4.5:1（实测浅 rgba(22,22,22,.60) 4.73:1、深 rgba(245,245,247,.50) 4.74:1）。
9. 触屏操作条：`hover:none` + 360px 下，`pointerdown` 380ms 后 `data-actions-visible=true`、气泡 `user-select:none`、操作条 rect 完全落在视口内且在气泡上方（实测 self 100–344 / peer 60–304，均 ≤360）。
10. 首帧减弱动效：`prefers-reduced-motion: reduce` 且尚未写入 `data-effects` 时，所有 `animation`/`transition` 计算值为 `none`；用户显式选"始终开启"（`data-effects=on`）不受影响。
11. 恢复位置：把会话滚到中部再切走切回，首帧可见的第一条消息 = 离开时视口顶部那条（`scrollIntoView` 记录的 `data-testid`）；滚到底部再切走，切回仍在底部；有未读分隔线时以分隔线为准（`MessageList.test.tsx` 3 例）。
12. 摘要气味：同一会话收到新消息后，侧栏该行第二行 = 最后一条消息（自己发的带"我："，群聊带发送者名，文件/图片分别显示 `[文件]`/`[图片]`），换行被压平且上限 96 字；成员数不丢，退到行的 `title`（`ConversationSidebar.test.tsx` 1 例 + `lastMessageScent.test.ts` 11 例）。
13. 命中区：色卡视觉直径 20px，指针目标 32px（`::before inset:-6px`），点距离圆点边缘 5px 处仍能选中——低于 WCAG 2.2 的 24px 不再成立。
15. 波扩散转场：点「局域网聊天」后 70ms 处 `::view-transition-new(root)` 的 `clip-path` 半径已长到 236.7px（原点=指针 640,450），`wave-reveal`/`wave-push-out` 各 460ms 在跑，`html[data-wave='on']` 让 `.view-enter` 的 `animationName` 为 `none`（不重放）；`--wave-r` = 到最远角的距离（1280×900 从 (300,220) 起算 = 1193px）；`prefers-reduced-motion: reduce` 下不创建快照（无 `data-wave`、`animationName=none`）但换屏照常完成；无 `document.startViewTransition` 时同步切换。单测 `waveTransition.test.ts` 6 例。
14. 动效连续性：透镜在位移途中被再次指派新目标时不回到静止速度（`planLensMotion` 判定 `retarget`），`html[data-effects=off]` 或 `prefers-reduced-motion: reduce` 时一步到位（`glassLens.test.ts` 4 例）。CDP 实测（390×844，外观主题三选一，3px↔127px）：单击 3 → 130.33（snappy 档 ζ≈0.73 的回弹）→ 127，约 24 帧各有独立位移；位移中途改目标时上一帧 +18.86px、下一帧 −1.32px 直接反向，无零速停顿；按住拖动 +6px 时位移恰为 +6px，松手由弹簧接手；抓住滑行中的透镜 64.01 → 64.01，无回跳。
16. 浮层编舞（CSS 承载，`data-state` 驱动）：`framer-motion` 已从 `src` 清零，13 个文件的入场/退场改由 `app.css` 的 keyframes + `usePresence`（唯一卸载定时器）承担。CDP 实测（1280×900，`prefers-reduced-motion: no-preference`）：
    - 会话信息面板：`info-panel` 从 `translate: 20px 0` / `opacity 0` 到 `0px` / `1`，34ms 时 20px/0.00、137ms 时 1.85px/0.91、302ms 归零，`animation: info-slide-in 0.26s`；关闭后 `data-state=closing` 走 `info-slide-out 0.12s`，330ms 内节点移除。
    - Dialog：`dialog-surface` 的 `data-motion-preset=default` → `dialog-rise 0.26s`，`scale` 0.97 → 0.9847/0.9956 → 1、`opacity` 0→1；遮罩 `surface-fade-in 0.15s`；Esc 关闭后 `data-state=closing` + `dialog-sink 0.12s` 且 `inert=true`（关闭中不可点、不可聚焦），移除后 DOM 无残留。
    - 表情弹层：`emoji-pop 0.26s`（`scale` 0.978→1，`inert=false`），Esc 后 `emoji-unpop 0.12s` 且 `inert=true`，350ms 内移除。
    - 发送键：`.composer-send` 由 `scale .85` 起跳，`send-pop 200ms var(--ease-spring)`，105ms 处过冲到 1.0126 再回落 —— 证明接管的是真弹簧曲线而非线性补间。
    - 引用条：`quote-rise 0.26s`，`opacity` 0→0.27→0.66→0.91→1。
    - `prefers-reduced-motion: reduce`：`dialog-surface` 与 `.dialog-overlay` 的 `animationName` 均为 `none`、无 `scale/translate` 过渡、`opacity` 直接 1，关闭 120ms 内移除 —— 功能不靠动画成立。
17. 动效试验台（可手动验证）：`frontend/motion-lab.html` + `frontend/src/motionLab.tsx`，只 `import` 仓库里的真实实现（`lib/waveTransition`、`lib/spring`、`lib/presence`、`hooks/useLongPress`、`components/ui/dialog`），不复制代码，也不进生产构建（`vite build` 只走 `index.html`）。CDP 实测：
    - 波扩散（360×780 触屏，点「设置」）：70ms 时 `::view-transition-new(root)` 的 `clip-path: circle(230.713px at 120px 300px)`、`--wave-x=120px`、`html[data-wave=on]`；760ms 后 `data-wave` 清空、屏已切到「设置」。
    - 透镜（1280×900）：4px 起滑向 602px，采样 117.56 / 298.89 / 504.96 / 576.65 / 608.82 / 617.97（过冲 +15.97 再回落 602）；滑到 547.19px（v 2209px/s）时点「再追一格」到 901px，随后 8 帧位移 +106.25 / +57.48 / +51.95 / +43.33 / +34.85 / +26.25 / +18.41 全部同向、速度 2209→3515→3348→2931→2411→1874→1379→957 px/s，无零速停顿；读数目标箭头同步变成 901.0px。
    - Dialog：45ms 时 `dialog-rise 0.26s`、`scale=0.978148`、遮罩 `surface-fade-in`；点遮罩关闭 → `data-state=closing`、`dialog-sink 0.12s`、`inert=true`，420ms 后 DOM 无残留。
    - 面板退出 `info-slide-out 0.12s`（400ms 内移除）；表情 `emoji-pop` → `emoji-unpop` 且 closing 时 `inert=true`；发送键 `send-pop 0.2s`。
    - 触屏（360×780、深色、`touch`）：按住气泡 250ms 不展开、约 380ms 展开、点外部收起、滑动 40px 取消；`--press-scale=.97`；Dialog rect 16–344 全在视口内。
    - 无裁切：1280×900 与 360×780（深、浅各一次）`scrollWidth == clientWidth`，`section/header/footer` 与所有 `[data-testid]` 的 rect 均未越界。
    - `prefers-reduced-motion: reduce`：`data-wave` 不出现、`::view-transition-new(root)` 的 `animationName=none` 但换屏完成；Dialog `data-motion-preset=instant` + `animationName=none`；透镜一步到位（16ms 后已在 901px）；`--press-scale=1`。

## 14. 有意不做的事（以及为什么）

- **自定义橡皮筋回弹**：Tauri/WebView2 的原生 overscroll 已经正确，自绘会与滚动层抢帧；`overscroll-behavior:contain` 更符合"聊天列表不带动整页"的需要。
- **CSS scroll-snap**：虚拟列表行高动态测量，snap 点会在测量后移动，产生跳动；透镜的"最近项吸附"在 JS 侧已满足需求。
- **惯性滚动的自研实现**：同上，原生滚动在合成器线程跑，JS 版必掉帧。
- **触觉反馈**：桌面无该能力，做会变成静默失败的死代码；Android 端留待有真机验收时再接。
- **no-JS 降级**：桌面壳内运行，无此场景。
- **触屏拖选片段**：`hover:none` 下气泡 `user-select:none`，长按的含义因此唯一＝"这条消息"，复制走操作条；代价是触屏不能人选一段文字，属已知取舍。
- **拖拽挤压写进 transform**：透镜被按压拖动时的 `scaleX/scaleY` 改由 CSS `scale` 属性承担，`transform` 通道完全让给弹簧。否则松手瞬间弹簧接管 `transform`，挤压会被一步取消（原来靠 CSS 过渡兜住）。代价是挤压与位移由两个通道各自插值，极端快速拖拽时肉眼分辨不出。
- **每个点击都开波**：只在整屏切换（选模式、进/出设置、窄屏列表↔聊天）时抓快照；列表内点会话、开合浮层不抓——一次快照等于整屏重绘加一层合成器内存，收益远小于成本，与「省一点内存」的约束冲突。
- **审批行不做退场动画**：`ApprovalDialog` 的行原本用 framer 的 `layout` + 逐行 exit，改 CSS 后行删除即时消失、下方行瞬移。要复原得自己维护「正在退出」的行列表（新行进来还得插队），复杂度高于收益；`item-rise` 只保留入场。
- **摘：桥接层没有 last-message 字段，摘要来自本进程读到的消息；关掉应用再开，没有摘要的会话会退回人数那行。这不是缓存没写，而是没有数据源——不伪造一条"上次的消息"。
- **试验台不进生产包**：`motion-lab.html` 是 dev-only 的手动验收页，`vite build` 只以 `index.html` 为入口，所以它不会出现在产物里；要给人看就开 dev server。

## 15. 待办（按价值排序）

> 本表只覆盖交互工艺这一层。跨层的状态（平台能力、材质、安卓重构、性能预算）与先后顺序见 [体验升级总规划](experience-roadmap.md)。

| # | 事项 | 状态 | 证据 / 下一步 |
| --- | --- | --- | --- |
| 1 | **滚动位置恢复** | 已完成（本轮） | `MessageList.tsx` 的 `restoreAnchorId`/`onScrollAnchorChange` + `App.tsx` 快照消费；坑：锚点若同步读 `getVirtualItems()`，虚拟列表尚未量出新视口 → 必须 `requestAnimationFrame` 延后一帧；验收 §13.11 |
| 2 | **信息气味** | 前端一半已完成（本轮） | `lib/lastMessageScent.ts`（单行化、96 字上限、200 会话 LRU）+ `lib/useMessageScent.ts` + `ConversationRow` 第二行；**仍缺**桥接层 `lastMessagePreview + lastMessageAt`，在那之前重开应用摘要为空，退回人数 |
| 3 | **中英混排** | 未做 | `text-spacing-trim: trim-start` + `text-autospace: normal`，需先在 360px 实测无溢出 |
| 4 | **自研弹簧接线** | 已完成（本轮，首个接入点） | `ui/glassLens.ts`：`springPresets.snappy` + `retarget()` 保留速度 + 拖拽时以当前位置接管；CSS 只保留 `scale`/`width` 过渡，避免逐帧写入被 CSS 过渡二次插值。可选后续接入点：拖拽释放后的惯性、面板开合 |
| 5 | **命令面板** | 未做 | 降低快捷键背诵成本（认知卸载）；`Ctrl+K` 已占用，需另选 |
| 6 | **模式错误** | 未做 | LAN/在线切换时对模式外能力给出禁用原因，而不是只改菜单文字 |
| 7 | **令牌收敛（间距/圆角）** | 部分 | 颜色字面量已清零：`*.tsx` 0 处、`app.css` 仅 1 处装饰性 `rgba(0,0,0,.28)` 阴影（`app.css:296`）。仍未做：41 处 `rounded-[Npx]`、约 150 处 2px 半档间距、composer 22px 圆角、header 54px→52px |
| 8 | **规范漂移** | 已完成（本轮） | `docs/ui-design-spec.md` §1.1 令牌表与 §1.3 对比度表按 `tokens.css` 重写（14 行实测值）。仍未做：`eslintRules.test.ts` 只查 import 与颜色字面量，字号/间距/圆角/焦点环/对比度零测试 |
| 9 | **对比阶梯** | 未做 | 补第 4 档文本色（浅色 5.36:1 之后直接掉到 3.47:1），并把 10.5/11/11.5px 字号下限提到 12px |
| 10 | **目标尺寸** | 已完成（本轮） | 色卡视觉 20px + 命中区 32px（`.swatch-btn::before{inset:-6px}`）、间距 `gap-3`；验收 §13.13 |
| 11 | **波扩散转场（View Transitions）** | 已完成（本轮） | `lib/waveTransition.ts`（指针原点捕获、四角半径、`flushSync` 包更新、`data-wave` 生命周期、减弱动态/关闭动效/无 API 三路退化）+ `tokens.css` 的 `--dur-wave` + `app.css` 的 `wave-reveal`/`wave-push-out`；接入 `App.navigate()` 与 `WorkspacePage.switchPhoneView()`；验收 §13.15 |
| 12 | **玻璃材质 v2** | 未做 | 要 liquidglass 式的真折射：厚度梯度、镜面高光随指针移动、边缘色散；只在浮层/胶囊/容器上，正文永不玻璃化。验收：深浅主题文字对比度不降，API 31+ 才开真模糊，28–30 走磨砂+描边 |
| 13 | **按压/长按统一物理层** | 部分 | 已有 CSS `--press-scale`、`useLongPress`（时间源统一 `performance.now()`）、`pointerIntent` 滞回；缺：按压回弹统一到自研 `createSpring`，以及 `pointercancel` 后必须立即复位（与九项里的「指针取消」合并验收） |
| 14 | **安卓端 Compose 渐进重构** | 未开始 | 顺序：`ComponentActivity` → 补 `kotlin.srcDir` → `org.jetbrains.kotlin.plugin.compose`（对齐内置 2.2.10）→ 重算 `gradle.lockfile` 与 `verification-metadata.xml` → **列表复用第 0 步** → 波转场/按压层同参移植 → 28–30 磨砂降级。老 Java 屏保留可回退 |
| 15 | **变化盲视 / 执行鸿沟** | 未做 | 变化盲视：非焦点会话的新消息只用侧栏摘要+未读点，不抢焦点、不弹窗；执行鸿沟：快捷键要能被发现（与 #5 命令面板合并做，先做可见入口再做面板） |
| 16 | **动画运行时收敛（framer → CSS）** | 已完成（本轮） | 13 个文件去 framer（`grep framer-motion frontend/src` = 0），入场/退场 = `app.css` 的 `Surface choreography` 段 + `lib/presence.ts` 的 `usePresence` + `lib/motion.ts` 的 `presenceExitMs()`（与 `--dur-*` 同源）；主包 958.07 → 795.26 kB（gzip 300.11 → 245.51 kB）；验收 §13.16。**仍缺**：`package.json` 依赖条目未删（本机无 pnpm/corepack，删了会与 `pnpm-lock.yaml` 失配），需在有 pnpm 的机器 `pnpm remove framer-motion` 并重算 lockfile |
| 17 | **动效试验台（demo）** | 已完成（本轮） | `frontend/motion-lab.html` + `src/motionLab.tsx`（5 段：波扩散 / 弹簧滑轨 / 浮层编舞 / 手感 / 实测数字表，顶部有主题与动效开关）。打开方式：`cd frontend && node .\node_modules\vite\bin\vite.js --host 127.0.0.1` → `http://127.0.0.1:5273/motion-lab.html`；手机同一局域网用 `--host 0.0.0.0` 换 IP 访问。验收 §13.17 |
