import fs from "fs";
import {
  PutObjectCommand,
  GetObjectCommand,
  S3Client,
} from "@aws-sdk/client-s3";

export const s3V3Client = new S3Client({
  accessKeyId: process.env.AWS_ACCESS_KEY_ID,
  secretAccessKey: process.env.AWS_SECRET_ACCESS_KEY,
  region: process.env.AWS_REGION,
});
export const s3V3UploadFile = async (fileName, bucketName) => {
  const fileContent = fs.readFileSync(`./uploads/${fileName}`);
  try {
    await s3V3Client.send(
      new PutObjectCommand({
        Bucket: bucketName,
        Key: fileName,
        Body: fileContent,
      }),
    );
    console.log("file uploaded success", fileName);
    return true;
  } catch (err) {
    console.log(`File uploaded error :${err}`);
    return false;
  }
};

export const s3GetFile = async (fileName, bucketName) => {
  try {
    console.log(`Retrieving file ${fileName}`);
    const response = await s3V3Client.send(
      new GetObjectCommand({
        Bucket: bucketName,
        Key: fileName,
      }),
    );
    console.log(`Get file success`);
    return response;
  } catch (err) {
    console.log(`File Download error :${err}`);
    return false;
  }
};
