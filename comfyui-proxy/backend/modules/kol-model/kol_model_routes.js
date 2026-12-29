import express from "express";
import {
  authenticateToken,
  authorizeRoles,
} from "../../helper/authentication.js";
import { v4 as uuidv4 } from "uuid";
import { pool } from "../../db/db.js";
import {
  validateAllowedValues,
  validateNumber,
  validateSortDir,
  validateString,
} from "../../helper/route_helper.js";

export const router = express.Router();

// Create
router.post(
  "/kol-model",
  authenticateToken,
  authorizeRoles(["admin"]),
  async (req, res) => {
    const {
      name,
      other_name,
      avatar,
      instagram,
      onlyfans,
      twitter,
      camsoda,
      createdBy,
    } = req.body;

    const id = uuidv4();

    try {
      validateString(name, "name");
      validateNumber(createdBy, "createdBy");
      await pool.query(
        `INSERT INTO kol_model (id, name, other_name, avatar, instagram, onlyfans, twitter, camsoda, createdBy)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          id,
          name,
          other_name,
          avatar,
          instagram,
          onlyfans,
          twitter,
          camsoda,
          createdBy,
        ]
      );
      res.status(201).json({ id });
    } catch (err) {
      res.status(500).json({ error: err.message });
    }
  }
);

// READ ALL
router.post("/kol-model-recent", async (req, res) => {
  const { pageIndex, pageSize, sortBy, sortDirection, searchString } = req.body;
  try {
    validateNumber(pageIndex, "pageIndex");
    validateNumber(pageSize, "pageSize");
    validateSortDir(sortDirection);
    validateAllowedValues(sortBy, [
      "name",
      "num_contents",
      "num_likes",
      "num_views",
      "createdAt",
      "updatedAt",
      "createdBy",
    ]);

    //   TODO filter
    const offset = (pageIndex - 1) * pageSize;
    const sql = `SELECT * FROM kol_model  ORDER BY ${sortBy} ${sortDirection} LIMIT ${pageSize} OFFSET ${offset}`;
    const [rows] = await pool.execute(sql);
    res.json(rows);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// READ ONE
router.get(
  "/kol-model/:id",
  authenticateToken,
  authorizeRoles(["admin"]),
  async (req, res) => {
    try {
      const [rows] = await pool.execute(
        `SELECT * FROM kol_model WHERE id = ?`,
        [req.params.id]
      );
      res.json(rows[0]);
    } catch (err) {
      res.status(500).json({ error: err.message });
    }
  }
);

// UPDATE
router.put(
  "/kol-model/:id",
  authenticateToken,
  authorizeRoles(["admin"]),
  async (req, res) => {
    const updates = req.body;
    const fields = Object.keys(updates)
      .map((key) => `${key} = ?`)
      .join(", ");
    const values = [...Object.values(updates), req.params.id];

    try {
      await pool.execute(`UPDATE kol_model SET ${fields} WHERE id = ?`, values);
      res.json({ message: `${rows?.affectedRows ?? 0} updated` });
    } catch (err) {
      res.status(500).json({ error: err.message });
    }
  }
);

// DELETE
router.delete("/kol-model/:id", async (req, res) => {
  try {
    await pool.execute(`DELETE FROM kol_model WHERE id = ?`, [req.params.id]);
    res.json({ message: `${rows?.affectedRows ?? 0} deleted` });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});
