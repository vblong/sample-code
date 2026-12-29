import axios from "axios";
import { changeJobStatus } from "../order-helper.js";
import { _dirname_, API, CONSTS } from "../../consts.js";
import path from "path";
import { saveBase64Image, saveBase64ImageAsJPG } from "../imageSaver.js";
import { imageToBase64 } from "../imageHelper.js";
import { pool } from "../../db/db.js";
import { s3V3UploadFile } from "../s3.js";

function loadFile(id, type, extension) {
  try {
    const projectRoot = process.cwd();
    const uploadsDir = path.join(projectRoot, "/uploads");
    const fileName = `${id}_${type}.${extension}`;
    const image64 = imageToBase64(path.join(uploadsDir, fileName));
    return image64;
  } catch (error) {
    console.error(error.message);
    return null;
  }
}

export async function doFaceswapTextPremium(job) {
  if (job?.status === "open") {
    generate(job);
  } else if (job?.status === "stage1") {
    const outputImg64 = loadFile(job?.id, "output_image", "jpg");
    if (outputImg64 === null) {
      console.log(
        `6 Job ${job?.id} has status stage1 but A111 does not progress or has finished progressed but no image has been outputed. Re-run...`,
      );
      generate(job);
    } else {
      console.log(
        `Job ${job?.id} has status stage1 and has finished progress. Run faceswap (premium)...`,
      );
      faceswapPremium(job);
    }
  }
}

async function generate(job) {
  let POS_PROMPT =
    "score_8, score_9, photography, photo realistic, highly details, masterpiece, best quality, very aesthetic, realistic, (((looking at viewer)))";
  let NEG_PROMPT = "";
  const { id, width, height } = job;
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
  let modelCheckpoint =
    width === 1024 ? CONSTS.SD_MODEL.realCartoonPony : CONSTS.SD_MODEL.majixMix;
  if (options?.modelCheckpoint) {
    if (options?.modelCheckpoint in CONSTS.SD_MODEL) {
      console.log(
        "Using model from options",
        CONSTS.SD_MODEL[options?.modelCheckpoint],
      );
      modelCheckpoint = CONSTS.SD_MODEL[options?.modelCheckpoint];
    } else {
      console.log(`Can't use model ${options?.modelCheckpoint} in options`);
    }
  }

  if (characters?.length) POS_PROMPT += ", " + options?.characters.join(", ");

  if (options?.prompt?.length) POS_PROMPT = options?.prompt;
  if (options?.negative_prompt?.length) NEG_PROMPT = options?.negative_prompt;

  const payload = {
    prompt: `${sdModel?.initialPrompt}, ${POS_PROMPT}`,
    negative_prompt: `${sdModel?.initialNegPrompt}, ${NEG_PROMPT}`,
    sampler_name: sdModel?.samplerName ?? "Euler a",
    scheduler: sdModel?.samplerIndex ?? "Uniform",
    steps: 20,
    cfg_scale: 7,
    height: sdModel?.maxSize ?? width,
    width: sdModel?.maxSize ?? height,
    seed: -1,
    override_settings: {
      // sd_model_checkpoint: modelCheckpoint,
      sd_model_checkpoint: sdModel?.name ?? CONSTS?.SD_MODEL.majixMix,
    },
    // enable_hr: width === 1024 && height === 1024,
    enable_hr: sdModel?.maxSize === 512,
    denoising_strength: 0.7,
    firstphase_width: sdModel?.maxSize ?? width,
    firstphase_height: sdModel?.maxSize ?? height,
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
        saveBase64ImageAsJPG(image, fileName);
      }
    })
    .catch((error) => {
      console.error("Error faceswap_txt_premium_stage1:", error.message);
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
function faceswapPremium(job) {
  const { id, width, height } = job;
  changeJobStatus(id, "stage2");
  // const options = JSON.parse(job.options);
  const inputImg64 = loadFile(id, "output_image", "jpg");
  const faceImg64 = loadFile(id, "face_image", "jpg");
  const payload = {
    image: inputImg64,
    units: [
      {
        source_img: faceImg64,
        source_face: null,
        batch_images: null,
        blend_faces: true,
        same_gender: true,
        sort_by_size: true,
        check_similarity: false,
        compute_similarity: false,
        min_sim: 0,
        min_ref_sim: 0,
        faces_index: [0],
        reference_face_index: 0,
        pre_inpainting: {
          inpainting_denoising_strengh: 0.65,
          inpainting_prompt: "Portrait of a [gender]",
          inpainting_negative_prompt: "",
          inpainting_steps: 50,
          inpainting_sampler: "DPM++ 2M",
          inpainting_model: "Current",
          inpainting_seed: -1,
        },
        swapping_options: {
          face_restorer_name: "CodeFormer",
          restorer_visibility: 1,
          codeformer_weight: 1,
          upscaler_name: "003_realSR_BSRGAN_DFOWMFC_s64w8_SwinIR-L_x4_GAN",
          improved_mask: true,
          color_corrections: true,
          sharpen: true,
          erosion_factor: 1,
        },
        post_inpainting: {
          inpainting_denoising_strengh: 0.1,
          inpainting_prompt: "Portrait of a [gender]",
          inpainting_negative_prompt: "",
          inpainting_steps: 20,
          inpainting_sampler: "DPM++ 2M",
          inpainting_model: "Current",
          inpainting_seed: -1,
        },
      },
    ],
    postprocessing: null,
  };
  axios
    .post(API.StableDiffusion.faceswap_face, payload, { timeout: 1200000 })
    .then((response) => {
      console.log(`Order ${id} stage 2 done`);
      const image = response?.data?.images?.[0] ?? "";
      if (image?.length > 1) {
        const fileName = `${id}_output_image`;
        saveBase64ImageAsJPG(image, fileName).then(() =>
          s3V3UploadFile(`${fileName}.jpg`, "vui-ai-storage"),
        );
        console.log(
          'Faceswap premium finished. Image generated and uploaded, changing order status to "offer"',
        );
        changeJobStatus(id, "offer");
      }
    })
    .catch((error) => {
      console.error("Error faceswap_txt_premium_stage2:", error.message);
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
