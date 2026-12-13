# 体验升级总规划（状态台账）

> 这份文件回答一个问题：**这套「现代平台 + 交互工艺 + 材质转场 + 安卓」的规划，哪些做完了、哪些只做了一半、哪些根本没开始、哪些是故意不做。**
> 只记状态与证据，不写愿望。任何一条要改状态，必须同时补上证据（命令 + 数值，或 `文件:行`）。

配套文档：[交互工艺规范](interaction-craft.md)（逐条规则/落点/状态） · [Web 平台基线](web-platform-baseline.md)（能力清单与顺序） · [界面规格](ui-design-spec.md)（令牌与对比度） · [试验台（dev-only）](../frontend/motion-lab.html)

---

## 0. 先说怎么算「完成」

| 标记 | 含义 | 判定标准 |
| --- | --- | --- |
| ✅ 完成 | 机制在、有验收、可复跑 | 有单测或 CDP/adb 实测数值，写进本文件的「证据」列 |
| 🟡 完成但未完全实现 | 主机制已落地且验收通过，但**差一块**：依赖没到位、数据源缺失、只在一种指针/一种浏览器验过、性能与观感未测、或有意降级保留了已知偏差 | 必须在「差什么」里写清缺什么、什么条件下能补 |
| ⬜ 未开始 | 做法与验收都清楚，但没有代码 | 只出现在第 6 节 |
| 🚫 有意不做 | 做了得不偿失 | 必须写理由；理由消失才能重新提案 |
| ❓ 未验证 | 代码在，但本机无法判定（真机手感、观感、WebView 支持、堆与帧率） | 集中在第 8 节，禁止用「应该没问题」结案 |

**统计（2026-12-13）**：交互工艺表 70 行 = ✅41 / 🟡25 / 🚫4；平台路线 6 项 = ✅2 / 🟡1 / ⬜3；安卓 = 8 步中 ✅1 / 🟡5 / ⬜2（Compose 工具链与第一个 Compose 部件已接入，见 §4.7）。

---

## 1. 目标与不可协商项

目标：让 LetsChat 的**观感与手感**达到现代水平，而不是只把技术栈换掉；验收以数值为准，观感由真机人工判定。

七条不可协商（详见 [interaction-craft.md](interaction-craft.md) §1）：① 一切延迟可被意图取消；② 一切位置都有锚；③ 一切耗时都有收口；④ 一切动效服从 `html[data-effects]`；⑤ 一切颜色来自令牌；⑥ 触摸与键盘不是降级路径；⑦ 焦点与占位符算内容。

四条项目红线（AGENTS.md）：不关 TLS/不回退明文/不削弱 CSP 与验签；测试诚实（先失败测试、禁空真、未实测写「未验证」）；禁破坏性 Git；界面改动须深浅主题 + 窄屏无裁切、对比度达标、服从减弱动效。

---

## 2. 已锁定的决策（不要再问第二遍）

| # | 决定 | 结论 | 影响 |
| --- | --- | --- | --- |
| Q1 | 范围 | 视觉**和**手感都要 | 只做转场不算完成 |
| Q2 | 安卓时机 | 现在就动 | 安卓不再是「以后」 |
| Q3 | 本轮手法 | ① 按压/长按统一物理层 ② 滚动锚定的波形态 | 三者已定，不再扩 |
| Q4 | 设备 | 可以动，需要时用 adb 连手机 | 真机验收路径存在 |
| Q5 | 子智能体 | 只做侦察 / 测试 / 批量；机制设计与验收由主代理本人 | 不外包设计判断 |
| Q6 | 安卓策略 | 重构安卓端 | 见 §4.7 |
| Q7 | 「web3」定义 | 现代 Web 平台能力（View Transitions、现代 CSS、离线/PWA、内存预算），**不是**链上 Web3；额度要省内存 | PWA 单独判定为 🚫 |
| Q8 | 安卓技术栈 | 引入 Kotlin + Compose（与 Java 混编，老代码不动） | AGP 已内置 Kotlin 2.2.10 |
| Q9 | 迁移方式 | 渐进共存：ComposeView 宿主，逐屏替换，可回退 | 不搞大爆炸重写 |
| Q10 | 玻璃范围 | 局部玻璃化（容器/浮层/按钮/胶囊）；**正文永不玻璃化** | 可读性优先 |
| Q11 | 验收 | headless CDP 逐帧 + adb（install/dumpsys/screencap/screenrecord/logcat）；≥55fps 且掉帧 ≤2、30 分钟 PSS 增量 ≤40MB、冷启动 ≤1.5s | 数值先定，观感后议 |
| Q12 | 安卓第 0 步 | 列表复用（当前 `renderMessages` 先 `removeAllViews()` 再逐条 `addView`） | 比任何动效都重要 |
| Q13 | 观感 | 界面必须真的变，不是只换得更顺 | 单点动效不够（见 §12） |
| Q14 | 预算 | 材质与转场**两个都做**，接受工期翻倍 | 见 §3 顺序 |
| Q15 | 老机型 | 先牺牲观感：API 31+ 真模糊，28–30 磨砂 + 描边 + 设置里标注 | RenderEffect 只在 31+ |
| Q16 | 渲染路径 | 也重做；新代码一律 Compose；旧屏列淘汰清单 | — |
| Q18 | 本轮九项术语 | 触摸容差、滞回、指针取消、可中断动画、速度连续性、滚动锚定、空间连续性、变化盲视、执行鸿沟 | 只做这九项，不摊大饼 |
| Q19 | 手感结论 | 帧率/回弹/长按阈值的最终值停下等真机；其余先做 | 未验证单列 |
| — | PWA | 🚫 不做（桌面 Tauri、安卓原生、无浏览器分发目标） | 不留在待办里 |
| — | 内存治理 | 先收敛 `framer-motion` → CSS | ✅ 已完成 |

