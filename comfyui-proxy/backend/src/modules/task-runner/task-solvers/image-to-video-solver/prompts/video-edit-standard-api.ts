// Image-to-video workflow (standard tier). The solver injects the input image and
// quality switch at run time.
export const videoEditStandardPrompt = {
  "310": {
    inputs: { image: "input.png" },
    class_type: "LoadImage",
    _meta: { title: "Load Input Image" },
  },
  "311": {
    inputs: { String: "A smooth, natural camera move around the subject." },
    class_type: "String",
    _meta: { title: "Motion Prompt" },
  },
  "347": {
    inputs: {
      select: 1,
      sel_mode: false,
      input: ["293", 0],
    },
    class_type: "ImpactInversedSwitch",
    _meta: { title: "Quality Switch" },
  },
  "293": {
    inputs: { String: "Standard quality render" },
    class_type: "String",
    _meta: { title: "Standard Quality" },
  },
  "301": {
    inputs: { text: ["311", 0], clip: ["296", 1] },
    class_type: "CLIPTextEncode",
    _meta: { title: "Negative Conditioning" },
  },
  "298": {
    inputs: { text: ["311", 0], clip: ["296", 1] },
    class_type: "CLIPTextEncode",
    _meta: { title: "Positive Conditioning" },
  },
  "296": {
    inputs: { clip_name: "text_encoder.safetensors" },
    class_type: "CLIPLoader",
    _meta: { title: "Load Text Encoder" },
  },
  "282": {
    inputs: { unet_name: "video_model.safetensors" },
    class_type: "UNETLoader",
    _meta: { title: "Load Video Model" },
  },
  "345": {
    inputs: { filename_prefix: "vui-ai/video", format: "video/h264-mp4", images: ["347", 0] },
    class_type: "VHS_VideoCombine",
    _meta: { title: "Save Video" },
  },
};
