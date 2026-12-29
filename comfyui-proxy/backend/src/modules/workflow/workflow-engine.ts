import { clone, isLink, isSafeKey, parseTarget } from "./workflow-graph.js";
import { hasAllowedExtension } from "./workflow.policy.js";
import {
    ComfyGraph,
    FileParamType,
    isFileParamType,
    ParamDef,
    ParamScope,
    PassthroughSlot,
    WorkflowDefinition,
    WorkflowError,
    WorkflowPatch,
} from "./workflow.types.js";

export interface ParamInput {
    user?: Record<string, unknown> | undefined;
    server?: Record<string, unknown> | undefined;
    task?: Record<string, unknown> | undefined;
}

export interface BuiltWorkflow {
    graph: ComfyGraph;
    values: Record<string, unknown>;
    extraCost: number;
}

export interface InputSlot {
    slot: string;
    param: string;
    kind: FileParamType;
    label: string;
    required: boolean;
}

const DEFAULT_PASSTHROUGH: PassthroughSlot[] = [
    { input: "model", slot: 0 },
    { input: "clip", slot: 1 },
];
const FILE_NAME_RE = /^[\w.-]{1,255}$/;
const PLACEHOLDER_FILES = {
    image: "placeholder.jpg",
    video: "placeholder.mp4",
    audio: "placeholder.mp3",
} as const;

export function paramScope(param: ParamDef): ParamScope {
    return isFileParamType(param.type) ? "server" : (param.scope ?? "user");
}

// File params are required unless they say otherwise; every other type is optional.
export function isParamRequired(param: ParamDef): boolean {
    return isFileParamType(param.type)
        ? param.required !== false
        : param.required === true;
}

// The upload slot of a file param: its name, except for the legacy fixed slots.
export function fileSlot(name: string, param: ParamDef): string {
    return param.source ?? name;
}

// The files a user has to provide for an order, in declaration order.
export function inputSlots(def: Pick<WorkflowDefinition, "params">): InputSlot[] {
    const slots: InputSlot[] = [];
    for (const [name, param] of Object.entries(def.params)) {
        if (!isFileParamType(param.type)) continue;
        slots.push({
            slot: fileSlot(name, param),
            param: name,
            kind: param.type,
            label: param.label ?? name,
            required: isParamRequired(param),
        });
    }
    return slots;
}

function placeholder(param: ParamDef): unknown {
    switch (param.type) {
        case "bool":
            return false;
        case "int":
        case "float":
            return param.min ?? 0;
        case "enum":
            return param.values?.[0];
        case "image":
        case "video":
        case "audio":
            return PLACEHOLDER_FILES[param.type];
        default:
            return "";
    }
}

function coerce(
    name: string,
    param: ParamDef,
    raw: unknown,
    errors: string[],
): unknown {
    switch (param.type) {
        case "bool": {
            if (typeof raw === "boolean") return raw;
            if (raw === "true" || raw === "false") return raw === "true";
            errors.push(`Param "${name}" must be a boolean`);
            return undefined;
        }
        case "int":
        case "float": {
            const num =
                typeof raw === "string" && raw.trim() !== "" ? Number(raw) : raw;
            if (typeof num !== "number" || !Number.isFinite(num)) {
                errors.push(`Param "${name}" must be a number`);
                return undefined;
            }
            if (param.type === "int" && !Number.isInteger(num)) {
                errors.push(`Param "${name}" must be an integer`);
                return undefined;
            }
            if (
                (param.min !== undefined && num < param.min) ||
                (param.max !== undefined && num > param.max)
            ) {
                errors.push(
                    `Param "${name}" must be between ${param.min ?? "-inf"} and ${param.max ?? "inf"}`,
                );
                return undefined;
            }
            return num;
        }
        case "string": {
            if (typeof raw !== "string") {
                errors.push(`Param "${name}" must be a string`);
                return undefined;
            }
            if (raw.length > (param.maxLength ?? 2000)) {
                errors.push(`Param "${name}" is too long`);
                return undefined;
            }
            return raw;
        }
        case "enum": {
            const match = param.values?.find(
                (v) =>
                    v === raw || (typeof raw !== "object" && String(v) === String(raw)),
            );
            if (match === undefined) {
                errors.push(
                    `Param "${name}" must be one of: ${(param.values ?? []).join(", ")}`,
                );
                return undefined;
            }
            return match;
        }
        case "image":
        case "video":
        case "audio": {
            if (
                typeof raw !== "string" ||
                !FILE_NAME_RE.test(raw) ||
                !hasAllowedExtension(param.type, raw)
            ) {
                errors.push(`Param "${name}" must be a plain ${param.type} file name`);
                return undefined;
            }
            return raw;
        }
        default:
            errors.push(`Param "${name}" has an unknown type`);
            return undefined;
    }
}