---

## 3. 路线图总表

| 阶段 | 事项 | 状态 | 证据 / 缺什么 |
| --- | --- | --- | --- |
| P0-0 | 规范与审计（55 术语 → 规则 + 落点 + 状态） | ✅ | [interaction-craft.md](interaction-craft.md)；`docs/ui-design-spec.md` §1.1/§1.3 已按 `tokens.css` 重写 |
| P0-2 | 动画运行时收敛（framer → CSS） | 🟡 | 13 文件去 framer、主包 958.07→795.26 kB（gzip 300.11→245.51）；差：`package.json` 依赖条目未删（本机无 pnpm/corepack，删了与 `pnpm-lock.yaml` 失配） |
| P0-2b | 浮层编舞（`data-state` + keyframes + `usePresence`） | ✅ | `lib/presence.ts`、`lib/motion.ts`、`app.css` 编舞段；CDP 数值见 interaction-craft §13.15 |
| P0-2d | 动效试验台（dev-only demo） | ✅ | `frontend/motion-lab.html` + `src/motionLab.tsx`；不进生产包 |
| P0-1 | VT 广化：共享元素（会话行 → 聊天头）、浮层进快照 | ⬜ | 需先把 Portal 挂载点移进 `#root` |
| P0-3 | CSS 原语补齐：`interpolate-size` / `field-sizing` / `@property` | 🟡 | 输入框 `field-sizing: content`（支持时不再每次改动量 scrollHeight，`Composer.test` 覆盖两条路径）；`:root { interpolate-size }` + `.message-reasoning::details-content` 让 AI 思考过程按内容高度展开；`@property` 用于 `--lg-blur`；差：WebView2 上的展开观感未看 |
| P1 | 材质 v2：边缘折射 + 磨砂中部（顶栏、输入框、菜单、Select、对话框、回到底部、三处滑块） | 🟡 | `lib/glassRefraction.ts`（SVG 位移贴图进 `backdrop-filter`，只在 Chromium/WebView2 生效）；消息从顶栏与输入框下面滚过（`WorkspacePage` chrome 浮层 + `MessageList` `chromeInsets`）；headless Chrome 截图确认边缘折弯、中部磨砂；设置「毛玻璃：跟随系统 / 始终开启」（`resolveGlass` → `<html data-glass>`），Windows 关闭透明效果时选「始终开启」仍是玻璃，「跟随系统」时行内说明为何是实色；差：WebView2 真机 GPU 开销未测；指针高光、色散按决定不做 |
| P2 | 九项手势/物理收尾 | 🟡 | 见 §4.3：滞回/指针取消/可中断/空间连续 已 ✅；触摸容差、速度连续、滚动锚定、变化盲视、执行鸿沟 尚需补校准 |
| P3 | 安卓：列表复用 → Compose 渐进重构 → 玻璃/弹簧/转场同参移植 | 🟡 | `src/main/kotlin/.../ui/` 11 个文件；玻璃顶栏与输入框、连续圆角控件、会话卡片与气泡节奏、列表最后一条预取、卡片展开转场；Xiaomi 14 Pro（API 37）真机逐项看过；差：API 28–32 无真机、旧屏淘汰清单（§4.7） |
| P4 | 认知与信息架构收尾（信息气味桥接、感知均匀性、动态字号、命令面板、模式错误） | 🟡 | 信息气味桥接已接（§5 #4）；其余逐项见 §4.5 / §4.6 |

