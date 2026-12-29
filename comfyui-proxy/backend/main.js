import bodyParser from "body-parser";
import cors from "cors";
import "dotenv/config";
import express from "express";
import fs from "fs";
import schedule from "node-schedule";
import path from "path";
import { CONSTS } from "./consts.js";
import { pool } from "./db/db.js";
import { authenticateToken, reportAuthSetup } from "./helper/authentication.js";

import { registerModels } from "./db/model_registry.js";
import { runMigrations, syncDB } from "./db/sequelize.js";
import { s3GetFile } from "./helper/s3.js";
import { router as aiModelRoutes } from "./modules/ai-model/ai-model.routes.js";
import { router as kolModelRoutes } from "./modules/kol-model/kol_model_routes.js";
import { router as kolPostRoutes } from "./modules/kol-post/kol_post_routes.js";
import { router as optionRoutes } from "./modules/option/option.routes.js";
import { router as orderRoutes } from "./modules/orders/orders.routes.js";
import { router as purchaseRoutes } from "./modules/purchase/purchase.routes.js";
import {
  priceBundleAdminRoutes,
  settingsAdminRoutes,
} from "./src/modules/pricing/pricing.routes.js";
import {
  paymentsAdminRoutes,
  paymentsRoutes,
} from "./src/modules/payments/payments.routes.js";
import { router as systemRoutes } from "./modules/system/system_routes.js";
import { router as userRoutes } from "./modules/user/user_routes.js";
import { router as authRoutes } from "./routes/auth_routes.js";
import { router as kolRoutes } from "./routes/kol_routes.js";
import { router as paypalRoutes } from "./routes/paypal_routes.js";
import { router as photoRoutes } from "./routes/photo_routes.js";
import { router as editRoutes } from "./routes/edit_routes.js";
import { setupSchedulers } from "./src/modules/core/app-initializers/task-scheduler.js";
import { DependencyManager } from "./src/modules/core/dependency-injector/dependency-manager.js";
import { editV2Router } from "./src/modules/edit-v2/edit-v2.routes.js";
import { imageToVideoRoutes } from "./src/modules/task-runner/task-solvers/image-to-video-solver/image-to-video.routes.js";
import { DiToken } from "./src/modules/core/dependency-injector/service-token.js";
import {
  workflowAdminRoutes,
  workflowRoutes,
} from "./src/modules/workflow/workflow.routes.js";
import {
  taskAdminRoutes,
  taskRoutes,
} from "./src/modules/task/task.routes.js";
import { transferAdminRoutes } from "./src/modules/transfer/transfer.routes.js";

const app = express();
const PORT = 3000;
reportAuthSetup();

// Middleware
app.use(cors()); // all origins
// Admin routes bring their own (larger) body parser, so they come first
app.use("/admin/workflows", workflowAdminRoutes);
app.use("/admin/tasks", taskAdminRoutes);
app.use("/admin/transfer", transferAdminRoutes);
app.use("/admin/price-bundles", priceBundleAdminRoutes);
app.use("/admin/settings", settingsAdminRoutes);
app.use("/admin/payments", paymentsAdminRoutes);
app.use(bodyParser.json());

// Routes
app.use(workflowRoutes);
app.use(taskRoutes);
app.use(orderRoutes);
app.use(editRoutes);
app.use(editV2Router);
app.use(authRoutes);
app.use(systemRoutes);
app.use(paypalRoutes);
app.use(paymentsRoutes);
app.use(userRoutes);
app.use(optionRoutes);
app.use(aiModelRoutes);
app.use(kolModelRoutes);
app.use(photoRoutes);
app.use(kolRoutes);
app.use(kolPostRoutes);
app.use(purchaseRoutes);
app.use(imageToVideoRoutes);

console.log("Args:", process.argv);

