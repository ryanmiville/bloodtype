// MCP Tools: every tool of the MCP servers set up in OpenCode, searched and run from the launcher with
// no model in between. ↵ runs a tool, after a form when it takes arguments; ⇧⌘P pins it, and a pinned
// tool is a row of root search with an alias and a hotkey of its own.
//
// Root search lists a server's tools under `@server`; picking one runs this plugin's `run` command.

const plugin = require("@bloodtype/plugin");
const schema = require("./schema");
const results = require("./results");

/**
 * A pinned tool, with what it takes to run it before OpenCode is asked about it again.
 * @typedef {{ id: string, tool: McpTool, args: Record<string, any> }} Pin
 */

const ICON = { symbol: "plug" };
/** Its server's own icon. @param {McpTool} tool */
const iconOf = (tool) => ({ mcpServer: tool.server, fallback: ICON });
const PIN = { symbol: "pin" };

module.exports = plugin.defineLauncher((ctx) => {
    const Store = ctx.GetService("Store");
    const Toast = ctx.GetService("Toast");
    const Alert = ctx.GetService("Alert");
    const MCP = ctx.GetService("MCP");
    const BloodType = ctx.GetService("BloodType");
    const Preferences = ctx.GetService("Preferences");

    ctx.AddPreference({
        id: "confirm",
        title: "Ask before running",
        type: "checkbox",
        description: "Ask first when the server doesn't say that a tool only reads or is safe to run twice.",
        default: true,
    });

    /** The tools as OpenCode last gave them. @type {McpTool[]} */
    let known = [];

    /** @param {string} server @param {string} name */
    function kept(server, name) {
        return known.find((t) => t.server === server && t.name === name);
    }

    /** @param {string} server @param {string} name @returns {Promise<McpTool>} */
    async function find(server, name) {
        if (!kept(server, name)) known = await MCP.Tools();
        const tool = kept(server, name);
        if (!tool) throw new Error(`${server} has no tool ${name}`);
        return tool;
    }

    /** @param {unknown} e */
    const why = (e) => (e instanceof Error ? e.message : String(e));

    /** Runs `tool` and shows what it answers. @param {McpTool} tool @param {Record<string, any>} args @returns {Promise<Nav | undefined>} */
    async function run(tool, args) {
        if (!tool.repeatable && Preferences.Get("confirm") !== false) {
            const said = schema.summary(args);
            const yes = await Alert.Confirm({
                title: `Run “${tool.title}” in ${tool.serverTitle}?`,
                message: said ? `It may change something. ${said.length > 200 ? said.slice(0, 199) + "…" : said}` : "It may change something.",
                primaryAction: { title: "Run" },
            });
            if (!yes) return undefined;
        }
        Toast.Show({ id: "run", style: "animated", title: `Running ${tool.title}…` });
        try {
            const value = await MCP.Call(tool.server, tool.name, args);
            Toast.Hide("run");
            return { push: "result", props: { tool, args, value: value === undefined ? null : value } };
        } catch (e) {
            Toast.Show({ id: "run", style: "failure", title: `${tool.title} failed`, message: why(e) });
            return undefined;
        }
    }

    /** What picking a tool does: its form, or at once when it takes nothing. @param {McpTool} tool @returns {Nav | Promise<Nav | undefined>} */
    function start(tool) {
        if (schema.parameters(tool.input).length) return { push: "tool", props: { server: tool.server, tool: tool.name } };
        return run(tool, {});
    }

    // Pins.

    /** @returns {Pin[]} */
    function pins() {
        const all = Store.Get("pins");
        return Array.isArray(all) ? all : [];
    }

    /** The same arguments make the same pin, in any order. @param {McpTool} tool @param {Record<string, any>} args */
    function pinId(tool, args) {
        const names = Object.keys(args).sort();
        const id = `${tool.server}.${tool.name}`;
        // A hash (FNV-1a), as the id is part of what a hotkey and the command line name.
        let hash = 0x811c9dc5;
        for (const c of names.map((k) => `${k}=${JSON.stringify(args[k])}`).join("&")) hash = Math.imul(hash ^ c.charCodeAt(0), 0x01000193) >>> 0;
        return names.length ? `${id}.${hash.toString(36)}` : id;
    }

    /** @param {McpTool} tool @param {Record<string, any>} args */
    const pinned = (tool, args) => pins().some((p) => p.id === pinId(tool, args));

    function publish() {
        ctx.AddItems({
            id: "pinned",
            items: pins().map((p) => {
                return {
                    id: p.id,
                    title: p.tool.title,
                    subtitle: [p.tool.serverTitle, schema.summary(p.args)].filter((x) => x).join(" · "),
                    icon: iconOf(p.tool),
                    // A single word here would offer the row for any text typed after it.
                    keywords: [p.tool.name, `${p.tool.server} ${p.tool.title}`],
                    arguments: Object.keys(p.args).length ? [] : schema.commandArguments(p.tool.input),
                };
            }),
            run(id, _text, values) {
                const p = pins().find((x) => x.id === id);
                if (!p) return undefined;
                if (Object.keys(p.args).length) return run(p.tool, p.args);
                if (values) {
                    const parsed = schema.read(p.tool.input, values);
                    if (!Object.keys(parsed.errors).length) return run(p.tool, parsed.args);
                    errors = parsed.errors;
                    return { push: "tool", props: { server: p.tool.server, tool: p.tool.name, args: values } };
                }
                return start(p.tool);
            },
        });
    }

    /** @param {McpTool} tool @param {Record<string, any>} args */
    function togglePin(tool, args) {
        const id = pinId(tool, args);
        const all = pins();
        const had = all.some((p) => p.id === id);
        Store.Set("pins", had ? all.filter((p) => p.id !== id) : [...all, { id, tool, args }]);
        publish();
        Toast.Show(had ? `Unpinned “${tool.title}”` : `Pinned “${tool.title}” to root search`);
    }

    /** @param {McpTool} tool @param {Record<string, any>} args @returns {ActionSpec} */
    function pinAction(tool, args) {
        const filled = Object.keys(args).length > 0;
        const title = pinned(tool, args) ? "Unpin Command" : filled ? "Pin with These Values" : "Pin as Command";
        return { id: "pin", title, icon: PIN, shortcut: "cmd+shift+p" };
    }

    publish();

    // Views.

    /** The side panel: what the tool does, and what it takes. @param {McpTool} tool */
    function about(tool) {
        const takes = schema.parameters(tool.input).map((p) => {
            const doc = typeof p.schema.description === "string" ? `: ${p.schema.description.trim().split("\n")[0]}` : "";
            return `- **${p.title}**${p.required ? "" : " (optional)"}${doc}`;
        });
        return `### ${tool.title}\n\n${tool.description}${takes.length ? `\n\n${takes.join("\n")}` : ""}`;
    }

    /** Why there is nothing to list, by the servers' own state. @returns {Promise<EmptyView>} */
    async function nothing() {
        const { servers } = await BloodType.Run("ai.servers");
        const off = servers.filter((s) => s.status !== "connected");
        /** @type {Record<string, string>} */
        const states = { needs_auth: "needs you to sign in", failed: "failed to start", disabled: "is disabled", pending: "is still connecting" };
        if (!off.length) return { icon: ICON, title: "No MCP Tools", description: "The MCP servers you add to OpenCode show their tools here." };
        return { icon: ICON, title: "No Server Is Connected", description: `In OpenCode, ${off.map((s) => `${s.title} ${states[s.status] || s.status}`).join(", ")}.` };
    }

    ctx.AddView({
        id: "search",
        title: "Search MCP Tools",
        icon: ICON,
        keywords: ["mcp", "tools", "opencode", "servers", "code mode"],
        async render() {
            try {
                known = await MCP.Tools();
            } catch (e) {
                return { kind: "list", placeholder: "Search MCP tools", items: [], emptyView: { icon: ICON, title: "OpenCode Didn't Answer", description: why(e) } };
            }
            /** @type {Map<string, Section>} */
            const sections = new Map();
            const own = pins();
            if (own.length) {
                sections.set("", {
                    title: "Pinned",
                    items: own.map((p) => ({
                        id: `pin:${p.id}`,
                        title: p.tool.title,
                        subtitle: [p.tool.serverTitle, schema.summary(p.args)].filter((x) => x).join(" · "),
                        icon: iconOf(p.tool),
                        detail: about(p.tool),
                        actions: [{ id: "run", title: "Run Tool" }, pinAction(p.tool, p.args)],
                    })),
                });
            }
            for (const tool of known) {
                const section = sections.get(tool.server) || { title: tool.serverTitle, items: [] };
                sections.set(tool.server, section);
                section.items.push({
                    id: `${tool.server}.${tool.name}`,
                    title: tool.title,
                    keywords: [`${tool.serverTitle} ${tool.title}`, `${tool.title} ${tool.serverTitle}`, tool.server, tool.name, ...tool.description.split("\n")[0].split(/\s+/).slice(0, 24)],
                    icon: iconOf(tool),
                    detail: about(tool),
                    actions: [
                        { id: "run", title: "Run Tool" },
                        pinAction(tool, {}),
                        { kind: "Copy", title: "Copy Name", content: `${tool.server}.${tool.name}`, shortcut: "cmd+c" },
                    ],
                });
            }
            return {
                kind: "list",
                placeholder: "Search MCP tools",
                sections: [...sections.values()],
                emptyView: known.length ? undefined : await nothing(),
            };
        },
        onAction(action, id) {
            const pin = pins().find((p) => `pin:${p.id}` === id);
            const tool = pin ? pin.tool : known.find((t) => `${t.server}.${t.name}` === id);
            if (!tool) return undefined;
            const args = pin ? pin.args : {};
            if (action === "run") return Object.keys(args).length ? run(tool, args) : start(tool);
            togglePin(tool, args);
            return { reload: true };
        },
    });

    ctx.AddCommand({
        id: "run",
        title: "Run MCP Tool",
        hidden: true,
        // `context` names the tool: `{ server, tool }`, and `args` to run it with those at once.
        async run({ context }) {
            try {
                const tool = await find(String(context && context.server), String(context && context.tool));
                return context.args ? run(tool, context.args) : start(tool);
            } catch (e) {
                Toast.Show({ style: "failure", title: "Couldn't run it", message: why(e) });
                return undefined;
            }
        },
    });

    /** What's wrong with the form's last submit, by field. @type {Record<string, string>} */
    let errors = {};

    ctx.AddView({
        id: "tool",
        title: "Run MCP Tool",
        hidden: true,
        async render(props) {
            const shown = errors;
            errors = {};
            const tool = await find(props.server, props.tool);
            return {
                kind: "form",
                title: `${tool.title} · ${tool.serverTitle}`,
                fields: schema.fields(tool.input, props.args || {}, shown),
                actions: [{ id: "run", title: "Run Tool" }],
            };
        },
        async onSubmit(values, props) {
            const tool = await find(props.server, props.tool);
            const read = schema.read(tool.input, values);
            errors = read.errors;
            if (Object.keys(errors).length) return { reload: true };
            return run(tool, read.args);
        },
    });

    ctx.AddView({
        id: "result",
        title: "Result",
        hidden: true,
        render(props) {
            /** @type {{ tool: McpTool, args: Record<string, any>, value: any }} */
            const { tool, args, value } = props;
            /** @type {ActionSpec[]} */
            const actions = [
                { kind: "Copy", title: "Copy Result", content: results.text(value), shortcut: "cmd+shift+c" },
                pinAction(tool, args),
            ];
            const rows = results.records(value);
            if (rows) return { kind: "list", title: `${tool.title} · ${tool.serverTitle}`, placeholder: `Search ${tool.title}`, items: rows.map(results.row), actions };
            return { kind: "detail", title: `${tool.title} · ${tool.serverTitle}`, markdown: results.markdown(value), actions };
        },
        onAction(_action, _item, props) {
            togglePin(props.tool, props.args);
            return { reload: true };
        },
    });
});