---

## 4. 逐项台账

### 4.1 平台层

| 项 | 状态 | 证据 | 差什么 |
| --- | --- | --- | --- |
| 现代 CSS 原语 | 🟡 | `:has()` `@container` `@starting-style` `allow-discrete` `color-mix()` `corner-shape` 已在用 | `interpolate-size` / `field-sizing` / `animation-timeline` / `anchor positioning` / `@property` 未用 |
| PWA | 🚫 | 无 manifest、无 SW、无浏览器分发目标 | —（决策已划掉，不再讨论） |
| 内存与加载预算 | 🟡 | 设置页改为首次打开时加载（`React.lazy`）：主包 800.28→742.33 kB（gzip 247.54→233.11），设置页单独 58.68 kB；JS 堆基线（vite dev、300 条消息、GC 后）：加载后 16.0–16.1 MB、滚动 240 帧后 16.5–16.6 MB，DOM 节点 15899→15983 | `package.json` 残留 framer-motion；生产包的堆未采样 |
| 渐变/材质基础 | 🟡 | `backdrop-filter` + `--lg-*` + 三路降级（`@supports` / `prefers-reduced-transparency` / `data-effects=off`） | 材质 v2 未做 |
| 虚拟列表 | ✅ | `@tanstack/react-virtual` + `content-visibility:auto` | — |

### 4.2 材质与视觉工艺

| 项 | 状态 | 证据 | 差什么 |
| --- | --- | --- | --- |
| 局部玻璃化（Q10） | 🟡 | `.surface-glass` / `.lg-elevated`，正文不在玻璃上 | 只有一层模糊，没有厚度/折射/镜面 |
| 材质 v2（P1） | ⬜ | — | 厚度梯度、指针跟随高光、边缘色散；API 31+ 真模糊，28–30 磨砂+描边 |
| 感知均匀性 | 🟡 | `tokens.css` 三级文本色；`styles/tokens.test.ts` 断言 6 个文字令牌在两套主题的页面与侧栏上 ≥4.5:1；浅色 `--warning` #B8801C(3.28:1)→#906414(4.9:1) | 两套主题仍无第 4 档 |
| 光学对齐 / 居中 / 尺寸 / 超调 / 基线 | 🟡 | `items-baseline` 两处、`size-8` 几何居中 | 无系统性补偿，逐处手调；全仓 14 处 px 字号含 10.5/11/11.5px |
| 字偶间距 | 🟡 | `font-kerning: normal` | tracking 四套并存（0.18em / 0.2em×2 / 0.25em）；`text-spacing-trim` 未接 |
| 等宽数字 | ✅ | `.num` + `tabular-nums`（含审批条数、重试倒计时） | — |
| 动态字号 | 🟡 | 字号走 rem；`--message-font-size` 小/大改为 0.8125rem/1rem；4 处 11px 标签升到 `text-small`(12px) | 设置页动效预览缩略图仍用 10.5/11.5px；200% 未测 |

### 4.3 动效与手感（Q18 的九项 + 相邻项）

| 项 | 状态 | 证据 | 差什么 |
| --- | --- | --- | --- |
| 触摸容差 | 🟡 | `pointerIntent` slop 8px、`useLongPress` 380ms、`glassLens` 6px 接管 | 消息区仍是原生滚动，未纳入统一手势层 |
| 滞回 | ✅ | `createHysteresis()`；贴底 40px 锁 / 80px 解 | — |
| 指针取消 | ✅ | `pointerIntent.cancel()` + `up()` 守卫；`glassLens` 双路径收尾 | 真机 `pointercancel` 时序未验 |
| 可中断动画 | ✅ | 滚动手势（wheel/touch/pointer/PageUp/Arrow/Home/Space）打断即停 | — |
| 速度连续性 | 🟡 | `spring.retarget()` 保速；透镜在途改目标实测 8 帧同向、无零速停顿 | 只有透镜一个消费者；弹簧尚未接到消息行 reflow 之外的场景 |
| 滚动锚定 | ✅ | 自管 pin + 总高变化后再 pin（不依赖 `overflow-anchor`） | — |
| 空间连续性 | ✅ | `--cirrus-row-offset` 逐行弹簧 | — |
| 变化盲视 | ✅ | 投递态图标+文案+`aria-live`；未读数字角标 | — |
| 执行鸿沟 | 🟡 | 复制/回复/撤回/回应都在气泡旁（≤1 步） | 快捷键仍要背；命令面板未做 |
| 按压物理层 | 🟡 | `--press-scale` CSS、`--press-icon-scale`；减弱动效下一律 1 | 按压回弹未统一到 `createSpring` |
| 触觉反馈 | 🚫 | — | 桌面无能力；安卓留待真机 |
| 惯性滚动 / 橡皮筋 / scroll-snap | 🚫 | 交原生滚动；容器 `overscroll-behavior: contain` | 自研必掉帧 |

