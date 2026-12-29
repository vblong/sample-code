import axios from "axios";
import { changeJobStatus, declineJob } from "../order-helper.js";
import { _dirname_, API } from "../../consts.js";
import path from "path";
import { saveBase64Image, saveBase64ImageAsJPG } from "../imageSaver.js";
import { imageToBase64 } from "../imageHelper.js";
import { s3V3UploadFile } from "../s3.js";

function loadFile(id, type, extension) {
  try {
    const projectRoot = process.cwd();
    // const uploadsDir = path.join(_dirname_, "./uploads");
    const uploadsDir = path.join(projectRoot, "/uploads");
    const fileName = `${id}_${type}.${extension}`;
    const image64 = imageToBase64(path.join(uploadsDir, fileName));

    return image64;
  } catch (error) {
    console.error(error.message);
    return null;
  }
}

export async function doFaceswapTextBasic(job) {
  if (job?.status === "open") {
    generate(job);
  } else if (job?.status === "stage1") {
    const outputImg64 = loadFile(job?.id, "output_image", "jpg");
    if (outputImg64 === null) {
      console.log(
        `5 Job ${job?.id} has status stage1 but A111 does not progress or has finished progressed but no image has been outputed. Re-run...`,
      );
      generate(job);
    } else {
      console.log(
        `Job ${job?.id} has status stage1 and has finished progress. Run faceswap...`,
      );
      faceswapBasic(job);
    }
  }
}

function generate(job) {
  const POS_PROMPT = "portrait of a woman, looking at viewer";
  const NEG_PROMPT =
    "ugly, deformed, noisy, blurry, low contrast, text, 3d, cgi, render, anime, open mouth, big forehead, long neck, (worst quality:2),(low quality:2),(normal quality:2),lowres,watermark";
  const { id } = job;
  changeJobStatus(id, "stage1");
  const payload = {
    prompt: POS_PROMPT,
    negative_prompt: NEG_PROMPT,
    sampler_name: "DPM++ 2M",
    scheduler: "Automatic",
    steps: 20,
    cfg_scale: 7,
    height: 512,
    width: 512,
    seed: -1,
    override_settings: {
      sd_model_checkpoint: "majicmixRealistic_v7",
    },
    enable_hr: false,
    denoising_strength: 0.7,
    firstphase_width: 512,
    firstphase_height: 512,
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
      console.error("Error faceswap_txt_basic_stage1:", error.message);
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
function faceswapBasic(job) {
  const { id, width, height } = job;
  changeJobStatus(id, "stage2");
  const options = JSON.parse(job.options);
  const inputImg64 = loadFile(id, "output_image", "jpg");
  const faceImg64 = loadFile(id, "face_image", "jpg");
  const payload = {
    image: inputImg64,
    units: [
      {
        source_img: faceImg64,
        source_face: null,
        batch_images: null,
        blend_faces: false,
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
        changeJobStatus(id, "offer");
      }
    })
    .catch((error) => {
      const a1111Error = error?.response?.data?.errors ?? "";
      console.error("Error faceswap_txt_basic_stage2:", error.message);
      if (
        error?.response?.data?.errors === "'str' object has no attribute 'mode'"
      ) {
        changeJobStatus(id, "decline");
      } else if (a1111Error === "'NoneType' object is not iterable") {
        console.log("gonna decline");
        declineJob(id, "Could not find face");
      } else if (
        error?.response?.data?.errors?.includes("CUDA out of memory")
      ) {
        changeJobStatus(id, "decline");
      } else {
        changeJobStatus(id, "open");
      }
    });
}
