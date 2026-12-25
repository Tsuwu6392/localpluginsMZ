# Handoff: localpluginsMZ → RPG Maker MV equivalent

State: 2026-12-25, commit `50e576b` on `main` (pushed to `origin`). Working tree clean at time of writing (this handoff file is new).

## What this repo is

`/home/tsu/localpluginsMZ` is a local dev tool for RPG Maker MV/MZ projects:

- `plugin_configurator.js` — Node HTTP server + single-page web GUI.
- `run_plugin_configurator.sh` / `.bat` — launchers.
- `global-plugins/` and `game-plugins/<game>/` — the repo's plugin source folders.
- The tool syncs `.js` files from those source folders into the game's `js/plugins/`, reads `@param` headers from source files, and edits `js/plugins.js` parameters and enabled status.
- `profiles.json` and game-specific working folders are machine-local; `profiles.json` is gitignored.

Scope established with the user: **only plugins supplied by this repo's source folders are listed and editable**. Plugins shipped with the game stay listed in `js/plugins.js` exactly as they are, but the GUI must not show or modify them.

## What was done here (verified locally)

### Configurator

- Binds only to `127.0.0.1`; rejects mismatched `Host` and cross-origin `Origin` with `403` (DNS-rebinding/CSRF guard). Guard resolves the actual listening port, so the ephemeral-port fallback still works.
- `readBody()` caps request bodies at 2 MB and returns `413`; malformed JSON returns `400`; `fail()` throws a 400 error instead of calling `process.exit`.
- `validatePaths()` uses guarded `statSync` checks, rejects non-directory paths, and only creates the missing game-specific folder.
- `writePluginsJs()` writes a temp file in the target directory then renames atomically; copies existing `plugins.js` to `plugins.js.bak` first and preserves file mode.
- Saving a repo plugin preserves unknown existing entry fields and unknown existing parameter keys; dangerous prototype keys are skipped. Saving a name not present in the source folders returns `400`.
- `buildPluginData()` lists only source-folder plugins. Sourceless/bundled-plugin editing was intentionally removed.
- Sync is explicit: startup, `POST /set-paths`, and `POST /sync` (Re-sync button). `GET /` no longer mutates `js/plugins/`.
- HTML/JS embedding is escaped; select inputs preserve unknown stored values; null/undefined current values render as empty strings.
- Launcher captures Node's exit code safely under `set -e`: `status=0; node plugin_configurator.js || status=$?`.

### Plugin fixes

- `global-plugins/CoordDisplay.js` — uses `$gameMap.displayName()` / `$dataMap.displayName` instead of nonexistent `$dataMap.name`; code defaults and fallback align with header (`xDecimals 0`, `bottomRight`); removed dead `updatePadding()`.
- `global-plugins/QOL_Cyan_Border_Highlighter.js` — marks overlay dirty on `Game_Map.refresh` as well as `setup`; registers MZ `refresh` plugin command.
- `global-plugins/TakeABreather_MZ.js` — HP floor only in battle and disabled when `BattleManager.canLose()` is true; numeric parsing allows explicit `0`; `HealPercent` default/header aligned to 20; Breather consumes the actor's action and marks that action invalid/skipped so it is not executed later as an empty or default attack.
- `global-plugins/ZeroCooldownAndCost.js` — patches skill data before calling the previous `DataManager.onLoad` handler; docs now state the plugin must be listed below notetag-caching plugins that load earlier.
- `sequel-thirst/FearTheStrong.js` — removed the global `fearedEncounterPending` flag; `BattleManager.setup` checks the active interpreter chain for the currently executing map event (`eventId`, same map, trigger 0/1/2, `shouldFlee`) so a failed/unrelated event cannot leak preemptive strike/skill seal into a later battle.

## Start here for the MV repo

1. Read the target repo's `README.md` and any `AGENTS.md` first; inventory its configurator, launchers, plugin folders, and game-root assumptions.
2. Read the actual MV core scripts before porting any engine hook — start from the target game's own `js/rpg_core.js`, `rpg_managers.js`, `rpg_objects.js`, `rpg_scenes.js`, `rpg_windows.js`, or the matching official MV 1.6.x split. Do not assume MZ APIs exist in MV.
3. Port configurator security/data-safety fixes first; they do not depend on engine version:
   - loopback binding + Host/Origin guard + actual-port handling
   - body cap / JSON 400 / `fail()` throwing
   - guarded path validation
   - atomic write + `.bak` backup + preserved fields/parameters
   - repo-only plugin listing and save validation
   - explicit sync (no GET side effect)
   - escaping and unknown select/current-value handling
4. Port plugin fixes one by one after confirming MV symbols and behavior. Keep the no-leak/no-overreach properties even if the implementation differs.
5. Verify with `node --check` on every changed JS file, `bash -n` on shell launchers, `git diff --check`, and local HTTP tests before reporting done.

## MV port checklist (verify each, do not assume)