### 4.4 状态与连续性

| 项 | 状态 | 证据 | 差什么 |
| --- | --- | --- | --- |
| 滚动位置恢复 | 🟡 | `restoreAnchorId` / `reportAnchor` / 恢复 `useLayoutEffect`；锚点 = 视口顶部那条 | 精度 = 一条消息高；上报延后一帧（虚拟列表要量视口） |
| 状态持久化 / 恢复 | ✅ | 白名单 sanitize；只恢复一次且等连接就绪 | — |
| 焦点管理 | ✅ | 开浮层给焦点、关闭归还触发元素（rAF） | — |
| 任务恢复延迟 | 🟡 | 快照同步读 + 一次快照 | 不含滚动位置与焦点的端到端计时 |
| 本地优先 / 离线优先 | 🟡 | outbox + 重连 FIFO 冲刷 | 无前端读模型；outbox 队列未持久化 |
| 竞态条件 | 🟡 | 单飞行 + `flushingIds` 防重入 | 无请求序号语义，靠旗标 |

### 4.5 认知与信息架构

| 项 | 状态 | 证据 | 差什么 |
| --- | --- | --- | --- |
| 信息气味 | 🟡 | `lib/lastMessageScent.ts` + `useMessageScent` + 侧栏第二行摘要（自己发带「我：」，群聊带发送者，文件/图片有标记，96 字上限，200 会话 LRU） | 桥接层没有 `lastMessagePreview`：重开应用后摘要为空、退回人数 |
| 信息觅食 / 渐进披露 / 语义距离 | ✅ | 搜索 1 屏收敛；低频操作后置；操作条距气泡 ≤8px | — |
| 分面导航 | 🟡 | 筛选 tab × 文本 query | 无多选面；命中计数未消费 |
| 认知卸载 | 🟡 | 草稿留存、引用带入、未读行内 | 缺命令面板（快捷键靠背） |
| 模式错误 | 🟡 | 菜单/对话二次确认 | LAN/在线切换不说明「此模式下这些动作不可用」 |
| 认知黏滞 / 过早承诺 | 🟡 | 文案与位置迁移 | 发送即入 outbox，不可拦截 |

### 4.6 无障碍与包容性

| 项 | 状态 | 证据 | 差什么 |
| --- | --- | --- | --- |
| 对比度与焦点环 | ✅ | `--placeholder` 4.73:1 / 4.74:1；`--focus-ring` 浅 6.08:1、深 7.50:1；按钮 hover 改 `brightness-90`（白字 5.51:1） | — |
| 减弱动效 | ✅ | `html:not([data-effects])` 首帧兜底 + `data-effects=off` 全链 + JS 弹簧显式落位 | 显式「始终开启」与系统 reduce 并存的语义已定（显式优先） |
| 情境性能力受限 | ✅ | 触摸目标 ≥32px、动效/气泡动效/滚动手感可切 | — |
| 命中区 | ✅ | 色卡视觉 20px、指针目标 32px | 其余 20px 级图标未全面复查 |

### 4.7 安卓端（P3）

起点（开工前侦察，行号是当时的）：27 个 Java 文件、**0 个 Kotlin**；`MainActivity.java:7221` 是唯一 `setContentView`；无 RecyclerView，`renderMessages` 先 `removeAllViews()`（`MainActivity.java:3011`）再逐条 `addView`，一条消息 2–4 个 View；动效只有 `ValueAnimator`（20 处）+ `view.animate()`（24 处）；令牌 `MainActivity.java:321-327`（`MOTION_SURFACE 150 / OPEN 250 / ENTER 320 / FLIGHT 400`，`DecelerateInterpolator(1.6f)`）；气泡入场四变体 `MainActivity.java:558-579`；减弱动效三档 `MainActivity.java:4609`、`:6263-6267`；无 `RenderEffect`/`Blur`，玻璃靠半透明 alpha（`MainActivity.java:185-201`）；调色板 `applyPalette()`（`:213-309`），`0xff` 字面量 64 处。

