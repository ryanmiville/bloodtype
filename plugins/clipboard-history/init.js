// Clipboard History follows Tinycast and Raycast: one row per copy, pins first, Enter
// pastes the original kind, ⌘P filters by type. The host searches without JS per key.
const plugin = require("@bloodtype/plugin");
const fmt = require("./format");

/** Existing text entries need no migration.
 * @typedef {{ text: string, image?: never, files?: never } | { image: ClipboardImage, text?: never, files?: never } | { files: string[], text?: never, image?: never }} Content
 * @typedef {Content & { id: string, at: number, pinned: boolean, recognized?: string }} Entry
 */

const types = ["All Types", "Text", "Images", "Files", "Colors", "Links", "Emails"];
const MAX_CHARS = 20000;
const IMAGE_BUDGET = 256 * 1024 * 1024;

/** @param {Content} e */
function category(e) {
    return e.image ? "Images" : e.files ? "Files" : fmt.category(e.text);
}

/** @param {Content} a @param {Content} b */
function same(a, b) {
    if (a.image) return a.image.hash === b.image?.hash;
    if (a.files) return a.files.length === b.files?.length && a.files.every((p, i) => p === b.files[i]);
    return a.text === b.text;
}

module.exports = plugin.defineLauncher((ctx) => {
    const Store = ctx.GetService("Store");
    const Toast = ctx.GetService("Toast");
    const Preferences = ctx.GetService("Preferences");
    const Clipboard = ctx.GetService("Clipboard");
    const Paste = ctx.GetService("Paste");
    const HUD = ctx.GetService("HUD");
    const env = ctx.GetService("Environment").Get();
    const folder = env.supportPath + "/clipboard";
    const searchImages = () => env.platform === "macos" && Preferences.Get("searchImages") === true;

    ctx.AddPreference({
        id: "keep",
        title: "Keep",
        type: "dropdown",
        description: "How many unpinned entries to keep. Unpinned images share 256 MB. Pinned entries are always kept.",
        options: ["50", "100", "200", "500", "1000"],
        default: "200",
    });

    if (env.platform === "macos") ctx.AddPreference({
        id: "searchImages",
        title: "Search text in images",
        type: "checkbox",
        description: "Recognize text on this Mac and save search words with newly copied images.",
        default: false,
    });

    /** @returns {Entry[]} */
    function load() {
        const e = Store.Get("entries");
        return Array.isArray(e) ? e : [];
    }

    /** Only remove our own PNG snapshots. A file entry never owns its paths.
     * @param {Entry[]} before @param {Entry[]} entries */
    function save(before, entries) {
        const keep = Number(Preferences.Get("keep")) || 200;
        let count = 0;
        let bytes = 0;
        const kept = entries.filter((e) => {
            if (e.pinned) return true;
            if (count >= keep) return false;
            if (e.image && (bytes += e.image.bytes) > IMAGE_BUDGET) return false;
            count++;
            return true;
        });
        Store.Set("entries", kept);
        const live = new Set(kept.filter((e) => e.image).map((e) => e.image.name));
        const gone = before.filter((e) => e.image && !live.has(e.image.name)).map((e) => e.image.name);
        if (gone.length) return Clipboard.RemoveImages(gone);
    }

    ctx.AddBackgroundTask({
        id: "capture",
        on: { clipboard: "all" },
        async run({ on, text, image, files }) {
            if (on !== "clipboard") return;
            /** @type {Content} */
            let content;
            if (image) content = { image };
            else if (files?.length) content = { files: files.slice(0, 32) };
            else if (typeof text === "string" && text.trim()) content = { text: text.slice(0, MAX_CHARS) };
            else return;

            const entries = load();
            const old = entries.find((e) => same(content, e));
            const entry = { ...content, id: old ? old.id : fmt.newId(), at: Date.now(), pinned: old ? old.pinned : false };
            await save(entries, [entry, ...entries.filter((e) => e !== old)]);
            // Recognition can take a while. Never undo a pin or resurrect a deletion.
            if (image && searchImages()) {
                const recognized = await Clipboard.ImageText(image.name).catch(() => "");
                if (!recognized) return;
                const latest = load();
                const current = latest.find((e) => e.image?.name === image.name);
                if (current && current.image) {
                    current.recognized = fmt.words(recognized).join(" ");
                    Store.Set("entries", latest);
                }
            }
        },
    });

    /** @param {Entry} e @returns {(ActionSpec | ActionSection)[]} */
    function actions(e) {
        /** @type {ActionSpec[]} */
        const entry = [{ id: "pin", title: e.pinned ? "Unpin" : "Pin", shortcut: "cmd+shift+p" }];
        if (e.image || e.files) {
            entry.push({ kind: "ToggleQuickLook" });
            if (e.image && env.platform === "macos") entry.push({ id: "ocr", title: "Copy Text from Image", shortcut: "cmd+shift+t" });
            if (e.files) {
                const paths = e.files.join("\n");
                entry.push({ kind: "Copy", title: e.files.length === 1 ? "Copy Path" : "Copy Paths", content: paths, shortcut: "cmd+shift+c" });
                entry.push({ kind: "Paste", title: "Paste as Plain Text", content: paths, shortcut: "cmd+ctrl+enter" });
                if (e.files.length === 1) {
                    entry.push({ kind: "ShowInFinder", target: paths }, { kind: "Open", target: paths });
                }
            }
        } else {
            entry.push({ kind: "CreateSnippet", content: e.text, shortcut: "cmd+s" });
            if (category(e) === "Links") entry.push({ kind: "CreateQuicklink", target: e.text.trim() });
        }
        return [
            e.text ? { kind: "Paste", content: e.text } : { id: "paste", title: "Paste" },
            e.text ? { kind: "Copy", content: e.text, shortcut: "cmd+c" } : { id: "copy", title: "Copy to Clipboard", shortcut: "cmd+c" },
            { section: "Entry", actions: entry },
            { section: "", actions: [{ id: "delete", title: "Delete Entry", shortcut: "ctrl+x", style: "destructive" }] },
        ];
    }

    /** @param {Entry} e @param {number} now @returns {ViewItem} */
    function row(e, now) {
        const info = fmt.facts(e.text, e.at, now, e.pinned);
        const base = { id: e.id, accessories: [{ date: e.at }], metadata: info, actions: actions(e) };
        if (e.image) {
            const { name, width, height, bytes } = e.image;
            const file = folder + "/" + name;
            const dimensions = `${width} × ${height}`;
            info.push({ title: "PNG", text: dimensions + " px · " + fmt.size(bytes) });
            return {
                ...base, title: "Image", subtitle: dimensions,
                icon: { file, mask: "roundedRectangle", fallback: { symbol: "image" } },
                keywords: ["image", "screenshot", "png", dimensions, ...(e.recognized && searchImages() ? e.recognized.split(" ") : [])], quickLook: file,
                detail: `![Clipboard image](file:${file}?w=400&h=192)`,
            };
        }
        if (e.files) {
            const first = e.files[0];
            const names = e.files.map((path) => path.split("/").pop() || path);
            const one = names.length === 1;
            const picture = one && /\.(png|jpe?g|gif|webp|bmp)$/i.test(first) && !/[\r\n]/.test(first);
            const icon = { fileIcon: first, fallback: "📄" };
            return {
                ...base, title: one ? names[0] : `${names.length} Files`, subtitle: one ? "" : names.join(", "),
                icon: picture ? { file: first, mask: "roundedRectangle", fallback: icon } : icon,
                keywords: ["file", ...names, ...e.files], quickLook: first,
                detail: (picture ? `![File](file:${first}?w=400&h=160)\n\n` : "") + fmt.detail(e.files.join("\n")),
            };
        }
        return { ...base, title: fmt.title(e.text), icon: e.pinned ? "📌" : fmt.icon(e.text), keywords: fmt.words(e.text), detail: fmt.detail(e.text) };
    }

    ctx.AddView({
        id: "history",
        title: "Clipboard History",
        icon: { symbol: "clipboard-list" },
        keywords: ["clipboard", "paste", "copy", "history", "screenshots"],
        hotkey: "cmd+shift+v",
        render(_props, _query, filter) {
            const now = Date.now();
            const all = load();
            const entries = !filter || filter === "all" ? all : all.filter((e) => category(e).toLowerCase() === filter);
            const pinned = entries.filter((e) => e.pinned);
            const recent = entries.filter((e) => !e.pinned);
            return {
                kind: "list",
                placeholder: "Search your clipboard",
                dropdown: { tooltip: "Type", items: types.map((title, i) => ({ title, value: i ? title.toLowerCase() : "all" })) },
                sections: [
                    { title: "Pinned", subtitle: String(pinned.length), items: pinned.map((e) => row(e, now)) },
                    { title: "Recent", subtitle: String(recent.length), items: recent.map((e) => row(e, now)) },
                ].filter((s) => s.items.length > 0),
                emptyView: all.length
                    ? { icon: { symbol: "search" }, title: "No Matching Entries", description: "Try another search or change the type filter." }
                    : { icon: "📋", title: "Nothing Copied Yet", description: "Text, images and files you copy show up here." },
                actions: [{ id: "clear", title: "Clear Unpinned Entries", shortcut: "cmd+shift+backspace", style: "destructive" }],
            };
        },
        async onAction(action, id) {
            const entries = load();
            const e = entries.find((x) => x.id === id);
            if (action === "clear") {
                await save(entries, entries.filter((x) => x.pinned));
                Toast.Show("Cleared unpinned entries");
                return { reload: true };
            }
            if (!e) return;
            if (action === "ocr" && e.image) {
                Toast.Show({ title: "Reading text…", style: "animated" });
                try {
                    const text = await Clipboard.ImageText(e.image.name);
                    if (text) await Clipboard.WriteText(text);
                    Toast.Show(text ? "Copied text from image" : "No text found");
                } catch (error) {
                    Toast.Show({ title: String(error), style: "failure" });
                }
                return;
            }
            if (action === "pin") {
                e.pinned = !e.pinned;
                await save(entries, entries);
                Toast.Show(e.pinned ? "Pinned" : "Unpinned");
                return { reload: true };
            }
            if (action === "delete") {
                await save(entries, entries.filter((x) => x !== e));
                return { reload: true };
            }
            if ((action === "copy" || action === "paste") && (e.image || e.files)) {
                const item = e.image ? { image: e.image.name } : { files: e.files };
                try {
                    if (action === "paste") await Paste.Item(item);
                    else {
                        await Clipboard.WriteItem(item);
                        Toast.Show("Copied to Clipboard");
                    }
                } catch (error) {
                    if (action === "paste") HUD.Show(String(error));
                    else Toast.Show({ title: String(error), style: "failure" });
                }
            }
        },
    });
});
