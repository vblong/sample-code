import {
    inputSlots,
    presetSchema,
    publicSchema,
    validatePresets,
} from "../workflow/workflow-engine.js";
import { WORKFLOW_KEY_RE, WorkflowDefinition } from "../workflow/workflow.types.js";
import { isTaskVisibility, TASK_VISIBILITIES, TaskVisibility } from "./task-visibility.js";

// The fields an admin can set on a task.
export interface TaskInput {
    name: string;
    description: string | null;
    category: string;
    sortOrder: number;
    workflowKey: string | null;
    presets: Record<string, unknown>;
    isPremium: boolean;
    tokenCost: number;
    estimatedMinutes: number | null;
    visibility: TaskVisibility;
}

// { option: { value: signed link } } of the pictures of the values of the options.
export type OptionImageUrls = Record<string, Record<string, string>>;

// The columns of a task row that the output shapes read.
export interface TaskRow {
    id: number;
    name: string;
    description: string | null;
    category: string;
    sortOrder: number;
    // Links by now: the service swaps the stored image keys for signed links first.
    beforeImageUrl: string | null;
    afterImageUrl: string | null;
    // Whether the link is an image or a video; set together with the links.
    beforeMediaKind?: "image" | "video" | null;
    afterMediaKind?: "image" | "video" | null;
    workflowKey: string | null;
    presets: string | null;
    isPremium: boolean;
    tokenCost: number;
    estimatedMinutes: number | null;
    visibility: TaskVisibility;
    createdAt?: Date;
    updatedAt?: Date;
}

const MAX_PRESETS_JSON = 20000;
const MAX_TOKEN_COST = 1_000_000;
// One year: more than that is surely a typo.
const MAX_ESTIMATED_MINUTES = 525_600;

function isRecord(value: unknown): value is Record<string, unknown> {
    return typeof value === "object" && value !== null && !Array.isArray(value);
}

export function parsePresets(text: string | null | undefined): Record<string, unknown> {
    if (!text) return {};
    try {
        const parsed = JSON.parse(text);
        return isRecord(parsed) ? parsed : {};
    } catch {
        return {};
    }
}

// Validates the body of a create (name is required) or an update (everything is optional).
// Only known fields are copied, so a body can never set anything else on the row.
export function parseTaskInput(
    body: unknown,
    mode: "create" | "update",
): { value: Partial<TaskInput>; errors: string[] } {
    const errors: string[] = [];
    const out: Record<string, unknown> = {};
    if (!isRecord(body)) return { value: {}, errors: ["Body must be an object"] };
    const given = (key: string) => Object.hasOwn(body, key) && body[key] !== undefined;

    const text = (key: string, max: number, options: { nullable?: boolean; min?: number } = {}) => {
        if (!given(key)) return;
        const raw = body[key];
        if (raw === null && options.nullable) {
            out[key] = null;
            return;
        }
        if (typeof raw !== "string") {
            errors.push(`${key} must be a string`);
            return;
        }
        const value = raw.trim();
        if (value.length < (options.min ?? 0) || value.length > max) {
            errors.push(
                options.min
                    ? `${key} must be between ${options.min} and ${max} characters`
                    : `${key} must be at most ${max} characters`,
            );
            return;
        }
        out[key] = options.nullable && value === "" ? null : value;
    };
    const flag = (key: string) => {
        if (!given(key)) return;
        if (typeof body[key] === "boolean") out[key] = body[key];
        else errors.push(`${key} must be true or false`);
    };
    const integer = (key: string, min: number, max: number) => {
        if (!given(key)) return;
        const value = body[key];
        if (typeof value !== "number" || !Number.isInteger(value) || value < min || value > max) {
            errors.push(`${key} must be a whole number between ${min} and ${max}`);
        } else {
            out[key] = value;
        }
    };

    if (mode === "create" && !given("name")) errors.push("name is required");
    text("name", 120, { min: 1 });
    text("description", 2000, { nullable: true });
    text("category", 64, { min: 1 });
    integer("sortOrder", -100000, 100000);
    // The before/after images are not part of the body: they only change through the upload
    // endpoints, so a body cannot point a task at an arbitrary stored file.
    flag("isPremium");
    if (given("visibility")) {
        const visibility = body["visibility"];
        if (isTaskVisibility(visibility)) out["visibility"] = visibility;
        else errors.push(`visibility must be one of: ${TASK_VISIBILITIES.join(", ")}`);
    }
    integer("tokenCost", 0, MAX_TOKEN_COST);
    // null or an empty string clears the estimate
    if (given("estimatedMinutes")) {
        const value = body["estimatedMinutes"];
        if (value === null || value === "") out["estimatedMinutes"] = null;
        else integer("estimatedMinutes", 1, MAX_ESTIMATED_MINUTES);
    }

    if (given("workflowKey")) {
        const key = body["workflowKey"];
        if (key === null || key === "") out["workflowKey"] = null;
        else if (typeof key === "string" && WORKFLOW_KEY_RE.test(key)) out["workflowKey"] = key;
        else errors.push("workflowKey must be a workflow key or null");
    }
    if (given("presets")) {
        const presets = body["presets"];
        if (!isRecord(presets)) errors.push("presets must be an object");
        else if (JSON.stringify(presets).length > MAX_PRESETS_JSON) errors.push("presets are too large");
        else out["presets"] = presets;
    }

    return { value: out as Partial<TaskInput>, errors };
}

