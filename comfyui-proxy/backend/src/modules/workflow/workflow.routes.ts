import express from "express";
import {
    authenticateToken,
    authorizeRoles,
} from "../../../helper/authentication.js";
import { endpointError } from "../../../helper/endpoint.helper.js";
import { diManager } from "../../../main.js";
import { OrderService } from "../../../modules/orders/orders.service.js";
import { DiToken } from "../core/dependency-injector/service-token.js";
import { buildWorkflow } from "./workflow-engine.js";
import { importApiGraph } from "./workflow-import.js";
import { findDisallowedClasses, validateDraft } from "./workflow-validator.js";
import { NodeClassService } from "./node-class.service.js";
import { WorkflowService } from "./workflow.service.js";
import { WorkflowError } from "./workflow.types.js";

const workflows = (): WorkflowService => diManager.get(DiToken.Workflow);
const nodeClasses = (): NodeClassService => diManager.get(DiToken.NodeClass);

function fail(res: express.Response, err: any) {
    if (err instanceof WorkflowError) {
        return res
            .status(err.status)
            .json({ message: err.message, errors: err.errors });
    }
    return endpointError(res, err);
}

const parseVersion = (value: unknown) => {
    const version = Number(value);
    return Number.isInteger(version) && version > 0 ? version : null;
};

// Used by the order screens of the frontend.
export const workflowRoutes = express.Router();

workflowRoutes.get(
    "/workflows/:key/schema",
    authenticateToken,
    async (req: any, res) => {
        try {
            const schema = await workflows().getPublicSchema(String(req.params.key));
            if (!schema)
                return res.status(404).json({ message: "Workflow not found" });
            return res.json(schema);
        } catch (err: any) {
            return fail(res, err);
        }
    },
);

workflowRoutes.get(
    "/order/:orderId/outputs",
    authenticateToken,
    async (req: any, res) => {
        try {
            const orderService: OrderService = diManager.get(DiToken.Order);
            const order = await orderService.getById(String(req.params.orderId));
            if (!order) return res.status(404).json({ message: "Order not found" });
            if (order.userId !== req.user.id && req.user.role !== "admin") {
                return res.status(403).json({ message: "Access denied" });
            }
            return res.json({ outputs: await workflows().getOrderOutputs(order.id) });
        } catch (err: any) {
            return fail(res, err);
        }
    },
);

// Workflow editing. Mounted before the global JSON parser because graphs are larger
// than its default limit; authentication runs before the body is read.
export const workflowAdminRoutes = express.Router();
workflowAdminRoutes.use(
    authenticateToken,
    authorizeRoles(["admin"]),
    express.json({ limit: "5mb" }),
);

workflowAdminRoutes.get("/", async (_req, res) => {
    try {
        return res.json({ workflows: await workflows().listWorkflows() });
    } catch (err: any) {
        return fail(res, err);
    }
});

// The node classes workflows may use: the built-in list, the ones from the environment and the
// ones an admin allowed here. Registered before "/:key", which would take "node-classes" for a key.
workflowAdminRoutes.get("/node-classes", async (_req, res) => {
    try {
        return res.json(await nodeClasses().list());
    } catch (err: any) {
        return fail(res, err);
    }
});

// Allows a node class: { className, loaderKind?, note? }. Anything that is allowed can run on
// the ComfyUI machine, so this is for admins only and every change is logged.
workflowAdminRoutes.post("/node-classes", async (req: any, res) => {
    try {
        return res.status(201).json(await nodeClasses().add(req.body, req.user?.id));
    } catch (err: any) {
        return fail(res, err);
    }
});

// Takes an allowed class away again. Workflows already saved keep running; saving a new
// version that uses the class is refused from now on.
workflowAdminRoutes.delete("/node-classes/:id", async (req: any, res) => {
    try {
        const id = Number(req.params.id);
        if (!Number.isInteger(id) || id < 1) {
            return res.status(400).json({ message: "Invalid id" });
        }
        await nodeClasses().remove(id, req.user?.id);
        return res.json({ message: "success" });
    } catch (err: any) {
        return fail(res, err);
    }
});

// Turns a "Save (API Format)" export from ComfyUI into a draft with readable node ids.
workflowAdminRoutes.post("/import", async (req, res) => {
    try {
        const { graph, aliases, key } = req.body ?? {};
        const service = workflows();
        const active =
            typeof key === "string" ? await service.getActive(key) : null;
        const result = importApiGraph(graph, {
            ...(aliases && typeof aliases === "object" ? { aliases } : {}),
            ...(active?.sourceIds
                ? { previous: { graph: active.graph, sourceIds: active.sourceIds } }
                : {}),
        });
        return res.json({ ...result, disallowedClasses: findDisallowedClasses(result.graph) });
    } catch (err: any) {
        return fail(res, err);
    }
});

