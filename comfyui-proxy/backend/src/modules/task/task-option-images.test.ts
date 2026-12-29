import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { ParamDef, WorkflowError } from "../workflow/workflow.types.js";
import {
    assertCanAddOptionImage,
    canonicalOptionValue,
    isOptionImageValid,
    MAX_OPTION_IMAGES_PER_TASK,
    MAX_OPTION_VALUE_LENGTH,
    staleOptionImages,
    validOptionImages,
} from "./task-option-images.js";

const canon = (param: ParamDef | undefined, raw: unknown) => canonicalOptionValue(param, raw);
const ok = (param: ParamDef | undefined, raw: unknown) => {
    const result = canon(param, raw);
    assert.equal(result.ok, true, JSON.stringify(result));
    return result.ok ? result.value : "";
};
const refused = (param: ParamDef | undefined, raw: unknown, reason: RegExp) => {
    const result = canon(param, raw);
    assert.equal(result.ok, false, `${String(raw)} should be refused`);
    if (!result.ok) assert.match(result.reason, reason);
};

describe("canonicalOptionValue", () => {
    it("takes true and false for a switch, nothing else", () => {
        const p: ParamDef = { type: "bool" };
        assert.equal(ok(p, "true"), "true");
        assert.equal(ok(p, "false"), "false");
        for (const raw of ["True", "1", "yes", " true"]) refused(p, raw, /true or false/);
    });

    it("writes a whole number the way JavaScript prints it", () => {
        const p: ParamDef = { type: "int", min: -5, max: 20 };
        assert.equal(ok(p, "5"), "5");
        assert.equal(ok(p, "007"), "7");
        assert.equal(ok(p, " 12 "), "12");
        assert.equal(ok(p, "-0"), "0");
        for (const raw of ["1.5", "abc", "1e3", "0x10", "--1"]) refused(p, raw, /whole number/);
        refused(p, "21", /at most 20/);
        refused(p, "-6", /at least -5/);
        refused(p, "99999999999999999999", /usable number|at most/);
    });

    it("writes a number the way JavaScript prints it, and keeps to the range", () => {
        const p: ParamDef = { type: "float", min: 0, max: 1 };
        assert.equal(ok(p, "0.5"), "0.5");
        assert.equal(ok(p, "0.50"), "0.5");
        assert.equal(ok(p, ".25"), "0.25");
        assert.equal(ok(p, "1"), "1");
        assert.equal(ok(p, "1.0"), "1");
        for (const raw of ["", "a", "NaN", "Infinity", "1e-1", "0.5.1"]) refused(p, raw, /number|required/);
        refused(p, "1.01", /at most 1/);
        refused(p, "-0.1", /at least 0/);
    });

    it("takes only the choices of an enum, whatever their type", () => {
        assert.equal(ok({ type: "enum", values: ["Beach", "Office"] }, "Beach"), "Beach");
        refused({ type: "enum", values: ["Beach", "Office"] }, "beach", /choices/);
        refused({ type: "enum", values: ["Beach"] }, "Mars", /choices/);
        assert.equal(ok({ type: "enum", values: [1, 2, 3] }, "2"), "2");
        refused({ type: "enum", values: [1, 2, 3] }, "2.0", /choices/);
        refused({ type: "enum" }, "x", /choices/);
    });

    it("takes any text for a string, within its length", () => {
        assert.equal(ok({ type: "string" }, "a red chair"), "a red chair");
        assert.equal(ok({ type: "string" }, " padded "), " padded ");
        refused({ type: "string", maxLength: 5 }, "toolong", /at most 5/);
        assert.equal(ok({ type: "string", maxLength: 5 }, "short"), "short");
    });

    it("refuses an empty value and a long one", () => {
        for (const raw of ["", undefined, null, 5, {}]) refused({ type: "string" }, raw, /required/);
        refused({ type: "string" }, "x".repeat(MAX_OPTION_VALUE_LENGTH + 1), /at most 100/);
        assert.equal(ok({ type: "string" }, "x".repeat(MAX_OPTION_VALUE_LENGTH)).length, MAX_OPTION_VALUE_LENGTH);
    });

    it("refuses what users do not choose: presets, server values, files and unknown options", () => {
        refused({ type: "string", scope: "task" }, "x", /users choose/);
        refused({ type: "string", scope: "server" }, "x", /users choose/);
        refused({ type: "image" }, "x", /users choose/);
        refused({ type: "video", scope: "user" }, "x", /users choose/);
        refused(undefined, "x", /no such option/);
    });
});

describe("stale pictures", () => {
    const def = {
        params: {
            background: { type: "enum", values: ["Beach", "Office"] } as ParamDef,
            glow: { type: "bool" } as ParamDef,
            strength: { type: "int", min: 1, max: 10 } as ParamDef,
            prompt: { type: "string", scope: "task" } as ParamDef,
        },
    };
    const rows = [
        { param: "background", value: "Beach", imageKey: "k1" },
        { param: "background", value: "Forest", imageKey: "k2" },
        { param: "glow", value: "true", imageKey: "k3" },
        { param: "strength", value: "5", imageKey: "k4" },
        { param: "strength", value: "50", imageKey: "k5" },
        { param: "strength", value: "05", imageKey: "k6" },
        { param: "prompt", value: "x", imageKey: "k7" },
        { param: "gone", value: "x", imageKey: "k8" },
    ];

    it("knows which stored values are still valid", () => {
        assert.equal(isOptionImageValid(def, "background", "Beach"), true);
        assert.equal(isOptionImageValid(def, "background", "Forest"), false);
        assert.equal(isOptionImageValid(def, "strength", "50"), false);
        assert.equal(isOptionImageValid(def, "strength", "05"), false, "only the canonical text counts");
        assert.equal(isOptionImageValid(def, "prompt", "x"), false);
        assert.equal(isOptionImageValid(def, "gone", "x"), false);
    });

    it("keeps the valid pictures, grouped by option, and drops the rest", () => {
        assert.deepEqual(validOptionImages(rows, def), {
            background: { Beach: "k1" },
            glow: { true: "k3" },
            strength: { "5": "k4" },
        });
        assert.deepEqual(validOptionImages(rows, null), {});
        assert.deepEqual(validOptionImages([], def), {});
    });

    it("lists the stale ones, to be removed", () => {
        assert.deepEqual(staleOptionImages(rows, def).map((r) => r.imageKey), ["k2", "k5", "k6", "k7", "k8"]);
    });
});

describe("assertCanAddOptionImage", () => {
    it("allows a replacement at the limit, and refuses a new one", () => {
        assertCanAddOptionImage(MAX_OPTION_IMAGES_PER_TASK, true);
        assertCanAddOptionImage(MAX_OPTION_IMAGES_PER_TASK - 1, false);
        assert.throws(
            () => assertCanAddOptionImage(MAX_OPTION_IMAGES_PER_TASK, false),
            (err: unknown) => err instanceof WorkflowError && /at most 100/.test(err.message),
        );
    });
});
