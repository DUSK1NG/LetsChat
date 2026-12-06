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
  version: '2.0.3',
  date: '2026-12-06',
  headline: 'LetsChat v2.0.3',
  summary: '修复设备系统时钟轻微偏差导致登录时 MLS 密钥包被拒并弹出「在线命令处理失败」的问题。',
  sections: [
    {
      kind: 'fixed',
      title: '修复',
      items: [
        { title: '兼容客户端与服务端轻微时钟偏差', detail: '服务端校验 MLS 密钥包时允许 5 分钟以内的时钟偏移，并对过期、偏移超限或异常密钥包返回明确提示；桌面端与 Android 端生成密钥包及建群时同步回拨起始时间 5 分钟，避免登录即报「在线命令处理失败」。' }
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
