import { WorkflowError } from "../workflow/workflow.types.js";
import { MAX_BUNDLE_NODE_CLASSES, MAX_BUNDLE_TASKS, MAX_BUNDLE_WORKFLOWS } from "./transfer-bundle.js";

const isRecord = (value: unknown): value is Record<string, unknown> =>
    typeof value === "object" && value !== null && !Array.isArray(value);

export interface ExportSelection {
    workflows: string[];
    tasks: number[];
    nodeClasses: number[];
    // Also export what the chosen items need: the workflow of a task, and the node classes that
    // were allowed in the app and that a workflow uses.
    withDependencies: boolean;
}

function list<T>(
    body: Record<string, unknown>,
    field: string,
    max: number,
    ok: (item: unknown) => item is T,
    errors: string[],
): T[] {
    const value = body[field];
    if (value === undefined) return [];
    if (!Array.isArray(value) || value.length > max || !value.every(ok)) {
        errors.push(`${field} must be a list of at most ${max} valid entries`);
        return [];
    }
    return [...new Set(value)];
}

const isKey = (item: unknown): item is string => typeof item === "string" && item.length > 0 && item.length <= 64;
const isId = (item: unknown): item is number => Number.isInteger(item) && (item as number) > 0;

// The body of an export: what to export, by workflow key and by task and node class id.
export function parseExportSelection(body: unknown): ExportSelection {
    if (!isRecord(body)) throw new WorkflowError("Body must be an object");
    const errors: string[] = [];
    const selection: ExportSelection = {
        workflows: list(body, "workflows", MAX_BUNDLE_WORKFLOWS, isKey, errors),
        tasks: list(body, "tasks", MAX_BUNDLE_TASKS, isId, errors),
        nodeClasses: list(body, "nodeClasses", MAX_BUNDLE_NODE_CLASSES, isId, errors),
        withDependencies: body["withDependencies"] !== false,
    };
    if (body["withDependencies"] !== undefined && typeof body["withDependencies"] !== "boolean") {
        errors.push("withDependencies must be true or false");
    }
    if (errors.length) throw new WorkflowError(errors);
    if (!selection.workflows.length && !selection.tasks.length && !selection.nodeClasses.length) {
        throw new WorkflowError("Choose at least one workflow, task or node class to export");
    }
    return selection;
}

export interface ImportSelection {
    nodeClasses?: string[];
    workflows?: string[];
    tasks?: string[];
}

export interface ImportRequest {
    bundle: unknown;
    // Left out: everything the preview marks as selected.
    selection: ImportSelection;
    // Make the imported workflow versions the active ones (never forced: a version that would
    // break a task stays inactive).
    activateWorkflows: boolean;
}

// The body of the preview and of the import: { bundle, selection?, activateWorkflows? }.
export function parseImportRequest(body: unknown): ImportRequest {
    if (!isRecord(body) || body["bundle"] === undefined) throw new WorkflowError("bundle is required");
    const errors: string[] = [];
    const selection: ImportSelection = {};
    const given = body["selection"];
    if (given !== undefined) {
        if (!isRecord(given)) errors.push("selection must be an object");
        else {
            const names = (field: keyof ImportSelection) => {
                if (given[field] === undefined) return;
                const value = given[field];
                if (!Array.isArray(value) || value.length > 1000 || !value.every((v) => typeof v === "string")) {
                    errors.push(`selection.${field} must be a list of names`);
                } else selection[field] = [...new Set(value as string[])];
            };
            names("nodeClasses");
            names("workflows");
            names("tasks");
        }
    }
    const activate = body["activateWorkflows"];
    if (activate !== undefined && typeof activate !== "boolean") errors.push("activateWorkflows must be true or false");
    if (errors.length) throw new WorkflowError(errors);
    return { bundle: body["bundle"], selection, activateWorkflows: activate === true };
}
