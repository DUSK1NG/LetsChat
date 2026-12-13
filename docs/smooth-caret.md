# 输入光标平滑跟随与平滑滑动 · 实现指南

> **读者**：需要在文本框、聊天输入框或富文本编辑器里实现「打字时光标平滑跟随、移动时平滑滑过去」的 agent。
> **目标**：读完本文可以不依赖任何现有实现独立完成，并按第 7 节逐条自检。
> **状态**：本文档基于两套**已上线**实现的事实提取（LetsChat 与 DSH Claude 风格插件，见第 5 节），不是推测。

---

## 0. 一句话原理

原生光标（caret）不能做动画，所以：**把原生光标藏掉，用一个 2px 绝对定位的竖条当替身；替身的坐标由「文本镜像 / DOM Range」测量得出；平滑来自对 `transform` 的 CSS transition 插值**。除了 `transform` 以外的任何动画属性都会触发 layout/paint，不要用。

---

## 1. 你必须先接受的四个约束

1. **没有「光标在哪」的 API**。`caret-color` 只能改颜色；`Selection`/`Range` 只对文本节点或 `contenteditable` 有效，`textarea`/`input` 内部没有可查询的 DOM 节点。唯一可靠做法是**自己排版一份同样的文本**（镜像）再去量它。
2. **镜像必须与真实输入框逐像素对齐**：字体、字距、行高、padding、`white-space`、`tab-size`、`box-sizing`、宽度全部要抄，漏一个就会在长行、缩写词或制表符处错位。
3. **测量会触发布局**。每帧多次「读-写-读」会造成 layout thrash，必须**读阶段只测量、写阶段只改 DOM**，且合并在一个 `requestAnimationFrame` 里。
4. **只在折叠选区下工作**。有选区（`selectionStart !== selectionEnd`）时没有「光标位置」可言，必须隐藏替身并交还原生光标。

---

## 2. 架构：五个部件

| 部件 | 职责 | 失败后果 |
|---|---|---|
| 替身层 `caret layer` | 绝对定位的 2px 竖条，承载 transform 与闪烁 | 位置错、闪烁错 |
| 测量器 `measure` | 把字符偏移换成 `{x, y, height}` | 光标漂移、换行错位 |
| 调度器 `scheduler` | rAF 合并 + 读/写分离 + 去抖 | 掉帧、卡顿 |
| 状态机 | 何时显示/隐藏/瞬移/重启闪烁 | 从左上角滑入、闪烁抖动 |
| 降级开关 | 减弱动效、`forced-colors`、不可测量 | 可访问性事故 |

---

## 3. 实现配方（按顺序做）

### 3.1 藏原生光标

      field.style.setProperty('caret-color', 'transparent', 'important')

卸载时**还原原来的 inline 值与优先级**，不要直接 `removeProperty`（宿主可能本来就有内联 `caret-color`）。

若同时要做「新文字淡入」，输入框的文字颜色也要临时置透明，否则会看到重影。

### 3.2 挂替身层（两种合法结构，二选一）

**A. 父元素内绝对定位（轻量，DSH Claude 风格的做法）**
把 `div` append 到输入框的 `parentElement`，父元素若是 `position: static` 就临时补一个属性让 CSS 给 `position: relative`；父元素 `display: contents` 时放弃（没有可定位的盒子）。优点：不铺满页面、滚动天然跟随。缺点：需要宿主父节点配合。

**B. 全屏 `position: fixed` 覆盖层（LetsChat 的做法）**
覆盖层对齐输入框 border-box：`left = bounds.left + clientLeft`、`top = bounds.top + clientTop`，尺寸 `clientWidth × clientHeight`。优点：与输入框内部滚动解耦，可同时放文本残影层。缺点：需要手动补偿 `scrollLeft/scrollTop`（用 CSS 变量下发 `translate(-sx, -sy)` 给镜像）。

两种都要求：`pointer-events: none`、`aria-hidden="true"`、`width: 2px`、初始 `visibility: hidden`。

### 3.3 测量插入点（纯文本：镜像法）

