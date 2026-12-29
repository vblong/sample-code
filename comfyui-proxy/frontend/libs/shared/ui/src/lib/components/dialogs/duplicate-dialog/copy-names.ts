/** The same rule the backend applies to a workflow key (2 to 64 characters). */
export const WORKFLOW_KEY_PATTERN = /^[a-z][a-z0-9_-]{1,63}$/;
export const WORKFLOW_KEY_HINT =
  'Lowercase letters, digits, - and _, starting with a letter (2 to 64 characters)';
export const MAX_TASK_NAME_LENGTH = 120;
const MAX_WORKFLOW_KEY_LENGTH = 64;

const SEARCH_LIMIT = 1000;

/** "qwen-edit" -> "qwen-edit-copy", then "-copy-2", "-copy-3" ... the first one that is free. */
export function suggestCopyKey(key: string, taken: Iterable<string>): string {
  const used = new Set(taken);
  for (let n = 1; n <= SEARCH_LIMIT; n++) {
    const suffix = n === 1 ? '-copy' : `-copy-${n}`;
    // A long key is shortened so that the copy still fits the 64 characters.
    const candidate = key.slice(0, MAX_WORKFLOW_KEY_LENGTH - suffix.length) + suffix;
    if (!used.has(candidate)) return candidate;
  }
  return key.slice(0, MAX_WORKFLOW_KEY_LENGTH - 5) + '-copy';
}

/** "Change clothes" -> "Change clothes (copy)", then "(copy 2)" ... the first one that is free. */
export function suggestCopyName(name: string, taken: Iterable<string>): string {
  const used = new Set([...taken].map((n) => n.trim().toLowerCase()));
  for (let n = 1; n <= SEARCH_LIMIT; n++) {
    const suffix = n === 1 ? ' (copy)' : ` (copy ${n})`;
    const candidate = name.slice(0, MAX_TASK_NAME_LENGTH - suffix.length) + suffix;
    if (!used.has(candidate.trim().toLowerCase())) return candidate;
  }
  return name.slice(0, MAX_TASK_NAME_LENGTH - 7) + ' (copy)';
}
