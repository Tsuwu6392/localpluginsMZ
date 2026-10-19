/*:
 * @target MV MZ
 * @plugindesc (MV/MZ) In-game debug menu that locks switches to ON or OFF.
 * @author you
 * @help
 * Works in both RPG Maker MV and MZ.
 * Place in js/plugins/ and enable in the Plugin Manager.
 *
 * OPENING THE MENU
 *   Press the hotkey (default S) to open or close the menu. Esc also closes it.
 *   Game input is blocked while the menu is open.
 *   The search box matches IDs, names, and ON/OFF.
 *
 * EACH ROW HAS
 *   State   ON or OFF. Only has an effect while the row is locked.
 *   Lock    When checked, the switch is held at the chosen State.
 *           Checking the box applies the State immediately.
 *           Changing State on a locked row applies it immediately.
 *
 * ENFORCEMENT
 *   A locked switch that has drifted from its locked State is set back to
 *   that State on the next map change (when a map scene starts). This covers
 *   Control Switches commands, script calls, and loaded saves alike.
 *   Enforcement does not run in the middle of a map, so a switch can differ
 *   from its lock until the next map change.
 *
 * SAVING
 *   Rules are stored in the game's config data (the same place as the Options
 *   menu settings), so they survive restarting the game. They are shared by
 *   all save slots. Use "Clear all locks" in the menu to wipe them.
 *
 * @param hotkey
 * @text Hotkey
 * @type string
 * @default S
 * @desc Key that opens/closes the menu. A letter ("S") or a key name ("F8", "Tab").
 *
 * @param playtestOnly
 * @text Playtest Only
 * @type boolean
 * @default false
 * @desc If true, the menu only opens when the game is started from the editor's Playtest.
 *
 * @param logEnforced
 * @text Log Enforced Changes
 * @type boolean
 * @default false
 * @desc If true, prints a console line each time a lock changes a switch.
 */

