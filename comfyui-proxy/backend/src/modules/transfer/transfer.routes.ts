import express from "express";
import { authenticateToken, authorizeRoles } from "../../../helper/authentication.js";
import { endpointError } from "../../../helper/endpoint.helper.js";
import { diManager } from "../../../main.js";
import { DiToken } from "../core/dependency-injector/service-token.js";
import { WorkflowError } from "../workflow/workflow.types.js";
import { parseExportSelection, parseImportRequest } from "./transfer-input.js";
import { TransferService } from "./transfer.service.js";

const transfer = (): TransferService => diManager.get(DiToken.Transfer);

function fail(res: express.Response, err: any) {
    if (err instanceof WorkflowError) {
        return res.status(err.status).json({ message: err.message, errors: err.errors });
    }
    return endpointError(res, err);
}

// Moving workflows and tasks between environments. Admin only, with its own (larger) body
// parser like the other admin routers, so it is mounted before the global one.
export const transferAdminRoutes = express.Router();
transferAdminRoutes.use(authenticateToken, authorizeRoles(["admin"]), express.json({ limit: "20mb" }));

// { workflows?: keys, tasks?: ids, nodeClasses?: ids, withDependencies? } -> the file to save.
transferAdminRoutes.post("/export", async (req: any, res) => {
    try {
        return res.json(await transfer().export(parseExportSelection(req.body), req.user?.id));
    } catch (err: any) {
        return fail(res, err);
    }
});

// { bundle } -> what importing it here would do. Nothing is changed.
transferAdminRoutes.post("/preview", async (req, res) => {
    try {
        return res.json(await transfer().preview(parseImportRequest(req.body).bundle));
    } catch (err: any) {
        return fail(res, err);
    }
});

// { bundle, selection?, activateWorkflows? } -> one result per item. Items are independent: one
// that fails does not stop the others.
transferAdminRoutes.post("/import", async (req: any, res) => {
    try {
        return res.json(await transfer().import(parseImportRequest(req.body), req.user?.id));
    } catch (err: any) {
        return fail(res, err);
    }
});
