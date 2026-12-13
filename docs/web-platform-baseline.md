# Web 平台基线（「web2 → web3」的实际含义与进度）

> 本文回答一个问题：**把 LetsChat 的前端升级到现代 Web 平台，到底要升级什么、现在到哪一步、下一步按什么顺序做。**
> 「web3」在这里指现代 Web 平台能力（View Transitions、现代 CSS 原语、离线/PWA、内存与加载预算），**不是**区块链。
> 相关：[交互工艺规范](interaction-craft.md) · [UI 设计规范](ui-design-spec.md)

## 0. 顺序原则

平台能力负责「能怎么做」，材质与动效负责「做成什么样」，手感负责「做得好不好」。所以顺序是：

1. **平台层**：先把浏览器/壳能力用对（转场、CSS 原语、内存预算），否则动效只能靠 JS 逐帧硬算。
2. **材质层**：玻璃的厚度、折射、镜面、边缘 —— 建立在 `backdrop-filter` + `@supports` 降级之上。
3. **动效层**：波扩散、按压/长按物理层、可中断与速度连续。
4. **验收层**：CDP 逐帧 + adb（安卓），指标先定量再谈观感。

反例（本仓库真实发生过）：透镜滑行曾用 CSS 过渡 + JS 双写 `transform`，平台特性没吃透，弹簧永远被二次插值掉；改成「弹簧独占 `transform`、挤压走 CSS `scale`」后才对。

## 1. 能力清单与现状

| 能力 | 现状 | 证据 | 缺口 |
| --- | --- | --- | --- |
| View Transitions（页面级） | **已接** | `lib/waveTransition.ts`；`App.navigate()` 13 处换屏；窄屏 `switchPhoneView()`；`app.css` 的 `wave-reveal`/`wave-push-out` | 弹层（Dialog 挂在 `#root` 外）、共享元素（会话行 → 聊天头）未接 |
| 现代 CSS 原语 | **部分** | `app.css:166` `:has()`、`:411` `@container`、`:417` `@starting-style`、`:398` `allow-discrete`、`color-mix()` 10 处、`:181` `corner-shape: squircle` | `interpolate-size`（到 `auto` 的高度动画）、`field-sizing`（输入框自增高）、`animation-timeline`（滚动驱动）、`anchor positioning`（浮层贴边）、`@property`（可动画令牌）均未用 |
| PWA（manifest / SW / 离线壳） | **零** | `frontend/index.html` 13 行无 manifest；全仓无 service worker 注册；桌面是 Tauri、安卓是原生 Java，**没有浏览器部署目标** | 需要先决定「要不要浏览器版」，否则做了没有落点 |
| 内存与加载预算 | **已收敛一轮** | `framer-motion` 已从 `src` 清零（0 处引用），入场/退场改 CSS keyframes + `usePresence` 掌管卸载时机；`vite build` 主包 958.07 kB → **795.26 kB**（gzip 300.11 → **245.51 kB**），CSS 75.24 → 78.77 kB | `package.json` 仍声明 `framer-motion`（本机无 pnpm/corepack，删条目会与 `pnpm-lock.yaml` 失配），需在有 pnpm 的环境移除并重算 lockfile；仍无 route 级拆包 |
| 渐变/材质基础 | **已用** | `backdrop-filter` + `--lg-*` 令牌；`@supports`、`prefers-reduced-transparency`、`data-effects=off` 三路降级 | 真折射/厚度梯度/镜面高光未做（材质 v2） |
| 虚拟列表 | **已接** | `@tanstack/react-virtual` + `content-visibility:auto` | 行内入场仍由 `lib/spring.ts` 逐帧写 `--cirrus-row-offset`（有意保留：需要真实弹簧曲线） |

## 2. 待你拍板的两处边界

1. **PWA 有没有落点？** 桌面走 Tauri、安卓走原生 Java，仓库目前没有「浏览器打开 LetsChat」的分发路径。做 PWA 等于先要一个 Web 部署（含离线数据边界、证书、鉴权重放风险）。不做则该条从清单里划掉，而不是留着变成永远不做的待办。
2. **内存先砍哪里？** 单点最大的是 `framer-motion`：它给每个 `motion.*` 元素维持动画状态，消息列表越长越明显。收敛它属于平台层（改由 CSS 承担），但会触碰 6–7 个文件、需要逐屏回归；另一条路是先拆包/懒加载重屏，收益小但零风险。

## 3. 建议顺序（拍板后按此执行）

| 序 | 事项 | 归属 | 可验收指标 |
| --- | --- | --- | --- |
| P0-1 | VT 广化：会话行 → 聊天头共享元素；弹层改挂载点后参与快照 | 平台 | 切换时行与头部是同一元素在移动（`::view-transition-group` 计数 + 位置连续） |
| P0-2 ✅ | 内存：把消息行/浮层的入场动画从 framer 收敛到 CSS（keyframes + `data-state`） | 平台 | **已完成**：13 个文件清零、主包 −17%（gzip −18%）；任一手感/堆指标见 §4 |
| P0-3 | CSS 原语补齐：`interpolate-size` + `field-sizing` + `@property` | 平台 | composer 自增高不再靠 JS 量高；令牌可被 CSS 插值 |
| P1 | 材质 v2：厚度梯度、镜面高光、边缘色散（仅浮层/胶囊） | 材质 | 深浅主题文字对比度不降；API 31+ 才开真模糊 |
| P2 | 九项手势/物理收尾：触摸容差、滞回、指针取消、可中断、速度连续、滚动锚定、空间连续、变化盲视、执行鸿沟 | 动效 | 逐项单测 + CDP 采样 |
| P3 | 安卓：Compose 渐进重构 + 列表复用第 0 步 + 波转场同参移植 | 跨端 | adb：≥55fps、30 分钟 PSS 增量 ≤40MB、冷启动 ≤1.5s |

## 4. 未验证

- WebView2（Tauri）与 Android WebView 对 `document.startViewTransition` 的支持与快照开销，只能在真机测。
- 795 kB 主包对应的实际 JS 堆占用未采样（需要 CDP `Performance.getMetrics` + 300 条消息场景）；「滚动 ≥55fps 且掉帧 ≤2」「每帧脚本时间不高于基线」两项**未验证**（无迁移前长历史基线，且本模型无图像输入，只能取数值不能判观感）。
- 收尾（2026-12-12）CDP 实测的 CSS 入场/退场数值见 `docs/interaction-craft.md` §13 第 16 条：info 面板 20px→0/260ms、dialog `dialog-rise` scale .97→1/260ms 且 closing 期间 `inert`、emoji 弹层 `emoji-pop` 0.26s→`emoji-unpop` 0.12s、发送键 `send-pop` scale .85→1.0126（过冲）、`prefers-reduced-motion: reduce` 下全部 `animationName: none` 且功能照常。
