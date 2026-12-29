import fs from "node:fs";
import sharp from "sharp";

// Function to read an image and convert it to Base64
export function imageToBase64(filePath: string) {
  if (fs.existsSync(filePath)) {
    const imageBuffer = fs.readFileSync(filePath); // Read the file into a buffer
    return imageBuffer.toString("base64");
  } else {
    throw new Error("File not found");
  }
}
export async function isAllBlack(base64: string): Promise<boolean> {
  // Remove optional data URL prefix:
  // data:image/jpeg;base64,...
  const cleanBase64 = base64.replace(/^data:image\/\w+;base64,/, "");

  const buffer = Buffer.from(cleanBase64, "base64");

  const { data, info } = await sharp(buffer)
    .removeAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });

  const channels = info.channels; // Usually 3 = RGB

  for (let i = 0; i < data.length; i += channels) {
    const r = data[i];
    const g = data[i + 1];
    const b = data[i + 2];

    if (r !== 0 || g !== 0 || b !== 0) {
      return false;
    }
  }

  return true;
}