| 步 | 事项 | 状态 | 备注 |
| --- | --- | --- | --- |
| 1 | `Activity` → `ComponentActivity` + `androidx.activity` | ✅ | `MainActivity extends ComponentActivity`；真机上系统返回手势走 `OnBackInvokedDispatcher`（logcat `startBackNavigation`），聊天页返回触发缩回转场 |
| 2 | 补 `kotlin.srcDir` + `org.jetbrains.kotlin.plugin.compose`（对齐内置 2.2.10） | ✅ | AGP 9 内置 Kotlin，Kotlin 源码放默认的 `src/main/kotlin`；`buildFeatures.compose true`；Compose BOM 2026.06.00、activity-compose 1.13.0；本机 `assembleDebug` 通过（aapt2 用 `-Pandroid.aapt2FromMavenOverride` 指向 lan-chat 目录外的副本；JVM 的 C2 编译在本机反复崩溃，构建脚本用 `-XX:TieredStopAtLevel=1`） |
| 3 | 重算 `gradle.lockfile` 与 `verification-metadata.xml`（2560 行 / 350 组件 / strict） | ✅ | 联网 `--write-locks --write-verification-metadata sha256 :app:dependencies help` 一次通过；锁文件 +131/−27（androidx 依赖随 Compose 升级），校验清单 +858 行、无删除 |
| 4 | 列表复用（第 0 步） | 🟡 | 没引入 RecyclerView（不动锁文件）：`renderMessages` 重绘时把签名没变的纯文字行原样放回（`rowSignature` + `builtRows`，换会话或换列表容器就清空；图片/文件/撤回行仍重建）；`MessageRowReuseTest` 本机通过；真机帧率见下方「真机帧间隔」 |
| 5 | 逐屏 ComposeView 替换（留旧 builder 可回退） | 🟡 | Compose 部件只有「回到最新消息」（`ui/JumpToLatest.kt`）；其余新界面是 Java View + Kotlin 绘制类（`GlassBackdrop`、`SquircleDrawable`、`ContainerMotion`），各屏仍由 Java builder 搭 |
| 6 | 弹簧 + 按压层同参移植 | ✅ | `ui/LanChatMotion.kt`：press 弹簧 k=900、ζ=0.733，玻璃按下鼓起 1.04；`MotionParityTest` 本机通过；系统关闭动画时直接落位 |
| 7 | `RenderEffect` 玻璃，按系统版本分档 | 🟡 | `ui/GlassBackdrop.kt`：31+ 采样背后内容做模糊（按 1/4 尺寸模糊再放大），33+ 输入框用 AGSL 液态透镜（`LiquidLens.kt`，与桌面同参，`LiquidLensParityTest`），31 以下实色卡片；`GlassMaterialTest`；未验证：API 28–32 没有真机 |
| 8 | 旧屏淘汰清单 + Java 测试补动画断言 | ⬜ | 现无 androidTest，动画零视图断言 |

本轮在上面 8 步之外落地的界面（均在 Xiaomi 14 Pro 23116PN5BC、API 37、120Hz 上看过）：

| 项 | 证据 | 差什么 |
| --- | --- | --- |
| 连续圆角控件：40dp 绘制、48dp 按压区 | `SquircleGeometry.kt`（平滑 0.6）、`SquircleGeometryTest` | — |
| 玻璃顶栏与输入框浮在消息上，消息从下面滚过 | `MainActivity` `ChatStage`；`GlassBackdrop` `FLUSH_TOP/BOTTOM` 盖住贴边圆角外的楔形 | — |
| 液态玻璃输入框（33+） | `LiquidLens.kt`，透明度高于桌面（`LIQUID_TINT` 0.6、`RIM_TINT` 0.15） | 静态截图里折弯不明显 |
| 会话卡片（62dp、间距 5dp、未读左侧色条）与气泡节奏（停顿 5 分钟或跨天才显示时间，同一人连发 3dp、换人 8dp） | `ChatRhythm.kt`、`ChatRhythmTest` | — |
| 列表显示最后一条消息：没有历史的会话在列表渲染后只读预取一次（局域网频道不预取：取历史会同时进房） | `ConversationPreview.kt`、`ConversationPreviewTest` | — |
| 切换深浅主题原地换色，不断开会话、不经过登录页 | `applyThemeInPlace()` | — |
| 换页收起键盘（聊天返回列表后键盘曾留在屏上） | `newPage` | — |
| 卡片展开转场：点会话 / 联系人 / 设置齿轮 / 设置子页，页面从被点的卡片长出（480ms），返回时缩回原卡片（420ms）；首页两个标签横移 30dp 并交叉淡化（300ms） | `ContainerTransform.kt`、`ContainerMotion.kt`、`ContainerTransformTest`（占位实现下 5 例失败、真实实现下通过）；放慢 10 倍截中间帧确认 | 标签横移与设置子页的展开未截帧 |

