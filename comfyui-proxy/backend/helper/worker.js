import axios from "axios";
import fs from "fs";
import path from "path";
import { API, CONSTS } from "../consts.js";
import { pool } from "../db/db.js";
import { diManager } from "../main.js";
import { OrderType } from "../modules/orders/orders.model.js";
import { DiToken } from "../src/modules/core/dependency-injector/service-token.js";
import { updateProgress } from "./order-helper-v1.js";

// Function to check the database
export async function getOpenJobs() {
  return new Promise(async (resolve, reject) => {
    try {
      // Query to check if there are rows with status 'stage2'
      const [rowsStage2] = await pool.execute(
        "SELECT * FROM orders WHERE status = 'stage2' LIMIT 1",
      );
      if (rowsStage2.length > 0) {
        const job = rowsStage2[0];
        const updatedAt = new Date(job.updatedAt);
        const now = new Date();
        const diffInMs = now - updatedAt;
        const diffInMinutes = diffInMs / (1000 * 60);
        const TRIGGER_MINUTES = CONSTS.STAGE2_RETRY_AFTER_MINUTES;
        if (diffInMinutes > TRIGGER_MINUTES) {
          console.log(
            `More than ${TRIGGER_MINUTES} minutes have passed. Decline job`,
          );
          changeJobStatus(job?.id, "decline");
        } else {
          console.log(`Less than ${TRIGGER_MINUTES} minutes have passed.`);
          console.log("Rows with status 'stage2' exist. Doing nothing.");
        }
        resolve(null);
        return null; // Do nothing if rows with status 'stage2' exist
      }

      // Query to get the earliest row with status 'stage1'
      const [rowsStage1] = await pool.execute(
        "SELECT * FROM orders WHERE status = 'stage1' ORDER BY createdAt ASC LIMIT 1",
      );

      if (rowsStage1.length > 0) {
        resolve(rowsStage1[0]);
        return rowsStage1[0]; // Return the earliest row with status 'stage1'
      }

      // Query to get the earliest row with status 'open'
      const [rowsOpen] = await pool.execute(
        "SELECT * FROM orders WHERE status = 'open' ORDER BY createdAt ASC LIMIT 1",
      );

      if (rowsOpen.length > 0) {
        resolve(rowsOpen[0]);
        return rowsOpen[0]; // Return the earliest row with status 'open'
      }

      // If no matching rows are found
      console.log("No matching orders found.");
      resolve(null);
      return null;
    } catch (error) {
      console.error("Error querying the database:", error.message);
      resolve(null);
    }
  });
}

export async function doJob(job) {
  // Migration phase
  const comfyQueueTypes = [
    OrderType.TXT2IMG,
    OrderType.EDIT,
    OrderType.EDIT_FREE,
    OrderType.EDIT_PREVIEW,
    OrderType.FACESWAP_TEXT_BASIC,
    OrderType.FACESWAP_TEXT_PREMIUM,
    OrderType.EDIT_VIDEO_FREE,
    OrderType.EDIT_VIDEO_PREMIUM,
    OrderType.IMG2VID,
    OrderType.TASK,
  ];
  if (comfyQueueTypes.includes(job?.type)) {
    try {
      console.log("Checking Comfy Status");
      const comfyService = diManager.get(DiToken.ComfyUI);
      const queue = await comfyService.getQueue();
      if (queue?.queue_running?.length) {
        console.log("Comfy is running a task... wait");
        return;
      }
    } catch (err) {
      console.error("Get comfy status error", err);
    }
  } else {
    const currentProgress = await getA1111Progress();
    console.log("Asking for progress A1111", currentProgress);
    if (currentProgress?.progress !== 0.0) {
      console.log("Progress is being made... wait");
      updateProgress(job, currentProgress?.progress ?? 0);
      return;
    }
  }

  const JOB_TYPE = job?.type ?? "txt2img";
  switch (JOB_TYPE) {
    case "edit":
    case "edit_preview":
    case "edit_free":
      doEdit(job);
      return;
    case "faceswap_text_basic":
    case "faceswap_text_premium":
      doFaceSwap(job);
      return;
    case "faceswap_img": // Future feature
    case "txt2img":
    default:
      runTask(job);
      return;
  }
}

async function doEdit(job) {
  const editSolver = diManager.get(DiToken.EditSolver);
  await editSolver.run(job);
}

async function doFaceSwap(job) {
  const faceSwapSolver = diManager.get(DiToken.FaceSwapSolver);
  await faceSwapSolver.run(job);
}

// Image generation
async function runTask(job) {
  try {
    const taskRunnerService = diManager.get(DiToken.TaskRunner);
    await taskRunnerService.runTaskByOrderId(job?.id);
  } catch (err) {
    // doJob does not wait for this, so an error here would be an unhandled rejection
    console.error(`Running order ${job?.id} failed`, err?.message ?? err);
  }
}

async function changeJobStatus(orderId, newStatus) {
  try {
    // Query to update the 'status' column
    const query = "UPDATE orders SET status = ? WHERE id = ?";
    const [result] = await pool.execute(query, [newStatus, orderId]);

    console.log(`Rows affected: ${result.affectedRows}`);
    return result.affectedRows > 0;
  } catch (error) {
    console.error("Error updating order status:", error.message);
    throw error;
  }
}

// Function to read an image and convert it to Base64
function imageToBase64(filePath) {
  if (fs.existsSync(filePath)) {
    const imageBuffer = fs.readFileSync(filePath); // Read the file into a buffer
    return imageBuffer.toString("base64");
  } else {
    throw new Error("File not found");
  }
}

function loadFile(id, type, extension = "png") {
  try {
    const projectRoot = process.cwd();
    const uploadsDir = path.join(projectRoot, "./uploads");
    const fileName = `${id}_${type}.${extension}`;
    const image64 = imageToBase64(path.join(uploadsDir, fileName));
    return image64;
  } catch (error) {
    console.error(error.message);
    return null;
  }
}

export function getA1111Progress() {
  return new Promise((resolve, reject) => {
    axios
      .get(API.StableDiffusion.CurrentProgress, { timeout: 1200000 })
      .then((response) => {
        resolve(response?.data);
      })
      .catch((error) => {
        console.error("Error (A1111 Progress):", error.message);
        resolve(null);
      });
  });
}
