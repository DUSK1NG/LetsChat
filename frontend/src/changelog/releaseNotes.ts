// 发行版说明与 Cargo.toml 的桌面版本同步。
export type ReleaseSectionKind = 'new' | 'improved' | 'fixed';

export type ReleaseNotes = {
  version: string;
  date: string;
  headline: string;
  summary: string;
  sections: { kind: ReleaseSectionKind; title: string; items: { title: string; detail: string }[] }[];
};

export const currentRelease: ReleaseNotes = {
  version: '2.0.4',
  date: '2026-12-06',
  headline: 'LetsChat v2.0.4',
  summary: '多设备加密同步与私聊重建、聊天顶栏与类型文件卡片、分隔线与长会话显示修复、输入框光标修复与自动更新体验增强。',
  sections: [
    {
      kind: 'new',
      title: '新增与优化',
      items: [
        { title: '聊天顶栏与个性签名', detail: '用户名与 #编号同行基线对齐展示，第二行单行显示个性签名（未设置时垂直居中），设置页支持编辑签名并去掉冗余加密提示小字。' },
        { title: '无气泡独立类型文件卡片', detail: '桌面端与 Android 端文件消息移除外层聊天气泡，按 PPT/Word/Excel/PDF/压缩包/音视频/图片/代码/安装包等展示专属折角图标与状态，Android 支持本地缓存直接打开。' },
        { title: '自动更新与 Android 设置分组重构', detail: '双端支持启动静默检查、官方/镜像源自动兜底切换与校验后自动拉起安装；Android 设置页重构为六大清晰分类，并移除桌面端「本账号常用设备免确认直收」开关及自动下载。' },
        { title: '长会话更流畅', detail: '会话消息很多时，收到新消息后的列表计算更快。' }
      ]
    },
    {
      kind: 'fixed',
      title: '修复',
      items: [
        { title: '多设备 MLS 同步与滞后 Welcome 追齐', detail: '服务端统一设备成员 ID 校验、解除离线设备 Welcome 阻塞并清理历史未提交提案，客户端收到旧 epoch Welcome 可按序追齐到最新状态。' },
        { title: '私聊缺少加密钥匙时重建', detail: '本机缺少某个私聊的加密钥匙时，只要对方有可用钥匙，就直接重建加密私聊，不再等对方上线；对方暂无可用钥匙时提示「对方暂无可用加密钥匙，消息未发送」。' },
        { title: '加密消息不再明文发出', detail: '服务端支持加密但 Android 本机加密组件未就绪时，消息发送失败并提示，不会以明文发出。' },
        { title: '单边分隔线显示', detail: '只应在一侧显示的分隔线不再被画成整框，例如添加好友处。' },
        { title: '全平台输入框光标与弹窗焦点修复', detail: '桌面端与 Android 端表单、密码框、搜索框及弹窗输入框统一使用精准原生光标与防错位布局，消除占位符压字与光标消失问题。' }
      ]
    }
  ]
};

const SEEN_KEY = 'lan-chat.releaseSeen';

export function hasSeenRelease(version = currentRelease.version): boolean {
  return window.localStorage.getItem(SEEN_KEY) === version;
}

export function markReleaseSeen(version = currentRelease.version) {
  window.localStorage.setItem(SEEN_KEY, version);
}
