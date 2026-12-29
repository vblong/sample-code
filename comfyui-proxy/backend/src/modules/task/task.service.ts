import { randomUUID } from "node:crypto";
import { Op, UniqueConstraintError } from "sequelize";
import { Order, OrderStatus } from "../../../modules/orders/orders.model.js";
import { WorkflowService } from "../workflow/workflow.service.js";
import { WorkflowDefinition, WorkflowError } from "../workflow/workflow.types.js";
import { validatePresets } from "../workflow/workflow-engine.js";
import {
    describeWorkflowForTask,
    OptionImageUrls,
    parseDuplicateInput,
    parsePresets,
    parseTaskInput,
    TaskInput,
    taskCopyAttributes,
    taskIssues,
    TaskRow,
    toAdminTask,
    toPublicTask,
    tokenCostBounds,
} from "./task-logic.js";
import {
    ImageStore,
    isTaskImageKey,
    processTaskMedia,
    resolveTaskImage,
    s3ImageStore,
    TaskImageKind,
    taskImageKey,
    taskMediaKind,
    taskOptionImageKey,
} from "./task-images.js";
import { Task } from "./task.model.js";
import { TaskOptionImage } from "./task-option-image.model.js";
import {
    assertCanAddOptionImage,
    canonicalOptionValue,
    OptionImageRow,
    staleOptionImages,
    validOptionImages,
} from "./task-option-images.js";
import { parseTaskOrderInput, planTaskOrder } from "./task-sorting.js";
import { visibilitiesFor, visibleTo } from "./task-visibility.js";

const IMAGE_COLUMN = { before: "beforeImageUrl", after: "afterImageUrl" } as const;

export class TaskService {
    constructor(
        private readonly workflows: WorkflowService = new WorkflowService(),
        private readonly images: ImageStore = s3ImageStore,
    ) {}

    // The row as the output shapes want it: stored image keys replaced by fresh signed links,
    // and whether each one is an image or a video.
    private async withImageLinks(task: Task): Promise<TaskRow> {
        const row = task.get({ plain: true }) as TaskRow;
        const [beforeImageUrl, afterImageUrl] = await Promise.all([
            resolveTaskImage(row.beforeImageUrl, this.images),
            resolveTaskImage(row.afterImageUrl, this.images),
        ]);
        return {
            ...row,
            beforeImageUrl,
            afterImageUrl,
            beforeMediaKind: beforeImageUrl ? taskMediaKind(row.beforeImageUrl) : null,
            afterMediaKind: afterImageUrl ? taskMediaKind(row.afterImageUrl) : null,
        };
    }

    // The pictures of the values of options, by task.
    private async optionImageRows(taskIds: number[]) {
        const byTask = new Map<number, TaskOptionImage[]>();
        if (!taskIds.length) return byTask;
        const rows = await TaskOptionImage.findAll({ where: { taskId: taskIds }, order: [["id", "ASC"]] });
        for (const row of rows) byTask.set(row.taskId, [...(byTask.get(row.taskId) ?? []), row]);
        return byTask;
    }

    // { option: { value: signed link } }. Pictures of values that are not valid for the workflow
    // any more (a choice that was renamed or removed) are left out; they are deleted for good
    // the next time the task is saved.
    private async signedOptionImages(
        rows: readonly OptionImageRow[],
        def: WorkflowDefinition | null,
    ): Promise<OptionImageUrls> {
        const urls: OptionImageUrls = {};
        for (const [param, values] of Object.entries(validOptionImages(rows, def))) {
            for (const [value, key] of Object.entries(values)) {
                const url = await resolveTaskImage(key, this.images);
                if (url) (urls[param] ??= {})[value] = url;
            }
        }
        return urls;
    }

