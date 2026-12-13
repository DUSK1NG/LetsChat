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
  version: '2.0.5',
  date: '2026-12-13',
  headline: 'LetsChat v2.0.5',
  summary: '桌面端与 Android 端毛玻璃界面升级、侧栏会话最后一条消息摘要，以及输入框光标与 Android 切换主题断连等问题修复。',
  sections: [
    {
      kind: 'new',
      title: '新增与优化',
      items: [
        { title: '桌面端毛玻璃界面与外观设置', detail: '顶栏、输入框、菜单和对话框等表面采用边缘折射与中部磨砂效果，消息从玻璃顶栏和输入框下滚过；新增「外观 → 毛玻璃（跟随系统 / 始终开启）」设置，在 Windows 关闭「透明效果」时可选始终开启，跟随系统时显示实色并说明原因；同时移除切换模式时的波纹转场。' },
        { title: '桌面端侧栏最后一条消息', detail: '侧栏每个会话第二行显示最后一条消息。连上服务器后，会为尚无历史的私聊、文件传输助手和群聊各预取一页历史（20 条），重开应用后无需先点开会话也有摘要；频道不预取，离线时无摘要。' },
        { title: 'Android 浮动毛玻璃与界面交互', detail: 'Android 12+ 的聊天顶栏和输入框为浮在消息上的毛玻璃（Android 13+ 输入框为液态玻璃），毛玻璃改用缩小尺寸模糊减少快速滑动掉帧；小按钮改为 40dp 连续圆角方块（按压区保持 48dp）；会话列表改为卡片式、带未读左侧色条和最后一条消息，气泡按停顿超过 5 分钟或跨天显示时间；点会话、联系人与设置项时从卡片展开、返回时缩回，首页两个标签切换时横向滑动并交叉淡化。' }
      ]
    },
    {
      kind: 'fixed',
      title: '修复',
      items: [
        { title: '桌面端输入框与入房码光标位置', detail: '修复密码框等输入框光标比文字起点偏右约 12px，以及局域网入房码格子光标贴左未居中的问题。' },
        { title: 'Android 切换深浅主题与键盘残留', detail: '修复切换深浅主题导致断开连接并回到登录页，以及从聊天页返回列表后键盘仍留在屏幕上的问题。' }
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
