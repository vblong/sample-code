import { fileURLToPath } from "url";
import path from "path";
import { OrderOptionType, OrderType } from "./modules/orders/orders.model.js";

export const _filename = fileURLToPath(import.meta.url);
export const _dirname_ = path.dirname(_filename);

export const STABLE_DIFFUSION_URL = "http://localhost:7860";
export const CIVITAI_URL = "https://civitai.com/api";
export const COMFYUI_URL = "http://localhost:8188";
export const API = {
  StableDiffusion: {
    txt2img: `${STABLE_DIFFUSION_URL}/sdapi/v1/txt2img`,
    img2img: `${STABLE_DIFFUSION_URL}/sdapi/v1/img2img`,
    faceswap_face: `${STABLE_DIFFUSION_URL}/faceswaplab/swap_face`,
    CurrentProgress: `${STABLE_DIFFUSION_URL}/sdapi/v1/progress?skip_current_image=false`,
    restartServer: `${STABLE_DIFFUSION_URL}/sdapi/v1/server-restart`, // TODO deprecated
    sam: {
      predict: `${STABLE_DIFFUSION_URL}/sam/sam-predict`,
      dilate: `${STABLE_DIFFUSION_URL}/sam/dilate-mask`,
    },
  },
  ComfyUI: {
    prompt: `${COMFYUI_URL}/prompt`,
    queue: `${COMFYUI_URL}/queue`,
    history: `${COMFYUI_URL}/history`,
    download: `${COMFYUI_URL}/view`,
    upload: `${COMFYUI_URL}/upload/image`,
  },
  CIVITAI: {
    GetImages: `${CIVITAI_URL}/v1/images`,
  },
};

export const CONSTS = {
  TXT2IMG_COST: 25,
  IMG2IMG_COST: 25,
  EDIT_COST: 25,
  EDIT_FREE_COST: 25,
  EDIT_PREVIEW_COST: 25,
  FACESWAP_IMG_BASIC_COST: 25,
  FACESWAP_IMG_PREMIUM_COST: 75,
  FACESWAP_IMG_PREMIUM_1024_COST: 125,
  IMG2IMG_PROMOTION: 25,
  IMG2VID_COST: 200,
  COST: {
    VIDEO: {
      TASK: {
        EDIT_STANDARD: 100,
        EDIT_STANDARD_PREMIUM: false,
        EDIT_ADVANCED: 100,
        EDIT_ADVANCED_PREMIUM: true,
      },
      OPTION: {
        QUALITY_480: 0,
        QUALITY_480_PREMIUM: false,
        QUALITY_720: 100,
        QUALITY_720_PREMIUM: true,
        DURATION_5_SEC: 0,
        DURATION_5_SEC_PREMIUM: false,
        DURATION_10_SEC: 50,
        DURATION_10_SEC_PREMIUM: true,
        OPTION_ASPECT_RATIO_1_1: 0,
        OPTION_ASPECT_RATIO_1_1_PREMIUM: false,
        OPTION_ASPECT_RATIO_16_9: 0,
        OPTION_ASPECT_RATIO_16_9_PREMIUM: false,
        OPTION_ASPECT_RATIO_9_16: 0,
        OPTION_ASPECT_RATIO_9_16_PREMIUM: false,
      },
    },
  },
  EDIT_VIDEO_STANDARD_COST: 50,
  EDIT_VIDEO_PREMIUM_COST: 125,
  VIDEO_480_COST: 0,
  VIDEO_720_COST: 75,
  IMAGE_DELETION_AFTER: 72, // hours
  SD_MODEL: {
    SD15: "",
    SDXL: "",
  },
  FACESWAP_MODEL: {
    upscaler: {
      realSR_BSRGAN_DFOWMFC: "003_realSR_BSRGAN_DFOWMFC_s64w8_SwinIR-L_x4_GAN",
    },
  },
  SAM: {
    SAM_MODEL: {
      samVitH: "sam_vit_h_4b8939.pth",
    },
    DINO_MODEL: {
      groundingDINOSwintTOGC: "GroundingDINO_SwinT_OGC (694MB)",
    },
  },
  STAGE2_RETRY_AFTER_MINUTES: 3,
  AMAZON_S3: {
    BUCKET_NAME: "vui-ai-storage",
  },
};

export const TaskCosts = [
  { type: OrderType.FACESWAP_TEXT_BASIC, premium: false, cost: 25 },
  { type: OrderType.FACESWAP_TEXT_PREMIUM, premium: true, cost: 125 },
  { type: OrderType.IMG2IMG, premium: false, cost: 25 },
  {
    type: OrderType.EDIT_VIDEO_FREE,
    premium: CONSTS.COST.VIDEO.TASK.EDIT_STANDARD_PREMIUM,
    cost: CONSTS.COST.VIDEO.TASK.EDIT_STANDARD,
  },
  {
    type: OrderType.EDIT_VIDEO_PREMIUM,
    premium: CONSTS.COST.VIDEO.TASK.EDIT_ADVANCED_PREMIUM,
    cost: CONSTS.COST.VIDEO.TASK.EDIT_ADVANCED,
  },
  { type: OrderType.IMG2VID, premium: true, cost: 250 },
  { type: OrderType.TXT2IMG, premium: false, cost: 25 },
  { type: OrderType.EDIT, premium: true, cost: 25 },
  { type: OrderType.EDIT_FREE, premium: false, cost: 25 },
  { type: OrderType.EDIT_PREVIEW, premium: false, cost: 25 },
];

export const TaskOptionCosts = [
  {
    type: OrderOptionType.VID_ASPECT_RATIO_16_9,
    premium: CONSTS.COST.VIDEO.OPTION.OPTION_ASPECT_RATIO_16_9_PREMIUM,
    cost: CONSTS.COST.VIDEO.OPTION.OPTION_ASPECT_RATIO_16_9,
  },
  {
    type: OrderOptionType.VID_ASPECT_RATIO_9_16,
    premium: CONSTS.COST.VIDEO.OPTION.OPTION_ASPECT_RATIO_9_16_PREMIUM,
    cost: CONSTS.COST.VIDEO.OPTION.OPTION_ASPECT_RATIO_9_16,
  },
  {
    type: OrderOptionType.VID_ASPECT_RATIO_1_1,
    premium: CONSTS.COST.VIDEO.OPTION.OPTION_ASPECT_RATIO_1_1_PREMIUM,
    cost: CONSTS.COST.VIDEO.OPTION.OPTION_ASPECT_RATIO_1_1,
  },
  {
    type: OrderOptionType.VID_DURATION_5_SEC,
    premium: CONSTS.COST.VIDEO.OPTION.DURATION_5_SEC_PREMIUM,
    cost: CONSTS.COST.VIDEO.OPTION.DURATION_5_SEC,
  },
  {
    type: OrderOptionType.VID_DURATION_10_SEC,
    premium: CONSTS.COST.VIDEO.OPTION.DURATION_10_SEC_PREMIUM,
    cost: CONSTS.COST.VIDEO.OPTION.DURATION_10_SEC,
  },
  {
    type: OrderOptionType.VID_RESOLUTION_480,
    premium: CONSTS.COST.VIDEO.OPTION.QUALITY_480_PREMIUM,
    cost: CONSTS.COST.VIDEO.OPTION.QUALITY_480,
  },
  {
    type: OrderOptionType.VID_RESOLUTION_720,
    premium: CONSTS.COST.VIDEO.OPTION.QUALITY_720_PREMIUM,
    cost: CONSTS.COST.VIDEO.OPTION.QUALITY_720,
  },
];

// Coin bundles live in the price_bundles table now; see src/modules/pricing.