// The body of a duplicate: a name, and optionally another workflow for the copy.
// Everything else is copied from the original, never taken from the body.
export function parseDuplicateInput(body: unknown): {
    value: { name?: string; workflowKey?: string | null };
    errors: string[];
} {
    if (!isRecord(body)) return { value: {}, errors: ["Body must be an object"] };
    const picked: Record<string, unknown> = { name: body["name"] };
    if (Object.hasOwn(body, "workflowKey")) picked["workflowKey"] = body["workflowKey"];
    const { value, errors } = parseTaskInput(picked, "create");
    const result: { name?: string; workflowKey?: string | null } = {};
    if (value.name !== undefined) result.name = value.name;
    if (value.workflowKey !== undefined) result.workflowKey = value.workflowKey;
    return { value: result, errors };
}

// What a copy of a task is created with: everything of the original except the name, and the
// workflow when another one was asked for. The before and after pictures are copied as the
// stored value (the same file in the bucket), not as the signed link. The copy always starts
// hidden, so it cannot reach users before an admin has looked at it.
export function taskCopyAttributes(
    source: Pick<
        TaskRow,
        | "description"
        | "category"
        | "sortOrder"
        | "beforeImageUrl"
        | "afterImageUrl"
        | "workflowKey"
        | "presets"
        | "isPremium"
        | "tokenCost"
        | "estimatedMinutes"
    >,
    input: { name: string; workflowKey?: string | null },
) {
    return {
        name: input.name,
        description: source.description,
        category: source.category,
        sortOrder: source.sortOrder,
        beforeImageUrl: source.beforeImageUrl,
        afterImageUrl: source.afterImageUrl,
        workflowKey: input.workflowKey !== undefined ? input.workflowKey : source.workflowKey,
        presets: source.presets,
        isPremium: source.isPremium,
        tokenCost: source.tokenCost,
        estimatedMinutes: source.estimatedMinutes,
        visibility: "hidden" as const,
    };
}

// Why a task cannot be ordered, empty when its configuration is fine.
// `def` is the active version of the workflow the task points at, if there is one.
export function taskIssues(
    workflowKey: string | null,
    presets: Record<string, unknown>,
    def: WorkflowDefinition | null,
): string[] {
    if (!workflowKey) return ["No workflow is assigned"];
    if (!def) return [`Workflow "${workflowKey}" does not exist or has no active version`];
    return validatePresets(def, presets);
}

// The cheapest and the most expensive token cost, ignoring zero-cost tasks: dividing a
// bundle by zero would say it buys an endless number of images. Null when nothing is left.
export function tokenCostBounds(
    costs: readonly number[],
): { min: number; max: number } | null {
    const paid = costs.filter((cost) => cost > 0);
    if (!paid.length) return null;
    return { min: Math.min(...paid), max: Math.max(...paid) };
}

