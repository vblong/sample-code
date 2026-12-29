import { GetObjectCommand } from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import { UniqueConstraintError } from "sequelize";
import { CONSTS } from "../../../consts.js";
import { s3V3Client } from "../../../helper/s3.js";
import { Order, OrderStatus } from "../../../modules/orders/orders.model.js";
import { copyNote, draftFromDefinition } from "./workflow-duplicate.js";
import { computeExtraCost, publicSchema, resolveParams } from "./workflow-engine.js";
import { assertValidDraft } from "./workflow-validator.js";
import { buildTxt2ImgDraft } from "./workflow.seed.js";
import {
    OrderOutput,
    WorkflowRecord,
} from "./workflow.model.js";
import {
    WORKFLOW_KEY_RE,
    WorkflowDefinition,
    WorkflowDraft,
    WorkflowError,
} from "./workflow.types.js";
import {
    TaskConflict,
    findTaskConflicts,
    findTasksUsing,
} from "../task/task-conflicts.js";

// Keys that would clash with a fixed path under /admin/workflows.
const RESERVED_WORKFLOW_KEYS = ["node-classes"];

function conflictError(conflicts: TaskConflict[]) {
    return new WorkflowError(
        conflicts.flatMap((c) => c.issues.map((issue) => `Task "${c.name}": ${issue}`)),
        409,
    );
}

export function parseOptions(options: unknown): Record<string, unknown> {
    if (options && typeof options === "object") return options as Record<string, unknown>;
    if (typeof options !== "string" || !options.length) return {};
    try {
        const parsed = JSON.parse(options);
        return parsed && typeof parsed === "object" ? parsed : {};
    } catch {
        return {};
    }
}

export class WorkflowService {
    toDefinition(row: WorkflowRecord): WorkflowDefinition {
        const parse = <T>(text: string | null): T | undefined =>
            text ? (JSON.parse(text) as T) : undefined;
        const def: WorkflowDefinition = {
            key: row.workflowKey,
            version: row.version,
            graph: JSON.parse(row.graph),
            params: JSON.parse(row.params),
            outputs: JSON.parse(row.outputs),
        };
        const contextProviders = parse<string[]>(row.contextProviders);
        const sourceIds = parse<Record<string, string>>(row.sourceIds);
        if (contextProviders) def.contextProviders = contextProviders;
        if (sourceIds) def.sourceIds = sourceIds;
        return def;
    }

    async getActive(key: string): Promise<WorkflowDefinition | null> {
        const row = await WorkflowRecord.findOne({
            where: { workflowKey: key, isActive: true },
        });
        return row ? this.toDefinition(row) : null;
    }

    async getVersion(key: string, version: number) {
        const row = await WorkflowRecord.findOne({
            where: { workflowKey: key, version },
        });
        return row ? this.toDefinition(row) : null;
    }

    async listVersions(key: string) {
        const rows = await WorkflowRecord.findAll({
            where: { workflowKey: key },
            order: [["version", "DESC"]],
            attributes: ["version", "isActive", "note", "createdBy", "createdAt"],
        });
        return rows.map((r) => ({
            version: r.version,
            isActive: r.isActive,
            note: r.note,
            createdBy: r.createdBy,
            createdAt: r.createdAt,
        }));
    }

    async listWorkflows() {
        const rows = await WorkflowRecord.findAll({
            attributes: ["workflowKey", "version", "isActive"],
            order: [["workflowKey", "ASC"], ["version", "DESC"]],
        });
        const byKey = new Map<string, { key: string; activeVersion: number | null; latestVersion: number }>();
        for (const row of rows) {
            const entry = byKey.get(row.workflowKey) ?? {
                key: row.workflowKey,
                activeVersion: null,
                latestVersion: row.version,
            };
            if (row.isActive) entry.activeVersion = row.version;
            byKey.set(row.workflowKey, entry);
        }
        return [...byKey.values()];
    }