(() => {
    "use strict";

    const script = document.currentScript;
    const PLUGIN = script && script.src
        ? decodeURIComponent(script.src.split("/").pop()).replace(/\.js.*$/i, "")
        : "SwiDebugMenu";
    const params = PluginManager.parameters(PLUGIN);

    const HOTKEY = String(params["hotkey"] || "S").trim().toLowerCase() || "s";
    const PLAYTEST_ONLY = String(params["playtestOnly"]) === "true";
    const LOG = String(params["logEnforced"]) === "true";
    const PER_PAGE = 40;

    // ========================================================================
    // Rule state
    // ========================================================================
    /** switch id -> { on: boolean, locked: boolean } */
    const RULES = {};

    const getRule = (id) => RULES[id] || (RULES[id] = { on: true, locked: false });

    const isLocked = (id) => !!RULES[id] && RULES[id].locked;

    /** Holds a locked switch at its chosen state. */
    const enforce = (id) => {
        const r = RULES[id];
        if (!r || !r.locked) return;
        if (typeof $gameSwitches === "undefined" || !$gameSwitches) return;
        const now = $gameSwitches.value(id);
        if (now !== r.on) {
            $gameSwitches.setValue(id, r.on);
            if (LOG) console.log(`[${PLUGIN}] switch ${id}: ${now} -> ${r.on} (locked)`);
        }
    };

    const enforceAll = () => {
        for (const id in RULES) enforce(Number(id));
    };

    // ---- Persistence (ConfigManager) ---------------------------------------
    const serialize = () => {
        const out = [];
        for (const id in RULES) {
            const r = RULES[id];
            if (!r.locked && r.on) continue; // default state, nothing to store
            out.push([Number(id), r.on ? 1 : 0, r.locked ? 1 : 0]);
        }
        return out;
    };

    const restore = (data) => {
        for (const k in RULES) delete RULES[k];
        if (!Array.isArray(data)) return;
        for (const e of data) {
            if (!Array.isArray(e) || !Number.isInteger(e[0]) || e[0] < 1) continue;
            RULES[e[0]] = { on: !!e[1], locked: !!e[2] };
        }
    };

    const _makeData = ConfigManager.makeData;
    ConfigManager.makeData = function() {
        const config = _makeData.call(this);
        config.swiRules = serialize();
        return config;
    };

    const _applyData = ConfigManager.applyData;
    ConfigManager.applyData = function(config) {
        _applyData.call(this, config);
        restore(config && config.swiRules);
    };

    let saveTimer = null;
    const scheduleSave = () => {
        clearTimeout(saveTimer);
        saveTimer = setTimeout(() => {
            if (typeof ConfigManager.save === "function") ConfigManager.save();
        }, 400);
    };

    // ========================================================================
    // Hooks
    // ========================================================================
    // Locks are checked when a map scene starts (i.e. on each map change).
    const _mapStart = Scene_Map.prototype.start;
    Scene_Map.prototype.start = function() {
        _mapStart.call(this);
        enforceAll();
    };

    // ========================================================================
    // Menu UI
    // ========================================================================
    const CSS = `
#swi-root{position:fixed;inset:0;z-index:2147483000;display:flex;align-items:center;justify-content:center;
  background:rgba(14,17,24,.62);font:13px/1.4 "Segoe UI",system-ui,-apple-system,sans-serif;color:#e4e8ef;outline:none}
#swi-root *{box-sizing:border-box}
.swi-panel{width:min(760px,96vw);height:min(86vh,720px);display:flex;flex-direction:column;
  background:#1c212b;border:1px solid #384152;border-radius:6px;overflow:hidden}
.swi-head{display:flex;align-items:center;justify-content:space-between;padding:10px 14px;border-bottom:1px solid #384152}
.swi-head h2{margin:0;font-size:15px;font-weight:600}
.swi-bar{display:flex;flex-wrap:wrap;gap:8px;align-items:center;padding:10px 14px;border-bottom:1px solid #384152}
.swi-bar .swi-grow{flex:1 1 180px;min-width:140px}
.swi-bar label{display:flex;align-items:center;gap:5px;white-space:nowrap}
.swi-page{color:#9aa4b5;font-variant-numeric:tabular-nums;white-space:nowrap}
.swi-scroll{flex:1;overflow:auto}
#swi-root table{width:100%;border-collapse:collapse}
#swi-root th{position:sticky;top:0;background:#232a36;text-align:left;font-weight:600;color:#aab3c2;
  padding:7px 10px;border-bottom:1px solid #384152;white-space:nowrap}
#swi-root td{padding:5px 10px;border-bottom:1px solid #2a3140;vertical-align:middle}
#swi-root tr.on td{background:#1f3a3d}
#swi-root tr.on td:first-child{box-shadow:inset 3px 0 0 #3fc1b0}
.swi-id{color:#9aa4b5;font-variant-numeric:tabular-nums;width:58px}
.swi-name{max-width:280px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.swi-now{font-variant-numeric:tabular-nums;width:70px}
#swi-root select,#swi-root input[type=text],#swi-root button{
  font:inherit;color:#e4e8ef;background:#2a3140;border:1px solid #44506a;border-radius:4px;padding:4px 7px}
#swi-root select{width:84px}
#swi-root button{cursor:pointer}
#swi-root button:hover:not(:disabled){background:#34405a}
#swi-root button:disabled{opacity:.4;cursor:default}
#swi-root :focus-visible{outline:2px solid #3fc1b0;outline-offset:1px}
.swi-foot{padding:8px 14px;border-top:1px solid #384152;color:#9aa4b5}
.swi-empty{padding:22px 14px;color:#9aa4b5}
`;

    let root = null, tbody = null, searchBox = null, onlyBox = null;
    let prevBtn = null, nextBtn = null, pageLabel = null, emptyNote = null;
    let isOpen = false, page = 0, filterText = "", onlyLocked = false;
    let liveCells = [], timer = null;

    const el = (tag, attrs, kids) => {
        const n = document.createElement(tag);
        if (attrs) {
            for (const k in attrs) {
                if (k === "text") n.textContent = attrs[k];
                else if (k === "class") n.className = attrs[k];
                else n.setAttribute(k, attrs[k]);
            }
        }
        if (kids) for (const c of kids) n.appendChild(c);
        return n;
    };

    const stateText = (on) => (on ? "ON" : "OFF");

    const isField = (t) => !!t && (/^(INPUT|SELECT|TEXTAREA)$/.test(t.tagName) || t.isContentEditable);

    const isHotkey = (e) =>
        !e.ctrlKey && !e.altKey && !e.metaKey && typeof e.key === "string" && e.key.toLowerCase() === HOTKEY;

    const liveText = (id) =>
        typeof $gameSwitches !== "undefined" && $gameSwitches ? stateText($gameSwitches.value(id)) : "–";

    const updateLive = () => {
        for (const c of liveCells) {
            const text = liveText(c.id);
            if (text !== c.last) {
                c.cell.textContent = text;
                c.last = text;
            }
        }
    };

    const listItems = () => {
        const q = filterText.trim().toLowerCase();
        const out = [];
        const names = $dataSystem ? $dataSystem.switches : [];
        for (let id = 1; id < names.length; id++) {
            const name = String(names[id] || "");
            const r = RULES[id];
            if (onlyLocked && !(r && r.locked)) continue;
            if (q) {
                const hit = String(id).indexOf(q) >= 0 ||
                    name.toLowerCase().indexOf(q) >= 0 ||
                    liveText(id).toLowerCase() === q ||
                    stateText(r ? r.on : true).toLowerCase().indexOf(q) >= 0;
                if (!hit) continue;
            }
            out.push({ id, name });
        }
        return out;
    };

    const makeRow = (item) => {
        const id = item.id;
        const r = getRule(id);
        const tr = el("tr");
        const now = el("td", { class: "swi-now" });
        liveCells.push({ id, cell: now, last: null });

        const stateSel = el("select");
        stateSel.appendChild(el("option", { value: "on", text: "ON" }));
        stateSel.appendChild(el("option", { value: "off", text: "OFF" }));
        stateSel.value = r.on ? "on" : "off";

        const lockBox = el("input", { type: "checkbox" });
        lockBox.checked = r.locked;

        const sync = () => {
            tr.className = r.locked ? "on" : "";
        };

        stateSel.addEventListener("change", () => {
            r.on = stateSel.value === "on";
            if (r.locked) enforce(id);
            sync();
            updateLive();
            scheduleSave();
        });

        lockBox.addEventListener("change", () => {
            r.locked = lockBox.checked;
            if (r.locked) enforce(id);
            sync();
            updateLive();
            scheduleSave();
        });

        tr.appendChild(el("td", { class: "swi-id", text: String(id) }));
        tr.appendChild(el("td", { class: "swi-name", text: item.name, title: item.name }));
        tr.appendChild(now);
        tr.appendChild(el("td", null, [stateSel]));
        tr.appendChild(el("td", null, [lockBox]));
        sync();
        return tr;
    };

    const render = () => {
        const items = listItems();
        const pages = Math.max(1, Math.ceil(items.length / PER_PAGE));
        page = Math.min(Math.max(page, 0), pages - 1);
        pageLabel.textContent = `Page ${page + 1} of ${pages} (${items.length} switches)`;
        prevBtn.disabled = page <= 0;
        nextBtn.disabled = page >= pages - 1;

        tbody.textContent = "";
        liveCells = [];
        for (const item of items.slice(page * PER_PAGE, (page + 1) * PER_PAGE)) {
            tbody.appendChild(makeRow(item));
        }

        emptyNote.style.display = items.length === 0 ? "block" : "none";
        emptyNote.textContent = onlyLocked && !filterText.trim()
            ? "No switches are locked yet. Clear “Only locked” to see everything."
            : "Nothing matches your search.";
        updateLive();
    };

    const build = () => {
        document.head.appendChild(el("style", { text: CSS }));

        root = el("div", { id: "swi-root", tabindex: "-1" });
        const panel = el("div", { class: "swi-panel" });

        const closeBtn = el("button", { type: "button", text: "Close", title: "Close (Esc)" });
        closeBtn.addEventListener("click", () => closeMenu());
        panel.appendChild(el("div", { class: "swi-head" }, [el("h2", { text: "Switch locks" }), closeBtn]));

        searchBox = el("input", { type: "text", class: "swi-grow", placeholder: "Search ID, name, or ON/OFF", autocomplete: "off" });
        searchBox.addEventListener("input", () => { filterText = searchBox.value; page = 0; render(); });

        onlyBox = el("input", { type: "checkbox" });
        onlyBox.addEventListener("change", () => { onlyLocked = onlyBox.checked; page = 0; render(); });
        const onlyLabel = el("label", null, [onlyBox, document.createTextNode("Only locked")]);

        prevBtn = el("button", { type: "button", text: "Previous" });
        nextBtn = el("button", { type: "button", text: "Next" });
        pageLabel = el("span", { class: "swi-page" });
        prevBtn.addEventListener("click", () => { page--; render(); });
        nextBtn.addEventListener("click", () => { page++; render(); });

        const clearBtn = el("button", { type: "button", text: "Clear all locks" });
        clearBtn.addEventListener("click", () => {
            restore([]);
            scheduleSave();
            render();
        });

        panel.appendChild(el("div", { class: "swi-bar" }, [searchBox, onlyLabel, prevBtn, pageLabel, nextBtn, clearBtn]));

        tbody = el("tbody");
        const head = el("tr", null, ["ID", "Name", "Now", "State", "Lock"].map((t) => el("th", { text: t })));
        const table = el("table", null, [el("thead", null, [head]), tbody]);
        emptyNote = el("div", { class: "swi-empty" });
        panel.appendChild(el("div", { class: "swi-scroll" }, [table, emptyNote]));

        panel.appendChild(el("div", {
            class: "swi-foot",
            text: "Locked switches are reset to their State on the next map change."
        }));
        root.appendChild(panel);

        // Keep every event inside the menu away from the game's input handlers.
        const swallow = ["keyup", "keypress", "mousedown", "mouseup", "mousemove", "touchstart", "touchend",
            "touchmove", "wheel", "pointerdown", "pointerup", "pointermove", "click", "dblclick", "contextmenu"];
        for (const type of swallow) root.addEventListener(type, (e) => e.stopPropagation());
        root.addEventListener("keydown", (e) => {
            e.stopPropagation();
            if (e.repeat) return;
            const onSelect = e.target && e.target.tagName === "SELECT";
            if ((e.key === "Escape" && !onSelect) || (isHotkey(e) && !isField(e.target))) {
                e.preventDefault();
                closeMenu();
            }
        });
    };

    const clearGameInput = () => {
        if (typeof Input !== "undefined" && Input.clear) Input.clear();
        if (typeof TouchInput !== "undefined" && TouchInput.clear) TouchInput.clear();
    };

    const openMenu = () => {
        if (isOpen) return;
        if (!root) build();
        isOpen = true;
        clearGameInput();
        document.body.appendChild(root);
        render();
        timer = setInterval(updateLive, 200);
        searchBox.focus();
    };

    const closeMenu = () => {
        if (!isOpen) return;
        isOpen = false;
        clearInterval(timer);
        timer = null;
        if (document.activeElement && document.activeElement.blur) document.activeElement.blur();
        root.remove();
        clearGameInput();
    };

    document.addEventListener("keydown", (e) => {
        if (e.repeat || !isHotkey(e) || isField(e.target)) return;
        if (PLAYTEST_ONLY && !Utils.isOptionValid("test")) return;
        e.preventDefault();
        if (isOpen) closeMenu(); else openMenu();
    });
})();