| Area | MZ fact used here | MV check needed |
|---|---|---|
| Map display name | `Game_Map.prototype.displayName()` returns `$dataMap.displayName`; `$dataMap.name` does not exist | Confirm `Game_Map.displayName` / `$dataMap.displayName` in target MV core; otherwise keep map-ID fallback |
| Border refresh | `Game_Map.prototype.refresh` exists; `setup` does not call it | Confirm refresh trigger paths in MV |
| MZ plugin command | `PluginManager.registerCommand(name, "refresh", fn)` + `@command` header | MV has no `registerCommand`; use `Game_Interpreter.prototype.pluginCommand` and MV header/help syntax if keeping the command |
| Breather command | `BattleManager.inputtingAction()`, `Scene_Battle.onSelectAction()`, `Game_Action.prepare/isValid/needsSelection`; empty action can become default attack | Confirm MV has the same action/input flow or adapt skip mechanism without leaving a null/default attack |
| Breather heal parsing | `PluginManager.parameters('TakeABreather')`; string values; zero must remain valid | Same check; ensure `Number("0")` is not replaced by fallback |
| HP floor | `Game_Actor.prototype.setHp`, `$gameParty.inBattle()`, `BattleManager.canLose()` | Confirm all three exist and mean the same in MV |
| Notetag patch order | `DataManager.onLoad` hook; patch skills before previous hook | Confirm MV database load uses the same `$dataSkills` / `onLoad` sequence |
| Feared encounter scope | `$gameMap._interpreter`, `isRunning()`, `eventId()`, `isOnCurrentMap()`, `_childInterpreter`; `command301` battle setup runs while interpreter active; `command117` preserves event id | Confirm MV equivalents; preserve “only active feared event grants bonus” invariant |
| Launcher `set -e` | `status=0; node ... || status=$?` | Reuse verbatim |

## Known pitfalls / dead ends

- Do not reintroduce sourceless plugin management. The user explicitly scoped the tool to repo-supplied plugins only; bundled plugins are untouched.
- Do not sync on `GET /`. Sync only at startup, after path switch, or on explicit `POST /sync`.
- MZ `$dataMap.name` is wrong. Use `displayName` with a map-ID fallback.
- MZ `Game_Map.setup()` does not call `refresh()`; hook both setup and refresh.
- MZ `Game_Action.prepare()`/default handling can turn an unset action into an attack. The Breather handler must consume/invalidate its action slot.
- Do not rely on a global pending flag around event starts; check the active interpreter at battle setup.
- The Host guard must accept the actual ephemeral port from `server.address()` as well as `127.0.0.1` and `localhost`.

## Reference facts checked against MZ core scripts

Source used during this work:
`https://github.com/MechanicalPen/rmmz-corescripts-split` at commit
`6e8334a532af4f2b14eb12407196511a53a486bd`.

Confirmed there:
- `Game_Map.prototype.displayName = function() { return $dataMap.displayName; }`.
- `Game_Map.setup` does not invoke `refresh`.
- `Game_Action.isValid` rejects null item; `prepare` on a null action can make it an attack.
- `BattleManager.processTurn` calls `action.prepare()`, checks `action.isValid()`, then `subject.removeCurrentAction()`.
- `BattleManager.canLose` exists.
- `Game_Interpreter.command301` calls `BattleManager.setup`; `command117` preserves the parent event ID into the child interpreter.

## Verification status

- Agent-verified: `node --check` on all changed JS, `bash -n run_plugin_configurator.sh`, `git diff --check`, and local curl/node HTTP tests for `403` Host/Origin, `413` body cap, `400` malformed JSON, GET no-sync, POST sync, merge/save with backup, bundled entry preservation, and bundled-save rejection.
- User-reported: configurator and plugin changes worked in their use after the fixes.
- Do not claim new build or in-game verification without running it; this host cannot run the game.

## Follow-up (2026-12-25): NWJS render-rate cap

- Added `global-plugins/NWJS_LagReduction.js`: universal MV/MZ plugin, `DrawFps` param (clamped 1..60, default 30).
  - Engine detection via `Utils.RPGMAKER_NAME`, with hook-shape fallback.
  - MZ adapter wraps `Graphics._canRender`; logic tick still runs every frame.
  - MV adapter wraps `Graphics.render`; skipped frames still advance `Graphics.frameCount` and set `_rendered = false`.
  - Time-based gate with 4 ms max slack so 60 FPS on a 60 Hz display does not halve; empty/invalid `DrawFps` falls back to 30; missing hook warns and disables.
- Added `tests/nwjs_lag_reduction.test.js`; `node --test tests/nwjs_lag_reduction.test.js` -> 9/9 pass.
- User-reported: smoother gameplay on `Luna_And_the_Island_Of_Lust_EN_VER_v1.0.0` (MZ 1.8.1, Pixi 5.3.12, bundled Chromium 85.0.4183.121, consistent with NW.js 0.49.x).
- `global-plugins/CoordDisplay.js`: window height now uses engine line height and `$gameSystem.windowPadding()`, fixing clipped glyphs.

## Repo/git notes

- Git identity is configured globally as `Tsuwu6392 <aihikari@proton.me>`.
- Last commit here: `50e576b fix: harden configurator and correct plugin behavior` (8 files, README changelog included).
- A prior clean working tree was pushed successfully to GitHub.
