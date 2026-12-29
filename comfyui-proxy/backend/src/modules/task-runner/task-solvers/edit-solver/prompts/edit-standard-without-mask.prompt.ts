// Standard image edit workflow where the mask is generated automatically.
export const editStandardWithoutMask = {
  "32": {
    inputs: { text: "A clean, natural image edit." },
    class_type: "Text Multiline",
    _meta: { title: "Positive Prompt" },
  },
  "33": {
    inputs: { text: "blurry, low quality, distorted" },
    class_type: "Text Multiline",
    _meta: { title: "Negative Prompt" },
  },
  "6": {
    inputs: { text: ["32", 0], clip: ["9", 1] },
    class_type: "CLIPTextEncode",
    _meta: { title: "Positive Conditioning" },
  },
  "8": {
    inputs: { text: ["33", 0], clip: ["9", 1] },
    class_type: "CLIPTextEncode",
    _meta: { title: "Negative Conditioning" },
  },
  "9": {
    inputs: { ckpt_name: "model.safetensors" },
    class_type: "CheckpointLoaderSimple",
    _meta: { title: "Load Checkpoint" },
  },
  "19": {
    inputs: { image: "input.png" },
    class_type: "LoadImage",
    _meta: { title: "Load Input Image" },
  },
  "16": {
    inputs: { samples: ["6", 0], vae: ["9", 2] },
    class_type: "VAEEncodeForInpaint",
    _meta: { title: "Encode Inpaint" },
  },
  "11": {
    inputs: {
      model: ["9", 0],
      positive: ["6", 0],
      negative: ["8", 0],
      latent_image: ["16", 0],
      seed: 0,
      steps: 20,
      cfg: 7,
    },
    class_type: "KSampler",
    _meta: { title: "KSampler" },
  },
  "25": {
    inputs: { samples: ["11", 0], vae: ["9", 2] },
    class_type: "VAEDecode",
    _meta: { title: "VAE Decode" },
  },
  "28": {
    inputs: { filename_prefix: "vui-ai/edit", images: ["25", 0] },
    class_type: "SaveImage",
    _meta: { title: "Save Image" },
  },
};
