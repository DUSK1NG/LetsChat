package dev.dusk1ng.lanchat;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertTrue;

import org.junit.Test;

public class FileTypeStyleTest {
    @Test
    public void classifiesOfficeDocumentsPdfArchivesMediaCodeTextInstallersAndUnknown() {
        FileTypeStyle ppt = FileTypeStyle.classify("LetsChat-2.0-挑战杯答辩版.pptx");
        assertEquals(FileTypeStyle.Kind.PPT, ppt.kind());
        assertEquals("PPT", ppt.tag());
        assertEquals("演示文稿", ppt.label());
        assertEquals("application/vnd.openxmlformats-officedocument.presentationml.presentation", ppt.mimeType());

        assertEquals(FileTypeStyle.Kind.WORD, FileTypeStyle.classify("contract.DOCX").kind());
        assertEquals("DOC", FileTypeStyle.classify("contract.DOCX").tag());

        assertEquals(FileTypeStyle.Kind.EXCEL, FileTypeStyle.classify("budget.xlsx").kind());
        assertEquals("XLS", FileTypeStyle.classify("budget.xlsx").tag());

        FileTypeStyle pdf = FileTypeStyle.classify("design.PDF");
        assertEquals(FileTypeStyle.Kind.PDF, pdf.kind());
        assertEquals("application/pdf", pdf.mimeType());

        assertEquals(FileTypeStyle.Kind.ARCHIVE, FileTypeStyle.classify("bundle.tar.gz").kind());
        assertEquals("ZIP", FileTypeStyle.classify("bundle.tar.gz").tag());

        assertEquals(FileTypeStyle.Kind.VIDEO, FileTypeStyle.classify("demo.mp4").kind());
        assertEquals(FileTypeStyle.Kind.AUDIO, FileTypeStyle.classify("voice.mp3").kind());
        assertEquals(FileTypeStyle.Kind.IMAGE, FileTypeStyle.classify("poster.webp").kind());
        assertEquals(FileTypeStyle.Kind.CODE, FileTypeStyle.classify("MainActivity.java").kind());
        assertEquals("CODE", FileTypeStyle.classify("MainActivity.java").tag());

        assertEquals(FileTypeStyle.Kind.TEXT, FileTypeStyle.classify("notes.txt").kind());
        assertEquals("TXT", FileTypeStyle.classify("notes.txt").tag());

        FileTypeStyle apk = FileTypeStyle.classify("LetsChat-v2.0.4.apk");
        assertEquals(FileTypeStyle.Kind.INSTALLER, apk.kind());
        assertEquals("APK", apk.tag());
        assertEquals("application/vnd.android.package-archive", apk.mimeType());

        FileTypeStyle exe = FileTypeStyle.classify("LetsChat-Setup-x64.exe");
        assertEquals(FileTypeStyle.Kind.INSTALLER, exe.kind());
        assertEquals("APP", exe.tag());

        FileTypeStyle unknownDotless = FileTypeStyle.classify("README");
        assertEquals(FileTypeStyle.Kind.UNKNOWN, unknownDotless.kind());
        assertEquals("FILE", unknownDotless.tag());
        assertTrue(unknownDotless.fillColor() != 0 && unknownDotless.cornerColor() != 0);
    }
}
