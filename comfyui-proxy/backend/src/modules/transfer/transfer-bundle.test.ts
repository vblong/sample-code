import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { setCustomNodeClasses, withCustomNodeClasses } from "../workflow/node-class-registry.js";
import { validateDraft } from "../workflow/workflow-validator.js";
import { WorkflowError } from "../workflow/workflow.types.js";
import {
    BUNDLE_FORMAT,
    BUNDLE_VERSION,
    canonicalJson,
    classTypesOf,
    importedTaskName,
    parseBundle,
    workflowSignature,
} from "./transfer-bundle.js";
import { parseExportSelection, parseImportRequest } from "./transfer-input.js";

const workflow = (): any => ({
    key: "qwen-edit",
    sourceVersion: 3,
    graph: {
        load: { class_type: "LoadImage", inputs: { image: "x.png" } },
        save: { class_type: "SaveImage", inputs: { images: ["load", 0], filename_prefix: "out" } },
    },
    params: { photo: { type: "image", targets: ["load.inputs.image"] } },
    outputs: [{ name: "image", kind: "image", node: "save", role: "final" }],
    contextProviders: ["order-datas"],
    sourceIds: { load: "1", save: "2" },
});

const task = (patch: Record<string, unknown> = {}) => ({
    name: "Qwen edit",
    description: "Edits a photo",
    category: "edit",
    sortOrder: 2,
    workflowKey: "qwen-edit",
    presets: { prompt: "a studio background" },
    isPremium: true,
    tokenCost: 5,
    estimatedMinutes: 3,
    ...patch,
});

const file = (patch: Record<string, unknown> = {}) => ({
    format: BUNDLE_FORMAT,
    formatVersion: BUNDLE_VERSION,
    exportedAt: "2026-11-10T20:00:00.000Z",
    nodeClasses: [{ className: "Seed (rgthree)", loaderKind: null, note: "seeds" }],
    workflows: [workflow()],
    tasks: [task()],
    ...patch,
});

const errorsOf = (raw: unknown) => parseBundle(raw).errors.join(" | ");

describe("parseBundle", () => {
    it("reads a complete file", () => {
        const { bundle, errors } = parseBundle(file());
        assert.deepEqual(errors, []);
        assert.equal(bundle?.exportedAt, "2026-11-10T20:00:00.000Z");
        assert.deepEqual(bundle?.nodeClasses, [{ className: "Seed (rgthree)", loaderKind: null, note: "seeds" }]);
        assert.equal(bundle?.workflows[0]?.key, "qwen-edit");
        assert.equal(bundle?.workflows[0]?.sourceVersion, 3);
        assert.deepEqual(bundle?.workflows[0]?.contextProviders, ["order-datas"]);
        assert.deepEqual(bundle?.tasks[0], task());
    });

    it("accepts a file with only some of the parts", () => {
        const { bundle } = parseBundle({ format: BUNDLE_FORMAT, formatVersion: BUNDLE_VERSION, tasks: [task()] });
        assert.deepEqual(bundle?.nodeClasses, []);
        assert.deepEqual(bundle?.workflows, []);
        assert.equal(bundle?.exportedAt, "");
    });

    it("refuses anything that is not a file of this app", () => {
        for (const raw of [null, "text", [], {}, { format: "other", formatVersion: 1 }]) {
            assert.match(errorsOf(raw), /not an export file/);
        }
    });

    it("tells a newer file from an unknown one", () => {
        assert.match(errorsOf(file({ formatVersion: 2 })), /newer version/);
        assert.match(errorsOf(file({ formatVersion: "1" })), /Unknown file version/);
    });

    it("refuses a part that is not a list, or is too long", () => {
        assert.match(errorsOf(file({ tasks: {} })), /tasks must be a list/);
        assert.match(errorsOf(file({ nodeClasses: Array(201).fill({ className: "A" }) })), /at most 200/);
    });

    it("checks every workflow", () => {
        for (const [patch, message] of [
            [{ key: "Bad Key" }, /key must be/],
            [{ key: "node-classes" }, /key must be/],
            [{ graph: [] }, /graph must be an object/],
            [{ params: null }, /params must be an object/],
            [{ outputs: {} }, /outputs must be a list/],
            [{ contextProviders: "order-datas" }, /contextProviders/],
            [{ sourceIds: { a: 1 } }, /sourceIds/],
        ] as const) {
            assert.match(errorsOf(file({ workflows: [{ ...workflow(), ...patch }] })), message);
        }
        assert.match(errorsOf(file({ workflows: ["x"] })), /workflows\[0\]: must be an object/);
    });

    it("checks every task, and says which one", () => {
        assert.match(errorsOf(file({ tasks: [task(), task({ name: "", tokenCost: -1 })] })), /tasks\[1\]/);
        assert.match(errorsOf(file({ tasks: [task({ presets: "x" })] })), /presets must be an object/);
    });

    it("checks the node classes like the ones typed in", () => {
        assert.match(errorsOf(file({ nodeClasses: [{ className: "a\nb" }] })), /nodeClasses\[0\].*control characters/);
        assert.match(errorsOf(file({ nodeClasses: [{ className: "A", loaderKind: "mesh" }] })), /loaderKind/);
    });

    it("refuses the same name twice", () => {
        assert.match(errorsOf(file({ tasks: [task(), task()] })), /Task "Qwen edit" appears twice/);
        assert.match(errorsOf(file({ workflows: [workflow(), workflow()] })), /Workflow "qwen-edit" appears twice/);
        assert.match(
            errorsOf(file({ nodeClasses: [{ className: "A" }, { className: "A" }] })),
            /Node class "A" appears twice/,
        );
    });

    it("never takes over an id, a visibility or a picture", () => {
        const { bundle } = parseBundle(
            file({
                tasks: [task({ id: 9, visibility: "live", beforeImageUrl: "task-images/1/x.webp", afterImageUrl: "a" })],
            }),
        );
        assert.deepEqual(bundle?.tasks[0], task());
    });

    it("fills in the defaults of a task that only has a name", () => {
        const { bundle } = parseBundle(file({ tasks: [{ name: "Minimal" }] }));
        assert.deepEqual(bundle?.tasks[0], {
            name: "Minimal",
            description: null,
            category: "general",
            sortOrder: 0,
            workflowKey: null,
            presets: {},
            isPremium: false,
            tokenCost: 0,
            estimatedMinutes: null,
        });
    });

    it("reports every problem at once", () => {
        const errors = parseBundle(file({ tasks: [task({ name: "" })], workflows: [{ ...workflow(), key: "X" }] })).errors;
        assert.equal(errors.length >= 2, true);
    });
});

