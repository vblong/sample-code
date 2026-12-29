import { NodeClassService } from "../workflow/node-class.service.js";
import { isCustomNodeClass, withCustomNodeClasses } from "../workflow/node-class-registry.js";
import { validatePresets } from "../workflow/workflow-engine.js";
import { validateDraft } from "../workflow/workflow-validator.js";
import { NodeClassRecord } from "../workflow/workflow.model.js";
import { builtInNodeClasses, extraNodeClasses } from "../workflow/workflow.policy.js";
import { WorkflowService } from "../workflow/workflow.service.js";
import { WorkflowDefinition, WorkflowDraft, WorkflowError } from "../workflow/workflow.types.js";
import { Task } from "../task/task.model.js";
import {
    BUNDLE_FORMAT,
    BUNDLE_VERSION,
    Bundle,
    BundleNodeClass,
    BundleTask,
    BundleWorkflow,
    classTypesOf,
    importedTaskName,
    parseBundle,
    workflowSignature,
} from "./transfer-bundle.js";
import { ExportSelection, ImportRequest } from "./transfer-input.js";

export type NodeClassStatus = "new" | "exists" | "differs" | "builtIn" | "environment";
export type WorkflowStatus = "new" | "changed" | "unchanged" | "invalid";
export type TaskStatus = "new" | "exists";

export interface NodeClassPlan extends BundleNodeClass {
    status: NodeClassStatus;
    defaultSelected: boolean;
}
export interface WorkflowPlan {
    key: string;
    sourceVersion: number;
    status: WorkflowStatus;
    // The version of this environment that the file is compared with.
    currentVersion: number | null;
    errors: string[];
    defaultSelected: boolean;
}
export interface TaskPlan {
    name: string;
    workflowKey: string | null;
    status: TaskStatus;
    warnings: string[];
    defaultSelected: boolean;
}
export interface TransferPlan {
    exportedAt: string;
    nodeClasses: NodeClassPlan[];
    workflows: WorkflowPlan[];
    tasks: TaskPlan[];
}

export interface TransferResult {
    kind: "nodeClass" | "workflow" | "task";
    name: string;
    outcome: "created" | "skipped" | "failed";
    detail?: string;
    version?: number;
    taskId?: number;
}

const draftOf = (w: BundleWorkflow): WorkflowDraft => {
    const draft: WorkflowDraft = { graph: w.graph, params: w.params, outputs: w.outputs };
    if (w.contextProviders) draft.contextProviders = w.contextProviders;
    if (w.sourceIds) draft.sourceIds = w.sourceIds;
    return draft;
};

const errorsOf = (err: unknown): string[] =>
    err instanceof WorkflowError ? err.errors : [err instanceof Error ? err.message : String(err)];

// Moves workflows, tasks and the node classes they need from one environment to another, through
// a JSON file. The file never carries the before/after pictures, task visibility or ids, and an
// import never overwrites anything: a workflow arrives as a new inactive version, a task as a
// new hidden task. Everything that is imported goes through the same checks as when it is
// typed in, so the preview is only a forecast and the import cannot be talked into more.
export class TransferService {
    constructor(
        private readonly workflows: WorkflowService = new WorkflowService(),
        private readonly nodeClasses: NodeClassService = new NodeClassService(),
    ) {}

    // --- export -------------------------------------------------------------

    async export(selection: ExportSelection, userId?: number): Promise<Bundle> {
        const missing: string[] = [];

        const tasks = selection.tasks.length
            ? await Task.findAll({ where: { id: selection.tasks }, order: [["sortOrder", "ASC"], ["id", "ASC"]] })
            : [];
        for (const id of selection.tasks) {
            if (!tasks.some((t) => t.id === id)) missing.push(`Task ${id} was not found`);
        }

        const keys = new Set(selection.workflows);
        if (selection.withDependencies) {
            for (const task of tasks) if (task.workflowKey) keys.add(task.workflowKey);
        }
        const workflows: BundleWorkflow[] = [];
        for (const key of [...keys].sort()) {
            const def = await this.workflows.getActiveOrLatest(key);
            if (!def) {
                // A task may point at a workflow that is gone; that is its problem, not the export's.
                if (selection.workflows.includes(key)) missing.push(`Workflow "${key}" was not found`);
                continue;
            }
            workflows.push({ key, sourceVersion: def.version, ...draftOf({ ...def, key, sourceVersion: def.version }) });
        }

        const wanted = new Set<string>();
        if (selection.withDependencies) {
            for (const w of workflows) for (const c of classTypesOf(w.graph)) if (isCustomNodeClass(c)) wanted.add(c);
        }
        const records = await NodeClassRecord.findAll({ order: [["className", "ASC"]] });
        const chosen = records.filter((r) => wanted.has(r.className) || selection.nodeClasses.includes(r.id));
        for (const id of selection.nodeClasses) {
            if (!records.some((r) => r.id === id)) missing.push(`Node class ${id} was not found`);
        }

        if (missing.length) throw new WorkflowError(missing, 404);

        const bundle: Bundle = {
            format: BUNDLE_FORMAT,
            formatVersion: BUNDLE_VERSION,
            exportedAt: new Date().toISOString(),
            nodeClasses: chosen.map((r) => ({ className: r.className, loaderKind: r.loaderKind, note: r.note })),
            workflows,
            tasks: tasks.map((t) => ({
                name: t.name,
                description: t.description,
                category: t.category,
                sortOrder: t.sortOrder,
                workflowKey: t.workflowKey,
                presets: safePresets(t.presets),
                isPremium: t.isPremium,
                tokenCost: t.tokenCost,
                estimatedMinutes: t.estimatedMinutes,
            })),
        };
        console.log(
            `[transfer] user ${userId ?? "?"} exported ${bundle.workflows.length} workflows, ${bundle.tasks.length} tasks, ${bundle.nodeClasses.length} node classes`,
        );
        return bundle;
    }

