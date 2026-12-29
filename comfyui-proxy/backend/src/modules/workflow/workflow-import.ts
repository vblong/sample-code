import { isLink, slugify } from "./workflow-graph.js";
import { ComfyGraph, WorkflowError } from "./workflow.types.js";

export interface ImportOptions {
    // ComfyUI id -> our id, applied before anything is generated.
    aliases?: Record<string, string>;
    // Previous version, used to keep our ids stable when the graph is re-exported.
    previous?: { graph: ComfyGraph; sourceIds: Record<string, string> };
}

export interface ImportResult {
    graph: ComfyGraph;
    // our id -> id in the ComfyUI export
    sourceIds: Record<string, string>;
    // ComfyUI id -> our id
    idMap: Record<string, string>;
    // exported nodes that could not be matched to a node of the previous version
    unmatched: string[];
}

// Accepts the "Save (API Format)" export (optionally wrapped in {prompt}) and renames
// every node to a readable id, rewriting all links.
export function importApiGraph(
    raw: unknown,
    options: ImportOptions = {},
): ImportResult {
    let source: any = raw;
    if (source?.prompt && typeof source.prompt === "object") source = source.prompt;
    if (Array.isArray(source?.nodes) && Array.isArray(source?.links)) {
        throw new WorkflowError(
            'This is the UI format. Export the workflow with "Save (API Format)"',
        );
    }
    if (!source || typeof source !== "object" || Array.isArray(source)) {
        throw new WorkflowError("Graph must be an object keyed by node id");
    }
    const exported = source as ComfyGraph;
    const oldIds = Object.keys(exported);
    if (oldIds.length === 0) throw new WorkflowError("Graph is empty");

    const idMap: Record<string, string> = {};
    const used = new Set<string>();
    const assign = (oldId: string, newId: string) => {
        idMap[oldId] = newId;
        used.add(newId);
    };

    for (const [oldId, newId] of Object.entries(options.aliases ?? {})) {
        if (oldIds.includes(oldId) && !used.has(newId)) assign(oldId, newId);
    }

    const unmatched: string[] = [];
    const previous = options.previous;
    if (previous) {
        const byOldId = new Map(
            Object.entries(previous.sourceIds).map(([ours, theirs]) => [theirs, ours]),
        );
        for (const oldId of oldIds) {
            const ours = byOldId.get(oldId);
            if (!idMap[oldId] && ours && previous.graph[ours] && !used.has(ours)) {
                assign(oldId, ours);
            }
        }
        // Same class and title, only when it is unambiguous on both sides.
        const signature = (node: ComfyGraph[string]) =>
            `${node.class_type}|${node._meta?.title ?? ""}`;
        for (const oldId of oldIds) {
            if (idMap[oldId]) continue;
            const sig = signature(exported[oldId]!);
            const freeNew = oldIds.filter(
                (id) => !idMap[id] && signature(exported[id]!) === sig,
            );
            const freePrev = Object.keys(previous.graph).filter(
                (id) => !used.has(id) && signature(previous.graph[id]!) === sig,
            );
            if (freeNew.length === 1 && freePrev.length === 1) {
                assign(oldId, freePrev[0]!);
            }
        }
    }

    for (const oldId of oldIds) {
        if (idMap[oldId]) continue;
        if (previous) unmatched.push(oldId);
        const node = exported[oldId]!;
        // ids with ":" belong to subgraphs and must stay as they are
        const base = oldId.includes(":")
            ? oldId
            : slugify(node?._meta?.title ?? "") || slugify(String(node?.class_type)) || "node";
        let candidate = base;
        for (let n = 2; used.has(candidate); n++) candidate = `${base}_${n}`;
        assign(oldId, candidate);
    }

    const graph: ComfyGraph = {};
    const sourceIds: Record<string, string> = {};
    for (const oldId of oldIds) {
        const node = exported[oldId]!;
        const inputs: Record<string, unknown> = {};
        for (const [field, value] of Object.entries(node?.inputs ?? {})) {
            inputs[field] =
                isLink(value) && idMap[value[0]] ? [idMap[value[0]]!, value[1]] : value;
        }
        const newId = idMap[oldId]!;
        graph[newId] = { ...node, inputs };
        sourceIds[newId] = oldId;
    }

    return { graph, sourceIds, idMap, unmatched };
}