// What a user sees. Presets and the workflow are the product's secret sauce and stay hidden.
// A picture is an image unless the service said it is a video.
const mediaKindOf = (url: string | null, kind: "image" | "video" | null | undefined) =>
    url ? (kind ?? "image") : null;

// { option: { value: "image" | "video" } }, told from the end of each link's path (the signed
// links keep the extension of the stored key).
export type OptionMediaKinds = Record<string, Record<string, "image" | "video">>;

export function optionMediaKinds(optionImages: OptionImageUrls): OptionMediaKinds {
    const kinds: OptionMediaKinds = {};
    for (const [param, values] of Object.entries(optionImages)) {
        kinds[param] = {};
        for (const [value, url] of Object.entries(values)) {
            kinds[param][value] = /\.(mp4|webm)(\?.*)?$/i.test(url) ? "video" : "image";
        }
    }
    return kinds;
}

export function toPublicTask(task: TaskRow, def: WorkflowDefinition, optionImages: OptionImageUrls = {}) {
    return {
        id: task.id,
        name: task.name,
        description: task.description,
        category: task.category,
        sortOrder: task.sortOrder,
        beforeImageUrl: task.beforeImageUrl,
        afterImageUrl: task.afterImageUrl,
        beforeMediaKind: mediaKindOf(task.beforeImageUrl, task.beforeMediaKind),
        afterMediaKind: mediaKindOf(task.afterImageUrl, task.afterMediaKind),
        isPremium: task.isPremium,
        tokenCost: task.tokenCost,
        // The numbers are a rough idea of the duration, never a countdown.
        estimatedMinutes: task.estimatedMinutes,
        // True for a task that only admins can see (test mode), so the screen can mark it.
        isTest: task.visibility === "test",
        // The files the user has to upload; `slot` is the name of the multipart field.
        inputs: inputSlots(def).map(({ slot, kind, label, required }) => ({
            slot,
            kind,
            label,
            required,
        })),
        options: publicSchema(def),
        // { option: { value: signed link } }: an example picture for a value of an option.
        optionImages,
        optionMediaKinds: optionMediaKinds(optionImages),
        outputs: def.outputs.map(({ name, kind, role }) => ({ name, kind, role: role ?? "extra" })),
    };
}

export function toAdminTask(task: TaskRow, def: WorkflowDefinition | null, optionImages: OptionImageUrls = {}) {
    const presets = parsePresets(task.presets);
    const issues = taskIssues(task.workflowKey, presets, def);
    return {
        id: task.id,
        name: task.name,
        description: task.description,
        category: task.category,
        sortOrder: task.sortOrder,
        beforeImageUrl: task.beforeImageUrl,
        afterImageUrl: task.afterImageUrl,
        beforeMediaKind: mediaKindOf(task.beforeImageUrl, task.beforeMediaKind),
        afterMediaKind: mediaKindOf(task.afterImageUrl, task.afterMediaKind),
        workflowKey: task.workflowKey,
        activeVersion: def?.version ?? null,
        presets,
        optionImages,
        optionMediaKinds: optionMediaKinds(optionImages),
        isPremium: task.isPremium,
        tokenCost: task.tokenCost,
        estimatedMinutes: task.estimatedMinutes,
        visibility: task.visibility,
        issues,
        // Ready for users: shown to everybody and nothing is wrong. A test task is not ready
        // in this sense; admins can still order it.
        isReady: task.visibility === "live" && issues.length === 0,
        createdAt: task.createdAt ?? null,
        updatedAt: task.updatedAt ?? null,
    };
}

// What an admin needs to fill in a task for a workflow.
export function describeWorkflowForTask(def: WorkflowDefinition) {
    return {
        key: def.key,
        version: def.version,
        inputs: inputSlots(def).map(({ slot, kind, label, required }) => ({ slot, kind, label, required })),
        options: publicSchema(def),
        presetSchema: presetSchema(def),
        outputs: def.outputs.map(({ name, kind, role }) => ({ name, kind, role: role ?? "extra" })),
    };
}