function inputFor(input: ParamInput, scope: ParamScope) {
    return scope === "server" ? input.server : scope === "task" ? input.task : input.user;
}

// Validates the given values against the param schema and fills in defaults.
// Each param only reads the input of its own scope, so a user can never set a
// server or task param.
export function resolveParams(
    def: Pick<WorkflowDefinition, "params">,
    input: ParamInput,
    options: { lenient?: boolean } = {},
): Record<string, unknown> {
    const errors: string[] = [];
    const values: Record<string, unknown> = {};

    for (const [name, param] of Object.entries(def.params)) {
        const source = inputFor(input, paramScope(param));
        let raw = source && Object.hasOwn(source, name) ? source[name] : undefined;
        if (raw === null || raw === undefined) raw = param.default;

        if (raw === undefined) {
            if (isParamRequired(param)) {
                if (options.lenient) values[name] = placeholder(param);
                else errors.push(`Param "${name}" is required`);
            }
            continue;
        }

        const value = coerce(name, param, raw, errors);
        if (value !== undefined) values[name] = value;
    }

    if (errors.length) throw new WorkflowError(errors);
    return values;
}

// Checks the presets of a task against the task params of a workflow.
// Returns the problems, an empty list means the presets can be used.
export function validatePresets(
    def: Pick<WorkflowDefinition, "params">,
    presets: unknown,
): string[] {
    if (typeof presets !== "object" || presets === null || Array.isArray(presets)) {
        return ["Presets must be an object"];
    }
    const given = presets as Record<string, unknown>;
    const errors: string[] = [];

    for (const key of Object.keys(given)) {
        const param = Object.hasOwn(def.params, key) ? def.params[key] : undefined;
        if (!param) errors.push(`Preset "${key}" is not a param of this workflow`);
        else if (paramScope(param) !== "task") {
            errors.push(`Preset "${key}" is not a task param (scope: ${paramScope(param)})`);
        }
    }

    for (const [name, param] of Object.entries(def.params)) {
        if (paramScope(param) !== "task") continue;
        const raw = Object.hasOwn(given, name) ? given[name] : param.default;
        if (raw === undefined || raw === null) {
            if (isParamRequired(param)) errors.push(`Preset "${name}" is required`);
            continue;
        }
        coerce(name, param, raw, errors);
    }
    return errors;
}

function patchKey(value: unknown): string | null {
    return value === undefined ? null : String(value);
}

function applyBindings(
    graph: ComfyGraph,
    name: string,
    param: ParamDef,
    value: unknown,
) {
    const key = patchKey(value);
    const written =
        key !== null && param.map && Object.hasOwn(param.map, key)
            ? param.map[key]
            : value;

    for (const target of param.targets ?? []) {
        const parsed = parseTarget(target);
        const node = parsed ? graph[parsed.nodeId] : undefined;
        if (!parsed || !node) {
            throw new WorkflowError(
                `Param "${name}" targets missing node: ${target}`,
            );
        }
        const current = node.inputs[parsed.field];
        node.inputs[parsed.field] =
            param.mode === "append" && typeof current === "string"
                ? current + String(written)
                : clone(written);
    }
}

