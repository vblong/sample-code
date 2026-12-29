import express from "express";
import fs from "fs";
import { v4 as uuidv4 } from "uuid";
import { CONSTS } from "../../consts.js";
import { pool } from "../../db/db.js";
import {
  authenticateToken,
  authorizeRoles,
} from "../../helper/authentication.js";
import { s3V3UploadFile } from "../../helper/s3.js";
import { uploader } from "../upload/upload.js";
import { endpointError } from "../../helper/endpoint.helper.js";
import { diManager } from "../../main.js";
import { DiToken } from "../../src/modules/core/dependency-injector/service-token.js";

export const router = express.Router();

// Create uploads directory if it doesn't exist

const uploadDir = "./uploads";
if (!fs.existsSync(uploadDir)) {
  fs.mkdirSync(uploadDir);
}

router.use((req, res, next) => {
  req.uuid = uuidv4();
  next();
});

// The workflow that runs an order is internal. Clients get the result, not the recipe, so
// these columns are left out of the responses of /my-orders and /get-orders.
const CLIENT_HIDDEN_ORDER_FIELDS = ["workflowKey", "workflowVersion"];

function forClient(orders) {
  return orders.map((order) => {
    const copy = { ...order };
    for (const field of CLIENT_HIDDEN_ORDER_FIELDS) delete copy[field];
    return copy;
  });
}

