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
  version: '2.0.2',
  date: '2026-12-06',
  headline: 'LetsChat v2.0.2',
  summary: '新增静默检查与类弹簧新版本更新弹窗，统一清爽版本展示，并修复群聊消息编号兼容与重试状态提示。',
  sections: [
    {
      kind: 'new',
      title: '新增',
      items: [
        { title: '发现新版本自动弹出弹簧动效更新提示', detail: '桌面端与 Android 端启动后延迟静默检查更新并按周期复查，网络异常不打扰；发现新版本时以轻快弹簧动效弹出更新卡片，支持切换官方源 / 国内镜像源、原位查看下载进度与签名校验状态，点击「稍后提醒」后本次运行不再重复提示。' }
      ]
    },
    {
      kind: 'improved',
      title: '优化',
      items: [
        { title: '清理版本展示中的多余副标题', detail: '关于页与版本说明卡片统一展示清爽的 LetsChat v2.0.2 与发布日期，界面更简洁。' }
      ]
    },
    {
      kind: 'fixed',
      title: '修复',
      items: [
        { title: '群聊消息编号兼容旧版在线服务端', detail: '桌面端群聊消息与群图片统一生成标准小写 UUID 编号，同时兼容旧版与新版在线服务端，并修正失败消息点击重试后提前显示「重新发送完成」的问题。' }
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
