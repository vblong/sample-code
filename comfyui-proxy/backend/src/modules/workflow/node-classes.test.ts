import assert from "node:assert/strict";
import { afterEach, describe, it } from "node:test";
import { setCustomNodeClasses } from "./node-class-registry.js";
import { findDisallowedClasses, validateDraft } from "./workflow-validator.js";
import {
    builtInNodeClasses,
    isFileLoaderClass,
    isFixedNodeClass,
    isNodeClassAllowed,
} from "./workflow.policy.js";
import { WorkflowDraft } from "./workflow.types.js";

afterEach(() => {
    setCustomNodeClasses([]);
    delete process.env["APP_COMFY_EXTRA_NODE_CLASSES"];
});

// A workflow that uses a node the base list does not know, as a video loader.
const draft = (): WorkflowDraft => ({
    graph: {
        load_video: { class_type: "MyVideoLoader", inputs: { video: "v.mp4" } },
        encode: { class_type: "TextEncodeQwenImageEditPlus", inputs: { prompt: "x" } },
        save: { class_type: "SaveImage", inputs: { images: ["encode", 0], filename_prefix: "out" } },
    },
    params: { clip: { type: "video", targets: ["load_video.inputs.video"] } },
    outputs: [{ name: "image", kind: "image", node: "save", role: "final" }],
});

describe("allowing node classes in the app", () => {
    it("allows what the code allows, and nothing else, to begin with", () => {
        assert.equal(isNodeClassAllowed("KSampler"), true);
        assert.equal(isNodeClassAllowed("TextEncodeQwenImageEditPlus"), false);
        assert.deepEqual(findDisallowedClasses(draft().graph), ["MyVideoLoader", "TextEncodeQwenImageEditPlus"]);
        assert.match(validateDraft(draft()).join(), /not allowed: MyVideoLoader/);
    });

    it("a class allowed in the app is accepted by the validator, at once", () => {
        setCustomNodeClasses([
            { className: "TextEncodeQwenImageEditPlus", loaderKind: null },
            { className: "MyVideoLoader", loaderKind: "video" },
        ]);
        assert.equal(isNodeClassAllowed("TextEncodeQwenImageEditPlus"), true);
        assert.deepEqual(validateDraft(draft()), []);
        assert.deepEqual(findDisallowedClasses(draft().graph), []);
    });

    it("taking the class away again refuses it again", () => {
        setCustomNodeClasses([{ className: "TextEncodeQwenImageEditPlus", loaderKind: null }]);
        assert.deepEqual(findDisallowedClasses(draft().graph), ["MyVideoLoader"]);
        setCustomNodeClasses([]);
        assert.deepEqual(findDisallowedClasses(draft().graph), ["MyVideoLoader", "TextEncodeQwenImageEditPlus"]);
    });

    it("replaces the whole set on every load, nothing from before is left", () => {
        setCustomNodeClasses([{ className: "A", loaderKind: null }, { className: "B", loaderKind: null }]);
        setCustomNodeClasses([{ className: "B", loaderKind: null }]);
        assert.equal(isNodeClassAllowed("A"), false);
        assert.equal(isNodeClassAllowed("B"), true);
    });

    it("compares class names exactly, with the case: KSampler and ksampler are different classes", () => {
        setCustomNodeClasses([{ className: "mynode", loaderKind: null }]);
        assert.equal(isNodeClassAllowed("mynode"), true);
        assert.equal(isNodeClassAllowed("MyNode"), false);
        assert.equal(isNodeClassAllowed("ksampler"), false);
        assert.equal(isNodeClassAllowed(" mynode"), false);
        assert.equal(isNodeClassAllowed("mynode "), false);
    });

    it("never allows what is not text", () => {
        for (const bad of [undefined, null, 5, {}, ["KSampler"]]) {
            assert.equal(isNodeClassAllowed(bad as never), false, String(bad));
        }
    });
});

describe("loader kinds", () => {
    it("a class counts as a loader only of the kind it was given", () => {
        setCustomNodeClasses([{ className: "MyVideoLoader", loaderKind: "video" }]);
        assert.equal(isFileLoaderClass("video", "MyVideoLoader"), true);
        assert.equal(isFileLoaderClass("image", "MyVideoLoader"), false);
        assert.equal(isFileLoaderClass("audio", "MyVideoLoader"), false);
    });

    it("a class that is not a loader is no loader of any kind", () => {
        setCustomNodeClasses([{ className: "Plain", loaderKind: null }]);
        for (const kind of ["image", "video", "audio"] as const) assert.equal(isFileLoaderClass(kind, "Plain"), false);
    });

    it("a video param cannot be bound to a class allowed as an image loader or as no loader", () => {
        for (const loaderKind of ["image", null] as const) {
            setCustomNodeClasses([
                { className: "TextEncodeQwenImageEditPlus", loaderKind: null },
                { className: "MyVideoLoader", loaderKind },
            ]);
            assert.match(validateDraft(draft()).join(), /video param must target a video loader node, not MyVideoLoader/, String(loaderKind));
        }
    });

    it("the built-in loaders and the environment keep working", () => {
        assert.equal(isFileLoaderClass("image", "LoadImage"), true);
        assert.equal(isFileLoaderClass("video", "VHS_LoadVideo"), true);
        assert.equal(isFileLoaderClass("audio", "LoadAudio"), true);
        assert.equal(isFileLoaderClass("image", "VHS_LoadVideo"), false);

        process.env["APP_COMFY_EXTRA_NODE_CLASSES"] = "EnvLoader, Other";
        for (const kind of ["image", "video", "audio"] as const) assert.equal(isFileLoaderClass(kind, "EnvLoader"), true);
        assert.equal(isNodeClassAllowed("Other"), true);
    });
});

describe("the fixed classes", () => {
    it("are the built-in list and the environment, not the classes allowed in the app", () => {
        setCustomNodeClasses([{ className: "InTheApp", loaderKind: null }]);
        process.env["APP_COMFY_EXTRA_NODE_CLASSES"] = "FromEnv";
        assert.equal(isFixedNodeClass("KSampler"), true);
        assert.equal(isFixedNodeClass("FromEnv"), true);
        assert.equal(isFixedNodeClass("InTheApp"), false);
        assert.equal(isNodeClassAllowed("InTheApp"), true);
    });

    it("the built-in list is sorted and has no duplicates", () => {
        const list = builtInNodeClasses();
        assert.ok(list.includes("KSampler") && list.includes("LoadImage"));
        assert.deepEqual(list, [...list].sort());
        assert.equal(new Set(list).size, list.length);
    });
});

describe("findDisallowedClasses", () => {
    it("lists each class once, in the order of the graph", () => {
        const graph = {
            a: { class_type: "Zeta", inputs: {} },
            b: { class_type: "Alpha", inputs: {} },
            c: { class_type: "Zeta", inputs: {} },
            d: { class_type: "KSampler", inputs: {} },
        };
        assert.deepEqual(findDisallowedClasses(graph), ["Zeta", "Alpha"]);
    });

    it("ignores what is not a graph, and nodes without a text class", () => {
        for (const bad of [null, undefined, "x", 5, [], [{ class_type: "Zeta" }]]) assert.deepEqual(findDisallowedClasses(bad), [], String(bad));
        assert.deepEqual(findDisallowedClasses({ a: null, b: "x", c: { inputs: {} }, d: { class_type: 5 } }), []);
    });

    it("is empty for a graph of allowed classes", () => {
        assert.deepEqual(findDisallowedClasses({ a: { class_type: "KSampler", inputs: {} } }), []);
    });
});
