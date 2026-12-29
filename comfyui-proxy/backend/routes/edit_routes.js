import express from "express";
import fs from "fs";
import multer from "multer";
import path from "path";
import { CONSTS } from "../consts.js";
import { pool } from "../db/db.js";
import { authenticateToken } from "../helper/authentication.js";
import { s3V3UploadFile } from "../helper/s3.js";

export const router = express.Router();

// Configure multer to store uploaded files
const storage = multer.diskStorage({
  destination: (req, file, cb) => {
    cb(null, "uploads/"); // Store in 'uploads' directory
  },
  filename: (req, file, cb) => {
    const uuid = req.uuid;
    let fileName = "";
    const fileExt = ".jpg";
    if (file.fieldname === "input_image") {
      fileName = `${uuid}_input_image${fileExt}`;
    } else if (file.fieldname === "mask_image") {
      fileName = `${uuid}_mask_image${fileExt}`;
    } else if (file.fieldname === "face_image") {
      fileName = `${uuid}_face_image${fileExt}`;
    }
    cb(null, fileName);
  },
});

export const upload = multer({ storage: storage });

// Create uploads directory if it doesn't exist
const uploadDir = "./uploads";
if (!fs.existsSync(uploadDir)) {
  fs.mkdirSync(uploadDir);
}

/**
 * Standard edit
 * */
router.post(
  "/edit-free",
  authenticateToken,
  upload.fields([
    { name: "input_image", maxCount: 1 },
    { name: "mask_image", maxCount: 1 },
  ]),
  async (req, res) => {
    const userId = req.user.id;
    const width = req.body.width;
    const height = req.body.height;
    const options = req.body.options ?? "";

    if (!req?.files?.input_image || !req.files.mask_image) {
      return res
        .status(400)
        .send("Both input_image and mask_image must be uploaded");
    }

    if (!userId) {
      return res.status(400).json({ message: "userId is required" });
    }

    // Check user's coin balance
    const [user] = await pool.execute(
      `SELECT available_coins, free_coins, total_images FROM users WHERE id = ?`,
      [userId],
    );

    const { available_coins, free_coins, total_images } = user[0];
    if (available_coins + free_coins < CONSTS.IMG2IMG_COST) {
      return res.status(400).json({ message: "Insufficient tokens" });
    }

    // Subtract generation cost from available_coins
    let newAvailableCoins = available_coins;
    let newFreeCoins = free_coins;
    if (newFreeCoins < 0) {
      newFreeCoins = 0;
      newAvailableCoins -= CONSTS.IMG2IMG_COST;
    } else {
      if (newFreeCoins >= 0 && newFreeCoins <= CONSTS.IMG2IMG_COST) {
        const shift = CONSTS.IMG2IMG_COST - newFreeCoins;
        newFreeCoins = 0;
        newAvailableCoins = newAvailableCoins - shift;
      } else {
        newFreeCoins -= CONSTS.IMG2IMG_COST;
      }
    }
    const newTotalImages = (total_images ?? 0) + 1;

    await pool.execute(
      `UPDATE users SET available_coins = ?, free_coins = ?, total_images = ? WHERE id = ?`,
      [newAvailableCoins, newFreeCoins, newTotalImages, userId],
    );

    try {
      const id = req.uuid;

      await pool.execute(
        `INSERT INTO orders (id, userId, status, width, height, options, imageUrl, createdAt, updatedAt, type) VALUES (?, ?, 'open', ?, ?, ?, NULL, CURRENT_TIMESTAMP, NULL, 'edit_free')`,
        [id, userId, width, height, options],
      );

      s3V3UploadFile(`${id}_input_image.jpg`, "vui-ai-storage");
      s3V3UploadFile(`${id}_mask_image.jpg`, "vui-ai-storage");

      res
        .status(201)
        .json({ message: "Order created successfully", orderId: id });
    } catch (error) {
      res.status(500).json({ message: "Database error", error });
    }
  },
);

/**
 * Edit preview
 * */
