import axios from "axios";
import fs from "fs";
import path from "path";
import { API, CONSTS } from "../../../consts.js";
import { loadFile } from "../../../helper/fileHelper.js";
import {
    changeJobStatus,
    declineJob,
} from "../../../helper/order-helper.js";
import { s3V3UploadFile } from "../../../helper/s3.js";
import { diManager } from "../../../main.js";
import {
    Order,
    OrderStatus,
    OrderType,
} from "../../../modules/orders/orders.model.js";
import { OrderService } from "../../../modules/orders/orders.service.js";
import { ComfyJobStatus, ComfyUIService } from "../comfy/comfy-ui.service.js";
import { DiToken } from "../core/dependency-injector/service-token.js";
import { TaskService } from "../task/task.service.js";
import { AttemptTracker } from "./attempt-tracker.js";
import { buildWorkflow, fileSlot, isParamRequired } from "./workflow-engine.js";
import { collectOutputs } from "./workflow-outputs.js";
import { OrderInput, OrderOutput } from "./workflow.model.js";
import { parseOptions, WorkflowService } from "./workflow.service.js";
import {
    isFileParamType,
    WorkflowDefinition,
    WorkflowError,
} from "./workflow.types.js";

type ContextProvider = (
    order: Order,
    orderService: OrderService,
) => Promise<Record<string, unknown>>;

// Server side values for the "server" params of a workflow.
// Names must be listed in KNOWN_CONTEXT_PROVIDERS.
const CONTEXT_PROVIDERS: Record<string, ContextProvider> = {
    "order-datas": async (order, orderService) => {
        const { modelName, posPrompt, negPrompt } =
            await orderService.getOrderDatas(order);
        return {
            checkpointName: modelName,
            positivePrompt: posPrompt,
            negativePrompt: negPrompt,
        };
    },
};

const MAX_DOWNLOAD_BYTES = 300 * 1024 * 1024;

// The scheduler looks at the oldest order every 5 seconds. An order that keeps failing for a
// reason that may be temporary (ComfyUI down, S3 error) is tried this many times in a row, about
// two minutes, and is then declined instead of blocking every order behind it.
export const MAX_ATTEMPTS = 24;
// How often ComfyUI may lose the same job before it is given up on. A job that keeps killing
// the server would otherwise be resubmitted forever.
export const MAX_REOPENS = 2;

// What the user reads in the declineReason of the order.
const MESSAGE = {
    unavailable: "This task is no longer available",
    inputMissing: "Your input file is no longer available",
    failed: "The job failed",
    gaveUp: "The job could not be processed, please try again later",
};

// A failure that retrying cannot fix. The order is declined (and refunded) right away.
class PermanentFailure extends Error {
    constructor(
        readonly userMessage: string,
        detail?: string,
    ) {
        super(detail ?? userMessage);
    }
}

function readInput(storageKey: string): Buffer | null {
    const file = path.join(process.cwd(), "uploads", storageKey);
    return fs.existsSync(file) ? fs.readFileSync(file) : null;
}

interface SubmitContext {
    // Values of the task scoped params. Empty for the legacy orders whose type is the workflow key.
    presets: Record<string, unknown>;
    // True when the files come from order_inputs, false for the legacy fixed upload slots.
    fromInputs: boolean;
}

// Generic replacement for the per task solvers: builds the graph of a stored workflow, sends
// it to ComfyUI and collects every declared output. It never throws: whatever goes wrong is
// either retried on the next tick or ends in a declined order.
export class WorkflowRunner {
    private readonly busy = new Set<string>();
    private readonly failures = new AttemptTracker();
    private readonly reopened = new AttemptTracker();

    // Legacy orders: the workflow is the one stored under the type of the order.
    async run(order: Order, def: WorkflowDefinition) {
        await this.guarded(order, async () => {
            if (order.status === OrderStatus.OPEN) {
                await this.submit(order, def, { presets: {}, fromInputs: false });
            } else {
                await this.collect(order, def);
            }
        });
    }

