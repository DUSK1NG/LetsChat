package dev.dusk1ng.lanchat;

import java.util.Locale;

/** Classifies attachment file names into typed document/media/archive/installer badge styles. */
final class FileTypeStyle {
    enum Kind {
        PPT, WORD, EXCEL, PDF, ARCHIVE, VIDEO, AUDIO, IMAGE, CODE, TEXT, INSTALLER, UNKNOWN
    }

    private final Kind kind;
    private final String tag;
    private final String label;
    private final int fillColor;
    private final int cornerColor;
    private final String mimeType;

    private FileTypeStyle(Kind kind, String tag, String label, int fillColor, int cornerColor, String mimeType) {
        this.kind = kind;
        this.tag = tag;
        this.label = label;
        this.fillColor = fillColor;
        this.cornerColor = cornerColor;
        this.mimeType = mimeType;
    }

    Kind kind() {
        return kind;
    }

    String tag() {
        return tag;
    }

    String label() {
        return label;
    }

    int fillColor() {
        return fillColor;
    }

    int cornerColor() {
        return cornerColor;
    }

    String mimeType() {
        return mimeType;
    }

    static String extensionOf(String fileName) {
        if (fileName == null) return "";
        String trimmed = fileName.trim();
        int slash = Math.max(trimmed.lastIndexOf('/'), trimmed.lastIndexOf('\\'));
        String base = slash >= 0 ? trimmed.substring(slash + 1) : trimmed;
        int dot = base.lastIndexOf('.');
        if (dot <= 0 || dot == base.length() - 1) return "";
        return base.substring(dot + 1).toLowerCase(Locale.ROOT);
    }

    static FileTypeStyle classify(String fileName) {
        String ext = extensionOf(fileName);
        return switch (ext) {
            case "ppt", "pptx", "key", "odp", "pps", "ppsx" -> new FileTypeStyle(
                    Kind.PPT, "PPT", "演示文稿", 0xFFEA580C, 0xFFFDBA74,
                    ext.equals("ppt") || ext.equals("pps")
                            ? "application/vnd.ms-powerpoint"
                            : "application/vnd.openxmlformats-officedocument.presentationml.presentation");
            case "doc", "docx", "rtf", "odt", "wps" -> new FileTypeStyle(
                    Kind.WORD, "DOC", "Word 文档", 0xFF2563EB, 0xFF93C5FD,
                    ext.equals("doc")
                            ? "application/msword"
                            : "application/vnd.openxmlformats-officedocument.wordprocessingml.document");
            case "xls", "xlsx", "csv", "ods", "et", "tsv" -> new FileTypeStyle(
                    Kind.EXCEL, "XLS", "电子表格", 0xFF16A34A, 0xFF86EFAC,
                    ext.equals("csv")
                            ? "text/csv"
                            : ext.equals("xls")
                                    ? "application/vnd.ms-excel"
                                    : "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet");
            case "pdf" -> new FileTypeStyle(
                    Kind.PDF, "PDF", "PDF 文档", 0xFFDC2626, 0xFFFCA5A5,
                    "application/pdf");
            case "zip", "rar", "7z", "tar", "gz", "bz2", "xz", "tgz", "zst" -> new FileTypeStyle(
                    Kind.ARCHIVE, "ZIP", "压缩包", 0xFFD97706, 0xFFFCD34D,
                    ext.equals("zip") ? "application/zip" : "application/octet-stream");
            case "mp4", "mov", "mkv", "avi", "webm", "flv", "m4v", "wmv" -> new FileTypeStyle(
                    Kind.VIDEO, "VID", "视频文件", 0xFF7C3AED, 0xFFC4B5FD,
                    "video/*");
            case "mp3", "wav", "flac", "ogg", "m4a", "aac", "opus" -> new FileTypeStyle(
                    Kind.AUDIO, "AUD", "音频文件", 0xFF0D9488, 0xFF5EEAD4,
                    "audio/*");
            case "png", "jpg", "jpeg", "gif", "webp", "bmp", "svg", "heic", "avif", "ico" -> new FileTypeStyle(
                    Kind.IMAGE, "IMG", "图片文件", 0xFF0284C7, 0xFF7DD3FC,
                    "image/*");
            case "ts", "tsx", "js", "jsx", "mjs", "cjs", "rs", "py", "java", "kt", "c", "cpp", "h", "hpp",
                    "go", "json", "yaml", "yml", "toml", "xml", "html", "css", "scss", "sql", "sh", "ps1" ->
                    new FileTypeStyle(
                            Kind.CODE, "CODE", "代码文件", 0xFF4F46E5, 0xFFA5B4FC,
                            "text/plain");
            case "txt", "md", "log", "ini", "conf" -> new FileTypeStyle(
                            Kind.TEXT, "TXT", "文本文档", 0xFF475569, 0xFFCBD5E1,
                            "text/plain");
            case "apk", "aab", "exe", "msi", "dmg", "pkg", "deb", "rpm", "appimage" -> new FileTypeStyle(
                    Kind.INSTALLER,
                    (ext.equals("apk") || ext.equals("aab")) ? "APK" : "APP",
                    "安装包",
                    0xFF059669,
                    0xFF6EE7B7,
                    ext.equals("apk") ? "application/vnd.android.package-archive" : "application/octet-stream");
            default -> new FileTypeStyle(
                    Kind.UNKNOWN, "FILE", "文件", 0xFF64748B, 0xFFCBD5E1,
                    "application/octet-stream");
        };
    }
}
