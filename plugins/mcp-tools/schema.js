// A tool's arguments as a form: fields from the JSON Schema of its input, and the arguments back from
// what was typed. A shape a form has no control for is typed as JSON.

/** @typedef {Record<string, any>} Schema */
/** @typedef {Record<string, string | boolean | string[] | null>} Values */

const UNSET = "Not set";
const LONG = /(body|content|description|markdown|message|text|prompt|comment|notes?)$/i;

/** "teamId", "team_id" → "Team Id". @param {string} name */
function words(name) {
    return name
        .replace(/([a-z0-9])([A-Z])/g, "$1 $2")
        .split(/[\s_\-.]+/)
        .filter((w) => w)
        .map((w) => (/^(id|url|html)$/i.test(w) ? w.toUpperCase() : w[0].toUpperCase() + w.slice(1)))
        .join(" ");
}

/** The schema that says something: past `$ref`, and past the `null` an optional one adds. @param {Schema} s @param {Schema} root @returns {Schema} */
function plain(s, root) {
    let at = s && typeof s === "object" ? s : {};
    for (let i = 0; i < 8; i++) {
        const some = (at.anyOf || at.oneOf || []).filter((/** @type {Schema} */ x) => x && x.type !== "null");
        let next;
        if (typeof at.$ref === "string" && at.$ref.startsWith("#/")) {
            next = at.$ref.slice(2).split("/").reduce((/** @type {any} */ v, /** @type {string} */ k) => (v ? v[k] : undefined), root);
        } else if (Array.isArray(at.allOf) && at.allOf.length === 1) next = at.allOf[0];
        else if (some.length === 1) next = some[0];
        if (!next) break;
        const { $ref, allOf, anyOf, oneOf, ...own } = at;
        at = { ...next, ...own };
    }
    if (Array.isArray(at.type)) {
        const types = at.type.filter((/** @type {string} */ t) => t !== "null");
        at = { ...at, type: types.length === 1 ? types[0] : undefined };
    }
    return at;
}

/** What takes it in a form. @param {Schema} s @param {Schema} root */
function kindOf(s, root) {
    if (Array.isArray(s.enum) && s.enum.some((/** @type {any} */ x) => x !== null)) return "choice";
    if (s.type === "boolean") return "switch";
    if (s.type === "integer" || s.type === "number") return "number";
    if (s.type === "string") return "text";
    if (s.type === "array") {
        const each = plain(s.items, root);
        if (Array.isArray(each.enum) && each.enum.every((/** @type {any} */ x) => typeof x === "string")) return "tags";
        if (each.type === "string") return "list";
    }
    return "json";
}

/** The tool's arguments, the ones it needs first. @param {Schema} input */
function parameters(input) {
    const root = input && typeof input === "object" ? input : {};
    const needs = Array.isArray(root.required) ? root.required : [];
    const all = Object.entries(root.properties || {}).map(([name, raw]) => {
        const s = plain(raw, root);
        return { name, title: s.title || words(name), schema: s, kind: kindOf(s, root), required: needs.includes(name), each: plain(s.items, root) };
    });
    return [...all.filter((p) => p.required), ...all.filter((p) => !p.required)];
}

/** One sentence of a description, for under a field. @param {any} text */
function hint(text) {
    if (typeof text !== "string") return undefined;
    const line = text.trim().split("\n")[0];
    return line.length > 160 ? line.slice(0, 159).trimEnd() + "…" : line || undefined;
}

/** @param {any} v */
function shown(v) {
    return typeof v === "string" ? v : JSON.stringify(v);
}

/**
 * The form's fields, holding `args` where it names them and `errors` where the last submit went wrong.
 * @param {Schema} input @param {Record<string, any>} args @param {Record<string, string>} errors @returns {FormField[]}
 */
