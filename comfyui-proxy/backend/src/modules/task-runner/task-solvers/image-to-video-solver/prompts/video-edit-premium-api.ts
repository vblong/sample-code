// Image-to-video workflow (premium tier). The solver selects the style index, input
// image and quality switch at run time.
export const videoEditPremiumPrompt = {
  "27": {
    inputs: { image: "input.png" },
    class_type: "LoadImage",
    _meta: { title: "Load Input Image" },
  },
  "96": {
    inputs: {
      index: 0,
      value0: ["28", 0],
      value1: ["75", 0],
    },
    class_type: "easy anythingIndexSwitch",
    _meta: { title: "Style Switch" },
  },
  "28": {
    inputs: { String: "A smooth, natural camera move around the subject." },
    class_type: "String",
    _meta: { title: "Standard Motion Prompt" },
  },
  "75": {
    inputs: { String: "A cinematic camera move with soft studio lighting." },
    class_type: "String",
    _meta: { title: "Premium Motion Prompt" },
  },
  "61": {
    inputs: {
      select: 1,
      sel_mode: false,
      input: ["12", 0],
    },
    class_type: "ImpactInversedSwitch",
    _meta: { title: "Quality Switch" },
  },
  "12": {
    inputs: { String: "Standard quality render" },
    class_type: "String",
    _meta: { title: "Standard Quality" },
  },
  "64": {
    inputs: { model_name: "RealESRGAN_x4plus.pth" },
    class_type: "UpscaleModelLoader",
    _meta: { title: "Load Upscaler" },
  },
  "70": {
    inputs: { filename_prefix: "vui-ai/video", format: "video/h264-mp4", images: ["61", 0] },
    class_type: "VHS_VideoCombine",
    _meta: { title: "Save Video" },
  },
  "98": {
    inputs: { model: ["99", 0], positive: ["28", 0], negative: ["75", 0] },
    class_type: "KSamplerAdvanced",
    _meta: { title: "Sampler" },
  },
  "99": {
    inputs: { unet_name: "video_model.safetensors" },
    class_type: "UNETLoader",
    _meta: { title: "Load Video Model" },
  },
};
