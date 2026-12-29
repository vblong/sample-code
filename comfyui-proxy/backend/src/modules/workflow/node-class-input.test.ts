import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { MAX_NODE_CLASS_LENGTH, parseNodeClassInput } from "./node-class-input.js";

const ok = (body: unknown) => {
    const { value, errors } = parseNodeClassInput(body);
    assert.deepEqual(errors, []);
    return value!;
};
const errors = (body: unknown) => parseNodeClassInput(body).errors.join("; ");

describe("parseNodeClassInput", () => {
    it("takes a class name, and no loader kind and no note by default", () => {
        assert.deepEqual(ok({ className: "TextEncodeQwenImageEditPlus" }), {
            className: "TextEncodeQwenImageEditPlus",
            loaderKind: null,
            note: null,
        });
    });

    it("trims the name and the note, and an empty note is no note", () => {
        assert.deepEqual(ok({ className: "  KSampler (Efficient) ", note: "  from the Efficiency nodes  " }), {
            className: "KSampler (Efficient)",
            loaderKind: null,
            note: "from the Efficiency nodes",
        });
        assert.equal(ok({ className: "X", note: "   " }).note, null);
        assert.equal(ok({ className: "X", note: null }).note, null);
    });

    it("accepts the names ComfyUI nodes really have", () => {
        for (const name of ["Seed (rgthree)", "PlaySound|pysssss", "easy anythingIndexSwitch", "SimpleMath+", "VHS_LoadVideo", "CR Image Output", "Node: v2", "a".repeat(MAX_NODE_CLASS_LENGTH)]) {
            assert.equal(ok({ className: name }).className, name);
        }
    });

    it("accepts the three loader kinds, and null for 'not a loader'", () => {
        for (const kind of ["image", "video", "audio"]) assert.equal(ok({ className: "X", loaderKind: kind }).loaderKind, kind);
        assert.equal(ok({ className: "X", loaderKind: null }).loaderKind, null);
        assert.equal(ok({ className: "X", loaderKind: undefined }).loaderKind, null);
    });

    it("refuses a missing, empty, too long or non-text name", () => {
        assert.match(errors({}), /className is required/);
        for (const bad of [5, true, null, [], {}]) assert.match(errors({ className: bad }), /className is required/, JSON.stringify(bad));
        for (const bad of ["", "   ", "a".repeat(MAX_NODE_CLASS_LENGTH + 1)]) {
            assert.match(errors({ className: bad }), /className must be between 1 and 128 characters/);
        }
    });

    it("refuses control characters inside the name, so a name cannot hide a line break", () => {
        for (const bad of ["a\nb", "a\tb", "a\u0000b", "a\u007fb", "a\r\nb"]) {
            assert.match(errors({ className: bad }), /control characters/, JSON.stringify(bad));
        }
    });

    it("trims whitespace around the name, line breaks included", () => {
        assert.equal(ok({ className: "  KSampler\r\n" }).className, "KSampler");
        assert.equal(ok({ className: "\tKSampler" }).className, "KSampler");
    });

    it("refuses a loader kind that does not exist", () => {
        for (const bad of ["none", "Image", "file", "", 1, true, [], {}]) {
            assert.match(errors({ className: "X", loaderKind: bad }), /loaderKind must be image, video, audio or null/, JSON.stringify(bad));
        }
    });

    it("refuses a long note and a note that is not text", () => {
        assert.match(errors({ className: "X", note: "n".repeat(256) }), /note must be at most 255 characters/);
        assert.match(errors({ className: "X", note: 5 }), /note must be a string/);
        assert.equal(ok({ className: "X", note: "n".repeat(255) }).note, "n".repeat(255));
    });

    it("reports every problem at once", () => {
        assert.equal(parseNodeClassInput({ className: "", loaderKind: "x", note: 5 }).errors.length, 3);
    });

    it("refuses a body that is not an object", () => {
        for (const bad of [null, undefined, "x", 5, []]) assert.deepEqual(parseNodeClassInput(bad).errors, ["Body must be an object"]);
    });

    it("reads nothing but the three fields", () => {
        const value = ok({ className: "X", id: 9, createdBy: 1, createdAt: "now", __proto__: { polluted: 1 } });
        assert.deepEqual(Object.keys(value).sort(), ["className", "loaderKind", "note"]);
        assert.equal(({} as Record<string, unknown>)["polluted"], undefined);
    });
});
