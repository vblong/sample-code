import { buildWorkflow, fileSlot, paramScope } from "./workflow-engine.js";
import {
    FIELD_RE,
    NODE_ID_RE,
    isLink,
    isSafeKey,
    parseTarget,
} from "./workflow-graph.js";
import {
    KNOWN_CONTEXT_PROVIDERS,
    isFileLoaderClass,
    isNodeClassAllowed,
    isRestrictedInputField,
} from "./workflow.policy.js";
import {
    ComfyGraph,
    PARAM_SCOPES,
    PARAM_TYPES,
    ParamDef,
    WorkflowDraft,
    WorkflowError,
    isFileParamType,
} from "./workflow.types.js";

const PARAM_NAME_RE = /^[A-Za-z][A-Za-z0-9_]*$/;
const OUTPUT_KINDS = ["image", "video", "audio", "file"];
const OUTPUT_ROLES = ["final", "preview", "extra"];
const LEGACY_FILE_SOURCES = ["input_image", "mask_image"];

function isRecord(value: unknown): value is Record<string, any> {
    return typeof value === "object" && value !== null && !Array.isArray(value);
}

// The node classes of a graph that are not allowed (yet), each once, in the order they appear.
// The same check as validateGraph makes, as data, so a screen can offer to allow them.
export function findDisallowedClasses(graph: unknown): string[] {
    if (!isRecord(graph)) return [];
    const found = new Set<string>();
    for (const node of Object.values(graph)) {
        if (!isRecord(node)) continue;
        const classType = node["class_type"];
        if (typeof classType === "string" && !isNodeClassAllowed(classType)) found.add(classType);
    }
    return [...found];
}

export function validateGraph(graph: unknown, label = "Graph"): string[] {
    const errors: string[] = [];
    if (!isRecord(graph) || Object.keys(graph).length === 0) {
        return [`${label} must be a non-empty object`];
    }

    for (const [id, node] of Object.entries(graph)) {
        if (!NODE_ID_RE.test(id) || !isSafeKey(id)) {
            errors.push(`${label}: invalid node id "${id}"`);
            continue;
        }
        if (!isRecord(node) || !isRecord(node.inputs)) {
            errors.push(`${label}: node "${id}" needs class_type and inputs`);
            continue;
        }
        if (typeof node.class_type !== "string" || !isNodeClassAllowed(node.class_type)) {
            errors.push(
                `${label}: node "${id}" uses a class that is not allowed: ${String(node.class_type)}`,
            );
        }
        for (const [field, value] of Object.entries(node.inputs)) {
            if (!FIELD_RE.test(field) || !isSafeKey(field)) {
                errors.push(`${label}: node "${id}" has invalid input "${field}"`);
            }
            if (isLink(value) && !Object.hasOwn(graph, value[0])) {
                errors.push(
                    `${label}: node "${id}" input "${field}" links to missing node "${value[0]}"`,
                );
            }
        }
    }
    if (errors.length) return errors;

    // Cycle detection (ComfyUI rejects cyclic graphs).
    const state = new Map<string, 1 | 2>();
    const visit = (id: string): boolean => {
        if (state.get(id) === 2) return false;
        if (state.get(id) === 1) return true;
        state.set(id, 1);
        for (const value of Object.values((graph as ComfyGraph)[id]!.inputs)) {
            if (isLink(value) && visit(value[0])) return true;
        }
        state.set(id, 2);
        return false;
    };
    if (Object.keys(graph).some(visit)) errors.push(`${label} contains a cycle`);
    return errors;
}

function validateParam(
    name: string,
    param: unknown,
    graph: ComfyGraph,
    errors: string[],
) {
    if (!PARAM_NAME_RE.test(name) || !isSafeKey(name)) {
        errors.push(`Invalid param name "${name}"`);
        return;
    }
    if (!isRecord(param) || !(PARAM_TYPES as readonly unknown[]).includes(param.type)) {
        errors.push(`Param "${name}" has an invalid type`);
        return;
    }
    const p = param as ParamDef;
    if (p.scope !== undefined && !(PARAM_SCOPES as readonly unknown[]).includes(p.scope)) {
        errors.push(`Param "${name}": scope must be one of ${PARAM_SCOPES.join(", ")}`);
    }
    const scope = paramScope(p);
    if (isFileParamType(p.type)) {
        if (p.scope !== undefined && p.scope !== "server") {
            errors.push(`Param "${name}": ${p.type} params are always server scoped`);
        }
        if (!p.targets?.length) {
            errors.push(`Param "${name}": ${p.type} params need a target (the loader node input)`);
        }
        if (p.source !== undefined && (p.type !== "image" || !LEGACY_FILE_SOURCES.includes(p.source))) {
            errors.push(`Param "${name}": source is only for legacy image params`);
        }
    } else if (p.source !== undefined) {
        errors.push(`Param "${name}": source is only for image params`);
    }
    if (p.type === "enum" && !p.values?.length) {
        errors.push(`Param "${name}": enum needs values`);
    }
    if (p.extraTokenCost !== undefined) {
        if (typeof p.extraTokenCost === "number" && p.type !== "bool") {
            errors.push(`Param "${name}": numeric extraTokenCost is only for bool params`);
        }
        const costs =
            typeof p.extraTokenCost === "number"
                ? [p.extraTokenCost]
                : Object.values(p.extraTokenCost);
        if (costs.some((c) => !Number.isInteger(c) || c < 0)) {
            errors.push(`Param "${name}": extraTokenCost must be a non-negative integer`);
        }
    }

    for (const target of p.targets ?? []) {
        const parsed = parseTarget(target);
        const node = parsed ? graph[parsed.nodeId] : undefined;
        if (!parsed || !node || !Object.hasOwn(node.inputs, parsed.field)) {
            errors.push(`Param "${name}": target "${target}" does not exist in the graph`);
            continue;
        }
        if (isFileParamType(p.type) && !isFileLoaderClass(p.type, node.class_type)) {
            errors.push(
                `Param "${name}": a ${p.type} param must target a ${p.type} loader node, not ${node.class_type}`,
            );
        }
        if (scope === "user" && p.type === "string" && isRestrictedInputField(parsed.field)) {
            errors.push(
                `Param "${name}": a free text user param cannot target "${parsed.field}", use an enum`,
            );
        }
    }

    const variants =
        p.type === "bool" ? ["true", "false"] : p.type === "enum" ? (p.values ?? []).map(String) : [];
    for (const key of Object.keys(p.patches ?? {})) {
        if (!variants.includes(key)) {
            errors.push(`Param "${name}": patches key "${key}" is not a possible value`);
        }
    }
    if (p.map && variants.length) {
        for (const variant of variants) {
            if (!Object.hasOwn(p.map, variant)) {
                errors.push(`Param "${name}": map has no entry for "${variant}"`);
            }
        }
    }
}