核心是「镜像 + 尾随 span」：镜像里放 `value.slice(0, index)`，再放一个内容为 `value.slice(index)` 的 `span`（为空时放零宽空格 `\u200b`，否则空文本不排版），然后读这个 `span` 的 `getClientRects()[0]`。

      type Spot = { x: number; y: number; height: number }

      const MIRROR_PROPS = [
        'font-family', 'font-size', 'font-weight', 'font-style', 'font-size-adjust',
        'font-kerning', 'font-feature-settings', 'font-variation-settings',
        'letter-spacing', 'word-spacing', 'text-align', 'text-indent', 'text-transform',
        'direction', 'tab-size', 'line-height',
        'padding-top', 'padding-right', 'padding-bottom', 'padding-left',
      ]

      export function measureCaret(
        field: HTMLTextAreaElement | HTMLInputElement,
        index: number,
      ): Spot | null {
        const cs = getComputedStyle(field)
        const mirror = document.createElement('div')
        mirror.setAttribute('aria-hidden', 'true')
        mirror.style.cssText =
          'position:fixed;top:0;left:0;visibility:hidden;pointer-events:none;' +
          'margin:0;border:0;box-sizing:content-box;height:auto;overflow:hidden;'
        mirror.style.whiteSpace = field instanceof HTMLTextAreaElement && field.wrap === 'off' ? 'pre' : 'pre-wrap'
        for (const p of MIRROR_PROPS) mirror.style.setProperty(p, cs.getPropertyValue(p))

        const padLeft = parseFloat(cs.paddingLeft)
        const padRight = parseFloat(cs.paddingRight)
        mirror.style.width = (field.clientWidth - padLeft - padRight) + 'px'

        mirror.textContent = field.value.slice(0, index)
        const tail = document.createElement('span')
        tail.textContent = field.value.slice(index) || String.fromCharCode(0x200b)
        mirror.appendChild(tail)
        document.body.appendChild(mirror)

        const box = mirror.getBoundingClientRect()
        const rect = tail.getClientRects()[0]
        document.body.removeChild(mirror)
        if (rect === undefined) return null

        const height = rect.height > 0 ? rect.height : parseFloat(cs.lineHeight) || parseFloat(cs.fontSize) * 1.4
        return { x: rect.left - box.left, y: rect.top - box.top, height }
      }

**必须处理的四个边界**（都来自真实事故）：

1. **换行符后的光标**：`textarea` 在行尾换行后，尾随 span 的 rect 可能落在上一行末尾。判定方式是再测「前一字符」的 rect，若其 top 更小则用它的右边缘当 x。
2. **空文本 / 只有换行**：没有尾随 span 就没有 rect，靠零宽空格兜底。
3. **`input`（单行）**：文本在 `clientHeight - padding` 内垂直居中，`y` 要自己算，不能直接用 rect.top。
4. **滚动**：`textarea` 内部滚动后，镜像坐标要减 `scrollLeft/scrollTop`，否则光标停在旧位置。

**缓存**：镜像测量必触发布局。用 `WeakMap` 以「值 + 光标索引 + 宽度 + 字体样式串」为 key 缓存 `{x, y, height}`，key 不变就不重测。

### 3.4 写坐标 + 首帧瞬移

      caret.style.transform = 'translate(' + x + 'px, ' + y + 'px)'
      caret.style.height = height + 'px'

**首个位置必须禁用过渡**，否则会看到光标从容器左上角滑进来。两种写法等价：

- 强制回流（同步）：`transition = 'none'; 写 transform; void caret.offsetWidth; transition = ''`
- 推到下一帧（更干净，DSH 的做法）：`transitionProperty = 'none'; 写 transform; 下一帧把 transitionProperty 清空`

只在坐标真的变化时才写 `transform`（比较上一次的字符串），避免无意义的重启。

### 3.5 平滑：CSS transition on transform

      .caret {
        position: absolute;
        inset: 0 auto auto 0;
        width: 2px;
        border-radius: 1px;
        visibility: hidden;
        will-change: transform;
        transition: transform 180ms cubic-bezier(.22, 1, .36, 1);
      }
      .caret[data-visible='true'] { visibility: visible; }

- 只对 `transform` 做过渡，**不要**对 `left/top`、`width`、`box-shadow` 做。
- 每帧写新目标点即可，浏览器会从**当前 computed 值**继续插值，所以连续敲键、方向中途反转都不会跳变。
- 时长决定「跟手感」：`80ms` 干脆利落（DSH Claude 风格），`180ms` 更绵（LetsChat）。**不要超过 250ms**，否则打字明显拖影。
- 时长要乘以一个全局动效倍率（例如 `calc(180ms * var(--motion-scale))`），让「慢速动效」档能统一调节。