function applyPatch(graph: ComfyGraph, patch: WorkflowPatch, source: string) {
    if (patch.op === "setInput") {
        const parsed = parseTarget(patch.target);
        const node = parsed ? graph[parsed.nodeId] : undefined;
        if (!parsed || !node) {
            throw new WorkflowError(
                `Patch of "${source}" targets missing node: ${patch.target}`,
            );
        }
        node.inputs[parsed.field] = clone(patch.value);
        return;
    }

    if (patch.op === "insertNode") {
        if (!isSafeKey(patch.id) || graph[patch.id]) {
            throw new WorkflowError(
                `Patch of "${source}" cannot insert node "${patch.id}": id is taken`,
            );
        }
        if (!graph[patch.after]) {
            throw new WorkflowError(
                `Patch of "${source}" inserts after missing node "${patch.after}"`,
            );
        }
        const passthrough = patch.passthrough ?? DEFAULT_PASSTHROUGH;
        const inputs = clone(patch.inputs);
        for (const { input, slot } of passthrough) {
            inputs[input] = [patch.after, slot];
        }

        // Consumers are rewired from the "after" node to the new node; the new node
        // exposes the passthrough values on the same output slots.
        const slots = new Set(passthrough.map((p) => p.slot));
        for (const node of Object.values(graph)) {
            for (const [field, value] of Object.entries(node.inputs)) {
                if (isLink(value) && value[0] === patch.after && slots.has(value[1])) {
                    node.inputs[field] = [patch.id, value[1]];
                }
            }
        }
        graph[patch.id] = {
            class_type: patch.class_type,
            inputs,
            _meta: { title: patch.title ?? patch.id },
        };
        return;
    }

    throw new WorkflowError(`Unknown patch op in "${source}"`);
}

export function computeExtraCost(
    def: Pick<WorkflowDefinition, "params">,
    values: Record<string, unknown>,
): number {
    let total = 0;
    for (const [name, param] of Object.entries(def.params)) {
        const cost = param.extraTokenCost;
        const value = values[name];
        if (cost === undefined || value === undefined) continue;
        if (typeof cost === "number") {
            if (value === true) total += cost;
        } else {
            total += cost[String(value)] ?? 0;
        }
    }
    return total;
}

export function buildGraph(
    def: Pick<WorkflowDefinition, "graph" | "params">,
    values: Record<string, unknown>,
): ComfyGraph {
    const graph = clone(def.graph);

    for (const [name, param] of Object.entries(def.params)) {
        if (values[name] !== undefined) {
            applyBindings(graph, name, param, values[name]);
        }
    }
    // Patches run after every binding, in param declaration order.
    for (const [name, param] of Object.entries(def.params)) {
        const key = patchKey(values[name]);
        const patches = key !== null ? param.patches?.[key] : undefined;
        for (const patch of patches ?? []) applyPatch(graph, patch, name);
    }
    return graph;
}

export function buildWorkflow(
    def: Pick<WorkflowDefinition, "graph" | "params">,
    input: ParamInput,
    options: { lenient?: boolean } = {},
): BuiltWorkflow {
    const values = resolveParams(def, input, options);
    return {
        graph: buildGraph(def, values),
        values,
        extraCost: computeExtraCost(def, values),
    };
}

// The part of the resolved values that the user chose; this is what an order stores as its options.
export function userValues(
    def: Pick<WorkflowDefinition, "params">,
    values: Record<string, unknown>,
): Record<string, unknown> {
    const chosen: Record<string, unknown> = {};
    for (const [name, param] of Object.entries(def.params)) {
        if (paramScope(param) === "user" && values[name] !== undefined) chosen[name] = values[name];
    }
    return chosen;
}

function describeParam(name: string, param: ParamDef) {
    return {
        name,
        type: param.type,
        label: param.label ?? name,
        default: param.default ?? null,
        required: isParamRequired(param),
        values: param.values ?? null,
        min: param.min ?? null,
        max: param.max ?? null,
        maxLength: param.maxLength ?? null,
    };
}

// What the frontend needs to render the options form.
export function publicSchema(def: Pick<WorkflowDefinition, "params">) {
    return Object.entries(def.params)
        .filter(([, param]) => paramScope(param) === "user")
        .map(([name, param]) => ({
            ...describeParam(name, param),
            extraTokenCost: param.extraTokenCost ?? null,
        }));
}

// What an admin fills in for a task: the task scoped params of the workflow.
export function presetSchema(def: Pick<WorkflowDefinition, "params">) {
    return Object.entries(def.params)
        .filter(([, param]) => paramScope(param) === "task")
        .map(([name, param]) => describeParam(name, param));
}
