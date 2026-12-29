import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { copyNote, draftFromDefinition } from "./workflow-duplicate.js";
import { validateDraft } from "./workflow-validator.js";
import { WorkflowDefinition } from "./workflow.types.js";

const def: WorkflowDefinition = {
    key: "qwen-edit",
    version: 3,
    graph: {
        load_photo: { class_type: "LoadImage", inputs: { image: "x.png" } },
        prompt: { class_type: "String", inputs: { value: "a studio background" } },
        save: { class_type: "SaveImage", inputs: { images: ["load_photo", 0], filename_prefix: "out" } },
    },
    params: {
        photo: { type: "image", targets: ["load_photo.inputs.image"] },
        glow: { type: "bool", default: false, targets: ["prompt.inputs.value"], mode: "append", map: { true: " glow", false: "" } },
    },
    outputs: [{ name: "image", kind: "image", node: "save", role: "final" }],
    contextProviders: ["order-datas"],
    sourceIds: { load_photo: "12", prompt: "13", save: "14" },
};

describe("draftFromDefinition", () => {
    it("takes everything a version holds, but not its key or version", () => {
        const draft = draftFromDefinition(def);
        assert.deepEqual(Object.keys(draft).sort(), ["contextProviders", "graph", "outputs", "params", "sourceIds"]);
        assert.deepEqual(draft.graph, def.graph);
        assert.deepEqual(draft.params, def.params);
        assert.deepEqual(draft.outputs, def.outputs);
        assert.deepEqual(draft.contextProviders, ["order-datas"]);
        assert.deepEqual(draft.sourceIds, def.sourceIds);
    });

    it("is a valid draft, so a copy passes the same validator as a saved workflow", () => {
        assert.deepEqual(validateDraft(draftFromDefinition(def)), []);
    });

    it("deep-copies: changing the copy never changes the original", () => {
        const draft = draftFromDefinition(def);
        (draft.graph["prompt"] as any).inputs.value = "changed";
        draft.params["glow"]!.default = true;
        draft.outputs[0]!.name = "other";
        draft.contextProviders!.push("x");
        draft.sourceIds!["prompt"] = "99";

        assert.equal((def.graph["prompt"] as any).inputs.value, "a studio background");
        assert.equal(def.params["glow"]!.default, false);
        assert.equal(def.outputs[0]!.name, "image");
        assert.deepEqual(def.contextProviders, ["order-datas"]);
        assert.equal(def.sourceIds!["prompt"], "13");
    });

    it("leaves out the optional parts a version does not have", () => {
        const { contextProviders: _c, sourceIds: _s, ...bare } = def;
        const draft = draftFromDefinition(bare);
        assert.equal("contextProviders" in draft, false);
        assert.equal("sourceIds" in draft, false);
    });
});

describe("copyNote", () => {
    it("says which version the copy came from", () => {
        assert.equal(copyNote("qwen-edit", 3), "Copy of qwen-edit v3");
    });

    it("always fits the 255 characters of a note", () => {
        assert.ok(copyNote("a".repeat(64), 999_999).length <= 255);
    });
});