真机帧间隔（聊天页快速滑动，`dumpsys gfxinfo framestats`，120Hz 下理想 8.3ms）：玻璃模糊改为 1/4 尺寸后，每次滑动超过 8.3ms 的间隔从 9–11 个降到大多 1–3 个；一次上滑出现 13 个（其中一帧 241ms），未确认是否为滑到顶时加载历史。

验收（Q11）：adb `install` / `dumpsys gfxinfo` / `screencap` / `screenrecord` / `logcat`；≥55fps 且掉帧 ≤2、30 分钟 PSS 增量 ≤40MB、冷启动 ≤1.5s。

### 4.8 AI 交互

| 项 | 状态 | 证据 | 差什么 |
| --- | --- | --- | --- |
| 混合主动性 | 🟡 | 流式可停止；插入用户消息不打断回复 | 无「AI 想追问但先等你」的可见状态 |
| 可调节自主性 | ⬜ | `appSettings` 预留字段 | 无界面上可见的自动/需确认档位 |
| 信任校准 | 🟡 | AI 标记、思考可展开、撤回与失败可见 | 不确定性的来源未统一措辞 |

---

## 5. 「完成但未完全实现」清单（重点）

这一节存在的理由：**✅ 只说明机制跑通了，不等于体验达标。** 下面每一条都是已经在代码里、但离「真的兑现」还差一块。

| # | 项 | 已经做到 | 还差什么 | 补齐条件 |
| --- | --- | --- | --- | --- |
| 1 | framer-motion 收敛 | `src` 引用 0，主包 −17% | `package.json` 条目与 `pnpm-lock.yaml` 未同步 | 有 pnpm 的机器执行 `pnpm remove framer-motion` 并重算 lockfile |
| 2 | 浮层参与转场 | Dialog/面板入场退场已由 CSS 编舞 | Portal 挂在 `#root` 外，VT 抓不到快照；共享元素未接 | P0-1：移挂载点 + 会话行→聊天头 group |
| 3 | 速度连续性 | 库与透镜都验过（8 帧同向、无零速停顿） | 只有透镜一个消费者；消息行 reflow 之外没有第二个场景 | 把按压回弹、面板开合接入同一 `createSpring` |
| 4 | 信息气味 | 侧栏第二行 = 最后一条消息；桥接层发布 `lastMessagePreview`（client-core `last_message_preview`：`我：…`、群与频道带发送者、`[文件] 名称` / `[图片]`、跳过系统行、96 字），连上后为没有历史的私聊、文件传输助手与群各只读取一页（20 条）历史，重开应用后不必先点开会话；行内优先用桥接值，会话内记忆兜底 | 频道不预取（局域网取历史会同时进房），频道的摘要仍要打开过一次；本地不存消息，离线时没有摘要 | 若要离线也有：需本地加密存储，另议 |
| 5 | 滚动位置恢复 | 回到视口顶部那条；未读分隔优先；贴底为空 | 精度一条消息高；上报延后一帧 | 行高测量稳定后可做像素级 |
| 6 | 触屏操作条 | 长按 380ms 展开、外点收起、滑动取消 | 触屏不能拖选片段（`user-select:none` 的代价） | 若要做「长按选词」需另设手势并重新做消歧 |
| 7 | 设计系统 | 令牌、对比度、焦点环、命中区都有数值 | 光学对齐/居中/超调/动态字号仍是手调与断崖 | 建 4 档文本色 + 字号下限 12px + 系统化补偿 |
| 9 | 材质 | 浮在消息上的玻璃边缘折射、中部磨砂；「毛玻璃」设置可盖过 Windows 的透明效果开关；`.view-enter` 改 `backwards` 后磨砂才真正生效（`both` 的填充让外层成了 backdrop root，顶栏以前从没模糊到消息） | WebView2 真机帧率与 GPU 开销 | Tauri 真机打开长会话滚动采样 |
| 10 | 内存 | 主包降 17% | JS 堆与长历史帧率**从未采样**（无基线） | CDP `Performance.getMetrics` + 300 条消息场景；先采基线再谈优化 |
| 11 | 安卓 | 玻璃、控件、卡片、气泡节奏、列表摘要、展开转场都在真机上看过（§4.7） | API 28–32 无真机；旧屏淘汰清单与动画断言（第 8 步）；设置是否拆成「账号 / 聊天 / 存储」分类未定 | 低版本真机或模拟器；第 8 步 |
| 12 | 试验台 demo | 一页可点，跑真实实现，CDP 全项实测 | 用户回看「看不出来」——见 §12 | 单点动效不足以改变观感，转「整体观感」路线 |

