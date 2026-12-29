import { parseNodeClassInput } from "../workflow/node-class-input.js";
import { parseTaskInput, TaskInput } from "../task/task-logic.js";
import { WORKFLOW_KEY_RE, FileParamType, WorkflowDraft, WorkflowError } from "../workflow/workflow.types.js";

export const BUNDLE_FORMAT = "vui-transfer";
export const BUNDLE_VERSION = 1;

export const MAX_BUNDLE_WORKFLOWS = 100;
export const MAX_BUNDLE_TASKS = 500;
export const MAX_BUNDLE_NODE_CLASSES = 200;
// "(imported)" plus a number has to fit in the name column.
const MAX_TASK_NAME = 120;
const RESERVED_WORKFLOW_KEYS = ["node-classes"];

export interface BundleNodeClass {
    className: string;
    loaderKind: FileParamType | null;
    note: string | null;
}

export interface BundleWorkflow extends WorkflowDraft {
    key: string;
    // The version this was exported from, for the people reading the file.
    sourceVersion: number;
}

// What a task is without its identity and its pictures: no id, no visibility (an imported task
// always starts hidden) and no before/after pictures (they live in the bucket of the source).
export type BundleTask = Pick<
    TaskInput,
    | "name"
    | "description"
    | "category"
    | "sortOrder"
    | "workflowKey"
    | "presets"
    | "isPremium"
    | "tokenCost"
    | "estimatedMinutes"
>;

