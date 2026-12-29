import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
    optionMediaKinds,
    describeWorkflowForTask,
    parseDuplicateInput,
    parsePresets,
    parseTaskInput,
    taskCopyAttributes,
    taskIssues,
    TaskRow,
    toAdminTask,
    toPublicTask,
    tokenCostBounds,
} from "./task-logic.js";
import { WorkflowDefinition } from "../workflow/workflow.types.js";

const def: WorkflowDefinition = {
    key: "qwen-edit",
    version: 4,
    graph: {
        load_person: { class_type: "LoadImage", inputs: { image: "a.png" } },
        prompt: { class_type: "CLIPTextEncode", inputs: { text: "" } },
        save_image: { class_type: "SaveImage", inputs: { images: ["load_person", 0] } },
    },
    params: {
        person: { type: "image", label: "Your photo", targets: ["load_person.inputs.image"] },
        editPrompt: { type: "string", scope: "task", required: true, targets: ["prompt.inputs.text"] },
        strength: { type: "int", scope: "task", default: 5, min: 1, max: 10, targets: ["prompt.inputs.text"] },
        lighting: { type: "bool", default: false, label: "Better light", extraTokenCost: 5 },
        checkpoint: { type: "string", scope: "server" },
    },
    outputs: [
        { name: "image", kind: "image", node: "save_image", role: "final" },
        { name: "mask", kind: "image", node: "save_image" },
    ],
};

const row = (patch: Partial<TaskRow> = {}): TaskRow => ({
    id: 3,
    name: "Change background",
    description: "desc",
    category: "general",
    sortOrder: 2,
    beforeImageUrl: null,
    afterImageUrl: null,
    workflowKey: "qwen-edit",
    presets: JSON.stringify({ editPrompt: "change the background to a studio" }),
    isPremium: true,
    tokenCost: 40,
    estimatedMinutes: 10,
    visibility: "live",
    ...patch,
});