    // --- preview ------------------------------------------------------------

    // What importing this file would do here, without doing anything.
    async preview(raw: unknown): Promise<TransferPlan> {
        return this.plan(this.read(raw));
    }

    private read(raw: unknown): Bundle {
        const { bundle, errors } = parseBundle(raw);
        if (!bundle) throw new WorkflowError(errors);
        return bundle;
    }

    private async plan(bundle: Bundle): Promise<TransferPlan> {
        const records = await NodeClassRecord.findAll();
        const have = new Map(records.map((r) => [r.className, r.loaderKind]));
        const builtIn = new Set(builtInNodeClasses());
        const fromEnv = new Set(extraNodeClasses());

        const nodeClasses: NodeClassPlan[] = bundle.nodeClasses.map((c) => {
            let status: NodeClassStatus = "new";
            if (builtIn.has(c.className)) status = "builtIn";
            else if (fromEnv.has(c.className)) status = "environment";
            else if (have.has(c.className)) status = have.get(c.className) === c.loaderKind ? "exists" : "differs";
            return { ...c, status, defaultSelected: status === "new" };
        });
        // The workflows are checked as if the classes that are new here were already allowed.
        const pending = nodeClasses.filter((c) => c.status === "new");

        const workflows: WorkflowPlan[] = [];
        for (const w of bundle.workflows) {
            const errors = withCustomNodeClasses(pending, () => validateDraft(draftOf(w)));
            const current = await this.workflows.getActiveOrLatest(w.key);
            const status: WorkflowStatus = errors.length
                ? "invalid"
                : !current
                  ? "new"
                  : workflowSignature(current) === workflowSignature(w)
                    ? "unchanged"
                    : "changed";
            workflows.push({
                key: w.key,
                sourceVersion: w.sourceVersion,
                status,
                currentVersion: current?.version ?? null,
                errors,
                defaultSelected: status === "new" || status === "changed",
            });
        }

        const existing = bundle.tasks.length
            ? await Task.findAll({ where: { name: bundle.tasks.map((t) => t.name) }, attributes: ["name"] })
            : [];
        const existingNames = new Set(existing.map((t) => t.name.toLowerCase()));
        const tasks: TaskPlan[] = [];
        for (const t of bundle.tasks) {
            const status: TaskStatus = existingNames.has(t.name.toLowerCase()) ? "exists" : "new";
            tasks.push({
                name: t.name,
                workflowKey: t.workflowKey,
                status,
                warnings: await this.taskWarnings(t, bundle.workflows, workflows),
                defaultSelected: status === "new",
            });
        }

        return { exportedAt: bundle.exportedAt, nodeClasses, workflows, tasks };
    }

    // Why the task could not be ordered once imported and its workflow is active. These are
    // warnings only: the task is imported hidden either way.
    private async taskWarnings(task: BundleTask, inFile: BundleWorkflow[], plans: WorkflowPlan[]): Promise<string[]> {
        if (!task.workflowKey) return ["No workflow is assigned"];
        const fromFile = inFile.find((w) => w.key === task.workflowKey);
        let def: WorkflowDefinition | null;
        if (fromFile) {
            if (plans.find((p) => p.key === fromFile.key)?.status === "invalid") {
                return [`Workflow "${fromFile.key}" in this file is not valid`];
            }
            def = { ...draftOf(fromFile), key: fromFile.key, version: 0 };
        } else {
            def = await this.workflows.getActive(task.workflowKey);
            if (!def) return [`Workflow "${task.workflowKey}" does not exist here or has no active version`];
        }
        return validatePresets(def, task.presets);
    }

    // --- import -------------------------------------------------------------

