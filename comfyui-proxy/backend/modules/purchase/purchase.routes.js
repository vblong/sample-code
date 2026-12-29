import express from "express";
import {
  authenticateToken,
  authorizeRoles,
} from "../../helper/authentication.js";
import { endpointError } from "../../helper/endpoint.helper.js";
import { Payment } from "../../db/model_registry.js";
export const router = express.Router();

router.get(
  "/purchase",
  authenticateToken,
  authorizeRoles(["admin"]),
  async (req, res) => {
    try {
      // Kept for the admin screen; new rows are in `payments`.
      const purchases = await Payment.findAll({
        order: [["createdAt", "DESC"]],
      });
      return res.json(purchases);
    } catch (err) {
      return endpointError(res, err);
    }
  }
);
