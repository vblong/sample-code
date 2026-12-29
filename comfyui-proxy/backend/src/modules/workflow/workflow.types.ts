export type ComfyLink = [string, number];

export interface ComfyNode {
    class_type: string;
    inputs: Record<string, unknown>;
    _meta?: { title?: string };
}

export type ComfyGraph = Record<string, ComfyNode>;

// Also used for the workflow key a task refers to.
export const WORKFLOW_KEY_RE = /^[a-z][a-z0-9_-]{1,63}$/;

// Params that receive an uploaded file. The param name is the input slot
// ("person", "background", ...); the runner writes the file name into the targets.
export const FILE_PARAM_TYPES = ["image", "video", "audio"] as const;
export type FileParamType = (typeof FILE_PARAM_TYPES)[number];

export const PARAM_TYPES = [
    "bool",
    "int",
    "float",
    "string",
    "enum",
    ...FILE_PARAM_TYPES,
] as const;
export type ParamType = (typeof PARAM_TYPES)[number];

export function isFileParamType(type: unknown): type is FileParamType {
    return (FILE_PARAM_TYPES as readonly unknown[]).includes(type);
}

// user: the order options. server: backend code. task: the presets of the task
// (prompt text and other fixed values that differ per task, not per order).
export const PARAM_SCOPES = ["user", "server", "task"] as const;
export type ParamScope = (typeof PARAM_SCOPES)[number];

export interface PassthroughSlot {
    input: string;
    slot: number;
}

export type WorkflowPatch =
    | { op: "setInput"; target: string; value: unknown }
    | {
          op: "insertNode";
          id: string;
          class_type: string;
          inputs: Record<string, unknown>;
          after: string;
          title?: string;
          // Defaults to the MODEL/CLIP pair of a LoraLoader.
          passthrough?: PassthroughSlot[];
      };

export interface ParamDef {
    type: ParamType;
    // File params are always "server": the files come from the order uploads.
    scope?: ParamScope;
    label?: string;
    default?: unknown;
    // File params are required unless this is false. Every other type is optional.
    required?: boolean;
    values?: (string | number)[];
    min?: number;
    max?: number;
    maxLength?: number;
    // Legacy image param: the fixed upload slot of the old order flows. New workflows
    // leave it out, and the slot is the param name.
    source?: "input_image" | "mask_image";
    // "<nodeId>.inputs.<field>"
    targets?: string[];
    // Translates the param value (stringified) into the value written to the graph.
    map?: Record<string, unknown>;
    mode?: "set" | "append";
    // Keyed by String(value).
    patches?: Record<string, WorkflowPatch[]>;
    // number: applied when a bool param is true. record: keyed by String(value).
    extraTokenCost?: number | Record<string, number>;
}

export type OutputKind = "image" | "video" | "audio" | "file";

export interface OutputDef {
    name: string;
    kind: OutputKind;
    node: string;
    role?: "final" | "preview" | "extra";
    multiple?: boolean;
    optional?: boolean;
}

export interface WorkflowDefinition {
    key: string;
    version: number;
    graph: ComfyGraph;
    params: Record<string, ParamDef>;
    outputs: OutputDef[];
    // Names of server-side providers whose values fill the "server" params.
    contextProviders?: string[];
    // our node id -> node id in the original ComfyUI export
    sourceIds?: Record<string, string>;
}

export type WorkflowDraft = Pick<
    WorkflowDefinition,
    "graph" | "params" | "outputs" | "contextProviders" | "sourceIds"
>;

export class WorkflowError extends Error {
    readonly errors: string[];
    readonly status: number;
    constructor(errors: string[] | string, status = 400) {
        const list = Array.isArray(errors) ? errors : [errors];
        super(list.join("; "));
        this.name = "WorkflowError";
        this.errors = list;
        this.status = status;
    }
}
