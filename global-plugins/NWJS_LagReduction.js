//=============================================================================
// NWJS_LagReduction.js
//=============================================================================

/*:
 * @target MV MZ
 * @plugindesc Caps the rendering frame rate to cut graphics load. Works in both MV and MZ.
 * @author Tsuwu6392
 *
 * @param DrawFps
 * @text Draw FPS
 * @desc Maximum renders per second. Game logic keeps its normal tick rate. 1-60.
 * @type number
 * @min 1
 * @max 60
 * @default 30
 *
 * @help NWJS_LagReduction.js
 *
 * Reduces graphics processing tax by limiting how often the scene is drawn,
 * while game logic continues to run at the engine's normal rate.
 *
 * Engine handling is automatic:
 * - MZ: gates Graphics._canRender (Pixi Application renders through it).
 * - MV: wraps Graphics.render and keeps Graphics.frameCount advancing on
 *   skipped frames, matching MV's own adaptive skip path.
 *
 * Draw FPS is time based, so it behaves the same on 60 Hz, 120 Hz or higher
 * displays. Set it to 60 to render at 60 FPS on high-refresh displays or to
 * leave 60 Hz displays effectively untouched.
 *
 * No plugin commands.
 */

(() => {
    "use strict";

    const pluginName = "NWJS_LagReduction";
    const params = PluginManager.parameters(pluginName);
    const rawDrawFps = params.DrawFps;
    const parsedDrawFps =
        rawDrawFps === undefined || String(rawDrawFps).trim() === ""
            ? NaN
            : Number(rawDrawFps);
    const drawFps = Number.isFinite(parsedDrawFps)
        ? Math.min(60, Math.max(1, parsedDrawFps))
        : 30;
    const frameInterval = 1000 / drawFps;
    // rAF callbacks can arrive a fraction of a millisecond early. Without this
    // slack, a 60 FPS target can drop every other frame on a 60 Hz display.
    const slack = Math.min(4, frameInterval * 0.25);

    let lastRenderTime = -Infinity;

    function now() {
        return typeof performance !== "undefined" && performance.now
            ? performance.now()
            : Date.now();
    }

    function canDraw() {
        const t = now();
        if (t - lastRenderTime < frameInterval - slack) {
            return false;
        }
        lastRenderTime = t;
        return true;
    }

    function warnMissing(hook) {
        if (typeof console !== "undefined" && console.warn) {
            console.warn(`${pluginName}: ${hook} not found; render throttling disabled.`);
        }
    }

    function installMz() {
        if (!Graphics || typeof Graphics._canRender !== "function") {
            warnMissing("Graphics._canRender");
            return;
        }
        const _Graphics_canRender = Graphics._canRender;
        Graphics._canRender = function () {
            if (!_Graphics_canRender.call(this)) {
                return false;
            }
            return canDraw();
        };
    }

    function installMv() {
        if (!Graphics || typeof Graphics.render !== "function") {
            warnMissing("Graphics.render");
            return;
        }
        const _Graphics_render = Graphics.render;
        Graphics.render = function (stage) {
            if (!canDraw()) {
                // Mirror MV's own skip branch so frameCount and the FPS meter
                // keep advancing while the stage draw is skipped.
                this.frameCount++;
                this._rendered = false;
                return;
            }
            return _Graphics_render.call(this, stage);
        };
    }

    const engine = typeof Utils !== "undefined" ? Utils.RPGMAKER_NAME : undefined;
    if (engine === "MZ") {
        installMz();
    } else if (engine === "MV") {
        installMv();
    } else if (typeof Graphics !== "undefined" && typeof Graphics._canRender === "function") {
        installMz();
    } else if (typeof Graphics !== "undefined" && typeof Graphics.render === "function") {
        installMv();
    } else {
        warnMissing("Graphics render hook");
    }
})();
