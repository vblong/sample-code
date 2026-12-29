import { imageToBase64 } from "./imageHelper.js";
import path from "node:path";

export function loadFile(id: string, type: string, extension: string) {
  if (!extension?.length) {
    throw new Error(`Could not load file ${id} file extension is missing`);
  }
  try {
    const projectRoot = process.cwd();
    const uploadsDir = path.join(projectRoot, "./uploads");
    const fileName = `${id}_${type}.${extension}`;
    const image64 = imageToBase64(path.join(uploadsDir, fileName));
    return image64;
  } catch (error: any) {
    console.error(error.message);
    return null;
  }
}

export function getRootFolder() {
  const projectRoot = process.cwd();
  return path.join(projectRoot, "/");
}

export function getUploadFolder() {
  return getRootFolder() + "uploads";
}
