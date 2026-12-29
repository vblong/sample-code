import express from "express";
import { pool } from "../../db/db.js";
import {
  authenticateToken,
  authorizeRoles,
} from "../../helper/authentication.js";
import { endpointError } from "../../helper/endpoint.helper.js";
import { AiModel } from "../../db/model_registry.js";

export const router = express.Router();

// get all (Admin)
router.get(
  "/ai-models",
  authenticateToken,
  authorizeRoles(["admin"]),
  async (req, res) => {
    try {
      const aiModels = await AiModel.findAll();
      return res.json(aiModels);
    } catch (err) {
      return endpointError(res, err);
    }
  }
);

// Create a model
router.post(
  "/models",
  authenticateToken,
  authorizeRoles(["admin"]),
  async (req, res) => {
    try {
      const {
        label,
        name,
        tokenType,
        maxSize,
        samplerName,
        samplerIndex,
        initialPrompt,
        initialNegPrompt,
      } = req.body;
      const [result] = await pool.query(
        "INSERT INTO model (label, name, tokenType, maxSize, samplerName, samplerIndex, initialPrompt, initialNegPrompt) VALUES (?, ?, ?, ?, ?, ?, ?, ?)",
        [
          label,
          name,
          tokenType,
          maxSize,
          samplerName,
          samplerIndex,
          initialPrompt,
          initialNegPrompt,
        ]
      );
      res.status(201).json({
        id: result.insertId,
        label,
        name,
        tokenType,
        maxSize,
        samplerName,
        samplerIndex,
        initialPrompt,
        initialNegPrompt,
      });
    } catch (err) {
      res.status(500).json({ error: err.message });
    }
  }
);

// CRUD routes for model
router.get(
  "/models",
  authenticateToken,
  authorizeRoles(["admin"]),
  async (req, res) => {
    try {
      const [results] = await pool.query("SELECT * FROM model");
      res.json(results);
    } catch (err) {
      res.status(500).json({ error: err.message });
    }
  }
);

// Get All (user/admin)
router.get("/styles", authenticateToken, async (req, res) => {
  try {
    const [results] = await pool.query("SELECT id, label FROM model");
    res.json(results);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

router.get(
  "/models/:id",
  authenticateToken,
  authorizeRoles(["admin"]),
  async (req, res) => {
    try {
      const { id } = req.params;
      const [results] = await pool.query("SELECT * FROM model WHERE id = ?", [
        id,
      ]);
      if (results.length === 0)
        return res.status(404).json({ message: "Model not found" });
      res.json(results[0]);
    } catch (err) {
      res.status(500).json({ error: err.message });
    }
  }
);

router.put(
  "/models/:id",
  authenticateToken,
  authorizeRoles(["admin"]),
  async (req, res) => {
    try {
      const { id } = req.params;
      const {
        label,
        name,
        tokenType,
        maxSize,
        samplerName,
        samplerIndex,
        initialPrompt,
        initialNegPrompt,
      } = req.body;
      const [result] = await pool.query(
        "UPDATE model SET label = ?, name = ?, tokenType = ?, maxSize = ?, samplerName = ?, samplerIndex = ?, initialPrompt = ?, initialNegPrompt = ? WHERE id = ?",
        [
          label,
          name,
          tokenType,
          maxSize,
          samplerName,
          samplerIndex,
          initialPrompt,
          initialNegPrompt,
          id,
        ]
      );
      if (result.affectedRows === 0)
        return res.status(404).json({ message: "Model not found" });
      res.json({ message: "Model updated successfully" });
    } catch (err) {
      res.status(500).json({ error: err.message });
    }
  }
);

router.delete(
  "/models/:id",
  authenticateToken,
  authorizeRoles(["admin"]),
  async (req, res) => {
    try {
      const { id } = req.params;
      const [result] = await pool.query("DELETE FROM model WHERE id = ?", [id]);
      if (result.affectedRows === 0)
        return res.status(404).json({ message: "Model not found" });
      res.json({ message: "Model deleted successfully" });
    } catch (err) {
      res.status(500).json({ error: err.message });
    }
  }
);
