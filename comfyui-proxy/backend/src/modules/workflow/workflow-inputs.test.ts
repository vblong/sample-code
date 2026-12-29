import assert from "node:assert/strict";
import { afterEach, describe, it } from "node:test";
import {
    buildWorkflow,
    inputSlots,
    publicSchema,
    resolveParams,
    userValues,
    validatePresets,
} from "./workflow-engine.js";
import { validateDraft } from "./workflow-validator.js";
import { WorkflowDraft, WorkflowError } from "./workflow.types.js";

// A two image task: place a background from one photo behind the person in another.
function draft(): WorkflowDraft {
    return {
        graph: {
            checkpoint: {
                class_type: "CheckpointLoaderSimple",
                inputs: { ckpt_name: "m.safetensors" },
            },
            load_person: { class_type: "LoadImage", inputs: { image: "a.png" } },
            load_background: { class_type: "LoadImage", inputs: { image: "b.png" } },
            load_video: { class_type: "VHS_LoadVideo", inputs: { video: "v.mp4" } },
            load_audio: { class_type: "LoadAudio", inputs: { audio: "s.mp3" } },
            prompt: {
                class_type: "CLIPTextEncode",
                inputs: { text: "", clip: ["checkpoint", 1] },
            },
            save_image: {
                class_type: "SaveImage",
                inputs: { filename_prefix: "x", images: ["load_person", 0] },
            },
        },
        params: {
            person: { type: "image", label: "Photo of the person", targets: ["load_person.inputs.image"] },
            background: { type: "image", targets: ["load_background.inputs.image"] },
            editPrompt: { type: "string", scope: "task", maxLength: 500, targets: ["prompt.inputs.text"] },
        },
        outputs: [{ name: "image", kind: "image", node: "save_image", role: "final" }],
    };
}

const files = { person: "o1_person.jpg", background: "o1_background.png" };
const errorsOf = (fn: () => unknown) => {
    try {
        fn();
        return [];
    } catch (err) {
        assert.ok(err instanceof WorkflowError);
        return err.errors;
    }
};

describe("input slots", () => {
    it("lists the file params in declaration order with their kind and label", () => {
        const d = draft();
        d.params.voice = { type: "audio", required: false, targets: ["load_audio.inputs.audio"] };
        d.params.clip = { type: "video", targets: ["load_video.inputs.video"] };
        assert.deepEqual(inputSlots(d), [
            { slot: "person", param: "person", kind: "image", label: "Photo of the person", required: true },
            { slot: "background", param: "background", kind: "image", label: "background", required: true },
            { slot: "voice", param: "voice", kind: "audio", label: "voice", required: false },
            { slot: "clip", param: "clip", kind: "video", label: "clip", required: true },
        ]);
    });

    it("keeps the fixed slot of legacy image params", () => {
        const slots = inputSlots({
            params: { inputImage: { type: "image", source: "input_image", targets: ["a.inputs.image"] } },
        });
        assert.equal(slots[0]!.slot, "input_image");
        assert.equal(slots[0]!.param, "inputImage");
    });

    it("has no slots for a workflow without files", () => {
        assert.deepEqual(inputSlots({ params: { a: { type: "bool" } } }), []);
    });
});

describe("file params", () => {
    it("writes the uploaded file names into the graph", () => {
        const { graph } = buildWorkflow(
            draft(),
            { server: files, task: { editPrompt: "change the background" } },
        );
        assert.equal(graph.load_person!.inputs.image, "o1_person.jpg");
        assert.equal(graph.load_background!.inputs.image, "o1_background.png");
        assert.equal(graph.prompt!.inputs.text, "change the background");
    });

    it("requires a file unless the param says otherwise", () => {
        assert.match(
            errorsOf(() => resolveParams(draft(), { server: { person: "o1_person.jpg" }, task: { editPrompt: "x" } })).join(),
            /"background" is required/,
        );
        const d = draft();
        d.params.background = { ...d.params.background!, required: false };
        const values = resolveParams(d, { server: { person: "o1_person.jpg" }, task: { editPrompt: "x" } });
        assert.equal(values.background, undefined);
    });

    it("only accepts plain file names with the extension of the kind", () => {
        const d = draft();
        d.params.voice = { type: "audio", targets: ["load_audio.inputs.audio"] };
        const bad = (name: string, value: string) =>
            errorsOf(() =>
                resolveParams(d, { server: { ...files, voice: "v.mp3", [name]: value }, task: { editPrompt: "x" } }),
            ).join();
        assert.match(bad("person", "../secret.jpg"), /plain image file name/);
        assert.match(bad("person", "folder/a.jpg"), /plain image file name/);
        assert.match(bad("person", "movie.mp4"), /plain image file name/);
        assert.match(bad("person", "a.exe"), /plain image file name/);
        assert.match(bad("voice", "voice.jpg"), /plain audio file name/);
        assert.equal(bad("voice", "voice.WAV"), "");
    });

    it("ignores files that a user sends in the order options", () => {
        const errors = errorsOf(() =>
            resolveParams(draft(), { user: files, task: { editPrompt: "x" } }),
        );
        assert.match(errors.join(), /"person" is required/);
    });

    it("is not part of the public order form", () => {
        assert.deepEqual(publicSchema(draft()), []);
    });
});