    // One lookup per workflow, however many tasks share it.
    private defLoader() {
        const cache = new Map<string, Promise<WorkflowDefinition | null>>();
        return (key: string | null) => {
            if (!key) return Promise.resolve(null);
            let found = cache.get(key);
            if (!found) {
                found = this.workflows.getActive(key);
                cache.set(key, found);
            }
            return found;
        };
    }

    private async find(id: number) {
        const task = await Task.findByPk(id);
        if (!task) throw new WorkflowError("Task not found", 404);
        return task;
    }

    // --- client -------------------------------------------------------------

    // The tasks this role can order: live ones for everybody, test ones for admins as well,
    // and only with a workflow whose active version fits the presets.
    private async orderableTasks(role: unknown): Promise<{ task: Task; def: WorkflowDefinition }[]> {
        const tasks = await Task.findAll({
            where: { visibility: visibilitiesFor(role) },
            order: [
                ["sortOrder", "ASC"],
                ["id", "ASC"],
            ],
        });
        const load = this.defLoader();
        const result: { task: Task; def: WorkflowDefinition }[] = [];
        for (const task of tasks) {
            const def = await load(task.workflowKey);
            if (!def || taskIssues(task.workflowKey, parsePresets(task.presets), def).length) {
                continue;
            }
            result.push({ task, def });
        }
        return result;
    }

    async listOrderable(role: unknown) {
        const orderable = await this.orderableTasks(role);
        const pictures = await this.optionImageRows(orderable.map(({ task }) => task.id));
        const result = [];
        for (const { task, def } of orderable) {
            result.push(
                toPublicTask(
                    await this.withImageLinks(task),
                    def,
                    await this.signedOptionImages(pictures.get(task.id) ?? [], def),
                ),
            );
        }
        return result;
    }

    // The cheapest and the most expensive token cost among the tasks a normal user can order.
    // The pricing page builds its per-image range from this, so changing a task's token cost
    // in the admin area changes the estimate without a code change.
    async tokenCostRange(): Promise<{ min: number; max: number } | null> {
        return tokenCostBounds(
            (await this.orderableTasks("user")).map(({ task }) => task.tokenCost),
        );
    }

    // Everything needed to run an order of this task. A user only ever learns that the
    // task is not available, never why: a hidden task, a test task for a normal user and a
    // task that does not exist all look the same.
    async getForOrder(id: number, role: unknown) {
        const task = await Task.findByPk(id);
        const def =
            task && visibleTo(task.visibility, role)
                ? await this.workflows.getActive(task.workflowKey ?? "")
                : null;
        const presets = parsePresets(task?.presets);
        if (!task || !def || taskIssues(task.workflowKey, presets, def).length) {
            throw new WorkflowError("Task is not available", 404);
        }
        return { task, def, presets };
    }

    // What the worker needs to run an order that was accepted earlier. Unlike getForOrder this
    // ignores the visibility: hiding a task, or moving it to test, does not cancel the
    // orders already paid for. A deleted task, a missing workflow or presets that no longer
    // fit do cancel them. `reason` is for the log, not for the user.
    async loadForRun(
        taskId: number | null,
    ): Promise<
        | { ok: true; def: WorkflowDefinition; presets: Record<string, unknown> }
        | { ok: false; reason: string }
    > {
        const task = taskId ? await Task.findByPk(taskId, { paranoid: false }) : null;
        if (!task || task.deletedAt) return { ok: false, reason: "the task was deleted" };
        if (!task.workflowKey) return { ok: false, reason: "the task has no workflow" };

        const def = await this.workflows.getActive(task.workflowKey);
        const presets = parsePresets(task.presets);
        const issues = taskIssues(task.workflowKey, presets, def);
        if (!def || issues.length) return { ok: false, reason: issues.join("; ") };
        return { ok: true, def, presets };
    }

    // --- admin --------------------------------------------------------------

