import axios from "axios";
import { API, CONSTS } from "../../consts.js";
import { loadFile } from "../fileHelper.js";
import { saveBase64ImageAsJPG } from "../imageSaver.js";
import { changeJobStatus } from "../order-helper.js";
import { s3V3UploadFile } from "../s3.js";

export function editFree(job) {
  const FIRST_PROMPT = "high quality photo, natural lighting, detailed";
  const { id, width, height } = job;
  changeJobStatus(id, "stage1");
  const inputImg64 = loadFile(id, "input_image", "jpg");
  const maskImg64 = loadFile(id, "mask_image", "jpg");
  let prompt = FIRST_PROMPT;

  const payload = {
    init_images: [inputImg64],
    mask: maskImg64,
    prompt: prompt,
    negative_prompt: "",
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
        const fileName = `${id}_output_image`;
        saveBase64ImageAsJPG(image, fileName).then(() =>
          s3V3UploadFile(`${fileName}.jpg`, "vui-ai-storage")
        );
      }
    })
    .catch((error) => {
      console.error("Error (edit basic img2img):", error.message);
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
