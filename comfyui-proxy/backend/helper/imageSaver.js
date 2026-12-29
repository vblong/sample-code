import fs from "fs";
import path from "path";
import sharp from "sharp";

// Function to save Base64 image to a file
export function saveBase64Image(base64String, fileName) {
  const folderPath = "./uploads";
  const filePath = path.join(folderPath, `${fileName}.png`);

  // Ensure the uploads folder exists
  if (!fs.existsSync(folderPath)) {
    fs.mkdirSync(folderPath, { recursive: true });
  }

  // Extract the Base64 data (remove the metadata prefix if present)
  const base64Data = base64String.replace(/^data:image\/png;base64,/, "");

  // Write the Base64 data to a .png file
  fs.writeFileSync(filePath, base64Data, { encoding: "base64" });

  console.log(`Image saved as ${filePath}`);
  return filePath;
}

export async function saveBase64ImageAsJPG(base64String, fileName) {
  const folderPath = "./uploads";
  const filePath = path.join(folderPath, `${fileName}.jpg`);

  // Ensure the uploads folder exists
  if (!fs.existsSync(folderPath)) {
    fs.mkdirSync(folderPath, { recursive: true });
  }

  // Extract the Base64 data (remove metadata prefix if present)
  const base64Data = base64String.replace(/^data:image\/\w+;base64,/, "");
  const imageBuffer = Buffer.from(base64Data, "base64");

  try {
    // Convert the image to JPG using sharp
    await sharp(imageBuffer)
      .jpeg({ quality: 80 }) // Adjust quality if needed
      .toFile(filePath);

    console.log(`Image saved as ${filePath}`);
    return filePath;
  } catch (error) {
    console.error("Error processing image:", error);
    return null;
  }
}