export interface Bundle {
    format: typeof BUNDLE_FORMAT;
    formatVersion: typeof BUNDLE_VERSION;
    exportedAt: string;
    nodeClasses: BundleNodeClass[];
    workflows: BundleWorkflow[];
    tasks: BundleTask[];
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
    typeof value === "object" && value !== null && !Array.isArray(value);

// Same text for the same data whatever the order of the keys, so two workflows can be compared.
export function canonicalJson(value: unknown): string {
    if (Array.isArray(value)) return `[${value.map(canonicalJson).join(",")}]`;
    if (isRecord(value)) {
        const keys = Object.keys(value).sort();
        return `{${keys.map((k) => `${JSON.stringify(k)}:${canonicalJson(value[k])}`).join(",")}}`;
    }
    return JSON.stringify(value) ?? "null";
}

// What makes two versions behave the same. The ComfyUI source ids only say where the nodes came
// from, so they are left out.
export function workflowSignature(draft: WorkflowDraft): string {
    return canonicalJson({
        graph: draft.graph,
        params: draft.params,
        outputs: draft.outputs,
        contextProviders: draft.contextProviders ?? [],
    });
}

// The class types a graph uses, each once.
export function classTypesOf(graph: unknown): string[] {
    const found = new Set<string>();
    if (isRecord(graph)) {
        for (const node of Object.values(graph)) {
            if (isRecord(node) && typeof node["class_type"] === "string") found.add(node["class_type"]);
        }
    }
    return [...found].sort();
}

// The name of a task that is imported although one with that name exists: the original stays
// as it is and the copy says where it came from. `taken` holds lower case names, because the
// database compares names without regard to case.
export function importedTaskName(name: string, taken: ReadonlySet<string>): string {
    for (let n = 1; n <= 99; n++) {
        const suffix = n === 1 ? " (imported)" : ` (imported ${n})`;
        const candidate = name.slice(0, MAX_TASK_NAME - suffix.length).trimEnd() + suffix;
        if (!taken.has(candidate.toLowerCase())) return candidate;
    }
    throw new WorkflowError(`No free name for the imported task "${name}"`, 409);
}

function parseWorkflow(raw: unknown, at: string, errors: string[]): BundleWorkflow | null {
    if (!isRecord(raw)) {
        errors.push(`${at}: must be an object`);
        return null;
    }
    const before = errors.length;
    const key = raw["key"];
    if (typeof key !== "string" || !WORKFLOW_KEY_RE.test(key) || RESERVED_WORKFLOW_KEYS.includes(key)) {
        errors.push(`${at}: key must be 2 to 64 characters: lowercase letters, digits, - and _, starting with a letter`);
    }
    if (!isRecord(raw["graph"])) errors.push(`${at}: graph must be an object`);
    if (!isRecord(raw["params"])) errors.push(`${at}: params must be an object`);
    if (!Array.isArray(raw["outputs"])) errors.push(`${at}: outputs must be a list`);

    const providers = raw["contextProviders"];
    if (providers !== undefined && (!Array.isArray(providers) || providers.some((p) => typeof p !== "string"))) {
        errors.push(`${at}: contextProviders must be a list of names`);
    }
    const sourceIds = raw["sourceIds"];
    if (sourceIds !== undefined && (!isRecord(sourceIds) || Object.values(sourceIds).some((v) => typeof v !== "string"))) {
        errors.push(`${at}: sourceIds must map node ids to ids`);
    }
    if (errors.length > before) return null;

    const workflow: BundleWorkflow = {
        key: key as string,
        sourceVersion: Number.isInteger(raw["sourceVersion"]) ? (raw["sourceVersion"] as number) : 0,
        graph: raw["graph"] as WorkflowDraft["graph"],
        params: raw["params"] as WorkflowDraft["params"],
        outputs: raw["outputs"] as WorkflowDraft["outputs"],
    };
    if (providers) workflow.contextProviders = providers as string[];
    if (sourceIds) workflow.sourceIds = sourceIds as Record<string, string>;
    return workflow;
}

function parseTask(raw: unknown, at: string, errors: string[]): BundleTask | null {
    if (!isRecord(raw)) {
        errors.push(`${at}: must be an object`);
        return null;
    }
    // Only the fields of a bundle task are read: an id, a visibility or a picture in the file
    // is never taken over.
    const picked: Record<string, unknown> = {};
    for (const field of [
        "name",
        "description",
        "category",
        "sortOrder",
        "workflowKey",
        "presets",
        "isPremium",
        "tokenCost",
        "estimatedMinutes",
    ]) {
        if (raw[field] !== undefined) picked[field] = raw[field];
    }
    const { value, errors: problems } = parseTaskInput(picked, "create");
    if (problems.length) {
        errors.push(...problems.map((p) => `${at}: ${p}`));
        return null;
    }
    return {
        name: value.name as string,
        description: value.description ?? null,
        category: value.category ?? "general",
        sortOrder: value.sortOrder ?? 0,
        workflowKey: value.workflowKey ?? null,
        presets: value.presets ?? {},
        isPremium: value.isPremium ?? false,
        tokenCost: value.tokenCost ?? 0,
        estimatedMinutes: value.estimatedMinutes ?? null,
    };
}

// Reads a file that claims to be a bundle. Strict on the shape, because it is the one input of
// the import that does not come from our own database; the contents of workflows are then
// validated like any saved workflow.
export function parseBundle(raw: unknown): { bundle: Bundle | null; errors: string[] } {
    if (!isRecord(raw) || raw["format"] !== BUNDLE_FORMAT) {
        return { bundle: null, errors: ["This is not an export file of this app"] };
    }
    const version = raw["formatVersion"];
    if (version !== BUNDLE_VERSION) {
        return {
            bundle: null,
            errors: [
                typeof version === "number" && version > BUNDLE_VERSION
                    ? "This file was made by a newer version of the app"
                    : "Unknown file version",
            ],
        };
    }

    const errors: string[] = [];
    const list = (field: string, max: number): unknown[] => {
        const value = raw[field];
        if (value === undefined) return [];
        if (!Array.isArray(value)) {
            errors.push(`${field} must be a list`);
            return [];
        }
        if (value.length > max) {
            errors.push(`${field}: at most ${max} entries`);
            return [];
        }
        return value;
    };

    const nodeClasses: BundleNodeClass[] = [];
    list("nodeClasses", MAX_BUNDLE_NODE_CLASSES).forEach((item, i) => {
        const { value, errors: problems } = parseNodeClassInput(item);
        if (value) nodeClasses.push(value);
        else errors.push(...problems.map((p) => `nodeClasses[${i}]: ${p}`));
    });

    const workflows: BundleWorkflow[] = [];
    list("workflows", MAX_BUNDLE_WORKFLOWS).forEach((item, i) => {
        const workflow = parseWorkflow(item, `workflows[${i}]`, errors);
        if (workflow) workflows.push(workflow);
    });

    const tasks: BundleTask[] = [];
    list("tasks", MAX_BUNDLE_TASKS).forEach((item, i) => {
        const task = parseTask(item, `tasks[${i}]`, errors);
        if (task) tasks.push(task);
    });

    const duplicate = (label: string, names: string[]) => {
        const seen = new Set<string>();
        for (const name of names) {
            if (seen.has(name)) errors.push(`${label} "${name}" appears twice`);
            seen.add(name);
        }
    };
    duplicate("Node class", nodeClasses.map((c) => c.className));
    duplicate("Workflow", workflows.map((w) => w.key));
    duplicate("Task", tasks.map((t) => t.name));

    if (errors.length) return { bundle: null, errors };
    const exportedAt = typeof raw["exportedAt"] === "string" ? raw["exportedAt"] : "";
    return {
        bundle: { format: BUNDLE_FORMAT, formatVersion: BUNDLE_VERSION, exportedAt, nodeClasses, workflows, tasks },
        errors: [],
    };
}
