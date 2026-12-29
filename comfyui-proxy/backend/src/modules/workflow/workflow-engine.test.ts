import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { buildWorkflow, publicSchema } from "./workflow-engine.js";
import { importApiGraph } from "./workflow-import.js";
import { collectOutputs } from "./workflow-outputs.js";
import { validateDraft } from "./workflow-validator.js";
import { buildTxt2ImgDraft } from "./workflow.seed.js";
import { WorkflowDraft, WorkflowError } from "./workflow.types.js";

const server = {
    checkpointName: "model.safetensors",
    positivePrompt: "a cat",
    negativePrompt: "blurry",
};
const withLora = () => buildTxt2ImgDraft({ APP_LIGHTING_LORA: "light.safetensors", APP_LIGHTING_EXTRA_COST: "5" });

describe("txt2img seed", () => {
    it("is a valid draft with and without the lighting lora", () => {
        assert.deepEqual(validateDraft(buildTxt2ImgDraft({})), []);
        assert.deepEqual(validateDraft(withLora()), []);
    });

    it("keeps the original graph shape when lighting is off", () => {
        const { graph, extraCost } = buildWorkflow(withLora(), { user: { enhancedLighting: false }, server });
        assert.equal(graph.lora_lighting, undefined);
        assert.equal(graph.checkpoint!.inputs.ckpt_name, "model.safetensors");
        assert.equal(graph.positive_prompt!.inputs.text, "a cat");
        assert.equal(graph.negative_prompt!.inputs.text, "blurry");
        assert.deepEqual(graph.sampler!.inputs.model, ["checkpoint", 0]);
        assert.equal(graph.latent!.inputs.width, 1024);
        assert.equal(extraCost, 0);
    });

    it("inserts and rewires the lighting lora when enabled", () => {
        const { graph, extraCost } = buildWorkflow(withLora(), { user: { enhancedLighting: true }, server });
        const lora = graph.lora_lighting!;
        assert.equal(lora.class_type, "LoraLoader");
        assert.equal(lora.inputs.lora_name, "light.safetensors");
        assert.deepEqual(lora.inputs.model, ["checkpoint", 0]);
        assert.deepEqual(lora.inputs.clip, ["checkpoint", 1]);
        assert.deepEqual(graph.sampler!.inputs.model, ["lora_lighting", 0]);
        assert.deepEqual(graph.positive_prompt!.inputs.clip, ["lora_lighting", 1]);
        assert.deepEqual(graph.negative_prompt!.inputs.clip, ["lora_lighting", 1]);
        assert.deepEqual(graph.vae_decode!.inputs.vae, ["checkpoint", 2]);
        assert.equal(extraCost, 5);
    });

    it("does not mutate the stored definition", () => {
        const draft = withLora();
        const before = JSON.stringify(draft);
        buildWorkflow(draft, { user: { enhancedLighting: true }, server });
        buildWorkflow(draft, { user: {}, server: { ...server, positivePrompt: "dog" } });
        assert.equal(JSON.stringify(draft), before);
    });

    it("ignores user values for server params", () => {
        const { graph } = buildWorkflow(withLora(), {
            user: { checkpointName: "evil.safetensors", width: 4 },
            server,
        });
        assert.equal(graph.checkpoint!.inputs.ckpt_name, "model.safetensors");
        assert.equal(graph.latent!.inputs.width, 1024);
    });

    it("rejects invalid user values", () => {
        assert.throws(
            () => buildWorkflow(withLora(), { user: { enhancedLighting: "maybe" }, server }),
            WorkflowError,
        );
    });

    it("exposes only user params in the public schema", () => {
        const schema = publicSchema(withLora());
        assert.deepEqual(schema.map((p) => p.name), ["enhancedLighting"]);
        assert.equal(schema[0]!.extraTokenCost, 5);
    });
});

describe("patches", () => {
    it("stacks several inserted loras on the same node", () => {
        const draft = withLora();
        draft.params.softFocus = {
            type: "bool",
            default: false,
            patches: {
                true: [
                    {
                        op: "insertNode",
                        id: "lora_soft",
                        class_type: "LoraLoader",
                        after: "checkpoint",
                        inputs: { lora_name: "soft.safetensors", strength_model: 1, strength_clip: 1 },
                    },
                ],
            },
        };
        assert.deepEqual(validateDraft(draft), []);
        const { graph } = buildWorkflow(draft, {
            user: { enhancedLighting: true, softFocus: true },
            server,
        });
        assert.deepEqual(graph.lora_lighting!.inputs.model, ["lora_soft", 0]);
        assert.deepEqual(graph.lora_soft!.inputs.model, ["checkpoint", 0]);
        assert.deepEqual(graph.sampler!.inputs.model, ["lora_lighting", 0]);
    });

    it("supports setInput on enum params with a value map", () => {
        const draft = buildTxt2ImgDraft({});
        draft.params.quality = {
            type: "enum",
            values: ["fast", "high"],
            default: "fast",
            targets: ["sampler.inputs.steps"],
            map: { fast: 20, high: 40 },
            patches: { high: [{ op: "setInput", target: "sampler.inputs.cfg", value: 6 }] },
        };
        assert.deepEqual(validateDraft(draft), []);
        const { graph } = buildWorkflow(draft, { user: { quality: "high" }, server });
        assert.equal(graph.sampler!.inputs.steps, 40);
        assert.equal(graph.sampler!.inputs.cfg, 6);
    });
});

