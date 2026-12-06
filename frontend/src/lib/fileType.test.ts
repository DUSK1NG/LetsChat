import { describe, expect, it } from 'vitest';

import { classifyFileType } from './fileType';

describe('classifyFileType', () => {
  it('classifies office documents, pdf, archives, media, code/text, installers, and unknown files', () => {
    expect(classifyFileType('LetsChat-2.0-挑战杯答辩版.pptx')).toMatchObject({ kind: 'ppt', tag: 'PPT', label: '演示文稿' });
    expect(classifyFileType('contract.DOCX')).toMatchObject({ kind: 'word', tag: 'DOC', label: 'Word 文档' });
    expect(classifyFileType('budget.xlsx')).toMatchObject({ kind: 'excel', tag: 'XLS', label: '电子表格' });
    expect(classifyFileType('report.pdf')).toMatchObject({ kind: 'pdf', tag: 'PDF', label: 'PDF 文档' });
    expect(classifyFileType('bundle.tar.gz')).toMatchObject({ kind: 'archive', tag: 'ZIP', label: '压缩包' });
    expect(classifyFileType('demo.mp4')).toMatchObject({ kind: 'video', tag: 'VID', label: '视频文件' });
    expect(classifyFileType('voice.mp3')).toMatchObject({ kind: 'audio', tag: 'AUD', label: '音频文件' });
    expect(classifyFileType('poster.webp')).toMatchObject({ kind: 'image', tag: 'IMG', label: '图片文件' });
    expect(classifyFileType('main.ts')).toMatchObject({ kind: 'code', tag: 'CODE', label: '代码文件' });
    expect(classifyFileType('notes.txt')).toMatchObject({ kind: 'text', tag: 'TXT', label: '文本文档' });
    expect(classifyFileType('LetsChat-v2.0.4.apk')).toMatchObject({ kind: 'installer', tag: 'APK', label: '安装包' });
    expect(classifyFileType('LetsChat-Setup.exe')).toMatchObject({ kind: 'installer', tag: 'APP', label: '安装包' });
    expect(classifyFileType('README')).toMatchObject({ kind: 'unknown', tag: 'FILE', label: '文件' });
    expect(classifyFileType('archive.weirdbin')).toMatchObject({ kind: 'unknown', tag: 'FILE', label: '文件' });
  });
});