    async listForAdmin() {
        const tasks = await Task.findAll({
            order: [
                ["sortOrder", "ASC"],
                ["id", "ASC"],
            ],
        });
        const load = this.defLoader();
        const pictures = await this.optionImageRows(tasks.map((task) => task.id));
        return Promise.all(
            tasks.map(async (task) => {
                const def = await load(task.workflowKey);
                return toAdminTask(
                    await this.withImageLinks(task),
                    def,
                    await this.signedOptionImages(pictures.get(task.id) ?? [], def),
                );
            }),
        );
    }

    async getForAdmin(id: number) {
        const task = await this.find(id);
        const def = task.workflowKey ? await this.workflows.getActive(task.workflowKey) : null;
        const rows = (await this.optionImageRows([id])).get(id) ?? [];
        return {
            ...toAdminTask(await this.withImageLinks(task), def, await this.signedOptionImages(rows, def)),
            workflow: def ? describeWorkflowForTask(def) : null,
        };
    }

    // The inputs, options and task params of a workflow, for the form that creates a task.
    async describeWorkflow(key: string) {
        const def = await this.workflows.getActive(key);
        if (!def) throw new WorkflowError("Workflow does not exist or has no active version", 404);
        return describeWorkflowForTask(def);
    }

    // The workflow must have an active version and the presets must fit it.
    private async assertAssignable(key: string, presets: Record<string, unknown>) {
        const def = await this.workflows.getActive(key);
        if (!def) {
            throw new WorkflowError(
                `Workflow "${key}" does not exist or has no active version`,
                400,
            );
        }
        const errors = validatePresets(def, presets);
        if (errors.length) throw new WorkflowError(errors, 400);
    }

    async create(body: unknown) {
        const { value, errors } = parseTaskInput(body, "create");
        if (errors.length) throw new WorkflowError(errors, 400);

        const presets = value.presets ?? {};
        if (value.workflowKey) await this.assertAssignable(value.workflowKey, presets);

        const task = await Task.create({
            ...(value as Omit<TaskInput, "presets">),
            name: value.name as string,
            presets: JSON.stringify(presets),
        });
        return this.getForAdmin(task.id);
    }

    // Creates a copy of a task, hidden, with the same pictures (the same files in the bucket; they
    // are only deleted once no task uses them any more). A given workflow replaces the original's,
    // and the presets must then fit it. With the original's workflow the copy is faithful, even
    // when the original has problems: it shows the same issues and stays hidden.
    async duplicate(id: number, body: unknown) {
        const { value, errors } = parseDuplicateInput(body);
        if (errors.length) throw new WorkflowError(errors, 400);
        const source = await this.find(id);

        const changesWorkflow =
            value.workflowKey !== undefined && value.workflowKey !== source.workflowKey;
        if (changesWorkflow && value.workflowKey) {
            await this.assertAssignable(value.workflowKey, parsePresets(source.presets));
        }

        const copy = await Task.create(
            taskCopyAttributes(source, {
                name: value.name as string,
                ...(value.workflowKey !== undefined ? { workflowKey: value.workflowKey } : {}),
            }),
        );
        await this.copyOptionImages(source.id, copy.id, copy.workflowKey);
        return this.getForAdmin(copy.id);
    }

    // The copy gets the pictures of the values of the options too (the same files in the bucket).
    // Pictures that do not fit the workflow of the copy are not copied; without an active
    // workflow nothing can be checked, so they all are.
    private async copyOptionImages(fromId: number, toId: number, workflowKey: string | null) {
        const rows = await TaskOptionImage.findAll({ where: { taskId: fromId } });
        if (!rows.length) return;
        const def = workflowKey ? await this.workflows.getActive(workflowKey) : null;
        const stale = new Set(def ? staleOptionImages(rows, def).map((row) => row.id) : []);
        const keep = rows.filter((row) => !stale.has(row.id));
        if (!keep.length) return;
        await TaskOptionImage.bulkCreate(
            keep.map((row) => ({ taskId: toId, param: row.param, value: row.value, imageKey: row.imageKey })),
        );
    }