---

## 6. 未开始清单（按推荐顺序）

| 序 | 事项 | 归属 | 验收 | 依赖 |
| --- | --- | --- | --- | --- |
| 1 | **材质 v2**（厚度梯度、指针高光、边缘色散） | 材质 | 深浅主题文字对比度不降；31+ 真模糊、28–30 磨砂+描边；CDP 采样高光随指针移动 | 无（可先做 Web） |
| 2 | **VT 广化**（共享元素 + 浮层进快照） | 平台 | `::view-transition-group` 计数正确、位置连续；浮层开合不闪 | Portal 移挂载点 |
| 3 | **CSS 原语**（`interpolate-size` / `field-sizing` / `@property`） | 平台 | composer 自增高不靠 JS 量高；令牌可插值 | 无 |
| 4 | **九项收尾的剩余校准**（触摸容差进统一手势层、按压回弹接弹簧） | 动效 | 单测 + CDP 采样 | 无 |
| 7 | **感知均匀性 / 动态字号 / 光学工艺** | 视觉 | 4 档文本色、字号下限 12px、200% 放大不裁切 | 无 |
| 8 | **命令面板 / 模式错误提示** | 认知 | 快捷键可发现；模式外动作给出原因 | 无 |
| 9 | **可调节自主性** | AI | 每会话可见「自动/需确认」档位 | 设置模型改造 |

---

## 7. 有意不做（N/A，理由备查）

| 项 | 理由 |
| --- | --- |
| PWA / Service Worker | 桌面 Tauri、安卓原生 Java，无浏览器分发路径；做了没有落点 |
| 自研惯性滚动 | 原生滚动在合成器线程跑，JS 版必掉帧 |
| 自定义橡皮筋 | 原生 overscroll 已正确；自绘与滚动层抢帧 |
| CSS scroll-snap | 虚拟列表 + 变高行使吸附点漂移；吸附只在透镜释放时做「取最近项」 |
| 触觉反馈（桌面） | WebView2 无 `navigator.vibrate`；安卓留待真机接入 |
| no-JS 降级 | 桌面壳内运行 |
| 触屏拖选片段 | 长按含义唯一 = 「这条消息」；复制走操作条 |
| 每个点击都开波 | 快照 = 整屏重绘 + 合成器内存，与「省内存」冲突 |
| 审批行退场动画 | 需自管「正在退出」行列表，复杂度高于收益；只保留入场 |
| 试验台进生产包 | dev-only 验收页，`vite build` 只走 `index.html` |

---

## 8. 未验证（禁止用「应该没问题」结案）

1. **WebView 支持**：Tauri(WebView2) 与 Android WebView 的 `document.startViewTransition` 可用性、快照开销与帧率。
2. **性能**：795.26 kB 主包对应的 JS 堆；300 条消息长历史下每帧脚本时间与掉帧数（无迁移前基线）。
3. **安卓手感**：真机上的长按时序（380ms）、系统选字与长按共存、滚动惯性观感。
4. **观感**：深浅主题、360px 窄屏的**逐屏目视**结论（本会话模型无图像输入，只做程序化测量：几何、裁切、对比度、逐帧数值）。
5. **减弱动效与显式开启并存**：`prefers-reduced-motion: reduce` + `data-effects=on` 的用户预期（当前语义：显式优先）。
6. **动态字号 200%**：未测是否裁切或重叠。
7. **折射滤镜的合成开销**：headless 下 200 条消息滚动 180 帧，开/关折射 p95 都是 4.5–4.7ms、无 >25ms 帧；但 headless 是软件合成，WebView2 的 GPU 光栅成本没测到。
8. **安卓（P3）**：只在一台 API 37 真机上看过；API 28–32（实色卡片、无模糊）没有真机。`UpdateInstallerTest` 在 Windows 上因 androidx.core 1.18 的 FileProvider 只认 `/` 而失败，以 Linux CI 为准。
9. **桌面版（WebView2）**：输入框自绘光标的位置修正（`<input>` 的 `clientLeft` 在 Chromium 里已含左内边距）与「毛玻璃」开关只在 headless Chrome 里量过（11 个输入框偏差 0；模拟「减少透明度」时两档分别是实色与玻璃），WebView2 里未测。

---

## 9. 里程碑与依赖

