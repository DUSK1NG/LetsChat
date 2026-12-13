package dev.dusk1ng.lanchat.ui

/**
 * The second line of a conversation row: who said the last thing and what it was, on one bounded
 * line. Same rules as the desktop sidebar (frontend/src/lib/lastMessageScent.ts): files and images
 * by kind, "我：" before your own messages, the sender's name before others' in groups.
 */
object ConversationPreview {
    private const val MAX_CHARS = 96

    /** Null when the message carries nothing to show; the row keeps its fallback then. */
    @JvmStatic
    fun describe(text: String, image: Boolean, fileName: String?, sender: String?): String? {
        val body = when {
            fileName != null -> "[文件] $fileName"
            image -> "[图片]"
            else -> flatten(text)
        }
        if (body.isEmpty()) return null
        return if (sender.isNullOrEmpty()) body else "$sender：$body"
    }

    /** A row is two lines tall, so line breaks inside a message must not become a third. */
    private fun flatten(raw: String): String {
        val flat = raw.replace(Regex("\\s+"), " ").trim()
        return if (flat.length <= MAX_CHARS) flat else flat.substring(0, MAX_CHARS - 1) + "…"
    }
}
