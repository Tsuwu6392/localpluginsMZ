"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const vm = require("node:vm");

const PLUGIN_PATH = path.join(
    __dirname,
    "..",
    "global-plugins",
    "NWJS_LagReduction.js"
);

function loadPlugin({ engine, params = { DrawFps: "30" }, graphics, utils }) {
    const source = fs.readFileSync(PLUGIN_PATH, "utf8");
    let now = 0;
    const warnings = [];
    const context = {
        PluginManager: {
            parameters(name) {
                assert.equal(name, "NWJS_LagReduction");
                return params;
            }
        },
        Graphics: graphics,
        Utils: utils === undefined ? { RPGMAKER_NAME: engine } : utils,
        console: {
            warn(...args) {
                warnings.push(args.join(" "));
            },
            log() {},
            error() {}
        },
        performance: {
            now() {
                return now;
            }
        }
    };
    vm.runInNewContext(source, context, { filename: PLUGIN_PATH });
    return {
        warnings,
        advance(ms) {
            now += ms;
        }
    };
}

function makeMzGraphics() {
    const graphics = {
        originalCalls: 0,
        _canRender() {
            this.originalCalls++;
            return true;
        }
    };
    return graphics;
}

function makeMvGraphics() {
    const graphics = {
        frameCount: 0,
        _rendered: false,
        renderCalls: 0,
        render() {
            this.renderCalls++;
            this._rendered = true;
            this.frameCount++;
        }
    };
    return graphics;
}

function runFrames(load, { tickMs, frames, stepMs, onTick }) {
    let rendered = 0;
    for (let i = 0; i < frames; i++) {
        if (onTick()) rendered++;
        load.advance(tickMs);
    }
    return rendered;
}

test("MZ gates _canRender to the requested draw FPS", () => {
    const graphics = makeMzGraphics();
    const load = loadPlugin({ engine: "MZ", graphics });
    const rendered = runFrames(load, {
        tickMs: 1000 / 60,
        frames: 60,
        onTick: () => graphics._canRender()
    });

    assert.equal(rendered, 30);
    assert.equal(graphics.originalCalls, 60);
});

test("MZ does not consume the frame budget when the stage is not ready", () => {
    const graphics = {
        ready: false,
        _canRender() {
            return this.ready;
        }
    };
    const load = loadPlugin({ engine: "MZ", graphics });

    assert.equal(graphics._canRender(), false);
    load.advance(1000 / 60);
    graphics.ready = true;
    assert.equal(graphics._canRender(), true);
    assert.equal(graphics._canRender(), false);
});

test("MV gates Graphics.render while preserving frameCount", () => {
    const graphics = makeMvGraphics();
    const load = loadPlugin({ engine: "MV", graphics });
    const rendered = runFrames(load, {
        tickMs: 1000 / 60,
        frames: 60,
        onTick: () => {
            graphics.render({});
            return graphics._rendered;
        }
    });

    assert.equal(rendered, 30);
    assert.equal(graphics.renderCalls, 30);
    assert.equal(graphics.frameCount, 60);
});

test("MV throttle is time based on high refresh displays", () => {
    const graphics = makeMvGraphics();
    const load = loadPlugin({ engine: "MV", graphics });
    const rendered = runFrames(load, {
        tickMs: 1000 / 120,
        frames: 120,
        onTick: () => {
            graphics.render({});
            return graphics._rendered;
        }
    });

    assert.equal(rendered, 30);
});

test("60 FPS target does not halve a 60 Hz render loop", () => {
    const graphics = makeMzGraphics();
    const load = loadPlugin({
        engine: "MZ",
        params: { DrawFps: "60" },
        graphics
    });
    const rendered = runFrames(load, {
        tickMs: 1000 / 60,
        frames: 60,
        onTick: () => graphics._canRender()
    });

    assert.equal(rendered, 60);
});

test("invalid or missing DrawFps falls back to 30", () => {
    for (const params of [{}, { DrawFps: "" }, { DrawFps: "nope" }]) {
        const graphics = makeMzGraphics();
        const load = loadPlugin({ engine: "MZ", params, graphics });
        const rendered = runFrames(load, {
            tickMs: 1000 / 60,
            frames: 60,
            onTick: () => graphics._canRender()
        });

        assert.equal(rendered, 30);
    }
});

test("DrawFps is clamped to 1..60", () => {
    const low = makeMzGraphics();
    const lowLoad = loadPlugin({
        engine: "MZ",
        params: { DrawFps: "0" },
        graphics: low
    });
    const lowRendered = runFrames(lowLoad, {
        tickMs: 1000 / 60,
        frames: 60,
        onTick: () => low._canRender()
    });
    assert.equal(lowRendered, 1);

    const high = makeMzGraphics();
    const highLoad = loadPlugin({
        engine: "MZ",
        params: { DrawFps: "999" },
        graphics: high
    });
    const highRendered = runFrames(highLoad, {
        tickMs: 1000 / 60,
        frames: 60,
        onTick: () => high._canRender()
    });
    assert.equal(highRendered, 60);
});

test("MZ fallback detection works when RPGMAKER_NAME is absent", () => {
    const graphics = makeMzGraphics();
    const load = loadPlugin({
        engine: undefined,
        utils: {},
        graphics
    });
    let rendered = 0;
    for (let i = 0; i < 60; i++) {
        if (graphics._canRender()) rendered++;
        load.advance(1000 / 60);
    }
    assert.equal(rendered, 30);
});

test("missing hook warns and does not throw", () => {
    const load = loadPlugin({
        engine: "MZ",
        utils: { RPGMAKER_NAME: "MZ" },
        graphics: {}
    });
    assert.equal(load.warnings.length, 1);
    assert.match(load.warnings[0], /NWJS_LagReduction/);
});
