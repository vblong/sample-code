import {
  ComfyGraph,
  isFileParamType,
  WorkflowOutputDef,
  WorkflowParamDef,
  WorkflowParamType,
  WorkflowPatch,
} from '@vui/ui';

export interface ParseResult<T> {
  value: T | null;
  error: string | null;
}

export function parseJson<T>(text: string): ParseResult<T> {
  if (!text.trim()) return { value: null, error: 'Empty' };
  try {
    return { value: JSON.parse(text) as T, error: null };
  } catch (err) {
    return { value: null, error: (err as Error).message };
  }
}

export function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

export const PARAM_NAME_RE = /^[A-Za-z][A-Za-z0-9_]*$/;
export const WORKFLOW_KEY_RE = /^[a-z][a-z0-9_-]{1,63}$/;

/** Param fields that have their own inputs; everything else lives in the advanced JSON. */
const BASIC_KEYS = [
  'type',
  'scope',
  'label',
  'default',
  'required',
  'values',
  'min',
  'max',
  'maxLength',
  'source',
  'targets',
] as const;

function hasOwn(obj: object, key: string): boolean {
  return Object.prototype.hasOwnProperty.call(obj, key);
}

function isBasicKey(key: string): boolean {
  return (BASIC_KEYS as readonly string[]).includes(key);
}

/** Editable form state of one param. Numbers are kept as text while typing. */
export interface ParamItem {
  name: string;
  type: WorkflowParamType;
  scope: 'user' | 'server' | 'task';
  label: string;
  required: boolean;
  defaultText: string;
  valuesText: string;
  min: string;
  max: string;
  maxLength: string;
  source: '' | 'input_image' | 'mask_image';
  targets: string[];
  /** JSON object with map, mode, patches, extraTokenCost (and anything unknown). */
  advancedText: string;
  /** Only used by the target picker. */
  pickNode: string;
  pickField: string;
}

export function newParamItem(name = ''): ParamItem {
  return {
    name,
    type: 'string',
    scope: 'user',
    label: '',
    required: false,
    defaultText: '',
    valuesText: '',
    min: '',
    max: '',
    maxLength: '',
    source: '',
    targets: [],
    advancedText: '',
    pickNode: '',
    pickField: '',
  };
}

function numberText(value: number | undefined): string {
  return value === undefined || value === null ? '' : String(value);
}

export function paramToItem(name: string, def: WorkflowParamDef): ParamItem {
  const advanced: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(def)) {
    if (!isBasicKey(key)) advanced[key] = value;
  }
  return {
    ...newParamItem(name),
    type: def.type,
    scope: isFileParamType(def.type) ? 'server' : (def.scope ?? 'user'),
    label: def.label ?? '',
    required: isFileParamType(def.type)
      ? def.required !== false
      : (def.required ?? false),
    defaultText:
      def.default === undefined || def.default === null
        ? ''
        : String(def.default),
    valuesText: (def.values ?? []).join(', '),
    min: numberText(def.min),
    max: numberText(def.max),
    maxLength: numberText(def.maxLength),
    source: def.source ?? '',
    targets: [...(def.targets ?? [])],
    advancedText: Object.keys(advanced).length
      ? JSON.stringify(advanced, null, 2)
      : '',
  };
}

/** Numeric-looking entries become numbers, so a graph input receives a number. */
export function parseEnumValues(text: string): (string | number)[] {
  return text
    .split(',')
    .map((v) => v.trim())
    .filter((v) => v.length > 0)
    .map((v) => (/^-?\d+(\.\d+)?$/.test(v) ? Number(v) : v));
}

function parseOptionalNumber(
  label: string,
  text: string,
  errors: string[]
): number | undefined {
  if (!text.trim()) return undefined;
  const value = Number(text);
  if (!Number.isFinite(value)) {
    errors.push(`${label} must be a number`);
    return undefined;
  }
  return value;
}

