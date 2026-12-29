import { AdminTask, PresetField, TaskInput, TaskVisibility } from '@vui/ui';

/** The three states of a task, with what each one means. */
export const VISIBILITY_OPTIONS: {
  value: TaskVisibility;
  label: string;
  hint: string;
}[] = [
  {
    value: 'hidden',
    label: 'Hidden',
    hint: 'Nobody can see or order the task. Orders already placed still run.',
  },
  {
    value: 'test',
    label: 'Test (admins only)',
    hint: 'Only admins see the task and can order it, like a real user, with real tokens. Users cannot see it.',
  },
  {
    value: 'live',
    label: 'Live',
    hint: 'Every user can see and order the task.',
  },
];

export const visibilityLabel = (visibility: TaskVisibility): string =>
  VISIBILITY_OPTIONS.find((o) => o.value === visibility)?.label ?? visibility;

// The same rules the backend enforces, so mistakes show up before the request.
export const MAX_TOKEN_COST = 1_000_000;
/** One year; more than that is surely a typo. */
export const MAX_ESTIMATED_MINUTES = 525_600;
export const MAX_TASK_IMAGE_BYTES = 8 * 1024 * 1024;
export const MAX_TASK_VIDEO_BYTES = 15 * 1024 * 1024;
const TASK_IMAGE_TYPES = ['image/jpeg', 'image/png', 'image/gif', 'image/webp'];
const TASK_VIDEO_TYPES = ['video/mp4', 'video/webm'];
/** The value of the `accept` attribute of the file picker of a before/after picture. */
export const TASK_MEDIA_ACCEPT = [...TASK_IMAGE_TYPES, ...TASK_VIDEO_TYPES].join(',');

/** Why a file cannot be the picture of an option value, or null when it can. The server checks the content again. */
export function taskImageProblem(file: File): string | null {
  if (!TASK_IMAGE_TYPES.includes(file.type)) {
    return 'The picture must be a jpg, png, gif or webp image';
  }
  if (file.size === 0) return 'The picture is empty';
  if (file.size > MAX_TASK_IMAGE_BYTES) {
    return `The picture is too large (at most ${MAX_TASK_IMAGE_BYTES / (1024 * 1024)} MB)`;
  }
  return null;
}

/** Whether a picked file is a video, by its type; the server decides by the content. */
export function isVideoFile(file: Pick<File, 'type'>): boolean {
  return TASK_VIDEO_TYPES.includes(file.type);
}

/** Why a file cannot be a before/after picture (an image or an mp4 or webm video), or null when it can. */
export function taskMediaProblem(file: File): string | null {
  const video = isVideoFile(file);
  if (!video && !TASK_IMAGE_TYPES.includes(file.type)) {
    return 'The file must be a jpg, png, gif or webp image, or an mp4 or webm video';
  }
  const limit = video ? MAX_TASK_VIDEO_BYTES : MAX_TASK_IMAGE_BYTES;
  if (file.size === 0) return 'The file is empty';
  if (file.size > limit) {
    return `The ${video ? 'video' : 'picture'} is too large (at most ${limit / (1024 * 1024)} MB)`;
  }
  return null;
}

/** Text for everything but flags, so a half typed number never becomes NaN in the model. */
export type PresetForm = Record<string, string | boolean>;

export interface TaskForm {
  name: string;
  description: string;
  category: string;
  sortOrder: string;
  /** Empty means no workflow assigned. */
  workflowKey: string;
  isPremium: boolean;
  tokenCost: string;
  /** Minutes, empty when there is no estimate. */
  estimatedMinutes: string;
  visibility: TaskVisibility;
}

export function emptyTaskForm(): TaskForm {
  return {
    name: '',
    description: '',
    category: 'general',
    sortOrder: '0',
    workflowKey: '',
    isPremium: false,
    tokenCost: '0',
    estimatedMinutes: '',
    visibility: 'hidden',
  };
}

export function taskToForm(task: AdminTask): TaskForm {
  return {
    name: task.name,
    description: task.description ?? '',
    category: task.category,
    sortOrder: String(task.sortOrder),
    workflowKey: task.workflowKey ?? '',
    isPremium: task.isPremium,
    tokenCost: String(task.tokenCost),
    estimatedMinutes:
      task.estimatedMinutes === null ? '' : String(task.estimatedMinutes),
    visibility: task.visibility,
  };
}

