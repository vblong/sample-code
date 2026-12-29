import axios from "axios";
import { loadFile } from "../fileHelper.js";
import { API, CONSTS } from "../../consts.js";
import { saveBase64Image, saveBase64ImageAsJPG } from "../imageSaver.js";
import { updateOptions } from "../order-helper-v1.js";
import { s3V3UploadFile } from "../s3.js";

export async function doSAM(job) {
  const { id } = job;
  const inputImage64 = loadFile(id, "input_image", "jpg");
  const payload = {
    sam_model_name: CONSTS.SAM.SAM_MODEL.samVitH,
    input_image: inputImage64,
    sam_positive_points: [],
    sam_negative_points: [],
    dino_enabled: true,
    dino_model_name: CONSTS.SAM.DINO_MODEL.groundingDINOSwintTOGC,
    dino_text_prompt: "person. face. object. background.",
    dino_box_threshold: 0.3,
    dino_preview_checkbox: false,
    dino_preview_boxes_selection: [0],
  };
  const currentOption = JSON.parse(job?.options) ?? {};
  let newOption = {
    ...currentOption,
    sam: "running",
  };
  updateOptions(id, newOption);
  axios
    .post(API.StableDiffusion.sam.predict, payload, { timeout: 1200000 })
    .then((response) => {
      console.log(`Order ${id} SAM predicted`);
      const result = response?.data;
      const numOfPredictions = result?.masks?.length;
      if (numOfPredictions) {
        const mask = result?.masks?.[numOfPredictions - 1];
        console.log("Dilating 30....");
        axios
          .post(
            API.StableDiffusion.sam.dilate,
            {
              input_image: inputImage64,
              mask: mask,
              dilate_amount: 30,
            },
            { timeout: 1200000 }
          )
          .then((response) => {
            if (response?.data?.mask) {
              const mask = response?.data?.mask;
              const fileName = `${id}_mask_image`;
              saveBase64ImageAsJPG(mask, fileName).then(() =>
                s3V3UploadFile(`${fileName}.jpg`, "vui-ai-storage")
              );
              newOption = {
                ...currentOption,
                sam: "done",
              };
              updateOptions(id, newOption);
            }
          })
          .catch((error) => {
            console.error("Error (SAM Dilate):", error.message);
            console.log("full error", error);
            newOption = {
              ...currentOption,
              sam: "done",
            };
            updateOptions(id, newOption);
          });
      } else {
        newOption = {
          ...currentOption,
          sam: "done",
        };
        updateOptions(id, newOption);
      }
    })
    .catch((error) => {
      console.error("Error (SAM Predict):", error.message);
      console.log(error);
      newOption = {
        ...currentOption,
        sam: "done",
      };
      updateOptions(id, newOption);
    });
}
