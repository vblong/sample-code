import express from "express";
import {
  authenticateToken,
  authorizeRoles,
} from "../../helper/authentication.js";
import { Option } from "../../db/model_registry.js";
import {
  endpointError,
  endpointSuccess,
} from "../../helper/endpoint.helper.js";

export const router = express.Router();

// get all (Admin)
router.get(
  "/options",
  authenticateToken,
  authorizeRoles(["admin"]),
  async (req, res) => {
    try {
      const options = await Option.findAll();
      return res.json(options);
    } catch (err) {
      return endpointError(res, err);
    }
  }
);

// get by id
router.get(
  "/options/:id",
  authenticateToken,
  authorizeRoles(["admin"]),
  async (req, res) => {
    try {
      const { id } = req.params;
      const option = await Option.findByPk(id);
      return res.json(option);
    } catch (err) {
      return endpointError(res, err);
    }
  }
);

// create
router.post(
  "/options",
  authenticateToken,
  authorizeRoles(["admin"]),
  async (req, res) => {
    try {
      const input = req.body;
      const option = await Option.create(input);
      return res.json(option);
    } catch (err) {
      return endpointError(res, err);
    }
  }
);

// update
router.put(
  "/options/:id",
  authenticateToken,
  authorizeRoles(["admin"]),
  async (req, res) => {
    try {
      const { id } = req.params;
      const option = await Option.findByPk(id);
      if (!option) return endpointError(res, new Error("Not found"));
      await option.update(req.body);
      return res.json(option);
    } catch (err) {
      return endpointError(res, err);
    }
  }
);

// delete
router.delete(
  "/options/:id",
  authenticateToken,
  authorizeRoles(["admin"]),
  async (req, res) => {
    try {
      const { id } = req.params;
      const option = await Option.findByPk(id);
      if (!option) return endpointError(res, new Error("Not found"));
      await option.destroy();
      return endpointSuccess(res);
    } catch (err) {
      return endpointError(res, err);
    }
  }
);
