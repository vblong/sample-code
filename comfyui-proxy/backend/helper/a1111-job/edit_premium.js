import axios from "axios";
import { API, CONSTS } from "../../consts.js";
import { pool } from "../../db/db.js";
import { loadFile } from "../fileHelper.js";
import { saveBase64ImageAsJPG } from "../imageSaver.js";
import { changeJobStatus } from "../order-helper.js";
import { s3V3UploadFile } from "../s3.js";

export function editPremium(job) {
  const FIRST_PROMPT = "high quality photo, natural lighting, detailed";
  const { id, width, height } = job;
  changeJobStatus(id, "stage1");
  const options = JSON.parse(job.options);
  const finetune = options?.finetune ?? 0.5;
  const characters = options?.characters ?? [];
  const inputImg64 = loadFile(id, "input_image", "jpg");
  const maskImg64 = loadFile(id, "mask_image", "jpg");
  let prompt = FIRST_PROMPT;
  let negPrompt = "blurry, low quality, distorted";

  if (characters?.length) prompt += ", " + options?.characters.join(", ");

  const ownPrompt = options?.prompt ?? "";
  const ownNegPrompt = options?.negative_prompt ?? "";
  if (ownPrompt?.length) prompt = ownPrompt;
  if (ownNegPrompt?.length) negPrompt = ownNegPrompt;
  const payload = {
    init_images: [inputImg64],
    mask: maskImg64,
    prompt: prompt,
    negative_prompt: negPrompt,
    steps: 20,
    denoising_strength: 0.9,
    width: width,
    height: height,
    inpaint_full_res: false,
    sampler_name: "Euler a",
    sampler_index: "Euler a",
    scheduler: "Uniform",
    cfg_scale: 7.0,
    resize_mode: 1,
    seed: -1,
    override_settings: {
      sd_model_checkpoint: CONSTS.SD_MODEL.utopianPony,
    },
    inpainting_fill: 1,
    include_init_images: true,
  };
  axios
    .post(API.StableDiffusion.img2img, payload, { timeout: 1200000 })
    .then((response) => {
      console.log(`Order ${id} stage 1 done`);
      const image = response?.data?.images?.[0] ?? "";
      if (image?.length > 1) {
        let fileName = `${id}_output_image`;
        if (job?.type === "edit_preview") fileName = `${id}_preview_image`;
        saveBase64ImageAsJPG(image, fileName);
      }
    })
    .catch((error) => {
      console.error("Error (edit 1):", error.message);
      if (
        error?.response?.data?.errors === "'str' object has no attribute 'mode'"
      ) {
        changeJobStatus(id, "decline");
      } else if (
        error?.response?.data?.errors?.includes("CUDA out of memory")
      ) {
        changeJobStatus(id, "decline");
      } else {
        changeJobStatus(id, "open");
      }
    });
}

export async function finetune(job) {
  const FIRST_PROMPT = "high quality photo, natural lighting, detailed";
  const { id, width, height } = job;
  const options = JSON.parse(job.options);
  const finetune = options?.finetune ?? 0.25;
  const characters = options?.characters ?? [];
  let sdModel = null;
  const inputImg64 = loadFile(id, "output_image", "jpg");
  const maskImg64 = loadFile(id, "mask_image", "jpg");
  if (inputImg64 === null || maskImg64 === null) return;

  if (finetune === 0.0) {
    console.log("Finetuning is 0.0, complete!");
    changeJobStatus(id, "offer");
    return;
  }
  changeJobStatus(id, "stage2");
  let prompt = FIRST_PROMPT;
  let negPrompt = "blurry, low quality, distorted";

  if ("model" in options) {
    const [models] = await pool.execute(`SELECT * FROM model WHERE id = ?`, [
      options?.model,
    ]);
    if (models?.length) sdModel = models?.[0];
  }
  if (characters?.length) prompt += ", " + options?.characters.join(", ");

  const ownPrompt = options?.prompt ?? "";
  const ownNegPrompt = options?.ownNegPrompt ?? "";
  if (ownPrompt?.length) prompt = ownPrompt;
  if (ownNegPrompt?.length) negPrompt = ownNegPrompt;

  const payload = {
    init_images: [inputImg64],
    mask: maskImg64,
    prompt: `${sdModel?.initialPrompt}, ${prompt}`,
    negative_prompt: `${sdModel?.initialNegPrompt}, ${negPrompt}`,
    steps: 20,
    denoising_strength: finetune,
    width: width,
    height: height,
    inpaint_full_res: false,
    sampler_name: sdModel?.samplerName ?? "Euler a",
    sampler_index: sdModel?.samplerIndex ?? "Euler a",
    scheduler: sdModel?.samplerIndex ?? "Uniform",
    cfg_scale: 6.0,
    resize_mode: 1,
    seed: -1,
    inpainting_fill: 1,
    override_settings: {
      sd_model_checkpoint: sdModel?.name ?? CONSTS.SD_MODEL.iniverseMix5_1,
    },
    include_init_images: true,
  };
  axios
    .post(API.StableDiffusion.img2img, payload, { timeout: 1200000 })
    .then((response) => {
      console.log(`Order ${id} stage 2 done`);
      const image = response?.data?.images?.[0] ?? "";
      if (image?.length > 1) {
        const fileName = `${id}_output_image`;
        saveBase64ImageAsJPG(image, fileName).then(() =>
          s3V3UploadFile(`${fileName}.jpg`, "vui-ai-storage"),
        );
        changeJobStatus(id, "offer");
      }
    })
    .catch((error) => {
      console.error("Error (finetune):", error.message);
      if (
        error?.response?.data?.errors === "'str' object has no attribute 'mode'"
      ) {
        changeJobStatus(id, "decline");
      } else if (
        error?.response?.data?.errors?.includes("CUDA out of memory")
      ) {
        changeJobStatus(id, "decline");
      } else {
        changeJobStatus(id, "stage1");
      }
    });
}
