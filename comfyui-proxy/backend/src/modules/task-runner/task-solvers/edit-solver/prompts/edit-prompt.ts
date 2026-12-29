// Inpainting workflow for the premium image editor. Node keys are kept stable so the
// solver can inject the model, prompts and uploaded images at run time.
export const editPrompt = {
  "1225": {
    inputs: { ckpt_name: "model.safetensors" },
    class_type: "CheckpointLoaderSimple",
    _meta: { title: "Load Checkpoint" },
  },
  "1199": {
    inputs: { text: "A clean, natural image edit." },
    class_type: "Text Multiline",
    _meta: { title: "Positive Prompt" },
  },
  "1200": {
    inputs: { text: "blurry, low quality, distorted" },
    class_type: "Text Multiline",
    _meta: { title: "Negative Prompt" },
  },
  "1206": {
    inputs: { image: "input.png" },
    class_type: "LoadImage",
    _meta: { title: "Load Input Image" },
  },
  "1283": {
    inputs: { image: "mask.png" },
    class_type: "LoadImage",
    _meta: { title: "Load Mask Image" },
  },
  "1231": {
    inputs: { text: ["1199", 0], clip: ["1225", 1] },
    class_type: "CLIPTextEncode",
    _meta: { title: "Positive Conditioning" },
  },
  "1234": {
    inputs: { text: ["1200", 0], clip: ["1225", 1] },
    class_type: "CLIPTextEncode",
    _meta: { title: "Negative Conditioning" },
  },
  "1211": {
    inputs: {
      model: ["1225", 0],
      positive: ["1231", 0],
      negative: ["1234", 0],
      seed: 0,
      steps: 20,
      cfg: 7,
    },
    class_type: "KSampler",
    _meta: { title: "KSampler" },
  },
  "1214": {
    inputs: { samples: ["1211", 0], vae: ["1225", 2] },
    class_type: "VAEDecode",
    _meta: { title: "VAE Decode" },
  },
  "1268": {
    inputs: { filename_prefix: "vui-ai/edit", images: ["1214", 0] },
    class_type: "SaveImage",
    _meta: { title: "Save Image" },
  },
};