describe("parseTaskInput", () => {
    it("requires a name on create, not on update", () => {
        assert.deepEqual(parseTaskInput({}, "create").errors, ["name is required"]);
        assert.deepEqual(parseTaskInput({ tokenCost: 5 }, "update"), {
            value: { tokenCost: 5 },
            errors: [],
        });
    });

    it("trims text and turns an empty nullable text into null", () => {
        const { value, errors } = parseTaskInput(
            { name: "  Change background ", description: "   ", category: " people " },
            "create",
        );
        assert.deepEqual(errors, []);
        assert.deepEqual(value, { name: "Change background", description: null, category: "people" });
    });

    it("only copies known fields", () => {
        const { value } = parseTaskInput(
            { name: "x", id: 99, deletedAt: "now", isAdmin: true, __proto__: { polluted: 1 } },
            "create",
        );
        assert.deepEqual(value, { name: "x" });
        assert.equal(({} as Record<string, unknown>)["polluted"], undefined);
    });

    it("validates the length and type of text fields", () => {
        const errors = (body: object) => parseTaskInput({ name: "x", ...body }, "create").errors.join();
        assert.match(errors({ name: "" }), /name must be between 1 and 120/);
        assert.match(errors({ name: "x".repeat(121) }), /name must be between 1 and 120/);
        assert.match(errors({ name: 5 }), /name must be a string/);
        assert.match(errors({ description: "x".repeat(2001) }), /description must be at most 2000/);
        assert.match(errors({ category: "" }), /category must be between 1 and 64/);
    });

    it("ignores image fields: the pictures only change through the upload endpoints", () => {
        const { value, errors } = parseTaskInput(
            {
                name: "x",
                thumbnailUrl: "https://cdn.example/t.jpg",
                beforeImageUrl: "task-images/1/before-aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa.webp",
                afterImageUrl: "orders/someone-elses-photo.png",
            },
            "create",
        );
        assert.deepEqual(errors, []);
        assert.deepEqual(value, { name: "x" });
    });

    it("checks numbers and flags strictly", () => {
        const errors = (body: object) => parseTaskInput({ name: "x", ...body }, "create").errors.join();
        assert.match(errors({ tokenCost: -1 }), /tokenCost must be a whole number/);
        assert.match(errors({ tokenCost: 1.5 }), /tokenCost must be a whole number/);
        assert.match(errors({ tokenCost: "5" }), /tokenCost must be a whole number/);
        assert.match(errors({ tokenCost: 2_000_000 }), /tokenCost must be a whole number/);
        assert.match(errors({ sortOrder: "1" }), /sortOrder/);
        assert.match(errors({ isPremium: 1 }), /isPremium must be true or false/);
        assert.equal(errors({ tokenCost: 0, sortOrder: -3, visibility: "test", isPremium: true }), "");
    });

    it("accepts the three visibility states and nothing else", () => {
        const parse = (value: unknown) => parseTaskInput({ visibility: value }, "update");
        for (const state of ["hidden", "test", "live"]) {
            assert.deepEqual(parse(state), { value: { visibility: state }, errors: [] });
        }
        for (const bad of ["", "Live", "TEST", "active", true, false, 1, null, [], {}]) {
            assert.match(
                parse(bad).errors.join(),
                /visibility must be one of: hidden, test, live/,
                JSON.stringify(bad),
            );
        }
    });

    it("ignores the old isActive flag instead of guessing what it meant", () => {
        assert.deepEqual(parseTaskInput({ name: "x", isActive: true }, "create"), {
            value: { name: "x" },
            errors: [],
        });
    });

    it("accepts a whole number of minutes as the estimate, and clears it with null or an empty text", () => {
        const parse = (value: unknown) => parseTaskInput({ estimatedMinutes: value }, "update");
        assert.deepEqual(parse(10), { value: { estimatedMinutes: 10 }, errors: [] });
        assert.deepEqual(parse(525_600).errors, []);
        assert.deepEqual(parse(null), { value: { estimatedMinutes: null }, errors: [] });
        assert.deepEqual(parse(""), { value: { estimatedMinutes: null }, errors: [] });
        assert.deepEqual(parseTaskInput({ name: "x" }, "create").value, { name: "x" });
        for (const bad of [0, -5, 1.5, "10", 525_601, true, [], {}]) {
            assert.match(
                parse(bad).errors.join(),
                /estimatedMinutes must be a whole number between 1 and 525600/,
                JSON.stringify(bad),
            );
        }
    });

    it("accepts a workflow key, null and an empty string to unassign", () => {
        const key = (value: unknown) => parseTaskInput({ workflowKey: value }, "update");
        assert.equal(key("qwen-edit").value.workflowKey, "qwen-edit");
        assert.equal(key(null).value.workflowKey, null);
        assert.equal(key("").value.workflowKey, null);
        assert.match(key("Bad Key").errors.join(), /workflowKey must be a workflow key or null/);
        assert.match(key(5).errors.join(), /workflowKey/);
    });

    it("accepts presets as an object of a limited size", () => {
        const presets = (value: unknown) => parseTaskInput({ presets: value }, "update");
        assert.deepEqual(presets({ a: 1 }).value.presets, { a: 1 });
        for (const bad of [null, "x", 5, ["a"]]) {
            assert.match(presets(bad).errors.join(), /presets must be an object/);
        }
        assert.match(presets({ a: "x".repeat(20001) }).errors.join(), /presets are too large/);
    });

    it("rejects a body that is not an object", () => {
        for (const bad of [null, "x", 5, [1]]) {
            assert.deepEqual(parseTaskInput(bad, "create").errors, ["Body must be an object"]);
        }
    });
});

describe("parsePresets", () => {
    it("reads an object and falls back to none", () => {
        assert.deepEqual(parsePresets('{"a":1}'), { a: 1 });
        for (const bad of [null, undefined, "", "{ nope", "[1]", "5", "null"]) {
            assert.deepEqual(parsePresets(bad), {});
        }
    });
});

describe("taskIssues", () => {
    it("reports a missing workflow and a workflow without an active version", () => {
        assert.deepEqual(taskIssues(null, {}, null), ["No workflow is assigned"]);
        assert.match(taskIssues("qwen-edit", {}, null).join(), /does not exist or has no active version/);
    });

    it("reports presets that do not fit the workflow", () => {
        assert.match(taskIssues("qwen-edit", {}, def).join(), /"editPrompt" is required/);
        assert.match(taskIssues("qwen-edit", { editPrompt: "x", ghost: 1 }, def).join(), /"ghost" is not a param/);
        assert.match(taskIssues("qwen-edit", { editPrompt: "x", strength: 99 }, def).join(), /between 1 and 10/);
    });

    it("is empty for a task that fits", () => {
        assert.deepEqual(taskIssues("qwen-edit", { editPrompt: "x" }, def), []);
    });
});