// Create order - premium edit
router.post(
  "/order-create",
  authenticateToken,
  uploader.fields([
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
    const jsonOptions = JSON.parse(options);
    // Subtract generation cost from available_coins
    let newAvailableCoins = available_coins - CONSTS.IMG2IMG_COST;
    let newFreeCoins = free_coins;
    const newTotalImages = (total_images ?? 0) + 1;
    await pool.execute(
      `UPDATE users SET available_coins = ?, free_coins = ?, total_images = ? WHERE id = ?`,
      [newAvailableCoins, newFreeCoins, newTotalImages, userId],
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

// My Orders Route
// 1-indexed
router.post("/my-orders", authenticateToken, async (req, res) => {
  const userId = req.user.id;
  const { page = 1, limit = 10 } = req.body?.query;
  const offset = (page - 1) * limit;
  console.log(userId, limit, offset);
  try {
    const [orders] = await pool.execute(
      `SELECT * FROM orders WHERE userId = ? ORDER BY createdAt DESC LIMIT ? OFFSET ? `,
      [userId, `${limit}`, `${offset}`],
    );

    const [total] = await pool.execute(
      `SELECT COUNT(*) as total FROM orders WHERE userId = ?`,
      [userId],
    );

    res.status(200).json({
      orders: forClient(orders),
      total: total[0].total,
      page: parseInt(page),
      limit: parseInt(limit),
    });
  } catch (error) {
    console.log("the error", error);
    res.status(500).json({ message: "Error while retrieving images" });
  }
});

// Get Orders by IDs Route
router.post("/get-orders", authenticateToken, async (req, res) => {
  const { ids } = req.body;

  if (!Array.isArray(ids) || ids.length === 0) {
    return res
      .status(400)
      .json({ message: "A non-empty list of IDs is required" });
  }

  try {
    const placeholders = ids.map(() => "?").join(",");
    const [orders] = await pool.execute(
      `SELECT * FROM orders WHERE id IN (${placeholders})`,
      ids,
    );

    res.status(200).json({ orders: forClient(orders) });
  } catch (error) {
    res.status(500).json({ message: "Database error", error });
  }
});

router.post(
  "/get-all-orders",
  authenticateToken,
  authorizeRoles(["admin"]),
  async (req, res) => {
    const { pageIndex = 1, pageSize = 10 } = req.body;

    if (pageIndex < 0 || pageSize <= 0) {
      return res.status(400).json({ message: "Invalid pageIndex or pageSize" });
    }

    const offset = (pageIndex - 1) * pageSize;
    try {
      // Query to fetch filtered and sorted results
      // The name of the task is joined on for the admin list; a deleted task keeps its name
      // (tasks are only marked as deleted) but has no editor to go to.
      const [rows] = await pool.execute(
        `SELECT orders.*, tasks.name AS taskName, (tasks.deletedAt IS NOT NULL) AS taskDeleted
         FROM orders LEFT JOIN tasks ON tasks.id = orders.taskId
         WHERE orders.updatedAt IS NOT NULL ORDER BY orders.updatedAt DESC LIMIT ${parseInt(pageSize)} OFFSET ${offset}`,
      );

      // Optionally, get total count for pagination info
      const [[{ totalCount }]] = await pool.execute(
        `SELECT COUNT(*) as totalCount FROM orders WHERE updatedAt IS NOT NULL`,
      );

      res.status(200).json({
        orders: rows,
        pagination: {
          pageIndex: parseInt(pageIndex),
          pageSize: parseInt(pageSize),
          total: totalCount,
          totalPages: Math.ceil(totalCount / pageSize),
        },
      });
    } catch (error) {
      console.error("Database error:", error);
      res.status(500).json({ message: "Database error" });
    }
  },
);

// Create text to image order
router.post("/order-create-txt", authenticateToken, async (req, res) => {
  const userId = req.user.id;
  const options = req.body.options ?? "";

  if (!userId) {
    return res.status(400).json({ message: "userId is required" });
  }

  // Options of workflow driven orders are validated, optional extras are charged on top
  let cost = CONSTS.TXT2IMG_COST;
  try {
    const quote = await diManager.get(DiToken.Workflow).quote("txt2img", options);
    cost += quote?.extraCost ?? 0;
  } catch (err) {
    if (err?.name === "WorkflowError") {
      return res.status(400).json({ message: err.message, errors: err.errors });
    }
    return endpointError(res, err);
  }

  // Check user's coin balance
  const [user] = await pool.execute(
    `SELECT available_coins, free_coins, total_images FROM users WHERE id = ?`,
    [userId],
  );

  const { available_coins, free_coins, total_images } = user[0];
  if (available_coins + free_coins < cost) {
    return res.status(400).json({ message: "Insufficient tokens" });
  }

  // Subtract generation cost from available_coins
  let newAvailableCoins = available_coins;
  let newFreeCoins = free_coins;

  if (newFreeCoins >= 0 && newFreeCoins < cost) {
    const shift = cost - newFreeCoins;
    newFreeCoins = 0;
    newAvailableCoins = newAvailableCoins - shift;
  } else {
    newFreeCoins -= cost;
  }

  const newTotalImages = (total_images ?? 0) + 1;

  try {
    const id = req.uuid;

    await pool.execute(
      `INSERT INTO orders (id, userId, status, width, height, options, imageUrl, createdAt, updatedAt, type) VALUES (?, ?, 'open', ?, ?, ?, NULL, CURRENT_TIMESTAMP, NULL, 'txt2img')`,
      [id, userId, 1024, 1024, options],
    );

    await pool.execute(
      `UPDATE users SET available_coins = ?, free_coins = ?, total_images = ? WHERE id = ?`,
      [newAvailableCoins, newFreeCoins, newTotalImages, userId],
    );

    res
      .status(201)
      .json({ message: "Order created successfully", orderId: id });
  } catch (error) {
    console.log("what is that", error);
    res.status(500).json({ message: "Database error", error });
  }
});

router.post(
  "/order-faceswap-basic",
  authenticateToken,
  uploader.fields([{ name: "face_image", maxCount: 1 }]),
  async (req, res) => {
    const userId = req.user.id;
    const width = req.body.width;
    const height = req.body.height;
    const options = req.body.options ?? "";

    if (!req.files || !req.files.face_image) {
      return res.status(400).send("face_image needed");
    }

    if (!userId) {
      return res.status(400).json({ message: "userId is required" });
    }

    // Check user's coin balance
    const [user] = await pool.execute(
      `SELECT available_coins, free_coins, total_images FROM users WHERE id = ?`,
      [userId],
    );

    const cost = CONSTS.FACESWAP_IMG_BASIC_COST;
    const { available_coins, free_coins, total_images } = user[0];
    if (available_coins + free_coins < cost) {
      return res.status(400).json({ message: "Insufficient tokens" });
    }

    // Subtract generation cost from available_coins
    let newAvailableCoins = available_coins;
    let newFreeCoins = free_coins;

    if (newFreeCoins >= 0 && newFreeCoins < cost) {
      const shift = cost - newFreeCoins;
      newFreeCoins = 0;
      newAvailableCoins = newAvailableCoins - shift;
    } else {
      newFreeCoins -= cost;
    }
    const newTotalImages = (total_images ?? 0) + 1;
    await pool.execute(
      `UPDATE users SET available_coins = ?, free_coins = ?, total_images = ? WHERE id = ?`,
      [newAvailableCoins, newFreeCoins, newTotalImages, userId],
    );

    try {
      const id = req.uuid;

      await pool.execute(
        `INSERT INTO orders (id, userId, status, width, height, options, imageUrl, createdAt, updatedAt, type) VALUES (?, ?, 'open', ?, ?, ?, NULL, CURRENT_TIMESTAMP, NULL, 'faceswap_text_basic')`,
        [id, userId, width, height, options],
      );

      s3V3UploadFile(`${id}_face_image_1.jpg`, "vui-ai-storage");

      res
        .status(201)
        .json({ message: "Order created successfully", orderId: id });
    } catch (error) {
      res.status(500).json({ message: "Database error", error });
    }
  },
);

router.post(
  "/order-faceswap-premium",
  authenticateToken,
  uploader.fields([{ name: "face_image", maxCount: 1 }]),
  async (req, res) => {
    const userId = req.user.id;
    const width = req.body.width;
    const height = req.body.height;
    const options = req.body.options ?? "";

    if (!req?.files?.face_image) {
      return res.status(400).send("face_image needed");
    }

    if (!userId) {
      return res.status(400).json({ message: "userId is required" });
    }

    // Check user's coin balance
    const [user] = await pool.execute(
      `SELECT available_coins, free_coins, total_images FROM users WHERE id = ?`,
      [userId],
    );
    const cost =
      width === 1024 || width === "1024"
        ? CONSTS.FACESWAP_IMG_PREMIUM_1024_COST
        : CONSTS.FACESWAP_IMG_PREMIUM_COST;
    console.log(
      CONSTS.FACESWAP_IMG_PREMIUM_COST,
      CONSTS.FACESWAP_IMG_PREMIUM_1024_COST,
      cost,
    );
    const { available_coins, total_images } = user[0];

    if (available_coins < cost) {
      return res.status(400).json({ message: "Insufficient tokens" });
    }

    // Subtract generation cost from available_coins
    // let newAvailableCoins = available_coins;
    const newAvailableCoins = available_coins - cost;
    const newTotalImages = (total_images ?? 0) + 1;
    await pool.execute(
      `UPDATE users SET available_coins = ?, total_images = ? WHERE id = ?`,
      [newAvailableCoins, newTotalImages, userId],
    );

    try {
      const id = req.uuid;

      await pool.execute(
        `INSERT INTO orders (id, userId, status, width, height, options, imageUrl, createdAt, updatedAt, type) VALUES (?, ?, 'open', ?, ?, ?, NULL, CURRENT_TIMESTAMP, NULL, 'faceswap_text_premium')`,
        [id, userId, width, height, options],
      );

      s3V3UploadFile(`${id}_face_image_1.jpg`, "vui-ai-storage");

      res
        .status(201)
        .json({ message: "Order created successfully", orderId: id });
    } catch (error) {
      res.status(500).json({ message: "Database error", error });
    }
  },
);

router.get("/order/:orderId/output", authenticateToken, async (req, res) => {
  try {
    const orderService = diManager.get(DiToken.Order);
    const userId = req.user.id;
    const { orderId } = req.params;

    const url = await orderService.getOrderOutputSignedUrl(orderId);
    return res.json({ url });
  } catch (err) {
    return endpointError(res, err);
  }
});