describe("user values", () => {
    it("keeps only what the user could choose", () => {
        const d = draft();
        d.params.lighting = { type: "bool", default: false };
        const { values } = buildWorkflow(d, {
            user: { lighting: true, person: "evil.jpg" },
            server: files,
            task: { editPrompt: "preset" },
        });
        assert.deepEqual(userValues(d, values), { lighting: true });
    });
});

describe("task scope", () => {
    it("takes the value from the task, not from the user", () => {
        const { values } = buildWorkflow(draft(), {
            user: { editPrompt: "something else" },
            server: files,
            task: { editPrompt: "the preset" },
        });
        assert.equal(values.editPrompt, "the preset");
    });

    it("cannot be set from the server input either", () => {
        const values = resolveParams(draft(), {
            server: { ...files, editPrompt: "from the server" },
            task: { editPrompt: "the preset" },
        });
        assert.equal(values.editPrompt, "the preset");
    });

    it("falls back to the default and can be required", () => {
        const d = draft();
        d.params.editPrompt = { ...d.params.editPrompt!, default: "default text" };
        assert.equal(resolveParams(d, { server: files }).editPrompt, "default text");

        d.params.editPrompt = { ...d.params.editPrompt!, required: true };
        delete d.params.editPrompt.default;
        assert.match(errorsOf(() => resolveParams(d, { server: files })).join(), /"editPrompt" is required/);
    });

    it("is not part of the public order form", () => {
        assert.deepEqual(publicSchema(draft()), []);
    });

    it("applies the patches of a task value", () => {
        const d = draft();
        d.params.look = {
            type: "enum",
            scope: "task",
            values: ["plain", "detailed"],
            default: "plain",
            patches: {
                detailed: [
                    {
                        op: "insertNode",
                        id: "lora_detail",
                        class_type: "LoraLoader",
                        after: "checkpoint",
                        inputs: { lora_name: "detail.safetensors", strength_model: 1, strength_clip: 1 },
                    },
                ],
            },
        };
        assert.deepEqual(validateDraft(d), []);
        const plain = buildWorkflow(d, { server: files, task: { editPrompt: "x" } });
        assert.equal(plain.graph.lora_detail, undefined);
        const detailed = buildWorkflow(d, { server: files, task: { editPrompt: "x", look: "detailed" } });
        assert.deepEqual(detailed.graph.prompt!.inputs.clip, ["lora_detail", 1]);
    });
});

describe("presets", () => {
    it("accepts valid presets and the defaults of the workflow", () => {
        assert.deepEqual(validatePresets(draft(), { editPrompt: "change the background" }), []);
        assert.deepEqual(validatePresets(draft(), {}), []);
    });

    it("rejects keys that are not task params", () => {
        const errors = validatePresets(draft(), { nope: "x", person: "a.jpg" }).join();
        assert.match(errors, /"nope" is not a param/);
        assert.match(errors, /"person" is not a task param/);
        assert.match(
            validatePresets(draft(), JSON.parse('{"__proto__": 1}')).join(),
            /"__proto__" is not a param/,
        );
    });

    it("rejects values of the wrong type or size", () => {
        assert.match(validatePresets(draft(), { editPrompt: 5 }).join(), /must be a string/);
        assert.match(validatePresets(draft(), { editPrompt: "x".repeat(501) }).join(), /too long/);
    });

    it("requires a preset for a required task param without default", () => {
        const d = draft();
        d.params.editPrompt = { ...d.params.editPrompt!, required: true };
        assert.match(validatePresets(d, {}).join(), /"editPrompt" is required/);
        assert.deepEqual(validatePresets(d, { editPrompt: "ok" }), []);
    });

    it("rejects presets that are not an object", () => {
        for (const bad of [null, "x", 5, ["a"], undefined]) {
            assert.deepEqual(validatePresets(draft(), bad), ["Presets must be an object"]);
        }
    });
});