    // Puts the tasks in the order given, first to last: this is the order users see (`sortOrder`,
    // lower first). Tasks that are not in the list follow the others. Done in one transaction on
    // the rows as they are now, so two admins reordering at the same time cannot mix their lists.
    async reorder(body: unknown) {
        const ids = parseTaskOrderInput(body);
        const sequelize = Task.sequelize!;
        return sequelize.transaction(async (transaction) => {
            const rows = await Task.findAll({
                attributes: ["id", "sortOrder"],
                order: [
                    ["sortOrder", "ASC"],
                    ["id", "ASC"],
                ],
                lock: transaction.LOCK.UPDATE,
                transaction,
            });
            const plan = planTaskOrder(
                rows.map((row) => ({ id: row.id, sortOrder: row.sortOrder })),
                ids,
            );
            for (const { id, sortOrder } of plan) {
                await Task.update({ sortOrder }, { where: { id }, transaction });
            }
            return { updated: plan.length };
        });
    }

    // Partial update. Assigning another workflow, or sending presets, validates the presets
    // against the new workflow, so switching workflows needs presets that fit in the same request.
    async update(id: number, body: unknown) {
        const task = await this.find(id);
        const { value, errors } = parseTaskInput(body, "update");
        if (errors.length) throw new WorkflowError(errors, 400);

        const nextKey = "workflowKey" in value ? (value.workflowKey ?? null) : task.workflowKey;
        const presets = value.presets ?? parsePresets(task.presets);
        const workflowChanged = nextKey !== task.workflowKey;
        if (nextKey && (workflowChanged || value.presets !== undefined)) {
            await this.assertAssignable(nextKey, presets);
        }

        const { presets: _ignored, ...columns } = value;
        task.set({
            ...columns,
            ...(value.presets !== undefined ? { presets: JSON.stringify(value.presets) } : {}),
        });
        await task.save();
        // Saving the task is the moment pictures of values that no longer exist are removed for
        // good (a renamed or removed choice, a narrower range, another workflow).
        const def = nextKey ? await this.workflows.getActive(nextKey) : null;
        if (def) await this.pruneOptionImages(task.id, def);
        return this.getForAdmin(task.id);
    }

    // Soft delete: orders keep their reference. Orders that are still open for this task are
    // reported so the admin knows they will be declined.
    async softDelete(id: number) {
        const task = await this.find(id);
        await task.destroy();
        const pendingOrders = await Order.count({
            where: {
                taskId: id,
                status: [OrderStatus.OPEN, OrderStatus.STAGE1, OrderStatus.STAGE2],
            },
        });
        return { pendingOrders };
    }

    // --- before/after images --------------------------------------------------

    // Replaces the image or video of one kind. The new file is stored under a new key, so a replaced
    // file never shows up half written, and the old one is removed once nothing uses it.
    async setImage(id: number, kind: TaskImageKind, upload: Buffer) {
        const task = await this.find(id);
        const processed = await processTaskMedia(upload);
        const key = taskImageKey(id, kind, randomUUID(), processed.ext);
        await this.images.put(key, processed.body, processed.mime);

        const column = IMAGE_COLUMN[kind];
        const previous = task[column];
        try {
            task.set(column, key);
            await task.save();
        } catch (err) {
            await this.images.remove(key).catch(() => undefined);
            throw err;
        }
        await this.releaseImage(previous);
        return this.getForAdmin(id);
    }

    async removeImage(id: number, kind: TaskImageKind) {
        const task = await this.find(id);
        const column = IMAGE_COLUMN[kind];
        const previous = task[column];
        task.set(column, null);
        await task.save();
        await this.releaseImage(previous);
        return this.getForAdmin(id);
    }

    // --- pictures of the values of options ----------------------------------------

