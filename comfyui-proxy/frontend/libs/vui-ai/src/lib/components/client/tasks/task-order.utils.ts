import { PublicTask, TaskFileKind, TaskInputSlot, TaskOption } from '@vui/ui';

/** Same limit the server enforces on every uploaded file. */
export const MAX_FILE_BYTES = 10 * 1024 * 1024;

const FILE_ACCEPT: Record<TaskFileKind, string> = {
  image: 'image/*',
  video: 'video/*',
  audio: 'audio/*',
};

export const acceptFor = (kind: TaskFileKind): string => FILE_ACCEPT[kind];

/** The value an option starts with: its default, or a sensible fallback. */
export function defaultOptionValues(
  options: TaskOption[]
): Record<string, unknown> {
  const values: Record<string, unknown> = {};
  for (const option of options) {
    if (option.default !== null && option.default !== undefined) {
      values[option.name] = option.default;
    } else if (option.type === 'bool') {
      values[option.name] = false;
    } else if (option.type === 'enum' && option.values?.length) {
      values[option.name] = option.values[0];
    }
  }
  return values;
}

/** Extra tokens for the chosen options, as the server computes them. */
export function extraCost(
  options: TaskOption[],
  values: Record<string, unknown>
): number {
  let total = 0;
  for (const option of options) {
    const cost = option.extraTokenCost;
    const value = values[option.name];
    if (cost === null || cost === undefined || value === undefined) continue;
    if (typeof cost === 'number') {
      if (value === true) total += cost;
    } else {
      total += cost[String(value)] ?? 0;
    }
  }
  return total;
}

export function totalCost(
  task: PublicTask,
  values: Record<string, unknown>
): number {
  return task.tokenCost + extraCost(task.options, values);
}

/** Premium tasks can only be paid with premium tokens, others use free tokens first. */
export function hasEnoughTokens(
  cost: number,
  isPremium: boolean,
  tokens: { premiumTokens: number; freeTokens: number }
): boolean {
  if (isPremium) return tokens.premiumTokens >= cost;
  return tokens.freeTokens + tokens.premiumTokens >= cost;
}

/** What is missing before the order can be sent, or null when it is ready. */
export function missingInput(
  inputs: TaskInputSlot[],
  files: Record<string, Blob | undefined>
): string | null {
  for (const input of inputs) {
    if (input.required && !files[input.slot]) {
      return `Please add: ${input.label}`;
    }
  }
  return null;
}

/** An error text for a file the user picked, or null when it is acceptable. */
export function fileProblem(
  file: { size: number; type: string },
  kind: TaskFileKind
): string | null {
  if (file.type && !file.type.startsWith(`${kind}/`)) {
    return `This is not ${kind === 'image' ? 'an' : 'a'} ${kind} file`;
  }
  if (file.size > MAX_FILE_BYTES) {
    return `The file is too large, the limit is ${MAX_FILE_BYTES / 1024 / 1024} MB`;
  }
  return null;
}

export function dataUrlToBlob(dataUrl: string): Blob {
  const [head, body = ''] = dataUrl.split(',');
  const mime = /data:([^;]+)/.exec(head)?.[1] ?? 'application/octet-stream';
  const binary = atob(body);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return new Blob([bytes], { type: mime });
}

export interface TaskCategory {
  name: string;
  tasks: PublicTask[];
}

/** Groups tasks by category, keeping the order the server sent (sortOrder). */
export function groupByCategory(tasks: PublicTask[]): TaskCategory[] {
  const groups = new Map<string, PublicTask[]>();
  for (const task of tasks) {
    const name = task.category?.trim() || 'Other';
    groups.set(name, [...(groups.get(name) ?? []), task]);
  }
  return [...groups].map(([name, list]) => ({ name, tasks: list }));
}

/**
 * The categories to filter by, in the order the server sent the tasks, each with how many of its
 * tasks match the search (so the counts agree with the cards that are shown).
 */
export function categoryFilters(
  tasks: PublicTask[],
  term: string
): { name: string; count: number }[] {
  return groupByCategory(tasks).map(({ name, tasks: list }) => ({
    name,
    count: list.filter((t) => matchesSearch(t, term)).length,
  }));
}

export function matchesSearch(task: PublicTask, term: string): boolean {
  const text = term.trim().toLowerCase();
  if (!text) return true;
  return `${task.name} ${task.description ?? ''} ${task.category}`
    .toLowerCase()
    .includes(text);
}