function fields(input, args, errors) {
    return parameters(input).map((p) => {
        const has = args[p.name] !== undefined;
        const given = has ? args[p.name] : undefined;
        const fallback = p.schema.default;
        const base = { id: p.name, title: p.title, info: hint(p.schema.description), error: errors[p.name] };
        const empty = fallback !== undefined && fallback !== null ? `${shown(fallback)} by default` : p.required ? "Required" : "Optional";
        if (p.kind === "choice") {
            const options = p.schema.enum.filter((/** @type {any} */ x) => x !== null).map(shown);
            const start = has ? shown(given) : p.required ? shown(fallback ?? options[0]) : UNSET;
            return { ...base, type: "dropdown", options: p.required ? options : [UNSET, ...options], value: start };
        }
        if (p.kind === "switch") {
            if (p.required) return { ...base, type: "checkbox", value: has ? !!given : !!fallback };
            return { ...base, type: "dropdown", options: [UNSET, "Yes", "No"], value: has ? (given ? "Yes" : "No") : UNSET };
        }
        if (p.kind === "tags") return { ...base, type: "tags", options: p.each.enum, value: Array.isArray(given) ? given : [] };
        if (p.kind === "list") return { ...base, type: "text", placeholder: `${empty}, separated by commas`, value: Array.isArray(given) ? given.join(", ") : "" };
        if (p.kind === "json") return { ...base, type: "textarea", placeholder: `${empty}, as JSON`, value: has ? JSON.stringify(given, null, 2) : "" };
        return { ...base, type: p.kind === "text" && LONG.test(p.name) ? "textarea" : "text", placeholder: empty, value: has ? String(given) : "" };
    });
}

/**
 * The arguments a submitted form gives, and what is wrong with it by field. What was left empty is
 * left out, so the server's own defaults apply.
 * @param {Schema} input @param {Values} values
 */
function read(input, values) {
    /** @type {Record<string, any>} */
    const args = {};
    /** @type {Record<string, string>} */
    const errors = {};
    for (const p of parameters(input)) {
        const v = values[p.name];
        const text = typeof v === "string" ? v.trim() : "";
        if (p.kind === "switch" && typeof v === "boolean") args[p.name] = v;
        else if (p.kind === "tags") {
            if (Array.isArray(v) && v.length) args[p.name] = v;
        } else if (text && !(text === UNSET && !p.required)) {
            if (p.kind === "switch") args[p.name] = text === "Yes";
            else if (p.kind === "choice") args[p.name] = p.schema.enum.find((/** @type {any} */ x) => shown(x) === text);
            else if (p.kind === "list") args[p.name] = text.split(",").map((x) => x.trim()).filter((x) => x);
            else if (p.kind === "number") {
                const n = Number(text);
                if (!Number.isFinite(n)) errors[p.name] = "A number";
                else if (p.schema.type === "integer" && !Number.isInteger(n)) errors[p.name] = "A whole number";
                else args[p.name] = n;
            } else if (p.kind === "json") {
                try {
                    args[p.name] = JSON.parse(text);
                } catch (e) {
                    errors[p.name] = `Not JSON: ${e instanceof Error ? e.message : e}`;
                }
            } else args[p.name] = p.kind === "text" ? v : text;
        }
        if (p.required && args[p.name] === undefined && !errors[p.name]) errors[p.name] = "This tool needs it";
    }
    return { args, errors };
}

/**
 * Native command fields cover up to three required scalars. Leave optional values to the
 * server. The unpinned tool still has the full form for optional and structured input.
 * @param {Schema} input @returns {ArgumentSpec[] | undefined}
 */
function commandArguments(input) {
    const needs = parameters(input).filter((p) => p.required);
    if (!needs.length || needs.length > 3 || needs.length !== input.required.length) return undefined;
    /** @type {ArgumentSpec[]} */
    const fields = [];
    for (const p of needs) {
        if (!p.name.trim() || p.schema.writeOnly || p.schema.format === "password") return undefined;
        const field = { name: p.name, placeholder: p.title, required: true };
        if (p.kind === "text" || p.kind === "number") fields.push(field);
        else if (p.kind === "choice" || p.kind === "switch") {
            const options = p.kind === "switch" ? (p.schema.default ? ["Yes", "No"] : ["No", "Yes"])
                : p.schema.enum.filter((/** @type {any} */ x) => x !== null).map(shown);
            if (options.some((/** @type {string} */ x) => !x.trim()) || new Set(options).size !== options.length) return undefined;
            const first = options.indexOf(shown(p.schema.default));
            if (first > 0) options.unshift(...options.splice(first, 1));
            fields.push({ ...field, type: "dropdown", data: options.map((/** @type {string} */ value) => ({ title: value, value })) });
        } else return undefined;
    }
    return fields;
}

/** The arguments in a line: "Title: Fix login, Priority: high". @param {Record<string, any>} args */
function summary(args) {
    return Object.entries(args).map(([k, v]) => `${words(k)}: ${shown(v)}`).join(", ");
}

module.exports = { parameters, fields, read, commandArguments, summary, words, shown };
