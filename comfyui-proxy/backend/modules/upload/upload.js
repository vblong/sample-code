import multer from "multer";

// Configure multer to store uploaded files
export const storage = multer.diskStorage({
  destination: (req, file, cb) => {
    cb(null, "uploads/"); // Store in 'uploads' directory
  },
  filename: (req, file, cb) => {
    const uuid = req.uuid;
    const fileExt = ".jpg";
    let fileName = "";
    if (file.fieldname === "input_image") {
      fileName = `${uuid}_input_image${fileExt}`;
    } else if (file.fieldname === "mask_image") {
      fileName = `${uuid}_mask_image${fileExt}`;
    } else if (file.fieldname.includes("face_image")) {
      fileName = `${uuid}_face_image_1${fileExt}`;
    }
    cb(null, fileName);
  },
});

export const uploader = multer({ storage: storage });