export function validateDraft(draft: unknown): string[] {
    if (!isRecord(draft)) return ["Workflow must be an object"];
    const errors = validateGraph(draft.graph);
    if (errors.length) return errors;
    const graph = draft.graph as ComfyGraph;

    if (!isRecord(draft.params)) return ["params must be an object"];
    if (draft.contextProviders !== undefined) {
        const providers = draft.contextProviders;
        if (
            !Array.isArray(providers) ||
            providers.some((p) => !KNOWN_CONTEXT_PROVIDERS.includes(p))
        ) {
            errors.push(
                `contextProviders must be a list of: ${KNOWN_CONTEXT_PROVIDERS.join(", ")}`,
            );
        }
    }
    for (const [name, param] of Object.entries(draft.params)) {
        validateParam(name, param, graph, errors);
    }

    if (!Array.isArray(draft.outputs) || draft.outputs.length === 0) {
        errors.push("At least one output is required");
    } else {
        const names = new Set<string>();
        for (const output of draft.outputs) {
            if (
                !isRecord(output) ||
                typeof output.name !== "string" ||
                !/^[a-z][a-z0-9_]*$/.test(output.name) ||
                names.has(output.name)
            ) {
                errors.push("Every output needs a unique lowercase name");
                continue;
            }
            names.add(output.name);
            if (!OUTPUT_KINDS.includes(output.kind)) {
                errors.push(`Output "${output.name}" has an invalid kind`);
            }
            if (output.role !== undefined && !OUTPUT_ROLES.includes(output.role)) {
                errors.push(`Output "${output.name}" has an invalid role`);
            }
            if (typeof output.node !== "string" || !Object.hasOwn(graph, output.node)) {
                errors.push(`Output "${output.name}" points to a missing node`);
            }
        }
    }
    if (errors.length) return errors;

    // Patched graphs: every param variant is built on its own and re-validated.
    const params = draft.params as Record<string, ParamDef>;
    const insertedIds = new Set<string>();
    const slots = new Set<string>();
    for (const [name, param] of Object.entries(params)) {
        if (isFileParamType(param.type)) {
            const slot = fileSlot(name, param);
            if (slots.has(slot)) {
                errors.push(`Param "${name}": input slot "${slot}" is used twice`);
            }
            slots.add(slot);
        }
        for (const patches of Object.values(param.patches ?? {})) {
            for (const patch of patches) {
                if (patch.op !== "insertNode") continue;
                if (insertedIds.has(patch.id)) {
                    errors.push(`Param "${name}": inserted node id "${patch.id}" is used twice`);
                }
                insertedIds.add(patch.id);
            }
        }
    }
    if (errors.length) return errors;

    const simulate = (input: { user?: Record<string, unknown>; task?: Record<string, unknown> }, label: string) => {
        try {
            const { graph: built } = buildWorkflow(
                { graph, params },
                { ...input, server: {} },
                { lenient: true },
            );
            errors.push(...validateGraph(built, label));
        } catch (err: any) {
            errors.push(
                ...(err instanceof WorkflowError ? err.errors : [String(err?.message ?? err)]).map(
                    (e) => `${label}: ${e}`,
                ),
            );
        }
    };
    simulate({}, "Default values");
    for (const [name, param] of Object.entries(params)) {
        const scope = paramScope(param);
        if (scope === "server") continue;
        for (const key of Object.keys(param.patches ?? {})) {
            simulate({ [scope]: { [name]: key } }, `Param "${name}" = ${key}`);
        }
    }
    return errors;
}

export function assertValidDraft(draft: unknown): asserts draft is WorkflowDraft {
    const errors = validateDraft(draft);
    if (errors.length) throw new WorkflowError(errors);
}
