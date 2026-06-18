# Emoji hover preview

A theme component that adds a delegated hover/focus preview for Discourse emoji images (`img.emoji`). It shows a larger copy of the emoji and a best-effort English label derived from the emoji shortcode, title/alt attributes, or emoji image URL.

The behavior is intentionally global and delegated so it works for emojis added after page load, including cooked posts, topic titles, user status emojis, and the emoji picker.