function parseDefault(
  item: ParamItem,
  values: (string | number)[],
  errors: string[]
): unknown {
  const text = item.defaultText;
  if (!text.trim() && item.type !== 'string') return undefined;
  switch (item.type) {
    case 'bool':
      if (text === 'true' || text === 'false') return text === 'true';
      errors.push(`Param "${item.name}": default must be true or false`);
      return undefined;
    case 'int':
    case 'float': {
      const value = Number(text);
      if (!Number.isFinite(value)) {
        errors.push(`Param "${item.name}": default must be a number`);
        return undefined;
      }
      return value;
    }
    case 'enum': {
      const match = values.find((v) => String(v) === text.trim());
      if (match === undefined) {
        errors.push(`Param "${item.name}": default must be one of its values`);
      }
      return match;
    }
    case 'string':
      return text === '' ? undefined : text;
    default:
      return undefined;
  }
}

export function itemToParam(item: ParamItem): {
  def: WorkflowParamDef | null;
  errors: string[];
} {
  const errors: string[] = [];
  const name = item.name || '(unnamed)';
  const def: Record<string, unknown> = { type: item.type };

  if (!isFileParamType(item.type) && item.scope !== 'user') {
    def['scope'] = item.scope;
  }
  if (item.label.trim()) def['label'] = item.label.trim();
  // A file is required unless it says otherwise; every other type is optional.
  if (isFileParamType(item.type)) {
    if (!item.required) def['required'] = false;
  } else if (item.required) {
    def['required'] = true;
  }

  let values: (string | number)[] = [];
  if (item.type === 'enum') {
    values = parseEnumValues(item.valuesText);
    if (!values.length) errors.push(`Param "${name}": enum needs values`);
    def['values'] = values;
  }

  const defaultValue = parseDefault({ ...item, name }, values, errors);
  if (defaultValue !== undefined) def['default'] = defaultValue;

  if (item.type === 'int' || item.type === 'float') {
    const min = parseOptionalNumber(`Param "${name}": min`, item.min, errors);
    const max = parseOptionalNumber(`Param "${name}": max`, item.max, errors);
    if (min !== undefined) def['min'] = min;
    if (max !== undefined) def['max'] = max;
  }
  if (item.type === 'string') {
    const maxLength = parseOptionalNumber(
      `Param "${name}": max length`,
      item.maxLength,
      errors
    );
    if (maxLength !== undefined) def['maxLength'] = maxLength;
  }
  if (item.type === 'image' && item.source) def['source'] = item.source;
  if (item.targets.length) def['targets'] = [...item.targets];

  if (item.advancedText.trim()) {
    const advanced = parseJson<unknown>(item.advancedText);
    if (advanced.error || !isPlainObject(advanced.value)) {
      errors.push(
        `Param "${name}": advanced JSON must be an object (${advanced.error ?? 'not an object'})`
      );
    } else {
      for (const [key, value] of Object.entries(advanced.value)) {
        if (isBasicKey(key)) {
          errors.push(
            `Param "${name}": "${key}" is set with the fields above, not in the advanced JSON`
          );
        } else {
          def[key] = value;
        }
      }
    }
  }

  return errors.length
    ? { def: null, errors }
    : { def: def as unknown as WorkflowParamDef, errors };
}

export function itemsToParams(items: ParamItem[]): {
  params: Record<string, WorkflowParamDef>;
  errors: string[];
} {
  const params: Record<string, WorkflowParamDef> = {};
  const errors: string[] = [];
  for (const item of items) {
    if (!PARAM_NAME_RE.test(item.name)) {
      errors.push(
        `Param name "${item.name}" must start with a letter and use only letters, digits and _`
      );
      continue;
    }
    if (hasOwn(params, item.name)) {
      errors.push(`Param name "${item.name}" is used twice`);
      continue;
    }
    const { def, errors: itemErrors } = itemToParam(item);
    errors.push(...itemErrors);
    if (def) params[item.name] = def;
  }
  return { params, errors };
}

// --- graph helpers -------------------------------------------------------

export function nodeLabel(graph: ComfyGraph | null, id: string): string {
  const node = graph?.[id];
  const title = node?._meta?.title;
  return `${id} · ${node?.class_type ?? '?'}${title ? ` (${title})` : ''}`;
}

export function nodeIds(graph: ComfyGraph | null): string[] {
  return graph ? Object.keys(graph).sort() : [];
}

export function nodeInputFields(graph: ComfyGraph | null, id: string): string[] {
  const node = graph?.[id];
  return node ? Object.keys(node.inputs) : [];
}