function wholeNumber(
  label: string,
  text: string,
  min: number,
  max: number,
  errors: string[]
): number | null {
  const value = Number(text.trim());
  if (!text.trim() || !Number.isInteger(value) || value < min || value > max) {
    errors.push(`${label} must be a whole number between ${min} and ${max}`);
    return null;
  }
  return value;
}

/** Everything of the task except its presets, as the API wants it. */
export function formToTaskInput(form: TaskForm): {
  input: Omit<TaskInput, 'presets'> | null;
  errors: string[];
} {
  const errors: string[] = [];
  const name = form.name.trim();
  if (name.length < 1 || name.length > 120) {
    errors.push('Name must be between 1 and 120 characters');
  }
  const category = form.category.trim();
  if (category.length < 1 || category.length > 64) {
    errors.push('Category must be between 1 and 64 characters');
  }
  if (form.description.length > 2000) {
    errors.push('Description must be at most 2000 characters');
  }
  const sortOrder = wholeNumber('Sort order', form.sortOrder, -100000, 100000, errors);
  const tokenCost = wholeNumber('Token cost', form.tokenCost, 0, MAX_TOKEN_COST, errors);
  // Optional: an empty field clears the estimate.
  const estimatedMinutes = form.estimatedMinutes.trim()
    ? wholeNumber(
        'Estimated running time',
        form.estimatedMinutes,
        1,
        MAX_ESTIMATED_MINUTES,
        errors
      )
    : null;

  if (errors.length || sortOrder === null || tokenCost === null) {
    return { input: null, errors };
  }
  return {
    errors,
    input: {
      name,
      description: form.description.trim() || null,
      category,
      sortOrder,
      workflowKey: form.workflowKey || null,
      isPremium: form.isPremium,
      tokenCost,
      estimatedMinutes,
      visibility: form.visibility,
    },
  };
}

// --- presets -----------------------------------------------------------------

function text(value: unknown): string {
  return value === null || value === undefined ? '' : String(value);
}

/** The defaults of the task params of a workflow. */
export function defaultPresetForm(schema: PresetField[]): PresetForm {
  const form: PresetForm = {};
  for (const field of schema) {
    form[field.name] =
      field.type === 'bool' ? field.default === true : text(field.default);
  }
  return form;
}

/** Stored presets laid over the defaults; presets of params that no longer exist are dropped. */
export function presetsToForm(
  schema: PresetField[],
  presets: Record<string, unknown>
): PresetForm {
  const form = defaultPresetForm(schema);
  for (const field of schema) {
    if (!Object.prototype.hasOwnProperty.call(presets, field.name)) continue;
    const value = presets[field.name];
    form[field.name] = field.type === 'bool' ? value === true : text(value);
  }
  return form;
}

/**
 * Turns the form into the presets to send, or the problems. Empty optional fields are left
 * out so the default of the workflow applies; a required field without default must be filled.
 */
export function formToPresets(
  schema: PresetField[],
  form: PresetForm
): { presets: Record<string, unknown>; errors: string[] } {
  const presets: Record<string, unknown> = {};
  const errors: string[] = [];

  for (const field of schema) {
    const raw = form[field.name];
    if (field.type === 'bool') {
      if ((raw === true) !== (field.default === true)) presets[field.name] = raw === true;
      continue;
    }

    const value = text(raw);
    if (!value.trim()) {
      if (field.required && field.default === null) {
        errors.push(`${field.label} is required`);
      }
      continue;
    }
    // A value equal to the default is left out, so the task follows the workflow if it changes.
    if (field.default !== null && value.trim() === String(field.default)) continue;

    switch (field.type) {
      case 'int':
      case 'float': {
        const num = Number(value.trim());
        if (!Number.isFinite(num) || (field.type === 'int' && !Number.isInteger(num))) {
          errors.push(`${field.label} must be ${field.type === 'int' ? 'a whole' : 'a'} number`);
        } else if (
          (field.min !== null && num < field.min) ||
          (field.max !== null && num > field.max)
        ) {
          errors.push(`${field.label} must be between ${field.min ?? '-∞'} and ${field.max ?? '∞'}`);
        } else {
          presets[field.name] = num;
        }
        break;
      }
      case 'enum': {
        const match = field.values?.find((v) => String(v) === value);
        if (match === undefined) errors.push(`${field.label} must be one of its values`);
        else presets[field.name] = match;
        break;
      }
      default:
        if (value.length > (field.maxLength ?? 2000)) {
          errors.push(`${field.label} is too long`);
        } else {
          presets[field.name] = value;
        }
    }
  }
  return { presets, errors };
}