// Delete old orders & restart a1111 server
// Schedule the task to run every hour
schedule.scheduleJob("0 * * * *", async () => {
  ///////////////////////////////
  // Restart A1111 server
  ///////////////////////////////
  // const result = await restartServer();
  // if (result) console.log("Restarting automatic1111 server...");
  // else console.log("Restarting automatic1111 server failed");

  ///////////////////////////////
  // Delete old expired orders
  ///////////////////////////////
  const projectRoot = process.cwd();
  // const uploadsFolder = path.join(_dirname_, "uploads");
  const uploadsFolder = path.join(projectRoot, "uploads");
  try {
    const [rows] = await pool.query(`
      SELECT id FROM orders 
      WHERE status IN ('offer', 'decline') AND updatedAt < NOW() - INTERVAL ${CONSTS.IMAGE_DELETION_AFTER} HOUR
    `);

    console.log("Deleting orders", rows);
    for (const row of rows) {
      const { id } = row;

      // Define image filenames
      const imageFiles = [
        `${id}_input_image.png`, // TODO Deprecated
        `${id}_mask_image.png`, // TODO Deprecated
        `${id}_output_image.png`, // TODO Deprecated
        `${id}_input_image.jpg`,
        `${id}_mask_image.jpg`,
        `${id}_output_image.jpg`,
      ];

      // Delete images
      const [inputRows] = await pool.query(
        `SELECT storageKey FROM order_inputs WHERE orderId = ?`,
        [id],
      );
      const [outputRows] = await pool.query(
        `SELECT storageKey FROM order_outputs WHERE orderId = ?`,
        [id],
      );
      for (const file of [
        ...imageFiles,
        ...inputRows.map((r) => r.storageKey),
        ...outputRows.map((r) => r.storageKey),
      ]) {
        const filePath = path.join(uploadsFolder, file);
        try {
          if (fs.existsSync(filePath)) {
            fs.unlinkSync(filePath);
            console.log(`Deleted file: ${filePath}`);
          }
        } catch (err) {
          console.error(`Error deleting file ${filePath}:`, err.message);
        }
      }

      // Delete order from the database
      await pool.query(`DELETE FROM order_inputs WHERE orderId = ?`, [id]);
      await pool.query(`DELETE FROM order_outputs WHERE orderId = ?`, [id]);
      await pool.query(`DELETE FROM orders WHERE id = ?`, [id]);
      console.log(`Deleted order with ID: ${id}`);
    }
  } catch (err) {
    console.error("Error processing expired orders:", err.message);
  }

  ///////////////////////////////
  //  Crawl CIVIT AI images
  ///////////////////////////////
  // TODO ENABLE BACK
  // if (process.env.APP_CRAWL_CIVIT_AI_IMAGES === "true") crawlCivitAIImages();
});

// deprecated
app.get("/protected/uploads/:filename", authenticateToken, (req, res) => {
  const projectRoot = process.cwd();
  // const filePath = path.join(_dirname_, "uploads", req.params.filename);
  const filePath = path.join(projectRoot, "uploads", req.params.filename);
  res.sendFile(filePath);
});

app.get(
  "/v1/protected/uploads/:filename",
  authenticateToken,
  async (req, res) => {
    const s3ResponseObj = await s3GetFile(
      req.params.filename,
      "vui-ai-storage",
    );
    if (s3ResponseObj?.Body) s3ResponseObj.Body.pipe(res);
  },
);

// Dependency Injection
export const diManager = new DependencyManager();

// Database
registerModels();

try {
  // Sync first: it creates missing tables from the models, then the migrations add what an
  // existing table needs. Running both at once can race on a table that neither has made yet.
  await syncDB();
  await runMigrations();
  try {
    await diManager.get(DiToken.NodeClass).load();
  } catch (err) {
    console.error("Loading the allowed node classes failed", err);
  }
  try {
    await diManager.get(DiToken.Workflow).seedDefaults();
  } catch (err) {
    console.error("Seeding workflows failed", err);
  }
  if (process.env.APP_CRAWL_CIVIT_AI_IMAGES === "false")
    console.log("CRAWL CIVIT AI IMAGES is turned off");

  // Start server
  app.listen(PORT, "127.0.0.1", async () => {
    // await initializeDatabase();
    console.log(`Server is running on http://127.0.0.1:${PORT}`);
  });

  setupSchedulers();
} catch (err) {
  console.error(`Failed to start Vui AI BE`, err);
}
