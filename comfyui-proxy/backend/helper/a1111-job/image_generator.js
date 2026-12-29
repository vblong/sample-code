import axios from "axios";
import { API, CONSTS } from "../../consts.js";
import { saveBase64Image, saveBase64ImageAsJPG } from "../imageSaver.js";
import { changeJobStatus } from "../order-helper.js";
import { pool } from "../../db/db.js";
import { s3V3UploadFile } from "../s3.js";

export async function generate(job) {
  const { id } = job;
  changeJobStatus(id, "stage1");
  const options = JSON.parse(job.options);
  const characters = options?.characters ?? [];

  let sdModel = null;
  if ("model" in options) {
    const [models] = await pool.execute(`SELECT * FROM model WHERE id = ?`, [
      options?.model,
    ]);
    if (models?.length) sdModel = models?.[0];
  }

  let POSITIVE_PROMPT =
    "photography, photo realistic, highly details, masterpiece, best quality, very aesthetic, realistic";
  let NEGATIVE_PROMPT =
    "score_5, score_4, score_3, score_2, score_1, worst quality, low quality, displeasing, low quality, badhand, ugly, ugly face, text, watermark, malformed, extra limbs, text, watermark, signature, error, greyscale, monochrome, (((physically-uncommon))), deformed iris";
  if (characters?.length)
    POSITIVE_PROMPT += ", " + options?.characters.join(", ");

  if (options?.prompt?.length) POSITIVE_PROMPT = options?.prompt;
  if (options?.negative_prompt?.length)
    NEGATIVE_PROMPT = options?.negative_prompt;

  const payload = {
    prompt: `${sdModel?.initialPrompt}, ${POSITIVE_PROMPT}`,
    negative_prompt: `${sdModel?.initialNegPrompt}, ${NEGATIVE_PROMPT}`,
    sampler_name: sdModel?.samplerName ?? "Euler a",
    scheduler: sdModel?.samplerIndex ?? "Uniform",
    steps: 20,
    cfg_scale: 7,
    height: 512,
    width: 512,
    seed: -1,
    override_settings: {
      sd_model_checkpoint: sdModel?.name ?? CONSTS.SD_MODEL.majixMix,
    },
    enable_hr: sdModel?.maxSize === 512,
    denoising_strength: 0.7,
    firstphase_width: sdModel?.maxSize ?? 512,
    firstphase_height: sdModel?.maxSize ?? 512,
    hr_scale: 2,
    hr_upscaler: "Latent",
    hr_second_pass_steps: 0,
    hr_resize_x: 1024,
    hr_resize_y: 1024,
  };
  axios
    .post(API.StableDiffusion.txt2img, payload, { timeout: 1200000 })
    .then((response) => {
      console.log(`Order ${id} stage 1 done`);
      const image = response?.data?.images?.[0] ?? "";
      if (image?.length > 1) {
        const fileName = `${id}_output_image`;
        saveBase64ImageAsJPG(image, fileName).then(() =>
          s3V3UploadFile(`${fileName}.jpg`, "vui-ai-storage")
        );
      }
    })
    .catch((error) => {
      console.error("Error (Generate 1):", error.message);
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
