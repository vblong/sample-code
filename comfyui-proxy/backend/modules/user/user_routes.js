import express from "express";
import { pool } from "../../db/db.js";
import { PricingService } from "../../src/modules/pricing/pricing.service.js";
import {
  authenticateToken,
  authorizeRoles,
} from "../../helper/authentication.js";
import {
  endpointError,
  endpointSuccess,
} from "../../helper/endpoint.helper.js";
import { User } from "../../db/model_registry.js";
export const router = express.Router();
const pricing = new PricingService();

router.get(
  "/user",
  authenticateToken,
  authorizeRoles(["admin"]),
  async (req, res) => {
    try {
      const users = await User.findAll();
      return res.json(users);
    } catch (err) {
      return endpointError(res, err);
    }
  }
);

router.get("/get-free-tokens", authenticateToken, async (req, res) => {
  const userId = req.user.id; // Extracted from authenticateToken middleware

  if (!userId) {
    return res.status(400).json({ error: "User ID is required" });
  }

  try {
    // Get the user's lastFreeCoinsAdded and free_coins
    const query =
      "SELECT lastFreeCoinsAdded, free_coins FROM users WHERE id = ?";
    const [result] = await pool.execute(query, [userId]);
    if (result.length === 0) {
      return res.status(404).json({ error: "User not found" });
    }

    const { lastFreeCoinsAdded, free_coins } = result[0];
    const currentDate = new Date();
    const lastDate = new Date(lastFreeCoinsAdded);
    // Check if the lastFreeCoinsAdded is not today
    const isDifferentDay =
      lastDate.toDateString() !== currentDate.toDateString();
    if (isDifferentDay) {
      // The amount is a setting, so it can change without a deploy.
      const amount = await pricing.getFreeTokensAmount();
      const updateQuery =
        "UPDATE users SET free_coins = ?, lastFreeCoinsAdded = ? WHERE id = ?";
      await pool.execute(updateQuery, [amount, currentDate, userId]);

      return res.status(200).json({
        message: `Free coins updated to ${amount}`,
      });
    } else {
      return res.status(400).json({
        message: "Free coins not updated. Already claimed for today.",
        free_coins,
      });
    }
  } catch (error) {
    console.error("Error fetching or updating user:", error);
    return res.status(500).json({ error: "Internal server error" });
  }
});