describe("canonicalJson and workflowSignature", () => {
    it("does not depend on the order of keys", () => {
        assert.equal(canonicalJson({ b: 1, a: { d: [1, { y: 1, x: 2 }], c: null } }), canonicalJson({ a: { c: null, d: [1, { x: 2, y: 1 }] }, b: 1 }));
    });

    it("keeps the order of a list", () => {
        assert.notEqual(canonicalJson([1, 2]), canonicalJson([2, 1]));
    });

    it("tells apart values that look alike", () => {
        assert.notEqual(canonicalJson({ a: 1 }), canonicalJson({ a: "1" }));
        assert.notEqual(canonicalJson({ a: null }), canonicalJson({}));
    });

    it("is the same for the same behaviour, whatever the source ids", () => {
        const a = workflow();
        const b = { ...workflow(), sourceIds: { load: "99", save: "100" }, sourceVersion: 7 };
        assert.equal(workflowSignature(a), workflowSignature(b));
    });

    it("changes with the graph, the params, the outputs and the providers", () => {
        const base = workflowSignature(workflow());
        const graph = workflow();
        graph.graph.save.inputs.filename_prefix = "other";
        assert.notEqual(workflowSignature(graph), base);
        assert.notEqual(workflowSignature({ ...workflow(), params: {} }), base);
        assert.notEqual(workflowSignature({ ...workflow(), outputs: [] }), base);
        assert.notEqual(workflowSignature({ ...workflow(), contextProviders: [] }), base);
    });

    it("treats no providers like an empty list", () => {
        const { contextProviders: _omitted, ...without } = workflow();
        assert.equal(workflowSignature({ ...without }), workflowSignature({ ...without, contextProviders: [] }));
    });
});

describe("classTypesOf", () => {
    it("lists each class once, sorted, and survives garbage", () => {
        assert.deepEqual(
            classTypesOf({ a: { class_type: "B" }, b: { class_type: "A" }, c: { class_type: "B" }, d: 1, e: { class_type: 2 } }),
            ["A", "B"],
        );
        assert.deepEqual(classTypesOf(null), []);
        assert.deepEqual(classTypesOf([]), []);
    });
});

describe("importedTaskName", () => {
    it("adds a note to the name", () => {
        assert.equal(importedTaskName("Qwen edit", new Set()), "Qwen edit (imported)");
    });

    it("counts up when that name is taken too, without regard to case", () => {
        assert.equal(importedTaskName("Qwen edit", new Set(["qwen edit (imported)"])), "Qwen edit (imported 2)");
        assert.equal(
            importedTaskName("Qwen edit", new Set(["qwen edit (imported)", "qwen edit (imported 2)"])),
            "Qwen edit (imported 3)",
        );
    });

    it("keeps the name within the limit of the column", () => {
        const name = importedTaskName("x".repeat(120), new Set());
        assert.equal(name.length, 120);
        assert.ok(name.endsWith(" (imported)"));
    });

    it("gives up with a clear error", () => {
        const taken = new Set(["a (imported)", ...Array.from({ length: 98 }, (_, i) => `a (imported ${i + 2})`)]);
        assert.throws(() => importedTaskName("a", taken), WorkflowError);
    });
});