    // Sets the picture for one value of one option (a user scoped param of the workflow the task
    // uses). The value is checked against the param and written in its canonical form. A new
    // file is stored under a new key, the old picture is removed once nothing uses it.
    async setOptionImage(id: number, param: string, rawValue: unknown, upload: Buffer) {
        const task = await this.find(id);
        const def = await this.activeDefOf(task);
        const canonical = canonicalOptionValue(Object.hasOwn(def.params, param) ? def.params[param] : undefined, rawValue);
        if (!canonical.ok) throw new WorkflowError(canonical.reason, 400);

        await this.pruneOptionImages(id, def);
        const where = { taskId: id, param, value: canonical.value };
        const existing = await TaskOptionImage.findOne({ where });
        assertCanAddOptionImage(await TaskOptionImage.count({ where: { taskId: id } }), existing !== null);

        const processed = await processTaskMedia(upload);
        const key = taskOptionImageKey(id, randomUUID(), processed.ext);
        await this.images.put(key, processed.body, processed.mime);
        const previous = existing?.imageKey ?? null;
        try {
            if (existing) {
                existing.imageKey = key;
                await existing.save();
            } else {
                await TaskOptionImage.create({ ...where, imageKey: key });
            }
        } catch (err) {
            await this.images.remove(key).catch(() => undefined);
            if (err instanceof UniqueConstraintError) {
                throw new WorkflowError("Another picture was saved for this value at the same moment: try again", 409);
            }
            throw err;
        }
        await this.releaseImage(previous);
        return this.getForAdmin(id);
    }

    // Removes the picture of one value. A value that is stale (no longer valid for the workflow)
    // can still be removed, by the text it was stored under.
    async removeOptionImage(id: number, param: string, rawValue: unknown) {
        const task = await this.find(id);
        const def = task.workflowKey ? await this.workflows.getActive(task.workflowKey) : null;
        const canonical = def
            ? canonicalOptionValue(Object.hasOwn(def.params, param) ? def.params[param] : undefined, rawValue)
            : null;
        const values = [...(canonical?.ok ? [canonical.value] : []), ...(typeof rawValue === "string" ? [rawValue] : [])];
        const row = values.length
            ? await TaskOptionImage.findOne({ where: { taskId: id, param, value: values } })
            : null;
        if (!row) throw new WorkflowError("There is no picture for that value", 404);
        await row.destroy();
        await this.releaseImage(row.imageKey);
        return this.getForAdmin(id);
    }

    private async activeDefOf(task: Task) {
        if (!task.workflowKey) throw new WorkflowError("Assign a workflow to the task first", 400);
        const def = await this.workflows.getActive(task.workflowKey);
        if (!def) throw new WorkflowError(`Workflow "${task.workflowKey}" has no active version`, 400);
        return def;
    }

    // Removes the pictures of values that are not valid for the workflow any more, and their files.
    private async pruneOptionImages(taskId: number, def: WorkflowDefinition) {
        const rows = await TaskOptionImage.findAll({ where: { taskId } });
        const stale = staleOptionImages(rows, def);
        if (!stale.length) return 0;
        await TaskOptionImage.destroy({ where: { id: stale.map((row) => row.id) } });
        for (const row of stale) await this.releaseImage(row.imageKey);
        return stale.length;
    }

    // Deletes an uploaded image from the store unless a task still refers to it (deleted tasks
    // count, they can come back). Links and paths from before uploads existed are not ours.
    // A failure only leaves an unused file behind, so it is logged, not thrown.
    private async releaseImage(value: string | null) {
        if (!isTaskImageKey(value)) return;
        try {
            const inUse =
                (await Task.count({
                    paranoid: false,
                    where: { [Op.or]: [{ beforeImageUrl: value }, { afterImageUrl: value }] },
                })) + (await TaskOptionImage.count({ where: { imageKey: value } }));
            if (!inUse) await this.images.remove(value);
        } catch (err) {
            console.error(`Could not remove the unused task image ${value}`, err);
        }
    }
}
