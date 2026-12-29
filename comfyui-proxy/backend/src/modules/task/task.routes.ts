import express from "express";
import { v4 as uuidv4 } from "uuid";
import {
    authenticateToken,
    authorizeRoles,
    optionalAuthentication,
} from "../../../helper/authentication.js";
import { endpointError } from "../../../helper/endpoint.helper.js";
import { diManager } from "../../../main.js";
import { DiToken } from "../core/dependency-injector/service-token.js";
import { inputSlots } from "../workflow/workflow-engine.js";
import { WORKFLOW_KEY_RE, WorkflowError } from "../workflow/workflow.types.js";
import { TaskOrderService } from "./task-order.service.js";
import { isTaskImageKind, receiveTaskImage } from "./task-images.js";
import { MAX_TASK_VIDEO_BYTES } from "./task-video.js";
import {
    parseOrderOptions,
    ReceivedFile,
    receiveMultipart,
    removeFiles,
    validateUploadedFiles,
} from "./task-upload.js";
import { TaskService } from "./task.service.js";

const tasks = (): TaskService => diManager.get(DiToken.Task);
const taskOrders = (): TaskOrderService => diManager.get(DiToken.TaskOrder);

function fail(res: express.Response, err: any) {
    if (err instanceof WorkflowError) {
        return res
            .status(err.status)
            .json({ message: err.message, errors: err.errors });
    }
    return endpointError(res, err);
}

const parseId = (value: unknown) => {
    const id = Number(value);
    return Number.isInteger(id) && id > 0 ? id : null;
};

// What users order from.
export const taskRoutes = express.Router();

// The catalogue is public: anybody can look at the live tasks, and a login is only needed to
// order. An admin's token also shows the test tasks; any other visitor, one with an expired token
// included, gets the live ones.
taskRoutes.get("/tasks", optionalAuthentication, async (req: any, res) => {
    try {
        return res.json({ tasks: await tasks().listOrderable(req.user?.role) });
    } catch (err: any) {
        return fail(res, err);
    }
});

// Creates an order for a task. multipart/form-data with one file field per input slot of the
// task (see `inputs` of GET /tasks) and an optional text field `options`: a JSON object with the
// options the user chose. Nothing is charged unless everything is valid.
taskRoutes.post("/tasks/:id/orders", authenticateToken, async (req: any, res) => {
    const id = parseId(req.params.id);
    if (!id) return res.status(400).json({ message: "Invalid task id" });

    let files: ReceivedFile[] = [];
    try {
        const ctx = await tasks().getForOrder(id, req.user?.role);
        const orderId = uuidv4();
        const slots = inputSlots(ctx.def);

        const received = await receiveMultipart(req, res, slots, orderId);
        files = await validateUploadedFiles(received.files, slots, orderId);
        const options = parseOrderOptions(received.options);

        const order = await taskOrders().create(ctx, {
            userId: req.user.id,
            orderId,
            options,
            files,
        });
        return res.status(201).json(order);
    } catch (err: any) {
        removeFiles(files);
        return fail(res, err);
    }
});

// Task management. Mounted before the global JSON parser, like the workflow admin routes,
// so that authentication runs before the body is read.
export const taskAdminRoutes = express.Router();
taskAdminRoutes.use(
    authenticateToken,
    authorizeRoles(["admin"]),
    express.json({ limit: "1mb" }),
);

taskAdminRoutes.get("/", async (_req, res) => {
    try {
        return res.json({ tasks: await tasks().listForAdmin() });
    } catch (err: any) {
        return fail(res, err);
    }
});

// The inputs and task params of a workflow, to build the preset form before a task exists.
taskAdminRoutes.get("/workflow-schema/:key", async (req, res) => {
    try {
        const key = String(req.params.key);
        if (!WORKFLOW_KEY_RE.test(key)) {
            return res.status(400).json({ message: "Invalid workflow key" });
        }
        return res.json(await tasks().describeWorkflow(key));
    } catch (err: any) {
        return fail(res, err);
    }
});