    // Going live changes what the tasks of this workflow run, so it is refused when their
    // presets would no longer fit. `force` activates anyway; those tasks then show up as
    // not ready until an admin fixes their presets.
    async createVersion(
        key: string,
        draft: unknown,
        options: {
            note?: string | undefined;
            activate?: boolean;
            force?: boolean;
            userId?: number | undefined;
        } = {},
    ) {
        if (!WORKFLOW_KEY_RE.test(key)) throw new WorkflowError("Invalid workflow key");
        // "/admin/workflows/node-classes" is the list of allowed node classes, not a workflow.
        if (RESERVED_WORKFLOW_KEYS.includes(key)) {
            throw new WorkflowError(`"${key}" is reserved and cannot be used as a workflow key`);
        }
        assertValidDraft(draft);
        const d: WorkflowDraft = draft;

        if (options.activate && !options.force) {
            const conflicts = await findTaskConflicts(key, d);
            if (conflicts.length) throw conflictError(conflicts);
        }

        const latest: number | null = await WorkflowRecord.max("version", {
            where: { workflowKey: key },
        });
        const row = await WorkflowRecord.create({
            workflowKey: key,
            version: (latest ?? 0) + 1,
            graph: JSON.stringify(d.graph),
            params: JSON.stringify(d.params),
            outputs: JSON.stringify(d.outputs),
            contextProviders: d.contextProviders ? JSON.stringify(d.contextProviders) : null,
            sourceIds: d.sourceIds ? JSON.stringify(d.sourceIds) : null,
            note: options.note?.slice(0, 255) ?? null,
            isActive: false,
            createdBy: options.userId ?? null,
        });
        if (options.activate) await this.activate(key, row.version, { force: true });
        return this.toDefinition(await row.reload());
    }

    // Copies a version of a workflow into a new workflow, as its version 1. The copy goes through
    // the normal save path, so the validator runs on it, and it starts inactive: tasks cannot
    // use it until an admin activates a version. `version` defaults to the active version, or
    // the latest one when none is active.
    async duplicate(
        key: string,
        newKey: unknown,
        options: { version?: number | undefined; userId?: number | undefined } = {},
    ) {
        const source =
            options.version !== undefined
                ? await this.getVersion(key, options.version)
                : ((await this.getActive(key)) ?? (await this.getLatest(key)));
        if (!source) {
            throw new WorkflowError(
                options.version !== undefined ? "Workflow version not found" : "Workflow not found",
                404,
            );
        }
        if (typeof newKey !== "string" || !WORKFLOW_KEY_RE.test(newKey)) {
            throw new WorkflowError(
                "The new key must be 2 to 64 characters: lowercase letters, digits, - and _, starting with a letter",
            );
        }
        const exists = () => new WorkflowError(`Workflow "${newKey}" already exists`, 409);
        if (await WorkflowRecord.count({ where: { workflowKey: newKey } })) throw exists();

        try {
            return await this.createVersion(newKey, draftFromDefinition(source), {
                note: copyNote(source.key, source.version),
                userId: options.userId,
            });
        } catch (err) {
            // Two copies to the same key at the same moment: the unique index lets one through.
            if (err instanceof UniqueConstraintError) throw exists();
            throw err;
        }
    }

    // The active version, or the latest one when none is active.
    async getActiveOrLatest(key: string) {
        return (await this.getActive(key)) ?? (await this.getLatest(key));
    }

    private async getLatest(key: string) {
        const row = await WorkflowRecord.findOne({
            where: { workflowKey: key },
            order: [["version", "DESC"]],
        });
        return row ? this.toDefinition(row) : null;
    }

    async activate(key: string, version: number, options: { force?: boolean } = {}) {
        const target = await WorkflowRecord.findOne({
            where: { workflowKey: key, version },
        });
        if (!target) throw new WorkflowError("Workflow version not found", 404);
        if (!options.force) {
            const conflicts = await findTaskConflicts(key, this.toDefinition(target));
            if (conflicts.length) throw conflictError(conflicts);
        }
        await WorkflowRecord.sequelize!.transaction(async (transaction) => {
            await WorkflowRecord.update(
                { isActive: false },
                { where: { workflowKey: key }, transaction },
            );
            await WorkflowRecord.update(
                { isActive: true },
                { where: { workflowKey: key, version }, transaction },
            );
        });
    }