```
M1 平台底座（P0-2 已完，P0-1 + P0-3 未完）
        │
        ├── M2 材质 v2（P1，不依赖 M1 的重型项，可并行先做）
        │        └── 观感变化的主来源（见 §12）
        └── M3 手感物理收尾（P2 剩余校准 + 按压接弹簧）
                 │
                 └── M4 安卓 P3（先列表复用 → Compose 宿主 → 同参移植 → 真机 adb 验收）
                          │
                          └── M5 认知与信息架构收尾（P4：桥接摘要、感知均匀性、命令面板、模式错误）
```

---

## 10. 验收怎么跑（命令，可复制）

```powershell
cd frontend
.\node_modules\.bin\tsc6.cmd --noEmit
.\node_modules\.bin\eslint.cmd src
node .\node_modules\vitest\vitest.mjs run --no-file-parallelism
node .\node_modules\vite\bin\vite.js build
```

CDP 手工验收（headless Chrome + vite dev）：

```powershell
node .\node_modules\vite\bin\vite.js --port 5273 --strictPort --host 127.0.0.1   # cwd=frontend
& 'C:\Program Files\Google\Chrome\Application\chrome.exe' --headless=new --remote-debugging-port=9333 --remote-allow-origins=* --user-data-dir="$env:TEMP\cdp-craft" about:blank
node .\.tools\cdp.mjs .tools\plan-lab.json   # plan 里 port 必须是 9333
```

指标口径：动效逐帧看 `getComputedStyle` 的 `animationName` / `transform` / `clip-path`；时长看 `animationDuration`；退化看 `data-state` / `inert`；安卓看 `dumpsys gfxinfo` 的掉帧与 PSS。

**最近一次全量结果（2026-12-13）**：`tsc6` 0 问题、`eslint` 0 问题、vitest **56 文件 / 423 例全绿**（`--no-file-parallelism`；机器忙时并行跑会有个别用例超时）、`vite build` 通过（主 chunk 741.86 kB / gzip 232.80 kB，设置页单独 59.13 kB）；安卓单测 8 个类 / 18 例通过（`UpdateInstallerTest` 见 §8 第 8 条）。

安卓与 Rust 在本机的构建方式：Kiro Crew 的 `self-protection-kill` 规则会误拦 agent 发起的 Gradle 与 cargo，所以由用户在自己的终端里跑一次性脚本（Android：`android/app/build/staging/*.ps1`，已被 git 忽略）。cargo 的输出目录放在 lan-chat 目录外：主仓库 `out\rust` 带有外部沙盒账户的 ACL，写入报 os error 5。

---

## 11. 变更记录

| 日期 | 变更 |
| --- | --- |
| 2026-12-13 | 首版：把散在 interaction-craft / web-platform-baseline / WORKLOG 里的状态合并成一张台账，并按「完成但未完全实现」单列一节 |
| 2026-12-13 | 「web3」（按 Q7：现代 Web 平台能力）：field-sizing、interpolate-size + ::details-content、设置页按需加载、JS 堆基线；安卓第 4 步改为文字行复用 |
| 2026-12-13 | 按 Liquid Glass UI / Distortion Waves 的风格（只学风格，不引入其代码）：边缘折射材质、消息从玻璃顶栏与输入框下滚过、玻璃按钮按下鼓起、警告色达 AA、消息字号改 rem |
| 2026-12-13 | 安卓 P3 落地（玻璃、连续圆角控件、会话卡片与气泡节奏、列表摘要、卡片展开转场，真机逐项验证，§4.7）；桌面输入框光标位置修正；「毛玻璃」设置；信息气味桥接 `lastMessagePreview`（§5 #4） |

---

## 12. 一条必须记下的教训（决定了后面的优先级）

试验台把弹簧滑轨、浮层编舞、长按全部摆在一页里，逐帧数值都对，用户的反馈是**「看不出来」**。

这不是实现错了，而是**单点动效的感知增益远小于整体观感**：260ms 的 Dialog 上浮、12px 的位移、半透明的玻璃，在真实使用里都被内容本身盖住。能被人一眼看出的变化来自三件事：**材质（表面对光的反应）、密度（间距/字号/层级节奏）、转场的画面位移规模**。

所以路线优先级调整为：

1. **P1 材质 v2 提前到 VT 广化之前**（它是观感变化的主来源，且不依赖 Portal 改造）。
2. **密度与层级**（间距档位收敛、字号下限、4 档文本色）与材质同步做——它们决定「看起来是不是新的」。
3. 转场与手势继续做，但不再作为「观感升级」的主证据，只作为手感证据（数值可验）。
4. 每次交付都必须给出**同一屏的前后对照**（截图或同位置几何/色值差），否则「看不出来」就是合理反馈。