    // Orders of a task: the workflow and the presets come from the task, the files from
    // order_inputs. A running order is collected with the version it was submitted with.
    async runTaskOrder(order: Order) {
        await this.guarded(order, async () => {
            if (order.status === OrderStatus.OPEN) {
                const tasks: TaskService = diManager.get(DiToken.Task);
                const loaded = await tasks.loadForRun(order.taskId);
                if (!loaded.ok) throw new PermanentFailure(MESSAGE.unavailable, loaded.reason);
                await this.submit(order, loaded.def, {
                    presets: loaded.presets,
                    fromInputs: true,
                });
                return;
            }
            const workflows: WorkflowService = diManager.get(DiToken.Workflow);
            const def =
                order.workflowKey && order.workflowVersion
                    ? await workflows.getVersion(order.workflowKey, order.workflowVersion)
                    : null;
            if (!def) {
                throw new PermanentFailure(MESSAGE.unavailable, "the workflow version of the order is gone");
            }
            await this.collect(order, def);
        });
    }

    // The scheduler may start the next tick while a slow upload or download is still going.
    private async guarded(order: Order, work: () => Promise<void>) {
        if (this.busy.has(order.id)) return;
        this.busy.add(order.id);
        try {
            await work();
            this.failures.clear(order.id);
        } catch (err: any) {
            await this.handleError(order, err);
        } finally {
            this.busy.delete(order.id);
        }
    }

    private async handleError(order: Order, err: any) {
        if (err instanceof PermanentFailure) {
            console.error(`Order ${order.id} cannot be processed: ${err.message}`);
            await this.fail(order, err.userMessage);
            return;
        }
        const attempts = this.failures.failure(order.id);
        console.error(
            `Order ${order.id}: attempt ${attempts}/${MAX_ATTEMPTS} failed`,
            err?.message ?? err,
        );
        if (attempts >= MAX_ATTEMPTS) await this.fail(order, MESSAGE.gaveUp);
    }

    // Task orders are refunded exactly. The legacy orders keep their old behaviour.
    private async fail(order: Order, reason: string) {
        this.failures.clear(order.id);
        this.reopened.clear(order.id);
        try {
            if (order.type === OrderType.TASK) {
                const orderService: OrderService = diManager.get(DiToken.Order);
                const refunded = await orderService.declineAndRefund(order.id, reason);
                console.log(`Order ${order.id} declined${refunded ? " and refunded" : ""}: ${reason}`);
            } else {
                await declineJob(order.id, reason);
            }
        } catch (err: any) {
            console.error(`Could not decline order ${order.id}`, err?.message ?? err);
        }
    }