export function makeTarget(nodeId: string, field: string): string {
  return `${nodeId}.inputs.${field}`;
}

export function targetExists(graph: ComfyGraph | null, target: string): boolean {
  if (!graph) return false;
  const marker = '.inputs.';
  const index = target.indexOf(marker);
  if (index <= 0) return false;
  const node = graph[target.slice(0, index)];
  return (
    !!node && hasOwn(node.inputs, target.slice(index + marker.length))
  );
}

const OUTPUT_CLASSES: Record<string, 'image' | 'video'> = {
  SaveImage: 'image',
  VHS_VideoCombine: 'video',
};

/** One output per node that saves to the output folder; the first one is the final result. */
export function detectOutputs(graph: ComfyGraph | null): WorkflowOutputDef[] {
  const found: WorkflowOutputDef[] = [];
  for (const id of nodeIds(graph)) {
    const kind = OUTPUT_CLASSES[graph?.[id]?.class_type ?? ''];
    if (kind) {
      const slug = id.toLowerCase().replace(/[^a-z0-9_]/g, '_');
      found.push({
        name: /^[a-z]/.test(slug) ? slug : `out_${slug}`,
        kind,
        node: id,
        role: found.length === 0 ? 'final' : 'extra',
      });
    }
  }
  return found;
}

// --- advanced JSON helpers -----------------------------------------------

export interface LoraPatchInput {
  nodeId: string;
  loraName: string;
  after: string;
  strength: number;
}

export function buildLoraPatch(input: LoraPatchInput): WorkflowPatch {
  return {
    op: 'insertNode',
    id: input.nodeId,
    class_type: 'LoraLoader',
    title: input.nodeId,
    after: input.after,
    inputs: {
      lora_name: input.loraName,
      strength_model: input.strength,
      strength_clip: input.strength,
    },
  };
}

/** Appends a patch for one param value to the advanced JSON text. */
export function addPatchToAdvanced(
  advancedText: string,
  valueKey: string,
  patch: WorkflowPatch
): { text: string | null; error: string | null } {
  let advanced: Record<string, unknown> = {};
  if (advancedText.trim()) {
    const parsed = parseJson<unknown>(advancedText);
    if (parsed.error || !isPlainObject(parsed.value)) {
      return { text: null, error: 'Fix the advanced JSON first' };
    }
    advanced = parsed.value;
  }
  const patches = isPlainObject(advanced['patches'])
    ? { ...advanced['patches'] }
    : {};
  const existing = Array.isArray(patches[valueKey]) ? patches[valueKey] : [];
  patches[valueKey] = [...(existing as unknown[]), patch];
  return {
    text: JSON.stringify({ ...advanced, patches }, null, 2),
    error: null,
  };
}

/** Param values a patch can be attached to. */
export function patchValueKeys(item: ParamItem): string[] {
  if (item.type === 'bool') return ['true', 'false'];
  if (item.type === 'enum') return parseEnumValues(item.valuesText).map(String);
  return [];
}

// --- dry run helper ------------------------------------------------------

/** Sample input for the test panel, taken from the params' defaults. */
export function buildTestSkeleton(params: Record<string, WorkflowParamDef>): {
  values: Record<string, unknown>;
  server: Record<string, unknown>;
  task: Record<string, unknown>;
} {
  const values: Record<string, unknown> = {};
  const server: Record<string, unknown> = {};
  const task: Record<string, unknown> = {};
  for (const [name, def] of Object.entries(params)) {
    const scope = isFileParamType(def.type) ? 'server' : (def.scope ?? 'user');
    let sample: unknown;
    switch (def.type) {
      case 'bool':
        sample = def.default ?? false;
        break;
      case 'int':
      case 'float':
        sample = def.default ?? def.min ?? 0;
        break;
      case 'enum':
        sample = def.default ?? def.values?.[0];
        break;
      case 'image':
        sample = 'test_image.jpg';
        break;
      case 'video':
        sample = 'test_video.mp4';
        break;
      case 'audio':
        sample = 'test_audio.mp3';
        break;
      default:
        sample = def.default ?? (scope === 'user' ? '' : 'sample text');
    }
    (scope === 'server' ? server : scope === 'task' ? task : values)[name] =
      sample;
  }
  return { values, server, task };
}