### 3.6 闪烁：移动时必常亮

两条路线，效果一致：

**A. WAAPI（可控性最好）**

      caret.animate(
        [{ opacity: 1 }, { opacity: 1, offset: 0.5 }, { opacity: 0, offset: 0.5 }, { opacity: 0 }],
        { duration: 1060, delay: 500, iterations: Infinity },
      )

方波在 `offset: 0.5` 处从 1 跳到 0，视觉上就是「前 500ms 常亮，之后每 530ms 翻转」。

**B. CSS keyframes（更省）**

      @keyframes caret-blink { 50% { opacity: 0 } }
      .caret { animation: caret-blink 1s step-end infinite; }

规则：**每次移动都要重启相位**——A 路线 `cancel()` 后重建；B 路线遍历 `caret.getAnimations()`，命中 `animationName === 'caret-blink'` 的设 `currentTime = 0`。不重启就会出现「动着动着突然灭掉」。

### 3.7 事件与调度

监听面（缺一不可）：

- `selectionchange`（document）：点击、方向键、Home/End、撤销都会走这里，而且 **`input` 事件根本不会触发**。这是最常见漏项。
- `input`、`beforeinput`、`keyup`、`pointerdown`、`click`
- `focusin` / `focusout`（`focusout` 要延迟一帧，避免点工具栏时闪一下）
- `scroll`（capture 阶段，含输入框内部滚动）、`resize`
- `compositionstart` / `compositionend`（输入法）
- `ResizeObserver`（容器变形）、`MutationObserver`（富文本内容变化）
- `document.fonts` 的 `loadingdone`（字体换了行宽就变了，必须重测）

调度：所有事件只调一个 `schedule()`，它把「读」和「写」放进同一个 rAF 的两段：

      let pending = null
      function schedule() {
        if (pending !== null) return
        pending = requestAnimationFrame(() => {
          pending = null
          const spot = readSpot()   // 只读：选择、焦点、镜像测量、裁剪
          writeSpot(spot)           // 只写：transform / height / 可见性 / 重启闪烁
        })
      }

不要用 `setTimeout` 轮询，不要在事件回调里直接测量+写入。

### 3.8 可见性裁剪

必须隐藏替身的四种情况：

1. 字段未聚焦；
2. 选区不是折叠的；
3. 坐标测不出来（`height <= 0`）；
4. 插入点在字段可见区之外（用 `clientTop .. clientTop + clientHeight` 做矩形求交，高度不足 1px 即隐藏）。

滚出可视窗口时，全屏方案用 `IntersectionObserver` + `clip-path: inset(...)` 只画可见那一段；父元素方案用矩形求交。

### 3.9 富文本（`contenteditable`）分支

不要用镜像，直接量 Range：`sel.getRangeAt(0).getBoundingClientRect()`（要求 `range.collapsed` 且 `startContainer` 在字段内）。高度为 0 时找行尾的 `<br>`，按 `line-height` 补一行；空编辑器单独处理。富文本内容变化用 `MutationObserver`（`childList` + `subtree` + `characterData`）触发重测。

### 3.10 降级（不可省略）

- **减弱动态效果**：让替身**瞬移**（`transition: none`），不是缩短时长。同时关掉闪烁动画会更稳。
- **高对比度 / `forced-colors: active`**：整个功能直接停用，交还原生光标。
- **组件卸载 / 路由切换**：移除替身、还原 `caret-color`、断所有监听与观察器。漏掉会留下「幽灵光标」。
- **页面缩放**：若你的坐标来自设备像素 API，必须除以 `devicePixelRatio` 或页面缩放比，并对 `transform` 取整，否则 125% 缩放下会半像素抖动。

---

## 4. 参数基线

| 项 | 推荐值 | 说明 |
|---|---|---|
| 替身宽度 | `2px` | 与系统光标一致；`content-box` |
| 位移时长 | `180ms`（绵）/ `80ms`（脆） | 超过 250ms 明显拖影 |
| 缓动 | `cubic-bezier(.22, 1, .36, 1)` 或 `ease` | 位移用「快出慢入」 |
| 闪烁周期 | `1s` ~ `1060ms` | `step-end` 硬切，不要 `ease` |
| 闪烁延迟 | `500ms` | 停下后先常亮一会儿再闪 |
| 焦点去抖 | `120ms` | 避免点工具栏时抖动 |

