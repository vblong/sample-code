import express from "express";
import {
  authenticateToken,
  authorizeRoles,
  signToken,
} from "../helper/authentication.js";
import bcrypt from "bcrypt";
import { pool } from "../db/db.js";
import { PricingService } from "../src/modules/pricing/pricing.service.js";

export const router = express.Router();
const pricing = new PricingService();

// Helper functions
const generateToken = (user) => {
  return signToken(
    { id: user.id, email: user.email, role: user.role },
    {
      expiresIn: "168h",
    }
  );
};

// Register
router.post("/register", async (req, res) => {
  const { email, password } = req.body;
  if (!email || !password) {
    return res.status(400).json({ message: "Email and password are required" });
  }

  try {
    const hashedPassword = await bcrypt.hash(password, 10);
    const freeCoins = await pricing.getSignupBonus();

    const [result] = await pool.execute(
      `INSERT INTO users (email, password, free_coins) VALUES (?, ?, ?)`,
      [email, hashedPassword, freeCoins]
    );

    res.status(201).json({
      message: "User registered successfully",
      userId: result.insertId,
    });
  } catch (error) {
    if (error.code === "ER_DUP_ENTRY") {
      res.status(400).json({ message: "User already exists" });
    } else {
      res.status(500).json({ message: "Database error", error });
    }
  }
});

// Login
router.post("/login", async (req, res) => {
  const { email, password } = req.body;
  if (!email || !password) {
    return res.status(400).json({ message: "Email and password are required" });
  }

  try {
    const [rows] = await pool.execute(`SELECT * FROM users WHERE email = ?`, [
      email,
    ]);
    const user = rows[0];

    if (!user) {
      return res.status(400).json({ message: "Invalid email or password" });
    }

    const validPassword = await bcrypt.compare(password, user.password);
    if (!validPassword) {
      return res.status(400).json({ message: "Invalid email or password" });
    }
    const token = generateToken(user);
    res.status(200).json({ token });
  } catch (error) {
    console.log("Login error", error);
    res.status(500).json({ message: "Database error", error });
  }
});

// Get user details
router.get("/me", authenticateToken, async (req, res) => {
  try {
    const [rows] = await pool.execute(
      `SELECT email, available_coins, free_coins, role, lastFreeCoinsAdded FROM users WHERE id = ?`,
      [req.user.id]
    );
    const user = rows[0];

    if (!user) {
      return res.status(404).json({ message: "User not found" });
    }

    res.status(200).json(user);
  } catch (error) {
    res.status(500).json({ message: "Database error", error });
  }
});

// Add coins to the account of the calling admin
router.post(
  "/coins",
  authenticateToken,
  authorizeRoles(["admin"]),
  async (req, res) => {
    const { available_coins, free_coins } = req.body;

    const amounts = [available_coins ?? 0, free_coins ?? 0];
    if (!amounts.every((n) => Number.isInteger(n) && n >= 0)) {
      return res
        .status(400)
        .json({ message: "Coins must be non-negative integers" });
    }

    try {
      const [result] = await pool.execute(
        `UPDATE users SET available_coins = available_coins + ?, free_coins = free_coins + ? WHERE id = ?`,
        [available_coins || 0, free_coins || 0, req.user.id]
      );

      if (result.affectedRows === 0) {
        return res.status(404).json({ message: "User not found" });
      }

      res.status(200).json({ message: "Coins updated successfully" });
    } catch (error) {
      res.status(500).json({ message: "Database error", error });
    }
  },
);