describe("public task", () => {
    const task = toPublicTask(row(), def);

    it("tells the user what to upload and which options exist", () => {
        assert.deepEqual(task.inputs, [{ slot: "person", kind: "image", label: "Your photo", required: true }]);
        assert.deepEqual(
            task.options.map((o) => [o.name, o.extraTokenCost]),
            [["lighting", 5]],
        );
        assert.deepEqual(task.outputs, [
            { name: "image", kind: "image", role: "final" },
            { name: "mask", kind: "image", role: "extra" },
        ]);
    });

    it("hides the presets, the workflow and everything internal", () => {
        const json = JSON.stringify(task);
        for (const secret of ["presets", "workflowKey", "qwen-edit", "change the background", "isActive", "visibility", "param"]) {
            assert.ok(!json.includes(secret), `leaked ${secret}`);
        }
        assert.equal(task.tokenCost, 40);
        assert.equal(task.isPremium, true);
    });

    it("tells the user the estimated minutes, or null when there is none", () => {
        assert.equal(task.estimatedMinutes, 10);
        assert.equal(toPublicTask(row({ estimatedMinutes: null }), def).estimatedMinutes, null);
    });

    it("marks a test task, so only the screens of admins can show the badge", () => {
        assert.equal(task.isTest, false);
        assert.equal(toPublicTask(row({ visibility: "test" }), def).isTest, true);
        assert.equal(toPublicTask(row({ visibility: "live" }), def).isTest, false);
    });

    it("says whether each picture is an image or a video, and nothing when there is none", () => {
        const none = toPublicTask(row(), def);
        assert.deepEqual([none.beforeMediaKind, none.afterMediaKind], [null, null]);
        assert.deepEqual(
            optionMediaKinds({ bg: { Beach: "https://s/a.webp?x=1", Pool: "https://s/b.mp4?sig=2" } }),
            { bg: { Beach: "image", Pool: "video" } },
        );

        const mixed = { beforeImageUrl: "https://s/a.webp", afterImageUrl: "https://s/b.mp4" };
        const shown = toPublicTask(row({ ...mixed, beforeMediaKind: "image", afterMediaKind: "video" }), def);
        assert.deepEqual([shown.beforeMediaKind, shown.afterMediaKind], ["image", "video"]);
        const admin = toAdminTask(row({ ...mixed, afterMediaKind: "video" }), def);
        assert.deepEqual([admin.beforeMediaKind, admin.afterMediaKind], ["image", "video"]);
    });
});

describe("admin task", () => {
    it("is ready when live and everything fits", () => {
        const task = toAdminTask(row(), def);
        assert.deepEqual([task.isReady, task.issues, task.activeVersion], [true, [], 4]);
        assert.equal(task.visibility, "live");
        assert.deepEqual(task.presets, { editPrompt: "change the background to a studio" });
    });

    it("is not ready for users while hidden or in test, even with a valid configuration", () => {
        for (const visibility of ["hidden", "test"] as const) {
            const task = toAdminTask(row({ visibility }), def);
            assert.deepEqual([task.isReady, task.issues, task.visibility], [false, [], visibility]);
        }
    });

    it("shows the estimated minutes", () => {
        assert.equal(toAdminTask(row(), def).estimatedMinutes, 10);
        assert.equal(toAdminTask(row({ estimatedMinutes: null }), def).estimatedMinutes, null);
    });

    it("lists why it cannot be ordered", () => {
        assert.match(toAdminTask(row({ workflowKey: null }), null).issues.join(), /No workflow/);
        assert.match(toAdminTask(row(), null).issues.join(), /no active version/);
        const broken = toAdminTask(row({ presets: "{}" }), def);
        assert.equal(broken.isReady, false);
        assert.match(broken.issues.join(), /"editPrompt" is required/);
    });
});

describe("parseDuplicateInput", () => {
    it("needs a name, trims it and keeps the workflow only when it was sent", () => {
        assert.deepEqual(parseDuplicateInput({ name: "  Copy of x " }), { value: { name: "Copy of x" }, errors: [] });
        assert.deepEqual(parseDuplicateInput({ name: "x", workflowKey: "animate" }), {
            value: { name: "x", workflowKey: "animate" },
            errors: [],
        });
    });

    it("turns an empty workflow key into 'no workflow', like an update does", () => {
        for (const none of [null, ""]) {
            assert.deepEqual(parseDuplicateInput({ name: "x", workflowKey: none }).value, { name: "x", workflowKey: null });
        }
    });

    it("refuses a missing, empty, long or wrong name, and a bad workflow key", () => {
        const errors = (body: unknown) => parseDuplicateInput(body).errors.join();
        assert.match(errors({}), /name is required/);
        assert.match(errors({ name: "   " }), /name must be between 1 and 120/);
        assert.match(errors({ name: "x".repeat(121) }), /name must be between 1 and 120/);
        assert.match(errors({ name: 5 }), /name must be a string/);
        assert.match(errors({ name: "x", workflowKey: "Bad Key!" }), /workflowKey must be a workflow key or null/);
        for (const body of [null, undefined, "x", 5, []]) {
            assert.deepEqual(parseDuplicateInput(body).errors, ["Body must be an object"], String(body));
        }
    });

    it("ignores everything else in the body: the copy takes those from the original", () => {
        const { value, errors } = parseDuplicateInput({
            name: "x",
            visibility: "live",
            tokenCost: 0,
            presets: { editPrompt: "hacked" },
            beforeImageUrl: "orders/other.png",
            id: 99,
            isPremium: true,
        });
        assert.deepEqual(errors, []);
        assert.deepEqual(value, { name: "x" });
    });
});

