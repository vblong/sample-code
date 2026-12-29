import { WorkflowDraft } from "./workflow.types.js";

// Port of TextToImageSolver.applySettings. The lighting LoRA toggle is only
// included when APP_LIGHTING_LORA names a LoRA file available on the ComfyUI server.
export function buildTxt2ImgDraft(
    env: NodeJS.ProcessEnv = process.env,
): WorkflowDraft {
    const lightingLora = env.APP_LIGHTING_LORA?.trim();
    const lightingCost = Number.parseInt(env.APP_LIGHTING_EXTRA_COST ?? "0", 10);

    const draft: WorkflowDraft = {
        graph: {
            checkpoint: {
                inputs: { ckpt_name: "" },
                class_type: "CheckpointLoaderSimple",
                _meta: { title: "Load Checkpoint" },
            },
            positive_prompt: {
                inputs: { text: "", clip: ["checkpoint", 1] },
                class_type: "CLIPTextEncode",
                _meta: { title: "CLIP Text Encode (Prompt)" },
            },
            negative_prompt: {
                inputs: { text: "", clip: ["checkpoint", 1] },
                class_type: "CLIPTextEncode",
                _meta: { title: "CLIP Text Encode (Prompt)" },
            },
            latent: {
                inputs: { width: 1024, height: 1024, batch_size: 1 },
                class_type: "EmptyLatentImage",
                _meta: { title: "Empty Latent Image" },
            },
            sampler: {
                inputs: {
                    seed: ["seed", 0],
                    steps: 20,
                    cfg: 8,
                    sampler_name: "euler",
                    scheduler: "simple",
                    denoise: 1,
                    model: ["checkpoint", 0],
                    positive: ["positive_prompt", 0],
                    negative: ["negative_prompt", 0],
                    latent_image: ["latent", 0],
                },
                class_type: "KSampler",
                _meta: { title: "KSampler" },
            },
            vae_decode: {
                inputs: { samples: ["sampler", 0], vae: ["checkpoint", 2] },
                class_type: "VAEDecode",
                _meta: { title: "VAE Decode" },
            },
            save_image: {
                inputs: { filename_prefix: "ComfyUI", images: ["vae_decode", 0] },
                class_type: "SaveImage",
                _meta: { title: "Save Image" },
            },
            seed: {
                inputs: { seed: -1 },
                class_type: "Seed (rgthree)",
                _meta: { title: "Seed (rgthree)" },
            },
        },
        params: {
            checkpointName: {
                type: "string",
                scope: "server",
                targets: ["checkpoint.inputs.ckpt_name"],
            },
            positivePrompt: {
                type: "string",
                scope: "server",
                maxLength: 20000,
                targets: ["positive_prompt.inputs.text"],
            },
            negativePrompt: {
                type: "string",
                scope: "server",
                maxLength: 20000,
                targets: ["negative_prompt.inputs.text"],
            },
            width: {
                type: "int",
                scope: "server",
                default: 1024,
                min: 64,
                max: 2048,
                targets: ["latent.inputs.width"],
            },
            height: {
                type: "int",
                scope: "server",
                default: 1024,
                min: 64,
                max: 2048,
                targets: ["latent.inputs.height"],
            },
        },
        outputs: [
            { name: "image", kind: "image", node: "save_image", role: "final" },
        ],
        contextProviders: ["order-datas"],
        sourceIds: {
            checkpoint: "1",
            positive_prompt: "2",
            negative_prompt: "3",
            latent: "4",
            sampler: "5",
            vae_decode: "6",
            save_image: "7",
            seed: "9",
        },
    };

    if (lightingLora) {
        draft.params.enhancedLighting = {
            type: "bool",
            label: "Enhanced lighting",
            default: false,
            extraTokenCost: Number.isInteger(lightingCost) && lightingCost > 0 ? lightingCost : 0,
            patches: {
                true: [
                    {
                        op: "insertNode",
                        id: "lora_lighting",
                        class_type: "LoraLoader",
                        title: "Lighting LoRA",
                        after: "checkpoint",
                        inputs: {
                            lora_name: lightingLora,
                            strength_model: 0.8,
                            strength_clip: 0.8,
                        },
                    },
                ],
            },
        };
    }

    return draft;
}