---

## 5. 两套生产实现的事实档案

### 5.1 LetsChat（React + 全屏覆盖层）

| 事实 | 位置 |
|---|---|
| 全部逻辑在 `useInputMotion(animateText, animateCaret)` | `frontend/src/lib/inputMotion.ts:283` |
| 挂钩：`useInputMotion(effectiveEffects && settings.newText === 'fade', effectiveEffects && settings.caretMotion)` | `frontend/src/app/App.tsx:70` |
| 设置项 `caretMotion`，UI 标签「输入光标跟随」 | `frontend/src/state/appSettings.ts:24`、`frontend/src/app/SettingsPage.tsx:142` |
| 镜像构建 + 25 个属性拷贝 | `inputMotion.ts:101` 起 |
| `textRange(mirror, start, end)` 用 `TreeWalker(SHOW_TEXT)` + Range | `inputMotion.ts:14` |
| 坐标钳制：`caretX = clamp(point.left - origin.left - scrollLeft, 0, clientWidth - 2)` | `inputMotion.ts:201-207` |
| 首帧禁用过渡 + `void caret.offsetWidth` 强制回流 | `inputMotion.ts:208-216` |
| WAAPI 闪烁：`duration 1060 / delay 500`，移动即重启 | `inputMotion.ts:142` |
| 位移过渡：`transform calc(180ms * var(--motion-scale)) var(--ease)` | `frontend/src/styles/app.css:341-344` |
| `--ease: cubic-bezier(.22, 1, .36, 1)`；`--motion-scale` 0.25–2 | `frontend/src/styles/tokens.css:140`、`:128` |
| 减弱动效：`html[data-effects='off']` 下 `transition: none` | `app.css:595` |
| IME 与折叠选区闸门 `canPaint` | `inputMotion.ts:173` |
| 断言：`translate(10px,4px)` → `translate(42px,4px)`、失焦隐藏、还原 `caret-color` | `frontend/src/lib/inputMotion.test.tsx` |

### 5.2 DSH Claude 风格插件（`dsh-claude-style` v0.22.0，压缩产物）

源码是压缩后的 `lib/client.js`，以下为实现事实（属性名与 CSS 变量名可直接复用）：

- 注册项：`{ id: 'caret', pref: 'caretMotion', 取值 ['typing', 'off'] }`，设置分组 `motion`，文案「光标动画 / 跟随滑动 / 直接跳到」。
- 状态全部走属性：`data-dsh-claude-caret`（字段上，同时触发 `caret-color: transparent`）、`-layer`、`-visible`、`-host`；亦识别 `[data-composer-input]` 与 `[data-dsh-claude-question-surface]`。
- 颜色：取 computed `caretColor`，为 `auto` 或全透明时退回 `color`，写到 `--dsh-claude-caret-color`。
- 位移：`transition: transform var(--dsh-claude-duration-instant) var(--dsh-claude-ease-standard)`，即 **80ms ease**。
- 闪烁：`animation: ... var(--dsh-claude-period-blink) step-end infinite`，即 **1s**，`@keyframes { 50% { opacity: 0 } }`。
- 首帧：`transitionProperty = 'none'` 写入后，下一帧由 rAF 批处理器清空（不做强制回流）。
- 移动即重启闪烁：遍历 `getAnimations()`，命中 `animationName === 'dsh-claude-caret-blink'` 的设 `currentTime = 0`。
- 坐标 `Math.round` 后写 `translate(xpx, ypx)`，并单独写 `height`；有 `xe()` 做设备像素 → CSS 像素换算。
- 测量：`textarea/input` 用离屏 `div` 镜像（20 个字体/排版属性），`contenteditable` 用 Range；结果以字体缩放、行宽、值、样式串为 key 存 `WeakMap`。
- 减弱动效：`body[data-dsh-claude-motion=reduced]` 下同时 `transition: none` 与 `animation: none`。
- 监听含 `focusin/focusout` 120ms 去抖、`document.fonts loadingdone`、富文本 `MutationObserver`。