    // Orders that are waiting for or running on this workflow. Deleting it would strand them.
    // Legacy orders are matched by their type and the version pinned in their options,
    // task orders by the workflow pinned on the order itself.
    private async countOrdersUsing(key: string, version?: number) {
        const running = [OrderStatus.STAGE1, OrderStatus.STAGE2];
        if (version === undefined) {
            const waiting = [OrderStatus.OPEN, ...running];
            return (
                (await Order.count({ where: { type: key as any, status: waiting } })) +
                (await Order.count({ where: { workflowKey: key, status: waiting } }))
            );
        }
        // Open orders always use the active version, so only running ones are pinned.
        const legacy = await Order.findAll({
            where: { type: key as any, status: running },
            attributes: ["options"],
        });
        const pinned = await Order.count({
            where: { workflowKey: key, workflowVersion: version, status: running },
        });
        return (
            legacy.filter((o) => parseOptions(o.options)["workflowVersion"] === version)
                .length + pinned
        );
    }

    async deleteVersion(key: string, version: number) {
        const row = await WorkflowRecord.findOne({
            where: { workflowKey: key, version },
        });
        if (!row) throw new WorkflowError("Workflow version not found", 404);
        if (row.isActive) {
            throw new WorkflowError(
                "Activate another version before deleting the active one",
                409,
            );
        }
        const using = await this.countOrdersUsing(key, version);
        if (using) {
            throw new WorkflowError(
                `${using} running order(s) still use this version`,
                409,
            );
        }
        await row.destroy();
    }

    async deleteWorkflow(key: string) {
        const count = await WorkflowRecord.count({ where: { workflowKey: key } });
        if (!count) throw new WorkflowError("Workflow not found", 404);
        const tasks = await findTasksUsing(key);
        if (tasks.length) {
            throw new WorkflowError(
                [
                    "Unassign the workflow from these tasks first:",
                    ...tasks.map((t) => `Task "${t.name}"`),
                ],
                409,
            );
        }
        const using = await this.countOrdersUsing(key);
        if (using) {
            throw new WorkflowError(
                `${using} open or running order(s) still use this workflow`,
                409,
            );
        }
        await WorkflowRecord.destroy({ where: { workflowKey: key } });
    }

    // Idempotent: only creates a workflow that has never existed.
    async seedDefaults() {
        const exists = await WorkflowRecord.count({ where: { workflowKey: "txt2img" } });
        if (exists) return;
        await this.createVersion("txt2img", buildTxt2ImgDraft(), {
            note: "Seeded from TextToImageSolver",
            activate: true,
        });
        console.log("Seeded workflow txt2img");
    }

    // Validates the user options of an order and prices the optional extras.
    // Returns null when the order type has no stored workflow (legacy solvers).
    async quote(key: string, options: unknown) {
        const def = await this.getActive(key);
        if (!def) return null;
        const values = resolveParams(
            def,
            { user: parseOptions(options), server: {} },
            { lenient: true },
        );
        return { extraCost: computeExtraCost(def, values) };
    }

    // The workflow that handles a legacy order (one whose type is the workflow key), or null
    // for orders that still use a legacy solver. Task orders go through the task instead.
    // A running order stays on the version that was pinned when it was submitted: on the order
    // itself, or in its options for orders submitted before those columns existed.
    async resolveForOrder(order: {
        type: string;
        status: string;
        options: unknown;
        workflowKey?: string | null;
        workflowVersion?: number | null;
    }) {
        if (order.status === "open") return this.getActive(order.type);
        const options = parseOptions(order.options);
        const key = order.workflowKey ?? options.workflowKey;
        const version = order.workflowVersion ?? options.workflowVersion;
        if (key !== order.type || !Number.isInteger(version)) return null;
        return this.getVersion(order.type, version as number);
    }

    async getPublicSchema(key: string) {
        const def = await this.getActive(key);
        return def
            ? { key: def.key, version: def.version, params: publicSchema(def) }
            : null;
    }

    async getOrderOutputs(orderId: string) {
        const rows = await OrderOutput.findAll({
            where: { orderId },
            order: [["id", "ASC"]],
        });
        return Promise.all(
            rows.map(async (row) => ({
                name: row.name,
                kind: row.kind,
                role: row.role,
                index: row.idx,
                url: await getSignedUrl(
                    s3V3Client,
                    new GetObjectCommand({
                        Bucket: CONSTS.AMAZON_S3.BUCKET_NAME,
                        Key: row.storageKey,
                        ResponseContentType: row.mime,
                    }),
                    { expiresIn: 3600 },
                ),
            })),
        );
    }
}