describe("withCustomNodeClasses", () => {
    const customGraph = () => ({
        load: { class_type: "MyVideoLoader", inputs: { video: "x.mp4" } },
        save: { class_type: "SaveImage", inputs: { images: ["load", 0], filename_prefix: "o" } },
    });
    const draft = () => ({
        graph: customGraph(),
        params: { clip: { type: "video", targets: ["load.inputs.video"] } },
        outputs: [{ name: "image", kind: "image", node: "save", role: "final" }],
    });

    it("lets the validator accept a class that is only pending, then restores the list", () => {
        setCustomNodeClasses([]);
        assert.match(validateDraft(draft()).join(), /not allowed: MyVideoLoader/);
        const inside = withCustomNodeClasses([{ className: "MyVideoLoader", loaderKind: "video" }], () => validateDraft(draft()));
        assert.doesNotMatch(inside.join(), /not allowed/);
        assert.match(validateDraft(draft()).join(), /not allowed: MyVideoLoader/);
    });

    it("keeps what was allowed before, and restores it after an error", () => {
        setCustomNodeClasses([{ className: "Kept", loaderKind: null }]);
        assert.throws(() =>
            withCustomNodeClasses([{ className: "Extra", loaderKind: null }], () => {
                throw new Error("boom");
            }),
        );
        const probe = (name: string) => ({ a: { class_type: name, inputs: {} } });
        const inside = withCustomNodeClasses([{ className: "Extra", loaderKind: null }], () => [
            validateDraft({ graph: probe("Kept"), params: {}, outputs: [] }).join(),
            validateDraft({ graph: probe("Extra"), params: {}, outputs: [] }).join(),
        ]);
        assert.doesNotMatch(inside.join(), /not allowed/);
        assert.doesNotMatch(validateDraft({ graph: probe("Kept"), params: {}, outputs: [] }).join(), /not allowed/);
        assert.match(validateDraft({ graph: probe("Extra"), params: {}, outputs: [] }).join(), /not allowed: Extra/);
        setCustomNodeClasses([]);
    });
});

describe("parseExportSelection", () => {
    const fails = (body: unknown) => assert.throws(() => parseExportSelection(body), WorkflowError);

    it("reads workflows, tasks and node classes, and exports dependencies by default", () => {
        assert.deepEqual(parseExportSelection({ workflows: ["a", "a", "b"], tasks: [1, 2], nodeClasses: [3] }), {
            workflows: ["a", "b"],
            tasks: [1, 2],
            nodeClasses: [3],
            withDependencies: true,
        });
        assert.equal(parseExportSelection({ tasks: [1], withDependencies: false }).withDependencies, false);
    });

    it("needs something to export", () => {
        fails({});
        fails({ workflows: [], tasks: [] });
        fails(null);
    });

    it("refuses wrong types", () => {
        fails({ workflows: "a" });
        fails({ workflows: [1] });
        fails({ tasks: ["1"] });
        fails({ tasks: [0] });
        fails({ tasks: [1.5] });
        fails({ nodeClasses: [-1] });
        fails({ tasks: [1], withDependencies: "yes" });
        fails({ workflows: [""] });
    });
});

describe("parseImportRequest", () => {
    it("reads the bundle, the selection and the activation flag", () => {
        const request = parseImportRequest({
            bundle: { x: 1 },
            selection: { tasks: ["A", "A"], workflows: [] },
            activateWorkflows: true,
        });
        assert.deepEqual(request.bundle, { x: 1 });
        assert.deepEqual(request.selection, { tasks: ["A"], workflows: [] });
        assert.equal(request.activateWorkflows, true);
    });

    it("leaves the selection open and does not activate by default", () => {
        const request = parseImportRequest({ bundle: {} });
        assert.deepEqual(request.selection, {});
        assert.equal(request.activateWorkflows, false);
    });

    it("refuses a body without a bundle or with wrong types", () => {
        for (const body of [
            null,
            {},
            { bundle: {}, selection: [] },
            { bundle: {}, selection: { tasks: "A" } },
            { bundle: {}, selection: { tasks: [1] } },
            { bundle: {}, activateWorkflows: "yes" },
        ]) {
            assert.throws(() => parseImportRequest(body), WorkflowError);
        }
    });
});