describe("validator", () => {
    const base = () => buildTxt2ImgDraft({});

    it("rejects node classes that are not allowed", () => {
        const draft = base();
        draft.graph.save_image!.class_type = "SomeRemoteExecNode";
        assert.match(validateDraft(draft).join(), /not allowed/);
    });

    it("rejects dangling links and cycles", () => {
        const dangling = base();
        dangling.graph.sampler!.inputs.model = ["missing", 0];
        assert.match(validateDraft(dangling).join(), /missing node/);

        const cyclic = base();
        cyclic.graph.checkpoint!.inputs.loop = ["sampler", 0];
        assert.match(validateDraft(cyclic).join(), /cycle/);
    });

    it("rejects free text user params that target models or files", () => {
        const draft = base();
        draft.params.model = {
            type: "string",
            targets: ["checkpoint.inputs.ckpt_name"],
        };
        assert.match(validateDraft(draft).join(), /use an enum/);
    });

    it("rejects missing targets, outputs and bad patches", () => {
        const draft = base();
        draft.params.bad = { type: "string", targets: ["nope.inputs.text"] };
        draft.outputs = [{ name: "image", kind: "image", node: "nope" }];
        const errors = validateDraft(draft).join();
        assert.match(errors, /does not exist/);

        const patched = withLora();
        patched.params.enhancedLighting!.patches!.true = [
            { op: "insertNode", id: "lora_lighting", class_type: "LoraLoader", after: "ghost", inputs: {} },
        ];
        assert.match(validateDraft(patched).join(), /missing node "ghost"/);
    });

    it("rejects prototype pollution keys", () => {
        const draft = base();
        draft.params.evil = { type: "string", targets: ["checkpoint.inputs.__proto__"] };
        assert.match(validateDraft(draft).join(), /does not exist/);
    });
});

describe("import", () => {
    const exported = {
        "1189": { inputs: { ckpt_name: "m" }, class_type: "CheckpointLoaderSimple", _meta: { title: "Load Checkpoint" } },
        "1193": { inputs: { text: "x", clip: ["1189", 1] }, class_type: "CLIPTextEncode", _meta: { title: "CLIP Text Encode (Prompt)" } },
        "1194": { inputs: { text: "y", clip: ["1189", 1] }, class_type: "CLIPTextEncode", _meta: { title: "CLIP Text Encode (Prompt)" } },
    };

    it("renames nodes and rewrites links", () => {
        const result = importApiGraph(exported, { aliases: { "1193": "positive_prompt" } });
        assert.deepEqual(Object.keys(result.graph).sort(), [
            "clip_text_encode_prompt",
            "load_checkpoint",
            "positive_prompt",
        ]);
        assert.deepEqual(result.graph.positive_prompt!.inputs.clip, ["load_checkpoint", 1]);
        assert.equal(result.sourceIds.positive_prompt, "1193");
        assert.deepEqual(validateDraft({ graph: result.graph, params: {}, outputs: [{ name: "o", kind: "image", node: "positive_prompt" }] }), []);
    });

    it("keeps our ids when the workflow is re-exported with new numbers", () => {
        const first = importApiGraph(exported, { aliases: { "1193": "positive_prompt", "1194": "negative_prompt" } });
        const renumbered = {
            "7": exported["1189"],
            "8": { ...exported["1193"], inputs: { text: "x", clip: ["7", 1] } },
            "9": { ...exported["1194"], inputs: { text: "y", clip: ["7", 1] } },
        };
        const second = importApiGraph(renumbered, {
            previous: { graph: first.graph, sourceIds: first.sourceIds },
        });
        // the two prompt nodes are identical in class and title, so they are reported instead of guessed
        assert.deepEqual(second.unmatched, ["8", "9"]);
        assert.equal(second.graph.load_checkpoint!.class_type, "CheckpointLoaderSimple");
        assert.equal(second.sourceIds.load_checkpoint, "7");
        assert.equal(Object.keys(second.graph).length, 3);
    });

    it("rejects the UI format", () => {
        assert.throws(() => importApiGraph({ nodes: [], links: [] }), /API Format/);
    });
});

describe("outputs", () => {
    const history = {
        save_image: {
            images: [
                { filename: "a_00001_.png", subfolder: "", type: "output" },
                { filename: "a_00002_.png", subfolder: "x", type: "output" },
                { filename: "tmp.png", subfolder: "", type: "temp" },
            ],
        },
        preview: { images: [{ filename: "p.png", subfolder: "", type: "output" }] },
        video: { gifs: [{ filename: "v.mp4", subfolder: "", type: "output" }] },
    };

    it("collects several outputs across nodes and keeps legacy names for the final ones", () => {
        const { files, missing } = collectOutputs(
            "o1",
            [
                { name: "image", kind: "image", node: "save_image", role: "final", multiple: true },
                { name: "preview", kind: "image", node: "preview", role: "preview" },
                { name: "video", kind: "video", node: "video", role: "final" },
                { name: "extra", kind: "image", node: "nothing", optional: true },
            ],
            history,
        );
        assert.deepEqual(missing, []);
        assert.deepEqual(
            files.map((f) => f.storageKey),
            ["o1_output_image.jpg", "o1_image_1.png", "o1_preview_0.png", "o1_output_video.mp4"],
        );
        assert.equal(files[1]!.subfolder, "x");
        assert.equal(files[3]!.mime, "video/mp4");
    });

    it("reports missing required outputs and skips temp files", () => {
        const { files, missing } = collectOutputs(
            "o2",
            [{ name: "gone", kind: "image", node: "nothing" }],
            history,
        );
        assert.deepEqual(files, []);
        assert.deepEqual(missing, ["gone"]);
    });
});

describe("draft typing", () => {
    it("builds from a plain draft without a key or version", () => {
        const draft: WorkflowDraft = buildTxt2ImgDraft({});
        assert.ok(buildWorkflow(draft, { server }).graph.sampler);
    });
});
