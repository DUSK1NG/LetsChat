package dev.dusk1ng.lanchat;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertNull;
import static org.junit.Assert.assertTrue;

import org.junit.Test;

import dev.dusk1ng.lanchat.ui.ConversationPreview;

/** A list row's second line says what was said last, the way the desktop sidebar does. */
public class ConversationPreviewTest {
    @Test
    public void namesWhoSaidItAndWhatKindOfMessageItWas() {
        assertEquals("晚点聊", ConversationPreview.describe("晚点聊", false, null, null));
        assertEquals("我：好", ConversationPreview.describe("好", false, null, "我"));
        assertEquals("小明：晚点聊", ConversationPreview.describe("晚点聊", false, null, "小明"));
        assertEquals("[图片]", ConversationPreview.describe("", true, null, null));
        assertEquals("我：[文件] 账单.pdf", ConversationPreview.describe("", false, "账单.pdf", "我"));
        assertNull("nothing to show keeps the row's fallback", ConversationPreview.describe("   ", false, null, "小明"));
    }

    @Test
    public void staysOneBoundedLine() {
        assertEquals("第一行 第二行", ConversationPreview.describe("第一行\n\n  第二行", false, null, null));
        String line = ConversationPreview.describe("字".repeat(200), false, null, null);
        assertEquals(96, line.length());
        assertTrue(line.endsWith("…"));
    }
}
