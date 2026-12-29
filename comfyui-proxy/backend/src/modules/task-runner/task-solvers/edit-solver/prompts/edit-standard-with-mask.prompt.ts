// Standard image edit workflow with masK image loaded by the solver.
export const editStandardWithMask = {
  "5": {
    inputs: { text: "A clean, natural image edit." },
    class_type: "Text Multiline",
    _meta: { title: "Positive Prompt" },
  },
  "16": {
    inputs: { text: "blurry, low quality, distorted" },
    class_type: "Text Multiline",
    _meta: { title: "Negative Prompt" },
  },
  "7": {
    inputs: { text: ["5", 0], clip: ["10", 1] },
    class_type: "CLIPTextEncode",
    _meta: { title: "Positive Conditioning" },
  },
  "9": {
    inputs: { text: ["16", 0], clip: ["10", 1] },
    class_type: "CLIPTextEncode",
    _meta: { title: "Negative Conditioning" },
  },
  "10": {
    inputs: { ckpt_name: "model.safetensors" },
    class_type: "CheckpointLoaderSimple",
    _meta: { title: "Load Checkpoint" },
  },
  "19": {
    inputs: {
      samples: ["7", 0],
      vae: ["10", 2],
    },
    class_type: "VAEEncodeForInpaint",
    _meta: { title: "Encode Inpaint" },
  },
  "22": {
    inputs: { image: "input.png" },
    class_type: "LoadImage",
    _meta: { title: "Load Input Image" },
  },
  "34": {
    inputs: { image: "mask.png" },
    class_type: "LoadImage",
    _meta: { title: "Load Mask Image" },
  },
  "12": {
    inputs: {
      model: ["10", 0],
      positive: ["7", 0],
      negative: ["9", 0],
      latent_image: ["19", 0],
      seed: 0,
      steps: 20,
      cfg: 7,
    },
    class_type: "KSampler",
    _meta: { title: "KSampler" },
  },
  "28": {
    inputs: { samples: ["12", 0], vae: ["10", 2] },
    class_type: "VAEDecode",
    _meta: { title: "VAE Decode" },
  },
  "31": {
    inputs: { filename_prefix: "vui-ai/edit", images: ["28", 0] },
    class_type: "SaveImage",
    _meta: { title: "Save Image" },
  },
};