describe("validator for file and task params", () => {
    afterEach(() => {
        delete process.env.APP_COMFY_EXTRA_NODE_CLASSES;
    });

    it("accepts a draft with image, video and audio inputs", () => {
        const d = draft();
        d.params.clip = { type: "video", targets: ["load_video.inputs.video"] };
        d.params.voice = { type: "audio", targets: ["load_audio.inputs.audio"] };
        assert.deepEqual(validateDraft(d), []);
    });

    it("needs a target on every file param", () => {
        const d = draft();
        d.params.person = { type: "image" };
        assert.match(validateDraft(d).join(), /image params need a target/);
    });

    it("only lets a file param target a loader node of its kind", () => {
        const d = draft();
        d.params.person = { type: "image", targets: ["load_video.inputs.video"] };
        assert.match(validateDraft(d).join(), /image param must target a image loader node, not VHS_LoadVideo/);

        const e = draft();
        e.params.clip = { type: "video", targets: ["load_person.inputs.image"] };
        assert.match(validateDraft(e).join(), /video param must target a video loader node, not LoadImage/);
    });

    it("accepts a custom loader class that was allowed by configuration", () => {
        const d = draft();
        d.graph.my_loader = { class_type: "MyVideoLoader", inputs: { video: "v.mp4" } };
        d.params.clip = { type: "video", targets: ["my_loader.inputs.video"] };
        assert.match(validateDraft(d).join(), /not allowed: MyVideoLoader/);
        process.env.APP_COMFY_EXTRA_NODE_CLASSES = "MyVideoLoader";
        assert.deepEqual(validateDraft(d), []);
    });

    it("rejects a user or task scope on file params and unknown scopes", () => {
        for (const scope of ["user", "task"] as const) {
            const d = draft();
            d.params.person = { ...d.params.person!, scope };
            assert.match(validateDraft(d).join(), /image params are always server scoped/);
        }
        const d = draft();
        d.params.editPrompt = { ...d.params.editPrompt!, scope: "everyone" as never };
        assert.match(validateDraft(d).join(), /scope must be one of user, server, task/);
    });

    it("rejects two params that use the same input slot", () => {
        const d = draft();
        d.params.first = { type: "image", source: "input_image", targets: ["load_person.inputs.image"] };
        d.params.second = { type: "image", source: "input_image", targets: ["load_background.inputs.image"] };
        assert.match(validateDraft(d).join(), /input slot "input_image" is used twice/);
    });

    it("limits source to the legacy image slots", () => {
        const d = draft();
        d.params.clip = { type: "video", targets: ["load_video.inputs.video"], source: "input_image" };
        assert.match(validateDraft(d).join(), /source is only for legacy image params/);
        const e = draft();
        e.params.editPrompt = { ...e.params.editPrompt!, source: "mask_image" };
        assert.match(validateDraft(e).join(), /source is only for image params/);
    });

    it("checks the patches of task values like those of user values", () => {
        const d = draft();
        d.params.look = {
            type: "bool",
            scope: "task",
            patches: {
                true: [{ op: "insertNode", id: "lora_x", class_type: "LoraLoader", after: "ghost", inputs: {} }],
            },
        };
        assert.match(validateDraft(d).join(), /inserts after missing node "ghost"/);
    });

    it("lets a task preset target a model or file input, a user free text cannot", () => {
        const d = draft();
        d.graph.lora = { class_type: "LoraLoader", inputs: { lora_name: "a.safetensors" } };
        d.params.loraName = { type: "string", scope: "task", targets: ["lora.inputs.lora_name"] };
        assert.deepEqual(validateDraft(d), []);
        d.params.loraName = { type: "string", scope: "user", targets: ["lora.inputs.lora_name"] };
        assert.match(validateDraft(d).join(), /use an enum/);
    });
});