describe("taskCopyAttributes", () => {
    const original = row({
        description: "Change the background",
        category: "people",
        sortOrder: 7,
        beforeImageUrl: "task-images/3/before-0b6f1c1e-5d2a-4d5e-9d1f-3a7c2b9e8f10.webp",
        afterImageUrl: "https://cdn.example/after.jpg",
        presets: JSON.stringify({ editPrompt: "studio background" }),
        isPremium: true,
        tokenCost: 40,
        estimatedMinutes: 15,
        visibility: "live",
    });

    it("copies everything of the original except the name", () => {
        assert.deepEqual(taskCopyAttributes(original, { name: "Change background 2" }), {
            name: "Change background 2",
            description: "Change the background",
            category: "people",
            sortOrder: 7,
            beforeImageUrl: "task-images/3/before-0b6f1c1e-5d2a-4d5e-9d1f-3a7c2b9e8f10.webp",
            afterImageUrl: "https://cdn.example/after.jpg",
            workflowKey: "qwen-edit",
            presets: JSON.stringify({ editPrompt: "studio background" }),
            isPremium: true,
            tokenCost: 40,
            estimatedMinutes: 15,
            visibility: "hidden",
        });
    });

    it("always starts hidden, whatever the original is", () => {
        for (const visibility of ["hidden", "test", "live"] as const) {
            assert.equal(taskCopyAttributes(row({ visibility }), { name: "x" }).visibility, "hidden");
        }
    });

    it("uses another workflow only when one is given, null included", () => {
        assert.equal(taskCopyAttributes(original, { name: "x" }).workflowKey, "qwen-edit");
        assert.equal(taskCopyAttributes(original, { name: "x", workflowKey: "animate" }).workflowKey, "animate");
        assert.equal(taskCopyAttributes(original, { name: "x", workflowKey: null }).workflowKey, null);
    });

    it("copies the stored picture value, not a link, so both tasks share the same file", () => {
        const copy = taskCopyAttributes(original, { name: "x" });
        assert.equal(copy.beforeImageUrl, original.beforeImageUrl);
        assert.equal(copy.afterImageUrl, original.afterImageUrl);
    });

    it("never carries over an id, a timestamp or a deletion mark", () => {
        const copy = taskCopyAttributes({ ...original, id: 3, createdAt: new Date(), deletedAt: new Date() } as never, { name: "x" });
        for (const key of ["id", "createdAt", "updatedAt", "deletedAt"]) assert.equal(key in copy, false, key);
    });
});

describe("tokenCostBounds", () => {
    it("returns the cheapest and the most expensive cost", () => {
        assert.deepEqual(tokenCostBounds([40, 25, 125, 60]), { min: 25, max: 125 });
    });

    it("ignores zero-cost tasks, so a bundle never buys an endless number of images", () => {
        assert.deepEqual(tokenCostBounds([0, 30, 0]), { min: 30, max: 30 });
    });

    it("is null when there is no paid task", () => {
        assert.equal(tokenCostBounds([]), null);
        assert.equal(tokenCostBounds([0, 0]), null);
    });
});

describe("workflow description for the task form", () => {
    it("lists the task params to fill, the inputs and the options", () => {
        const info = describeWorkflowForTask(def);
        assert.deepEqual(
            info.presetSchema.map((p) => [p.name, p.type, p.required, p.default]),
            [
                ["editPrompt", "string", true, null],
                ["strength", "int", false, 5],
            ],
        );
        assert.deepEqual(info.inputs.map((i) => i.slot), ["person"]);
        assert.deepEqual(info.options.map((o) => o.name), ["lighting"]);
        assert.equal(info.version, 4);
    });
});
