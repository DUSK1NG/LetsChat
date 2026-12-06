export type FileTypeKind =
  | 'ppt'
  | 'word'
  | 'excel'
  | 'pdf'
  | 'archive'
  | 'video'
  | 'audio'
  | 'image'
  | 'code'
  | 'text'
  | 'installer'
  | 'unknown';

export type FileTypeDescriptor = {
  kind: FileTypeKind;
  tag: string;
  label: string;
  /** CSS color token for primary document fill. */
  accent: string;
  /** CSS color token for folded-corner accent. */
  corner: string;
};

type Rule = {
  kind: FileTypeKind;
  extensions: readonly string[];
  tag: string | ((ext: string) => string);
  label: string;
  accent: string;
  corner: string;
};

const rules: readonly Rule[] = [
  {
    kind: 'ppt',
    extensions: ['ppt', 'pptx', 'key', 'odp', 'pps', 'ppsx'],
    tag: 'PPT',
    label: '演示文稿',
    accent: 'var(--file-ppt)',
    corner: 'var(--file-ppt-corner)'
  },
  {
    kind: 'word',
    extensions: ['doc', 'docx', 'rtf', 'odt', 'wps'],
    tag: 'DOC',
    label: 'Word 文档',
    accent: 'var(--file-word)',
    corner: 'var(--file-word-corner)'
  },
  {
    kind: 'excel',
    extensions: ['xls', 'xlsx', 'csv', 'ods', 'et', 'tsv'],
    tag: 'XLS',
    label: '电子表格',
    accent: 'var(--file-excel)',
    corner: 'var(--file-excel-corner)'
  },
  {
    kind: 'pdf',
    extensions: ['pdf'],
    tag: 'PDF',
    label: 'PDF 文档',
    accent: 'var(--file-pdf)',
    corner: 'var(--file-pdf-corner)'
  },
  {
    kind: 'archive',
    extensions: ['zip', 'rar', '7z', 'tar', 'gz', 'bz2', 'xz', 'tgz', 'zst'],
    tag: 'ZIP',
    label: '压缩包',
    accent: 'var(--file-archive)',
    corner: 'var(--file-archive-corner)'
  },
  {
    kind: 'video',
    extensions: ['mp4', 'mov', 'mkv', 'avi', 'webm', 'flv', 'm4v', 'wmv'],
    tag: 'VID',
    label: '视频文件',
    accent: 'var(--file-video)',
    corner: 'var(--file-video-corner)'
  },
  {
    kind: 'audio',
    extensions: ['mp3', 'wav', 'flac', 'ogg', 'm4a', 'aac', 'opus'],
    tag: 'AUD',
    label: '音频文件',
    accent: 'var(--file-audio)',
    corner: 'var(--file-audio-corner)'
  },
  {
    kind: 'image',
    extensions: ['png', 'jpg', 'jpeg', 'gif', 'webp', 'bmp', 'svg', 'heic', 'avif', 'ico'],
    tag: 'IMG',
    label: '图片文件',
    accent: 'var(--file-image)',
    corner: 'var(--file-image-corner)'
  },
  {
    kind: 'code',
    extensions: ['ts', 'tsx', 'js', 'jsx', 'mjs', 'cjs', 'rs', 'py', 'java', 'kt', 'c', 'cpp', 'h', 'hpp', 'go', 'json', 'yaml', 'yml', 'toml', 'xml', 'html', 'css', 'scss', 'sql', 'sh', 'ps1'],
    tag: 'CODE',
    label: '代码文件',
    accent: 'var(--file-code)',
    corner: 'var(--file-code-corner)'
  },
  {
    kind: 'text',
    extensions: ['txt', 'md', 'log', 'ini', 'conf'],
    tag: 'TXT',
    label: '文本文档',
    accent: 'var(--file-text)',
    corner: 'var(--file-text-corner)'
  },
  {
    kind: 'installer',
    extensions: ['apk', 'aab', 'exe', 'msi', 'dmg', 'pkg', 'deb', 'rpm', 'appimage'],
    tag: (ext) => (ext === 'apk' || ext === 'aab' ? 'APK' : 'APP'),
    label: '安装包',
    accent: 'var(--file-installer)',
    corner: 'var(--file-installer-corner)'
  }
];

const unknownDescriptor: FileTypeDescriptor = {
  kind: 'unknown',
  tag: 'FILE',
  label: '文件',
  accent: 'var(--file-unknown)',
  corner: 'var(--file-unknown-corner)'
};

export function extractExtension(fileName: string): string {
  const base = fileName.trim().split(/[\\/]/).pop() ?? '';
  const dot = base.lastIndexOf('.');
  if (dot <= 0 || dot === base.length - 1) return '';
  return base.slice(dot + 1).toLowerCase();
}

export function classifyFileType(fileName: string): FileTypeDescriptor {
  const ext = extractExtension(fileName);
  if (!ext) return unknownDescriptor;
  const matched = rules.find((rule) => rule.extensions.includes(ext));
  if (!matched) return unknownDescriptor;
  return {
    kind: matched.kind,
    tag: typeof matched.tag === 'function' ? matched.tag(ext) : matched.tag,
    label: matched.label,
    accent: matched.accent,
    corner: matched.corner
  };
}
