// The JavaScript side of a plugin's sandbox. Blood Type puts this in front of a plugin's own
// modules and runs both as one session of the engine, with no host functions at all: what a plugin
// asks for (a service call, a log line, a changed contribution) is written down here and read by
// `take()` after each call. A plugin can't reach anything Blood Type didn't hand it as data.
const $bloodtype = (function () {
  const modules = Object.create(null); // path -> function(module, exports, require)
  const loaded = Object.create(null);
  let world = null; // { id, contract, permissions, methods, prefs, defaults, store, environment }

  // ---- what the next take() hands over
  let changed = false;
  let results = [];
  let calls = [];
  let logs = [];
  let storeChanged = false;

  // ---- contributions, with their functions
  let commands, groups, views, fallbacks, calcs, tasks, triggers, prefs;
  function clear() {
    commands = []; groups = []; views = []; fallbacks = []; calcs = []; tasks = []; triggers = []; prefs = [];
  }
  clear();

  function plain(value) {
    return value === undefined ? null : JSON.parse(JSON.stringify(value) || "null");
  }
  function reason(e) {
    return String(e && e.stack ? e.stack : e);
  }

  // ---- timers: the host calls tick() when the first is due
  let timers = [];
  let nextTimer = 1;
  function addTimer(fn, ms, every, args) {
    const wait = Math.max(0, Number(ms) || 0);
    timers.push({ id: nextTimer, at: Date.now() + wait, every: every ? Math.max(1, wait) : null, fn: fn, args: args });
    return nextTimer++;
  }
  const setTimeout = function (fn, ms, ...args) { return addTimer(fn, ms, false, args); };
  const setInterval = function (fn, ms, ...args) { return addTimer(fn, ms, true, args); };
  const clearTimeout = function (id) {
    timers = timers.filter(function (t) { return t.id !== id; });
  };
  function log(level) {
    return function (...args) {
      logs.push({ level: level, text: args.map(function (a) { return typeof a === "string" ? a : JSON.stringify(a); }).join(" ") });
    };
  }
  const console = { log: log("info"), info: log("info"), debug: log("info"), warn: log("warning"), error: log("warning") };

  // ---- reading a spec
  function text(spec, key) {
    return spec != null && typeof spec[key] === "string" ? spec[key] : null;
  }
  function need(spec, kind, key) {
    const v = text(spec, key);
    if (v === null) throw new Error(kind + ": `" + key + "` must be a string");
    return v;
  }
  function needFn(spec, kind, key) {
    if (typeof spec[key] !== "function") throw new Error(kind + ": `" + key + "` must be a function");
    return spec[key];
  }
  function list(spec, key) {
    return Array.isArray(spec[key]) ? spec[key].filter(function (v) { return typeof v === "string"; }) : [];
  }
  function qualify(v) {
    if (Array.isArray(v)) return v.map(qualify);
    if (v === null || typeof v !== "object") return v;
    const out = {};
    for (const key of Object.keys(v)) {
      const x = v[key];
      if (key === "asset" && typeof x === "string") out[key] = world.id + "/" + x.replace(/^(\.\/)+/, "");
      else if ((key === "markdown" || key === "detail") && typeof x === "string") out[key] = x.split("](asset:").join("](asset:" + world.id + "/");
      else out[key] = qualify(x);
    }
    return out;
  }
  function icon(spec) {
    return spec.icon == null ? null : qualify(plain(spec.icon));
  }
  function put(all, one) {
    const kept = all.filter(function (x) { return x.info.id !== one.info.id; });
    kept.push(one);
    return kept;
  }

  // ---- contributions
  function readArguments(spec) {
    if (spec.arguments == null) return [];
    if (!Array.isArray(spec.arguments)) throw new Error("AddCommand: `arguments` must be an array");
    if (spec.arguments.length > 3) throw new Error("AddCommand: at most 3 arguments");
    const out = [];
    for (const a of spec.arguments) {
      const name = need(a, "AddCommand argument", "name");
      if (out.some(function (o) { return o.name === name; })) throw new Error("AddCommand: two arguments are named `" + name + "`");
      const type = text(a, "type") || "text";
      let choices = [];
      if (type === "dropdown") {
        choices = (Array.isArray(a.data) ? a.data : []).filter(function (c) { return text(c, "title") !== null && text(c, "value") !== null; })
          .map(function (c) { return { title: c.title, value: c.value }; });
        if (choices.length === 0) throw new Error("AddCommand: dropdown argument `" + name + "` needs `data` with a title and value each");
      } else if (type !== "text" && type !== "password") {
        throw new Error("AddCommand: argument `" + name + "` has unknown type `" + type + "` (text, password, dropdown)");
      }
      out.push({ name: name, placeholder: text(a, "placeholder") || name, kind: type, choices: choices, required: a.required === true });
    }
    return out;
  }
  function command(spec, kind, local) {
    if (spec.window === true) declares("window.read", kind + " with `window`");
    return {
      id: world.id + "." + local, title: need(spec, kind, "title"), subtitle: text(spec, "subtitle"), keywords: list(spec, "keywords"),
      icon: icon(spec), hotkey: text(spec, "hotkey"), arguments: [], opens_view: null, hidden: false, window: spec.window === true,
    };
  }
  const HOOKS = ["render", "onAction", "onSubmit", "onChange", "onSearch", "onSelectionChange", "onDropdownChange", "onLoadMore"];
  const add = {
    AddCommand(spec) {
      const local = need(spec, "AddCommand", "id");
      const info = command(spec, "AddCommand", local);
      info.arguments = readArguments(spec);
      info.hidden = spec.hidden === true;
      const run = needFn(spec, "AddCommand", "run");
      if (commands.some(function (c) { return c.info.id === info.id; })) throw new Error("AddCommand: `" + local + "` added twice");
      commands.push({ info: info, run: run });
    },
    AddItems(spec) {
      const id = need(spec, "AddItems", "id");
      const run = needFn(spec, "AddItems", "run");
      if (!Array.isArray(spec.items)) throw new Error("AddItems: `items` must be an array");
      const items = [], commands = [];
      spec.items.forEach(function (it, i) {
        if (text(it, "id") === null || text(it, "title") === null) throw new Error("AddItems: item " + i + " needs an `id` and a `title`");
        if (it.arguments != null) {
          if (it.argument != null) throw new Error("AddItems: choose either argument or arguments");
          const info = command({ ...it, window: false }, "AddItems", it.id);
          info.id = it.id;
          info.arguments = readArguments(it);
          commands.push(info);
        } else {
          items.push({ id: it.id, title: it.title, subtitle: text(it, "subtitle"), keywords: list(it, "keywords"), icon: icon(it), argument: text(it, "argument") });
        }
      });
      groups = put(groups, { info: { id: id, items: items, commands: commands }, run: function (item, value) {
        if (value && typeof value === "object") return run(item, undefined, value);
        return value === undefined ? run(item) : run(item, value);
      } });
    },
    AddView(spec) {
      const id = need(spec, "AddView", "id");
      const title = need(spec, "AddView", "title");
      needFn(spec, "AddView", "render");
      const hooks = HOOKS.filter(function (h) { return typeof spec[h] === "function"; });
      if (views.some(function (v) { return v.info.id === id; })) throw new Error("AddView: `" + id + "` added twice");
      if (spec.hidden !== true) {
        const info = command(spec, "AddView", id);
        info.opens_view = id;
        commands.push({ info: info, run: null });
      }
      views.push({ info: { id: id, title: title, hooks: hooks }, spec: spec });
    },
    AddFallback(spec) {
      fallbacks = put(fallbacks, { info: { id: need(spec, "AddFallback", "id"), title: need(spec, "AddFallback", "title"), icon: icon(spec) }, run: needFn(spec, "AddFallback", "run") });
    },
    AddCalc(spec) {
      calcs = put(calcs, { info: { id: need(spec, "AddCalc", "id"), spec: plain(spec) } });
    },
    AddBackgroundTask(spec) {
      const id = need(spec, "AddBackgroundTask", "id");
      let on;
      try { on = readTriggers(plain(spec.on)); } catch (e) { throw new Error("AddBackgroundTask `" + id + "`: " + e.message); }
      tasks = put(tasks, { info: { id: id, triggers: on }, run: needFn(spec, "AddBackgroundTask", "run") });
    },
    RemoveBackgroundTask(spec) {
      const id = need(spec, "RemoveBackgroundTask", "id");
      tasks = tasks.filter(function (t) { return t.info.id !== id; });
    },
    AddTextTrigger(spec) {
      if (!world.permissions.includes("text.expand")) throw new Error("AddTextTrigger needs `text.expand` in plugin.toml's permissions");
      const keyword = need(spec, "AddTextTrigger", "keyword");
      if (keyword === "" || Array.from(keyword).length > 64) throw new Error("AddTextTrigger: `keyword` must be 1 to 64 characters");
      const expand = typeof spec.expand === "function" ? spec.expand : null;
      if (text(spec, "text") === null && expand === null) throw new Error("AddTextTrigger: give `text` or `expand`");
      triggers = triggers.filter(function (t) { return t.info.keyword !== keyword; });
      triggers.push({ info: { keyword: keyword, text: text(spec, "text") }, run: expand });
    },
    RemoveTextTrigger(spec) {
      const keyword = need(spec, "RemoveTextTrigger", "keyword");
      triggers = triggers.filter(function (t) { return t.info.keyword !== keyword; });
    },
    AddPreference(spec) {
      const kind = need(spec, "AddPreference", "type");
      if (!["text", "secret", "checkbox", "dropdown"].includes(kind)) throw new Error("AddPreference: unknown type `" + kind + "`");
      const info = {
        id: need(spec, "AddPreference", "id"), title: need(spec, "AddPreference", "title"), kind: kind, options: list(spec, "options"),
        description: text(spec, "description"), fallback: plain(spec.default),
      };
      prefs = put(prefs, { info: info });
      if (info.fallback !== null) world.defaults[info.id] = info.fallback;
    },
  };

  // ---- a background task's `on`
  const NAMED = ["start", "clipboard", "calendar", "wake", "sleep", "lock", "unlock", "power", "network"];
  const DAYS = ["mon", "tue", "wed", "thu", "fri", "sat", "sun"];
  function seconds(t) {
    const m = /^\s*([0-9.]+)\s*([a-zA-Z]*)\s*$/.exec(t);
    const scale = m && { "": 1, s: 1, m: 60, h: 3600, d: 86400 }[m[2]];
    if (!scale || !isFinite(Number(m[1]))) throw new Error("bad duration `" + t + "` (\"30s\", \"10m\", \"2h\", \"1d\")");
    return Number(m[1]) * scale;
  }
  function clock(t) {
    if (typeof t !== "string") throw new Error("`at` must be \"HH:MM\" or a list of them");
    const m = /^\s*(\d+):(\d+)\s*$/.exec(t);
    if (!m || Number(m[1]) > 23 || Number(m[2]) > 59) throw new Error("bad time `" + t + "` (\"09:00\", 24-hour)");
    return Number(m[1]) * 60 + Number(m[2]);
  }
  function days(d) {
    if (d == null || d === "daily") return 127;
    if (d === "weekdays") return 31;
    if (d === "weekends") return 96;
    const names = typeof d === "string" ? [d] : d;
    if (!Array.isArray(names)) throw new Error("`days` must be \"daily\", \"weekdays\", \"weekends\" or a list of days");
    let bits = 0;
    for (const n of names) {
      const name = String(n).toLowerCase();
      const i = DAYS.findIndex(function (x) { return name.startsWith(x); });
      if (i < 0) throw new Error("unknown day `" + name + "` (mon … sun)");
      bits |= 1 << i;
    }
    if (bits === 0) throw new Error("`days` names no day");
    return bits;
  }
  function declares(permission, what) {
    if (!world.permissions.includes(permission)) throw new Error(what + " needs `" + permission + "` in plugin.toml's permissions");
  }
  // Two tasks that want the same event share one watch, however they order the arguments.
  function sorted(v) {
    if (Array.isArray(v)) return v.map(sorted);
    if (v === null || typeof v !== "object") return v;
    return Object.fromEntries(Object.keys(v).sort().map(function (k) { return [k, sorted(v[k])]; }));
  }
  function readTrigger(t) {
    if (typeof t === "string") {
      if (!NAMED.includes(t)) throw new Error("unknown trigger `" + t + "`");
      if (t === "clipboard") declares("clipboard.read", "on each copy");
      if (t === "calendar") declares("calendar", "when the calendar changes");
      return { kind: t };
    }
    if (t === null || typeof t !== "object") throw new Error("a trigger is a name (`\"clipboard\"`) or an object (`{ every: \"10m\" }`)");
    if (t.clipboard === "all") {
      declares("clipboard.read", "on each copy");
      return { kind: "clipboard", media: true };
    }
    if ("every" in t) {
      const s = typeof t.every === "string" ? seconds(t.every) : t.every;
      if (typeof s !== "number") throw new Error("`every` must be seconds or a duration such as \"10m\"");
      return { kind: "every", seconds: Math.max(10, s) };
    }
    if ("at" in t) {
      const times = Array.from(new Set((Array.isArray(t.at) ? t.at : [t.at]).map(clock))).sort(function (a, b) { return a - b; });
      if (times.length === 0) throw new Error("`at` names no time");
      return { kind: "at", times: times, days: days(t.days) };
    }
    if ("files" in t) {
      if (typeof t.files !== "string" || t.files === "") throw new Error("`files` must be a folder");
      const folder = t.files.replace(/\/+$/, "");
      const watched = world.permissions.some(function (p) {
        const f = p.startsWith("files.watch:") ? p.slice(12).replace(/\/+$/, "") : null;
        return f !== null && (folder === f || folder.startsWith(f + "/"));
      });
      if (!watched) throw new Error("when files change in " + folder + " needs `files.watch:" + folder + "` in plugin.toml's permissions");
      return { kind: "files", folder: folder, glob: text(t, "glob") };
    }
    if ("app" in t) {
      if (!["launched", "quit", "activated"].includes(t.app)) throw new Error("`app` must be \"launched\", \"quit\" or \"activated\"");
      declares("apps.watch", "when " + (text(t, "bundle") || "an app") + { launched: " launches", quit: " quits", activated: " comes to the front" }[t.app]);
      return { kind: "app", change: t.app, bundle: text(t, "bundle") };
    }
    if ("battery" in t) {
      const below = t.battery && t.battery.below;
      if (!(below >= 1 && below <= 100)) throw new Error("`battery` needs `below`, a percentage");
      return { kind: "battery", below: below };
    }
    if ("mcp" in t) {
      if (typeof t.mcp !== "string" || t.mcp === "") throw new Error("`mcp` must be the name of an MCP server in OpenCode");
      if (typeof t.event !== "string" || t.event === "") throw new Error("`mcp` needs `event`, the name of the server's event");
      const args = t.args == null ? {} : t.args;
      if (typeof args !== "object" || Array.isArray(args)) throw new Error("`args` must be an object");
      declares("mcp.events", "when " + t.mcp + " reports " + t.event);
      return { kind: "mcp", server: t.mcp, event: t.event, args: Object.keys(args).length === 0 ? null : sorted(plain(args)) };
    }
    if ("interval" in t) throw new Error("`interval` is gone: use `on: { every: \"10m\" }`");
    throw new Error("unknown trigger { " + Object.keys(t).join(", ") + " }");
  }
  function readTriggers(on) {
    if (on === null) throw new Error("give `on`: when the task runs (`\"start\"`, `{ every: \"10m\" }`, `\"clipboard\"` …)");
    const out = (Array.isArray(on) ? on : [on]).map(readTrigger);
    if (out.length === 0) throw new Error("`on` names no trigger");
    return out;
  }

  // ---- services. The synchronous ones answer from what the host handed over; every other call
  // waits for `settle`.
  const waiting = new Map();
  let nextCall = 1;
  const now = {
    "Log.Info": function (m) { log("info")(m); },
    "Log.Warn": function (m) { log("warning")(m); },
    "Environment.Get": function () { return Object.assign({}, world.environment); },
    "Store.Get": function (key) { return key in world.store ? plain(world.store[key]) : null; },
    "Store.Set": function (key, value) { world.store[String(key)] = plain(value); storeChanged = true; },
    "Store.Delete": function (key) { delete world.store[key]; storeChanged = true; },
    "Store.Keys": function () { return Object.keys(world.store).sort(); },
    "Preferences.Get": function (id) {
      if (id in world.prefs) return plain(world.prefs[id]);
      return id in world.defaults ? plain(world.defaults[id]) : null;
    },
    "Toast.Hide": function (id) { ask("Toast.Hide", [id]); },
    "HUD.Show": function (title) { ask("HUD.Show", [title]); },
  };
  function ask(method, args) {
    calls.push({ id: 0, method: method, args: args.map(plain) });
  }
  function service(name) {
    const mine = world.methods.filter(function (m) { return m.service === name; });
    if (mine.length === 0) throw new Error("no service `" + name + "`");
    const out = {};
    for (const m of mine) {
      const full = m.service + "." + m.name;
      const missing = m.need !== null && !world.permissions.some(function (p) { return m.need.endsWith(":<host>") ? p.startsWith(m.need.slice(0, -6)) : p === m.need; });
      const refusal = full + " needs `" + m.need + "` in plugin.toml's permissions";
      if (full in now) { out[m.name] = now[full]; continue; }
      out[m.name] = function (...args) {
        if (missing) return Promise.reject(new Error(refusal));
        return new Promise(function (resolve, reject) {
          const id = nextCall++;
          waiting.set(id, { resolve: resolve, reject: reject });
          calls.push({ id: id, method: full, args: args.map(plain) });
        });
      };
    }
    return out;
  }

  // ---- modules
  const plugin = {
    contract: null,
    defineLauncher(setup) {
      if (typeof setup !== "function") throw new TypeError("plugin.defineLauncher needs a setup function");
      return { __kind: "launcher", __setup: setup };
    },
  };
  function resolve(from, name) {
    if (name === "@bloodtype/plugin") return name;
    let parts;
    if (name.startsWith("@self/")) parts = [];
    else if (name.startsWith("./") || name.startsWith("../")) parts = from.split("/").slice(0, -1);
    else throw new Error("can't require `" + name + "`: use `@bloodtype/plugin`, `@self/<path>` or `./<path>`");
    for (const p of name.replace(/^@self\//, "").split("/")) {
      if (p === "..") { if (parts.length === 0) throw new Error("`" + name + "` leaves the plugin's folder"); parts.pop(); }
      else if (p !== "." && p !== "") parts.push(p);
    }
    const path = parts.join("/");
    for (const tried of [path, path + ".js", path + "/index.js"]) if (tried in modules) return tried;
    throw new Error("no module `" + name + "`");
  }
  function load(path) {
    if (path in loaded) return loaded[path].exports;
    const module = { exports: {} };
    loaded[path] = module;
    modules[path].call(undefined, module, module.exports, function (name) {
      const found = resolve(path, name);
      return found === "@bloodtype/plugin" ? plugin : load(found);
    });
    return module.exports;
  }

  function find(target) {
    const by = function (all) { const c = all.find(function (x) { return x.info.id === target.id; }); return c && c.run; };
    switch (target.kind) {
      case "command": return by(commands);
      case "group": return by(groups);
      case "fallback": return by(fallbacks);
      case "task": return by(tasks);
      case "trigger": { const t = triggers.find(function (x) { return x.info.keyword === target.id; }); return t && t.run; }
      case "view": {
        const v = views.find(function (x) { return x.info.id === target.id; });
        const f = v && v.spec[target.hook];
        return typeof f === "function" ? f : null;
      }
    }
  }
  function infos(all) { return all.map(function (x) { return x.info; }); }
  function finish(id, ok, value) {
    results.push(ok ? { id: id, ok: true, value: qualify(plain(value)), error: "" } : { id: id, ok: false, value: null, error: value });
  }

  // What the host calls. Each returns a promise, so the engine runs every job it queued before
  // the host takes what came of it.
  const host = {
    start(given) {
      world = given;
      plugin.contract = world.contract;
      const entry = load(world.entry);
      if (!entry || entry.__kind !== "launcher") throw new Error("the entry module must export plugin.defineLauncher(function(ctx) { ... })");
      const ctx = { id: world.id, contract: world.contract, GetService: service };
      for (const name of Object.keys(add)) {
        ctx[name] = function (spec) {
          if (spec === null || typeof spec !== "object") throw new Error(name + " needs a spec object");
          add[name](spec);
          changed = true;
        };
      }
      changed = true;
      entry.__setup(ctx);
      return Promise.resolve();
    },
    invoke(id, target, args) {
      const f = find(target);
      if (!f) { finish(id, false, "nothing to call for " + target.kind + " " + target.id); return Promise.resolve(); }
      let value;
      try { value = f.apply(undefined, args); } catch (e) { finish(id, false, reason(e)); return Promise.resolve(); }
      if (value && typeof value.then === "function") value.then(function (v) { finish(id, true, v); }, function (e) { finish(id, false, reason(e)); });
      else finish(id, true, value);
      return Promise.resolve();
    },
    settle(id, ok, value) {
      const call = waiting.get(id);
      waiting.delete(id);
      if (call) ok ? call.resolve(value) : call.reject(new Error(value));
      return Promise.resolve();
    },
    // What the synchronous services answer from: any of { prefs, store, environment }.
    update(given) { Object.assign(world, given); return Promise.resolve(); },
    tick() {
      const at = Date.now();
      const due = timers.filter(function (t) { return t.at <= at; }).sort(function (a, b) { return a.at - b.at; });
      for (const t of due) {
        if (!timers.includes(t)) continue; // An earlier one cleared it.
        if (t.every === null) timers = timers.filter(function (x) { return x !== t; });
        else t.at = at + t.every;
        try { t.fn.apply(undefined, t.args); } catch (e) { log("warning")(reason(e)); }
      }
      return Promise.resolve();
    },
    take() {
      const out = {
        contributions: changed ? { commands: infos(commands), groups: infos(groups), views: infos(views), fallbacks: infos(fallbacks), calcs: infos(calcs), tasks: infos(tasks), triggers: infos(triggers), prefs: infos(prefs) } : null,
        results: results, calls: calls, logs: logs, store: storeChanged ? world.store : null,
        wake_in: timers.length === 0 ? null : Math.max(0, Math.min.apply(null, timers.map(function (t) { return t.at; })) - Date.now()),
      };
      changed = false; storeChanged = false; results = []; calls = []; logs = [];
      return out;
    },
  };
  const globals = { setTimeout: setTimeout, setInterval: setInterval, clearTimeout: clearTimeout, clearInterval: clearTimeout, console: console };
  return { modules: modules, host: host, globals: globals };
})();
const { setTimeout, setInterval, clearTimeout, clearInterval, console } = $bloodtype.globals;
