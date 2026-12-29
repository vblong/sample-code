export const TXT2IMG_PROMPT = {
    "1": {
        inputs: {
            ckpt_name: "iniverseMix_ponyRealGuofengV51.safetensors",
        },
        class_type: "CheckpointLoaderSimple",
        _meta: {
            title: "Load Checkpoint",
        },
    },
    "2": {
        inputs: {
            text: 'score_8, score_9, "portrait of a person","natural lighting","outdoor scene","soft focus","warm tones","detailed","high quality"',
            clip: ["1", 1],
        },
        class_type: "CLIPTextEncode",
        _meta: {
            title: "CLIP Text Encode (Prompt)",
        },
    },
    "3": {
        inputs: {
            text: "",
            clip: ["1", 1],
        },
        class_type: "CLIPTextEncode",
        _meta: {
            title: "CLIP Text Encode (Prompt)",
        },
    },
    "4": {
        inputs: {
            width: 1024,
            height: 1024,
            batch_size: 1,
        },
        class_type: "EmptyLatentImage",
        _meta: {
            title: "Empty Latent Image",
        },
    },
    "5": {
        inputs: {
            seed: ["9", 0],
            steps: 20,
            cfg: 8,
            sampler_name: "euler",
            scheduler: "simple",
            denoise: 1,
            model: ["1", 0],
            positive: ["2", 0],
            negative: ["3", 0],
            latent_image: ["4", 0],
        },
        class_type: "KSampler",
        _meta: {
            title: "KSampler",
        },
    },
    "6": {
        inputs: {
            samples: ["5", 0],
            vae: ["1", 2],
        },
        class_type: "VAEDecode",
        _meta: {
            title: "VAE Decode",
        },
    },
    "7": {
        inputs: {
            filename_prefix: "ComfyUI",
            images: ["6", 0],
        },
        class_type: "SaveImage",
        _meta: {
            title: "Save Image",
        },
    },
    "9": {
        inputs: {
            seed: -1,
        },
        class_type: "Seed (rgthree)",
        _meta: {
            title: "Seed (rgthree)",
        },
    },
};
