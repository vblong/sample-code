import path from "path";
import sharp from "sharp";
import { getUploadFolder } from "../fileHelper.js";
import { changeJobStatus } from "../order-helper.js";
import { saveBase64ImageAsJPG } from "../imageSaver.js";
import { s3V3UploadFile } from "../s3.js";

export async function blurImage(job) {
  console.log("blurring image", job);
  const BLUR_LEVEL = 10;
  const id = job?.id;
  const uploadsDir = getUploadFolder();
  const inputFileName = `${job?.id}_preview_image.jpg`;
  sharp(path.join(uploadsDir, inputFileName))
    .blur(BLUR_LEVEL)
    .toFile(`${getUploadFolder()}/${job?.id}_output_image.jpg`)
    .then(() => {
      console.log("Blurry image jpg created!");
      changeJobStatus(id, "offer");
      s3V3UploadFile(`${job?.id}_output_image.jpg`, "vui-ai-storage");
    })
    .catch((err) => {
      console.log("ERROR WHILE BLURRING IMAGE");
      console.error(err);
      changeJobStatus(id, "stage1");
    });
}
