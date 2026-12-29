export type WorkflowParamType =
  | 'bool'
  | 'int'
  | 'float'
  | 'string'
  | 'enum'
  | 'image'
  | 'video'
  | 'audio';

/** Params that receive an uploaded file; the param name is the input slot. */
export const WORKFLOW_FILE_TYPES: readonly WorkflowParamType[] = [
  'image',
  'video',
  'audio',
];

export function isFileParamType(type: WorkflowParamType): boolean {
  return WORKFLOW_FILE_TYPES.includes(type);
}

/** user: the order form. server: backend only. task: the presets of a task. */
export type WorkflowParamScope = 'user' | 'server' | 'task';

export type WorkflowOutputKind = 'image' | 'video' | 'audio' | 'file';

export type WorkflowOutputRole = 'final' | 'preview' | 'extra';

export interface ComfyNode {
  class_type: string;
  inputs: Record<string, unknown>;
  _meta?: { title?: string };
}

/** ComfyUI "API format" graph: node id -> node. */
export type ComfyGraph = Record<string, ComfyNode>;

export type WorkflowPatch =
  | { op: 'setInput'; target: string; value: unknown }
  | {
      op: 'insertNode';
      id: string;
      class_type: string;
      inputs: Record<string, unknown>;
      after: string;
      title?: string;
      passthrough?: { input: string; slot: number }[];
    };

export interface WorkflowParamDef {
  type: WorkflowParamType;
  scope?: WorkflowParamScope;
  label?: string;
  default?: unknown;
  required?: boolean;
  values?: (string | number)[];
  min?: number;
  max?: number;
  maxLength?: number;
  source?: 'input_image' | 'mask_image';
  /** "<nodeId>.inputs.<field>" */
  targets?: string[];
  map?: Record<string, unknown>;
  mode?: 'set' | 'append';
  /** Keyed by the string form of the param value. */
  patches?: Record<string, WorkflowPatch[]>;
  extraTokenCost?: number | Record<string, number>;
}

export interface WorkflowOutputDef {
  name: string;
  kind: WorkflowOutputKind;
  node: string;
  role?: WorkflowOutputRole;
  multiple?: boolean;
  optional?: boolean;
}

/** What the editor edits and what the PUT/validate endpoints accept. */
export interface WorkflowDraft {
  graph: ComfyGraph;
  params: Record<string, WorkflowParamDef>;
  outputs: WorkflowOutputDef[];
  contextProviders?: string[];
  /** Our node id -> node id in the original ComfyUI export. */
  sourceIds?: Record<string, string>;
}

export interface WorkflowDefinition extends WorkflowDraft {
  key: string;
  version: number;
}

export interface WorkflowSummary {
  key: string;
  activeVersion: number | null;
  latestVersion: number;
}

export interface WorkflowVersionInfo {
  version: number;
  isActive: boolean;
  note: string | null;
  createdBy: number | null;
  createdAt: string;
}

export interface WorkflowDetail {
  key: string;
  versions: WorkflowVersionInfo[];
  active: WorkflowDefinition | null;
}

export interface WorkflowImportRequest {
  graph: unknown;
  /** ComfyUI node id -> the id we want to use. */
  aliases?: Record<string, string>;
  /** Existing workflow whose node ids are kept when the graph is re-exported. */
  key?: string;
}

export interface WorkflowImportResult {
  graph: ComfyGraph;
  sourceIds: Record<string, string>;
  idMap: Record<string, string>;
  /** Exported nodes that could not be matched to the previous version. */
  unmatched: string[];
  /** Node classes of the graph that are not allowed yet, so it could not be saved as it is. */
  disallowedClasses: string[];
}

export interface WorkflowSaveRequest extends WorkflowDraft {
  note?: string;
  activate?: boolean;
  /** Activate even when tasks of this workflow would no longer fit. */
  force?: boolean;
}

export interface WorkflowValidationResult {
  valid: boolean;
  errors: string[];
  /** Node classes of the graph that are not allowed yet. */
  disallowedClasses?: string[];
}

/** The kind of file a loader node loads; a node that is not a loader has none. */
export type NodeClassLoaderKind = 'image' | 'video' | 'audio';

/** A node class an admin allowed in the app. */
export interface AllowedNodeClass {
  id: number;
  className: string;
  loaderKind: NodeClassLoaderKind | null;
  note: string | null;
  /** The id of the admin who allowed it. */
  createdBy: number | null;
  createdAt: string;
}

/** Every node class workflows may use, and where each one is allowed. */
export interface NodeClassList {
  /** Allowed by the code. */
  builtIn: string[];
  /** Allowed by the server configuration. */
  fromEnvironment: string[];
  /** Allowed in the app; only these can be removed again. */
  custom: AllowedNodeClass[];
}

export interface NodeClassInput {
  className: string;
  loaderKind: NodeClassLoaderKind | null;
  note?: string | null;
}

export interface WorkflowTestRequest {
  version?: number;
  /** Values a user would send as order options. */
  values?: Record<string, unknown>;
  /** Values the backend fills in (server scoped params). */
  server?: Record<string, unknown>;
  /** The presets of a task (task scoped params). */
  task?: Record<string, unknown>;
}

export interface WorkflowTestResult {
  version: number;
  graph: ComfyGraph;
  values: Record<string, unknown>;
  extraCost: number;
}

/** Providers the backend can use to fill server scoped params. */
export const WORKFLOW_CONTEXT_PROVIDERS = ['order-datas'] as const;
