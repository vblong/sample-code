import express from "express";
import {
    authenticateToken,
    authorizeRoles,
} from "../../../helper/authentication.js";
import { diManager } from "../../../main.js";
import { DiToken } from "../core/dependency-injector/service-token.js";
import { WorkflowError } from "../workflow/workflow.types.js";
import { PricingService } from "./pricing.service.js";

const pricing = (): PricingService => diManager.get(DiToken.Pricing);

function fail(res: express.Response, err: any) {
    if (err instanceof WorkflowError) {
        return res
            .status(err.status)
            .json({ message: err.message, errors: err.errors });
    }
    console.error("[pricing]", err);
    return res.status(500).json({ message: "Something went wrong" });
}

function parseId(value: unknown): number | null {
    const id = Number(value);
    return Number.isInteger(id) && id > 0 ? id : null;
}

// Mounted before the global JSON parser, like the other admin routes, so authentication runs
// before the body is read.
export const priceBundleAdminRoutes = express.Router();
priceBundleAdminRoutes.use(
    authenticateToken,
    authorizeRoles(["admin"]),
    express.json({ limit: "1mb" }),
);

priceBundleAdminRoutes.get("/", async (_req, res) => {
    try {
        return res.json({ bundles: await pricing().listAll() });
    } catch (err: any) {
        return fail(res, err);
    }
});

// Registered before "/:id", which would take "order" for an id.
priceBundleAdminRoutes.put("/order", async (req, res) => {
    try {
        return res.json({ changes: await pricing().reorder(req.body) });
    } catch (err: any) {
        return fail(res, err);
    }
});

priceBundleAdminRoutes.post("/", async (req, res) => {
    try {
        return res.status(201).json(await pricing().create(req.body));
    } catch (err: any) {
        return fail(res, err);
    }
});

priceBundleAdminRoutes.put("/:id", async (req, res) => {
    try {
        const id = parseId(req.params.id);
        if (!id) return res.status(400).json({ message: "Invalid bundle id" });
        return res.json(await pricing().update(id, req.body));
    } catch (err: any) {
        return fail(res, err);
    }
});

priceBundleAdminRoutes.delete("/:id", async (req, res) => {
    try {
        const id = parseId(req.params.id);
        if (!id) return res.status(400).json({ message: "Invalid bundle id" });
        return res.json({ message: "success", ...(await pricing().deactivate(id)).get({ plain: true }) });
    } catch (err: any) {
        return fail(res, err);
    }
});

export const settingsAdminRoutes = express.Router();
settingsAdminRoutes.use(
    authenticateToken,
    authorizeRoles(["admin"]),
    express.json({ limit: "1mb" }),
);

settingsAdminRoutes.get("/", async (_req, res) => {
    try {
        return res.json({ settings: await pricing().getSettings() });
    } catch (err: any) {
        return fail(res, err);
    }
});

settingsAdminRoutes.put("/", async (req, res) => {
    try {
        return res.json({ settings: await pricing().setSettings(req.body) });
    } catch (err: any) {
        return fail(res, err);
    }
});
