// How an entry reads in the list and the preview pane.

let counter = 0;

/** A unique id for a new entry. */
function newId() {
    counter += 1;
    return `${Date.now().toString(36)}-${counter}`;
}

/** The first non-blank line, cut to fit a row. @param {string} text */
function title(text) {
    const line = text.split("\n").find((l) => l.trim()) || text;
    const t = line.trim().replace(/\s+/g, " ");
    return t.length > 120 ? `${t.slice(0, 119)}…` : t;
}

/** The same exclusive filters as Tinycast and Raycast. @param {string} text */
function category(text) {
    const t = text.trim();
    if (/^https?:\/\/\S+$/.test(t)) return "Links";
    if (/^\S+@\S+\.\S+$/.test(t)) return "Emails";
    if (/^#([0-9a-f]{3}|[0-9a-f]{6}|[0-9a-f]{8})$/i.test(t) || /^(rgba?|hsla?|oklch)\([^)]+\)$/i.test(t)) return "Colors";
    return "Text";
}

/** @param {number} bytes */
function size(bytes) {
    if (bytes < 1024) return bytes + " B";
    if (bytes < 1024 * 1024) return Math.round(bytes / 1024) + " KB";
    return (bytes / (1024 * 1024)).toFixed(1) + " MB";
}

/** A glyph for what the text looks like; a hex colour shows itself as a swatch.
 * @param {string} text @returns {Image} */
function icon(text) {
    const t = text.trim();
    if (/^https?:\/\/\S+$/.test(t)) return "🔗";
    const hex = /^#([0-9a-f]{3}|[0-9a-f]{6}|[0-9a-f]{8})$/i.exec(t);
    if (hex) {
        const h = hex[1].length === 3 ? [...hex[1]].map((c) => c + c).join("") : hex[1];
        return { color: `#${h}`, mask: "roundedRectangle" };
    }
    if (category(t) === "Colors") return "🎨";
    if (/^\S+@\S+\.\S+$/.test(t)) return "✉️";
    if (/^[-+]?\d[\d,. ]*$/.test(t)) return "🔢";
    if (t.includes("\n") && /[{};=<>]/.test(t)) return "📝";
    return "📄";
}

/** Words the search field matches beyond the title (the text's first few dozen). @param {string} text */
function words(text) {
    return text.slice(0, 2000).split(/\s+/).filter((w) => w.length > 1).slice(0, 40);
}

/** "now", "5m", "3h", "2d", or a date. @param {number} at @param {number} now */
function ago(at, now) {
    const s = Math.max(0, Math.round((now - at) / 1000));
    if (s < 60) return "now";
    if (s < 3600) return `${Math.floor(s / 60)}m`;
    if (s < 86400) return `${Math.floor(s / 3600)}h`;
    if (s < 7 * 86400) return `${Math.floor(s / 86400)}d`;
    return new Date(at).toLocaleDateString();
}

/** The preview pane: the text verbatim. @param {string} text */
function detail(text) {
    const shown = text.length > 4000 ? `${text.slice(0, 4000)}\n…` : text;
    // A line starting with ``` would end the fence early.
    const body = shown.replace(/\n```/g, "\n ```");
    return `\`\`\`\n${body}\n\`\`\``;
}

/** What the entry is, as quiet lines under the preview (Raycast's Information).
 * @param {string} text @param {number} at @param {number} now @param {boolean} pinned @returns {MetadataItem[]} */
function facts(text, at, now, pinned) {
    const when = ago(at, now);
    const lines = text ? text.split("\n").length : 0;
    /** @type {MetadataItem[]} */
    const out = [
        { title: "Copied", text: when === "now" ? "Just now" : /^\d+[mhd]$/.test(when) ? `${when} ago` : when },
    ];
    if (text) out.push({ title: "Characters", text: text.length.toLocaleString() });
    if (lines > 1) out.push({ title: "Lines", text: String(lines) });
    if (pinned) out.push({ title: "Pinned", text: "Yes", icon: "📌" });
    return out;
}

module.exports = { category, size, newId, title, icon, words, ago, detail, facts };