workflowAdminRoutes.get("/:key", async (req, res) => {
    try {
        const key = String(req.params.key);
        const service = workflows();
        const [versions, active] = await Promise.all([
            service.listVersions(key),
            service.getActive(key),
        ]);
        if (!versions.length)
            return res.status(404).json({ message: "Workflow not found" });
        return res.json({ key, versions, active });
    } catch (err: any) {
        return fail(res, err);
    }
});

workflowAdminRoutes.get("/:key/versions/:version", async (req, res) => {
    try {
        const version = parseVersion(req.params.version);
        const def = version
            ? await workflows().getVersion(String(req.params.key), version)
            : null;
        if (!def)
            return res.status(404).json({ message: "Workflow version not found" });
        return res.json(def);
    } catch (err: any) {
        return fail(res, err);
    }
});

// Saves a new version. It only goes live when activate is true (or via /activate).
workflowAdminRoutes.put("/:key", async (req: any, res) => {
    try {
        const {
            graph,
            params,
            outputs,
            contextProviders,
            sourceIds,
            note,
            activate,
            force,
        } = req.body ?? {};
        const created = await workflows().createVersion(
            String(req.params.key),
            { graph, params: params ?? {}, outputs, contextProviders, sourceIds },
            {
                note,
                activate: activate === true,
                force: force === true,
                userId: req.user?.id,
            },
        );
        return res.status(201).json(created);
    } catch (err: any) {
        return fail(res, err);
    }
});

// Copies a version (default: the active one) into a new workflow. The copy starts inactive.
workflowAdminRoutes.post("/:key/duplicate", async (req: any, res) => {
    try {
        const { newKey, version } = req.body ?? {};
        let source: number | undefined;
        if (version !== undefined && version !== null) {
            const parsed = parseVersion(version);
            if (!parsed) return res.status(400).json({ message: "Invalid version" });
            source = parsed;
        }
        const created = await workflows().duplicate(String(req.params.key), newKey, {
            version: source,
            userId: req.user?.id,
        });
        return res.status(201).json(created);
    } catch (err: any) {
        return fail(res, err);
    }
});

// Refused (409) while the version is active or running orders are pinned to it.
workflowAdminRoutes.delete("/:key/versions/:version", async (req, res) => {
    try {
        const version = parseVersion(req.params.version);
        if (!version) return res.status(400).json({ message: "Invalid version" });
        await workflows().deleteVersion(String(req.params.key), version);
        return res.json({ message: "success" });
    } catch (err: any) {
        return fail(res, err);
    }
});

// Deletes every version. Refused (409) while open or running orders use the workflow.
workflowAdminRoutes.delete("/:key", async (req, res) => {
    try {
        await workflows().deleteWorkflow(String(req.params.key));
        return res.json({ message: "success" });
    } catch (err: any) {
        return fail(res, err);
    }
});

workflowAdminRoutes.post("/validate", async (req, res) => {
    try {
        const errors = validateDraft(req.body);
        return res.status(errors.length ? 400 : 200).json({
            valid: !errors.length,
            errors,
            // So that a screen can offer to allow them, instead of parsing the messages.
            disallowedClasses: findDisallowedClasses(req.body?.graph),
        });
    } catch (err: any) {
        return fail(res, err);
    }
});

// Refused (409) when tasks of this workflow would no longer fit; send { "force": true } to
// activate anyway.
workflowAdminRoutes.post(
    "/:key/versions/:version/activate",
    async (req, res) => {
        try {
            const version = parseVersion(req.params.version);
            if (!version) return res.status(400).json({ message: "Invalid version" });
            await workflows().activate(String(req.params.key), version, {
                force: req.body?.force === true,
            });
            return res.json({ message: "success" });
        } catch (err: any) {
            return fail(res, err);
        }
    },
);

// Dry run: returns the graph that would be sent to ComfyUI, nothing is submitted.
workflowAdminRoutes.post("/:key/test", async (req, res) => {
    try {
        const key = String(req.params.key);
        const { version, values, server, task } = req.body ?? {};
        const service = workflows();
        const def =
            version !== undefined
                ? await service.getVersion(key, Number(version))
                : await service.getActive(key);
        if (!def) return res.status(404).json({ message: "Workflow not found" });
        return res.json({
            version: def.version,
            ...buildWorkflow(def, { user: values, server, task }),
        });
    } catch (err: any) {
        return fail(res, err);
    }
});