    async import(request: ImportRequest, userId?: number): Promise<{ results: TransferResult[] }> {
        const bundle = this.read(request.bundle);
        const plan = await this.plan(bundle);

        // Names that are not in the file are a mistake of the caller, not something to ignore.
        const unknown: string[] = [];
        const pick = <T extends { defaultSelected: boolean }>(
            label: string,
            items: T[],
            nameOf: (item: T) => string,
            chosen: string[] | undefined,
        ): Set<string> => {
            if (!chosen) return new Set(items.filter((i) => i.defaultSelected).map(nameOf));
            const known = new Set(items.map(nameOf));
            for (const name of chosen) if (!known.has(name)) unknown.push(`${label} "${name}" is not in the file`);
            return new Set(chosen);
        };
        const classes = pick("Node class", plan.nodeClasses, (c) => c.className, request.selection.nodeClasses);
        const flows = pick("Workflow", plan.workflows, (w) => w.key, request.selection.workflows);
        const tasks = pick("Task", plan.tasks, (t) => t.name, request.selection.tasks);
        if (unknown.length) throw new WorkflowError(unknown);

        const results: TransferResult[] = [];

        for (const c of plan.nodeClasses.filter((c) => classes.has(c.className))) {
            if (c.status !== "new") {
                results.push({ kind: "nodeClass", name: c.className, outcome: "skipped", detail: skipReason(c.status) });
                continue;
            }
            try {
                await this.nodeClasses.add({ className: c.className, loaderKind: c.loaderKind, note: c.note }, userId);
                results.push({ kind: "nodeClass", name: c.className, outcome: "created" });
            } catch (err) {
                results.push({ kind: "nodeClass", name: c.className, outcome: "failed", detail: errorsOf(err).join("; ") });
            }
        }

        for (const p of plan.workflows.filter((p) => flows.has(p.key))) {
            const source = bundle.workflows.find((w) => w.key === p.key)!;
            if (p.status === "unchanged") {
                results.push({ kind: "workflow", name: p.key, outcome: "skipped", detail: "Identical to the current version" });
                continue;
            }
            results.push(await this.importWorkflow(source, bundle.exportedAt, request.activateWorkflows, userId));
        }

        const taken = new Set(
            (await Task.findAll({ attributes: ["name"] })).map((t) => t.name.toLowerCase()),
        );
        for (const t of bundle.tasks.filter((t) => tasks.has(t.name))) {
            try {
                const name = taken.has(t.name.toLowerCase()) ? importedTaskName(t.name, taken) : t.name;
                taken.add(name.toLowerCase());
                const row = await Task.create({
                    name,
                    description: t.description,
                    category: t.category,
                    sortOrder: t.sortOrder,
                    workflowKey: t.workflowKey,
                    presets: JSON.stringify(t.presets),
                    isPremium: t.isPremium,
                    tokenCost: t.tokenCost,
                    estimatedMinutes: t.estimatedMinutes,
                    visibility: "hidden",
                });
                results.push({
                    kind: "task",
                    name,
                    outcome: "created",
                    taskId: row.id,
                    ...(name !== t.name ? { detail: `A task named "${t.name}" already exists, so this one got a new name` } : {}),
                });
            } catch (err) {
                results.push({ kind: "task", name: t.name, outcome: "failed", detail: errorsOf(err).join("; ") });
            }
        }

        const count = (outcome: TransferResult["outcome"]) => results.filter((r) => r.outcome === outcome).length;
        const created = results.filter((r) => r.outcome === "created").map((r) => `${r.kind} "${r.name}"`);
        console.log(
            `[transfer] user ${userId ?? "?"} imported: ${count("created")} created, ${count("skipped")} skipped, ${count("failed")} failed` +
                (request.activateWorkflows ? " (activating workflows)" : "") +
                (created.length ? `: ${created.join(", ")}` : ""),
        );
        return { results };
    }

    private async importWorkflow(
        source: BundleWorkflow,
        exportedAt: string,
        activate: boolean,
        userId?: number,
    ): Promise<TransferResult> {
        const note = `Imported${exportedAt ? ` from export of ${exportedAt.slice(0, 10)}` : ""}${source.sourceVersion ? ` (v${source.sourceVersion})` : ""}`;
        let version: number;
        try {
            version = (await this.workflows.createVersion(source.key, draftOf(source), { note, userId })).version;
        } catch (err) {
            return { kind: "workflow", name: source.key, outcome: "failed", detail: errorsOf(err).join("; ") };
        }
        if (!activate) return { kind: "workflow", name: source.key, outcome: "created", version };
        try {
            await this.workflows.activate(source.key, version);
            return { kind: "workflow", name: source.key, outcome: "created", version, detail: "Activated" };
        } catch (err) {
            return {
                kind: "workflow",
                name: source.key,
                outcome: "created",
                version,
                detail: `Not activated: ${errorsOf(err).join("; ")}`,
            };
        }
    }
}

function skipReason(status: NodeClassStatus): string {
    switch (status) {
        case "exists":
            return "Already allowed here";
        case "differs":
            return "Already allowed here with another loader type; change it on the node classes page";
        case "builtIn":
            return "Built in";
        case "environment":
            return "Allowed by the server configuration";
        default:
            return "";
    }
}

function safePresets(text: string | null): Record<string, unknown> {
    try {
        const parsed = text ? JSON.parse(text) : {};
        return parsed && typeof parsed === "object" && !Array.isArray(parsed) ? parsed : {};
    } catch {
        return {};
    }
}
