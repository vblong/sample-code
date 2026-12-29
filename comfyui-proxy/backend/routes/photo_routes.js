import express from "express";
import { authenticateToken, authorizeRoles } from "../helper/authentication.js";
import { v4 as uuidv4 } from "uuid";
import { pool } from "../db/db.js";
import {
  validateAllowedValues,
  validateNumber,
  validateSortDir,
  validateString,
} from "../helper/route_helper.js";
import { validateKolModelId } from "../modules/kol_model_module.js";
import { validateOrder } from "../modules/order_module.js";

export const router = express.Router();

// Create
router.post(
  "/photo",
  authenticateToken,
  authorizeRoles(["admin"]),
  async (req, res) => {
    const { link, type, createdBy, kol_model_id, originalId } = req.body;
    const id = uuidv4();
    try {
      validateString(link, "link");
      validateAllowedValues(type, ["original", "edit", "face_swap"]);
      validateNumber(createdBy, "createdBy");
      validateString(kol_model_id, "kol_model_id");
      await validateKolModelId(kol_model_id);
      if (originalId) await validateOrder(originalId);

      await pool.execute(
        `INSERT INTO photo (id, link, type, createdBy, kol_model_id, originalId)
         VALUES (?, ?, ?, ?, ?, ?)`,
        [id, link, type || "original", createdBy, kol_model_id, originalId]
      );
      res.status(201).json({ id });
    } catch (err) {
      res.status(500).json({ error: err.message });
    }
  }
);

// Get all
router.get(
  "/photo",
  authenticateToken,
  authorizeRoles(["admin"]),
  async (req, res) => {
    const { pageIndex, pageSize, sortBy, sortDirection, searchString } =
      req.body;
    try {
      validateNumber(pageIndex, "pageIndex");
      validateNumber(pageSize, "pageSize");
      validateSortDir(sortDirection);
      validateAllowedValues(sortBy, [
        "num_likes",
        "num_views",
        "type",
        "createdAt",
        "updatedAt",
        "createdBy",
      ]);

      //   TODO Filter
      const [rows] = await pool.execute(`SELECT * FROM photo`);
      res.json(rows);
    } catch (err) {
      res.status(500).json({ error: err.message });
    }
  }
);

// Get by Id
router.get(
  "/photo/:id",
  authenticateToken,
  authorizeRoles(["admin"]),
  async (req, res) => {
    try {
      const [rows] = await pool.execute(`SELECT * FROM photo WHERE id = ?`, [
        req.params.id,
      ]);
      res.json(rows[0]);
    } catch (err) {
      res.status(500).json({ error: err.message });
    }
  }
);

// Update
router.put(
  "/photo/:id",
  authenticateToken,
  authorizeRoles(["admin"]),
  async (req, res) => {
    const updates = req.body;
    const fields = Object.keys(updates)
      .map((key) => `${key} = ?`)
      .join(", ");
    const values = [...Object.values(updates), req.params.id];

    try {
      await pool.execute(`UPDATE photo SET ${fields} WHERE id = ?`, values);
      res.json({ message: `${rows?.affectedRows ?? 0} updated` });
    } catch (err) {
      res.status(500).json({ error: err.message });
    }
  }
);

// Delete
router.delete(
  "/photo/:id",
  authenticateToken,
  authorizeRoles(["admin"]),
  async (req, res) => {
    try {
      const [rows] = await pool.execute(`DELETE FROM photo WHERE id = ?`, [
        req.params.id,
      ]);
      res.json({ message: `${rows?.affectedRows ?? 0} deleted` });
    } catch (err) {
      res.status(500).json({ error: err.message });
    }
  }
);