    private async submit(order: Order, def: WorkflowDefinition, ctx: SubmitContext) {
        const comfy: ComfyUIService = diManager.get(DiToken.ComfyUI);
        const orderService: OrderService = diManager.get(DiToken.Order);
        const user = parseOptions(order.options);
        const server: Record<string, unknown> = {};

        for (const name of def.contextProviders ?? []) {
            const provider = CONTEXT_PROVIDERS[name];
            if (!provider) throw new Error(`Unknown context provider ${name}`);
            Object.assign(server, await provider(order, orderService));
        }

        const inputs = ctx.fromInputs
            ? await OrderInput.findAll({ where: { orderId: order.id } })
            : [];
        for (const [name, param] of Object.entries(def.params)) {
            if (!isFileParamType(param.type)) continue;

            if (!ctx.fromInputs) {
                // Legacy: the fixed jpg uploads of the old order flows.
                if (param.type !== "image") continue;
                const source = param.source ?? "input_image";
                const data = loadFile(order.id, source, "jpg");
                if (!data?.length) {
                    if (!isParamRequired(param)) continue;
                    throw new PermanentFailure("Image not uploaded or deleted");
                }
                const filename = `${order.id}_${source}.jpg`;
                await comfy.uploadImage(filename, data);
                server[name] = filename;
                continue;
            }

            const input = inputs.find((i) => i.slot === fileSlot(name, param));
            if (!input) {
                if (!isParamRequired(param)) continue;
                throw new PermanentFailure(MESSAGE.inputMissing, `no file for "${name}"`);
            }
            const data = readInput(input.storageKey);
            if (!data) {
                throw new PermanentFailure(MESSAGE.inputMissing, `${input.storageKey} is gone`);
            }
            server[name] = await comfy.uploadFile(input.storageKey, data, input.mime);
        }

        let graph;
        try {
            graph = buildWorkflow(def, { user, task: ctx.presets, server }).graph;
        } catch (err: any) {
            if (!(err instanceof WorkflowError)) throw err;
            throw new PermanentFailure("Invalid options", err.errors.join("; "));
        }

        let comfyJobId: string | undefined;
        try {
            const response = await axios.post(API.ComfyUI.prompt, { prompt: graph });
            comfyJobId = response?.data?.prompt_id;
        } catch (err: any) {
            if (err?.response?.status !== 400) throw err;
            throw new PermanentFailure(
                "Error: job rejected",
                `ComfyUI rejected workflow ${def.key}: ${JSON.stringify(err.response.data?.node_errors ?? err.response.data)}`,
            );
        }
        if (!comfyJobId?.length) throw new PermanentFailure("Error: job not generated");

        await orderService.updateOrder(order.id, {
            status: OrderStatus.STAGE1,
            comfyJobId,
            // so the outputs are collected with the same workflow version
            workflowKey: def.key,
            workflowVersion: def.version,
        });
    }

    private async collect(order: Order, def: WorkflowDefinition) {
        const comfy: ComfyUIService = diManager.get(DiToken.ComfyUI);
        const jobId = order.comfyJobId;
        if (!jobId?.length) throw new PermanentFailure("Error: job not assigned");

        let entry = (await comfy.getHistory(jobId))?.[jobId];
        if (!entry) {
            // Not finished: still waiting in the queue, or running.
            if (await comfy.isQueued(jobId)) return;
            // It may have finished between the two calls.
            entry = (await comfy.getHistory(jobId))?.[jobId];
        }
        if (!entry) {
            if (this.reopened.failure(order.id) > MAX_REOPENS) {
                throw new PermanentFailure(MESSAGE.failed, "ComfyUI lost the job repeatedly");
            }
            console.log("Comfy lost the job, reopen the order");
            await changeJobStatus(order.id, OrderStatus.OPEN);
            return;
        }
        if (entry.status?.status_str === ComfyJobStatus.ERROR) {
            throw new PermanentFailure("Job failed");
        }

        const { files, missing } = collectOutputs(order.id, def.outputs, entry.outputs);
        if (missing.length) {
            throw new PermanentFailure(`Output not found: ${missing.join(", ")}`);
        }

        for (const file of files) {
            const response = await axios.get(API.ComfyUI.download, {
                params: {
                    filename: file.filename,
                    subfolder: file.subfolder,
                    type: file.type,
                },
                responseType: "arraybuffer",
                maxContentLength: MAX_DOWNLOAD_BYTES,
            });
            fs.writeFileSync(`./uploads/${file.storageKey}`, response.data);
            const uploaded = await s3V3UploadFile(
                file.storageKey,
                CONSTS.AMAZON_S3.BUCKET_NAME,
            );
            if (!uploaded) throw new Error(`Upload failed: ${file.storageKey}`);
        }

        await OrderOutput.destroy({ where: { orderId: order.id } });
        await OrderOutput.bulkCreate(
            files.map((f) => ({
                orderId: order.id,
                name: f.name,
                kind: f.kind,
                role: f.role,
                idx: f.index,
                storageKey: f.storageKey,
                mime: f.mime,
            })),
        );
        this.reopened.clear(order.id);
        await changeJobStatus(order.id, OrderStatus.OFFER);
    }
}
