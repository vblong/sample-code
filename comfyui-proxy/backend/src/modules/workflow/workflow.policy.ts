import { customLoaderKind, isCustomNodeClass } from "./node-class-registry.js";
import { FileParamType } from "./workflow.types.js";

// Node classes that stored workflows may use. ComfyUI executes whatever graph it is
// given, so anything outside this list is rejected when a workflow is saved.
// Admins can allow more classes in the app (table workflow_node_classes, see
// node-class.service.ts), and APP_COMFY_EXTRA_NODE_CLASSES (comma separated) adds some from the
// environment. This list is the base that always applies.
const ALLOWED_NODE_CLASSES = new Set([
    "AILab_MaskCombiner",
    "Any Switch (rgthree)",
    "ApplyInstantID",
    "BasicScheduler",
    "BatchImagesNode",
    "CheckpointLoaderSimple",
    "CLIPLoader",
    "CLIPTextEncode",
    "ControlNetApplyAdvanced",
    "ControlNetLoader",
    "easy anythingIndexSwitch",
    "easy cleanGpuUsed",
    "easy clearCacheAll",
    "EmptyLatentImage",
    "FaceKeypointsPreprocessor",
    "ImageBlur",
    "ImageResizeKJv2",
    "ImageScale",
    "ImageToMask",
    "ImageUpscaleWithModel",
    "ImpactInversedSwitch",
    "InpaintModelConditioning",
    "InstantIDFaceAnalysis",
    "InstantIDModelLoader",
    "Int",
    "KSampler",
    "KSamplerAdvanced",
    "KSamplerSelect",
    "LoadImage",
    "LoadImageMask",
    "LoadAudio",
    "LoadVideo",
    "VHS_LoadVideo",
    "VHS_LoadAudioUpload",
    "LoraLoader",
    "LoraLoaderModelOnly",
    "Lora Loader Stack (rgthree)",
    "MaskPreview",
    "MaskToImage",
    "ModelSamplingSD3",
    "mxSlider",
    "PathchSageAttentionKJ",
    "PlaySound|pysssss",
    "PreviewImage",
    "PrimitiveBoolean",
    "RIFE VFI",
    "SAM3Segment",
    "SamplerCustom",
    "SaveImage",
    "Seed (rgthree)",
    "ShowText|pysssss",
    "SimpleMath+",
    "SplitSigmas",
    "String",
    "StringConcatenate",
    "Text Multiline",
    "UNETLoader",
    "UpscaleModelLoader",
    "VAEDecode",
    "VAEEncodeForInpaint",
    "VAELoader",
    "VHS_VideoCombine",
    "WanImageToVideo",
    "Zoe_DepthAnythingPreprocessor",
    "VHS_SelectImages",
    "VHS_LoadVideo",
]);

export const KNOWN_CONTEXT_PROVIDERS = ["order-datas"];

// Uploaded files: the extension is always derived from the detected content, never
// from the name the client sent, and is checked again when a param value is accepted.
// maxBytes is what one uploaded file may weigh. Images are resized by the frontend to at
// most 1024x1024, so MAX_IMAGE_SIDE only guards against a client that skips that step.
export const FILE_KINDS: Record<
    FileParamType,
    { extensions: string[]; loaders: string[]; maxBytes: number }
> = {
    image: {
        extensions: ["jpg", "jpeg", "png", "webp"],
        loaders: ["LoadImage", "LoadImageMask"],
        maxBytes: 10 * 1024 * 1024,
    },
    video: {
        extensions: ["mp4", "webm", "mov"],
        loaders: ["LoadVideo", "VHS_LoadVideo"],
        maxBytes: 10 * 1024 * 1024,
    },
    audio: {
        extensions: ["mp3", "wav", "flac", "ogg", "m4a"],
        loaders: ["LoadAudio", "VHS_LoadAudioUpload"],
        maxBytes: 10 * 1024 * 1024,
    },
};

export const MAX_IMAGE_SIDE = 2048;

export function hasAllowedExtension(kind: FileParamType, fileName: string) {
    const extension = fileName.split(".").pop()?.toLowerCase() ?? "";
    return FILE_KINDS[kind].extensions.includes(extension);
}

// Nodes allowed through APP_COMFY_EXTRA_NODE_CLASSES count as loaders for every kind, so a
// custom loader node can be used without a code change. Classes allowed in the app (see
// node-class-registry.ts) count as loaders only of the kind they were given.
export function isFileLoaderClass(kind: FileParamType, classType: string) {
    return (
        FILE_KINDS[kind].loaders.includes(classType) ||
        extraNodeClasses().includes(classType) ||
        customLoaderKind(classType) === kind
    );
}

export function extraNodeClasses() {
    return (process.env.APP_COMFY_EXTRA_NODE_CLASSES ?? "")
        .split(",")
        .map((c) => c.trim())
        .filter(Boolean);
}

// Allowed by the code or by the environment, so it cannot be added or removed in the app.
export function isFixedNodeClass(classType: string): boolean {
    return ALLOWED_NODE_CLASSES.has(classType) || extraNodeClasses().includes(classType);
}

export const builtInNodeClasses = (): string[] => [...ALLOWED_NODE_CLASSES].sort();

export function isNodeClassAllowed(classType: string): boolean {
    return isFixedNodeClass(classType) || isCustomNodeClass(classType);
}

// A free-text user value must never choose a model, file or path, so params
// bound to these inputs have to be enums (or server-controlled).
export function isRestrictedInputField(field: string): boolean {
    return (
        /(_name|_path)$/.test(field) ||
        ["image", "filename_prefix", "path", "file", "video", "audio"].includes(field)
    );
}
