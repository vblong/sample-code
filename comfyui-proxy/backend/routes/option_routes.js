// import express from "express";
// import { pool } from "../db/db.js";
// import { authenticateToken, authorizeRoles } from "../helper/authentication.js";

// export const router = express.Router();

// Create an option
// router.post(
//   "/options",
//   authenticateToken,
//   authorizeRoles(["admin"]),
//   async (req, res) => {
//     try {
//       const { name, prefix, suffix, prompt, tokenType } = req.body;
//       const [result] = await pool.query(
//         "INSERT INTO options (name, prefix, suffix, prompt, tokenType) VALUES (?, ?, ?, ?, ?)",
//         [name, prefix, suffix, prompt, tokenType]
//       );
//       res
//         .status(201)
//         .json({ id: result.insertId, name, prefix, suffix, prompt, tokenType });
//     } catch (err) {
//       res.status(500).json({ error: err.message });
//     }
//   }
// );

// Get all options
// router.get(
//   "/options",
//   authenticateToken,
//   authorizeRoles(["admin"]),
//   async (req, res) => {
//     try {
//       const [results] = await pool.query("SELECT * FROM options");
//       res.json(results);
//     } catch (err) {
//       res.status(500).json({ error: err.message });
//     }
//   }
// );

// Get an option by ID
// router.get(
//   "/options/:id",
//   authenticateToken,
//   authorizeRoles(["admin"]),
//   async (req, res) => {
//     try {
//       const { id } = req.params;
//       const [results] = await pool.query("SELECT * FROM options WHERE id = ?", [
//         id,
//       ]);
//       if (results.length === 0)
//         return res.status(404).json({ message: "Option not found" });
//       res.json(results[0]);
//     } catch (err) {
//       res.status(500).json({ error: err.message });
//     }
//   }
// );

// Update an option by ID
// router.put(
//   "/options/:id",
//   authenticateToken,
//   authorizeRoles(["admin"]),
//   async (req, res) => {
//     try {
//       const { id } = req.params;
//       const { name, prefix, suffix, prompt, tokenType } = req.body;
//       const [result] = await pool.query(
//         "UPDATE options SET name = ?, prefix = ?, suffix = ?, prompt = ?, tokenType = ? WHERE id = ?",
//         [name, prefix, suffix, prompt, tokenType, id]
//       );
//       if (result.affectedRows === 0)
//         return res.status(404).json({ message: "Option not found" });
//       res.json({ message: "Option updated successfully" });
//     } catch (err) {
//       res.status(500).json({ error: err.message });
//     }
//   }
// );

// Delete an option by ID
// router.delete(
//   "/options/:id",
//   authenticateToken,
//   authorizeRoles(["admin"]),
//   async (req, res) => {
//     try {
//       const { id } = req.params;
//       const [result] = await pool.query("DELETE FROM options WHERE id = ?", [
//         id,
//       ]);
//       if (result.affectedRows === 0)
//         return res.status(404).json({ message: "Option not found" });
//       res.json({ message: "Option deleted successfully" });
//     } catch (err) {
//       res.status(500).json({ error: err.message });
//     }
//   }
// );