// Puts the tasks in the order users see them. Body: { ids: [taskId, ...] }, first to last.
// Registered before "/:id", which would take "order" for an id.
taskAdminRoutes.put("/order", async (req, res) => {
    try {
        return res.json(await tasks().reorder(req.body));
    } catch (err: any) {
        return fail(res, err);
    }
});

taskAdminRoutes.get("/:id", async (req, res) => {
    try {
        const id = parseId(req.params.id);
        if (!id) return res.status(400).json({ message: "Invalid task id" });
        return res.json(await tasks().getForAdmin(id));
    } catch (err: any) {
        return fail(res, err);
    }
});

taskAdminRoutes.post("/", async (req, res) => {
    try {
        return res.status(201).json(await tasks().create(req.body));
    } catch (err: any) {
        return fail(res, err);
    }
});

// Creates a hidden copy of a task. Body: { name, workflowKey? }. Everything else is copied.
taskAdminRoutes.post("/:id/duplicate", async (req, res) => {
    try {
        const id = parseId(req.params.id);
        if (!id) return res.status(400).json({ message: "Invalid task id" });
        return res.status(201).json(await tasks().duplicate(id, req.body));
    } catch (err: any) {
        return fail(res, err);
    }
});

// Partial: only the fields that are sent change. { "workflowKey": null } unassigns the workflow.
taskAdminRoutes.put("/:id", async (req, res) => {
    try {
        const id = parseId(req.params.id);
        if (!id) return res.status(400).json({ message: "Invalid task id" });
        return res.json(await tasks().update(id, req.body));
    } catch (err: any) {
        return fail(res, err);
    }
});

taskAdminRoutes.delete("/:id", async (req, res) => {
    try {
        const id = parseId(req.params.id);
        if (!id) return res.status(400).json({ message: "Invalid task id" });
        return res.json({ message: "success", ...(await tasks().softDelete(id)) });
    } catch (err: any) {
        return fail(res, err);
    }
});

// The before and after pictures of a task. PUT replaces the picture of that kind with the
// file of the multipart field "image"; DELETE removes it. Both return the updated task.
// The example picture of one value of one option (a user scoped param of the task's workflow).
// `value` is the value as text, URL encoded: "true", "5", "Beach". multipart with one file in the
// field "image", like the before/after pictures.
taskAdminRoutes.put("/:id/option-images/:param/:value", async (req, res) => {
    try {
        const id = parseId(req.params.id);
        if (!id) return res.status(400).json({ message: "Invalid task id" });
        const upload = await receiveTaskImage(req, res, MAX_TASK_VIDEO_BYTES);
        return res.json(await tasks().setOptionImage(id, String(req.params.param), req.params.value, upload));
    } catch (err: any) {
        return fail(res, err);
    }
});

taskAdminRoutes.delete("/:id/option-images/:param/:value", async (req, res) => {
    try {
        const id = parseId(req.params.id);
        if (!id) return res.status(400).json({ message: "Invalid task id" });
        return res.json(await tasks().removeOptionImage(id, String(req.params.param), req.params.value));
    } catch (err: any) {
        return fail(res, err);
    }
});

taskAdminRoutes.put("/:id/images/:kind", async (req, res) => {
    try {
        const id = parseId(req.params.id);
        const kind = req.params.kind;
        if (!id) return res.status(400).json({ message: "Invalid task id" });
        if (!isTaskImageKind(kind)) {
            return res.status(400).json({ message: "The image kind must be before or after" });
        }
        const upload = await receiveTaskImage(req, res, MAX_TASK_VIDEO_BYTES);
        return res.json(await tasks().setImage(id, kind, upload));
    } catch (err: any) {
        return fail(res, err);
    }
});

taskAdminRoutes.delete("/:id/images/:kind", async (req, res) => {
    try {
        const id = parseId(req.params.id);
        const kind = req.params.kind;
        if (!id) return res.status(400).json({ message: "Invalid task id" });
        if (!isTaskImageKind(kind)) {
            return res.status(400).json({ message: "The image kind must be before or after" });
        }
        return res.json(await tasks().removeImage(id, kind));
    } catch (err: any) {
        return fail(res, err);
    }
});