router.post(
  "/edit-preview",
  authenticateToken,
  upload.fields([
    { name: "input_image", maxCount: 1 },
    { name: "mask_image", maxCount: 1 },
  ]),
  async (req, res) => {
    const userId = req.user.id;
    const width = req.body.width;
    const height = req.body.height;
    const options = req.body.options ?? "";

    if (!req?.files?.input_image || !req.files.mask_image) {
      return res
        .status(400)
        .send("Both input_image and mask_image must be uploaded");
    }

    if (!userId) {
      return res.status(400).json({ message: "userId is required" });
    }

    // Check user's coin balance
    const [user] = await pool.execute(
      `SELECT available_coins, free_coins, total_images FROM users WHERE id = ?`,
      [userId],
    );

    const { available_coins, free_coins, total_images } = user[0];
    const COST = CONSTS.EDIT_PREVIEW_COST;

    if (available_coins + free_coins < COST) {
      return res.status(400).json({ message: "Insufficient tokens" });
    }

    // Calculate new remaining tokens/coins
    let newAvailableCoins = available_coins;
    let newFreeCoins = free_coins;
    if (newFreeCoins < 0) {
      newFreeCoins = 0;
      newAvailableCoins -= COST;
    } else {
      if (newFreeCoins >= 0 && newFreeCoins <= COST) {
        const shift = COST - newFreeCoins;
        newFreeCoins = 0;
        newAvailableCoins = newAvailableCoins - shift;
      } else {
        newFreeCoins -= COST;
      }
    }
    const newTotalImages = (total_images ?? 0) + 1;

    await pool.execute(
      `UPDATE users SET available_coins = ?, free_coins = ?, total_images = ? WHERE id = ?`,
      [newAvailableCoins, newFreeCoins, newTotalImages, userId],
    );

    try {
      const id = req.uuid;

      await pool.execute(
        `INSERT INTO orders (id, userId, status, width, height, options, imageUrl, createdAt, updatedAt, type) VALUES (?, ?, 'open', ?, ?, ?, NULL, CURRENT_TIMESTAMP, NULL, 'edit_preview')`,
        [id, userId, width, height, options],
      );

      s3V3UploadFile(`${id}_input_image.jpg`, "vui-ai-storage");
      s3V3UploadFile(`${id}_mask_image.jpg`, "vui-ai-storage");

      res
        .status(201)
        .json({ message: "Order created successfully", orderId: id });
    } catch (error) {
      res.status(500).json({ message: "Database error", error });
    }
  },
);

/**
 *  Premium edit
 */
router.post(
  "/edit",
  authenticateToken,
  upload.fields([
    { name: "input_image", maxCount: 1 },
    { name: "mask_image", maxCount: 1 },
  ]),
  async (req, res) => {
    const userId = req.user.id;
    const width = req.body.width;
    const height = req.body.height;
    const options = req.body.options ?? "";

    if (!req?.files?.input_image || !req.files.mask_image) {
      return res
        .status(400)
        .send("Both input_image and mask_image must be uploaded");
    }

    if (!userId) {
      return res.status(400).json({ message: "userId is required" });
    }

    // Check user's coin balance
    const [user] = await pool.execute(
      `SELECT available_coins, free_coins, total_images FROM users WHERE id = ?`,
      [userId],
    );

    const { available_coins, free_coins, total_images } = user[0];
    if (available_coins < CONSTS.IMG2IMG_COST) {
      return res.status(400).json({ message: "Insufficient premium tokens" });
    }

    // Subtract generation cost from available_coins
    const newAvailableCoins = available_coins - CONSTS.IMG2IMG_COST;
    const newTotalImages = (total_images ?? 0) + 1;

    await pool.execute(
      `UPDATE users SET available_coins = ?, total_images = ? WHERE id = ?`,
      [newAvailableCoins, newTotalImages, userId],
    );

    try {
      const id = req.uuid;

      await pool.execute(
        `INSERT INTO orders (id, userId, status, width, height, options, imageUrl, createdAt, updatedAt, type) VALUES (?, ?, 'open', ?, ?, ?, NULL, CURRENT_TIMESTAMP, NULL, 'edit')`,
        [id, userId, width, height, options],
      );

      s3V3UploadFile(`${id}_input_image.jpg`, "vui-ai-storage");
      s3V3UploadFile(`${id}_mask_image.jpg`, "vui-ai-storage");
      res
        .status(201)
        .json({ message: "Order created successfully", orderId: id });
    } catch (error) {
      res.status(500).json({ message: "Database error", error });
    }
  },
);