**两者共识**（可直接作为规范）：藏原生光标并还原内联值；只过渡 `transform`；首帧禁过渡；移动重启闪烁相位；只对折叠选区绘制；IME 期间不绘制；rAF 内读写分离。

---

## 6. 反模式（做了就是错的）

1. 用 `left/top` 或 `margin` 做过渡 —— 触发布局，必然掉帧。
2. 每帧重建镜像 DOM —— 分配 + 布局双重开销；镜像应复用，只改文本。
3. `setTimeout` / `setInterval` 轮询光标位置。
4. 在 `input` 事件里同步测量 + 写样式（读写交错，一帧多次布局）。
5. 只监听 `input` 不监听 `selectionchange` —— 点击、方向键、撤销时光标不动。
6. 首个位置不做瞬移 —— 光标从容器左上角滑入。
7. 移动时不重置闪烁 —— 光标「动着动着灭了」。
8. 有选区时还画替身 —— 双光标。
9. IME 组字期间仍绘制 —— 拼音/假名输入时光标乱跳。
10. 减弱动效时把 180ms 改成 90ms —— 规范要求的是「瞬移」。
11. 用 `box-shadow` / 伪元素画第二条光标，忘记隐藏原生 —— 出现重影。
12. 卸载时不还原 `caret-color !important` —— 输入框永远没有光标。

---

## 7. 验收清单（逐条可验证）

- [ ] 连续打 20 个字：光标是插值滑行，不是逐字符跳；不同时长的表现与第 4 节参数一致。
- [ ] 点击文本远端：光标平滑滑过去（时长符合设定），不是瞬移。
- [ ] 首次聚焦：光标直接出现在插入点，**没有**从左上角滑入。
- [ ] 停止输入 500ms 后开始闪烁；任何一次移动立即恢复常亮并重新计时。
- [ ] 失焦、切换标签页、滚出可视区：替身消失，回来时正确恢复。
- [ ] 中文输入法组字：组字期间不动画，上屏后一次性落位。
- [ ] 空文本、结尾换行、行尾换行后、emoji、组合字符（`e + ́`）、制表符、长行折行：位置逐项正确。
- [ ] 输入框内部滚动：光标与文字同步移动，不滞后。
- [ ] 容器宽高变化（`ResizeObserver`）、字体加载完成：自动重测并重新落位。
- [ ] 页面缩放 125% / 150%：光标不半像素抖动、不错位。
- [ ] `prefers-reduced-motion: reduce` 与产品内「减弱动效」开关：替身瞬移且不闪。
- [ ] `forced-colors: active`：功能整体停用，原生光标可见。
- [ ] 连续输入 200 字符无掉帧；Performance 面板里每帧只有一组读 → 写。
- [ ] 卸载组件 / 切换页面后用 DevTools 检查：无残留节点、无残留 `caret-color`、无残留监听（`getEventListeners(window)` 应清空）。

---

## 8. 移植清单

- **React**：写成 `useCaretGlide(enabled: boolean, ref?)`，`useEffect` 内绑定与清理；依赖数组只放开关，别放每帧变化的值（否则反复重建替身）。SSR 下所有 DOM 访问放在 effect 内。
- **原生 / Web Component**：注意 `focusin` 的 `event.composedPath()[0]`，否则 Shadow DOM 里的输入框拿不到目标；`document.activeElement` 会停在宿主上，需用 `shadowRoot.activeElement` 逐层下钻。
- **Vue**：用 `onMounted/onBeforeUnmount` 包同一套逻辑，不要塞进响应式状态（每帧 setState 会触发整棵重渲染）。
- **多输入框**：同一时刻只保留**一个**替身（当前聚焦的字段）；切换目标时移除旧字段的标记属性并隐藏旧层。

---

## 9. 已知取舍

- `LetsChat` 把 x 钳制进 `[0, clientWidth - 2]`（贴右边时不越界），但 y 不钳制——极端行高下可能溢出可视区。移植时可对 y 同样加夹取。
- 父元素方案在宿主 `overflow: hidden` 且替身被裁时应主动隐藏，不要指望浏览器帮你裁。
- 富文本的 Range 测量在跨 `inline-block`、浮动元素、`<br>` 时不稳定，必须带那条「退到 `<br>` 位置 + line-height」的兜底分支。
