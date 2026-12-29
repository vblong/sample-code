import express from "express";
import { authenticateToken } from "../../../helper/authentication.js";
import { endpointError } from "../../../helper/endpoint.helper.js";

export const editV2Router = express.Router();

editV2Router.get("/v2/edit/:id", authenticateToken, async (req, res) => {
    try {
        return res.json({ result: true });
    } catch (err: any) {
        return endpointError(res, err);
    }
});
