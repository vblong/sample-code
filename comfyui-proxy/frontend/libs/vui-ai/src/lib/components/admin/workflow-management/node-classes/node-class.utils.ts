import { NodeClassLoaderKind } from '@vui/ui';

/** The same limits the backend applies when a class is allowed. */
export const MAX_NODE_CLASS_LENGTH = 128;
export const MAX_NODE_CLASS_NOTE_LENGTH = 255;

/** What a class is: an ordinary node, or the node that loads the file a user uploads. */
export const LOADER_KIND_OPTIONS: { value: NodeClassLoaderKind | ''; label: string }[] = [
  { value: '', label: 'Ordinary node' },
  { value: 'image', label: 'Image loader' },
  { value: 'video', label: 'Video loader' },
  { value: 'audio', label: 'Audio loader' },
];

export function loaderKindLabel(kind: NodeClassLoaderKind | null): string {
  return LOADER_KIND_OPTIONS.find((o) => o.value === (kind ?? ''))?.label ?? String(kind);
}

function hasControlCharacters(text: string): boolean {
  for (let i = 0; i < text.length; i++) {
    const code = text.charCodeAt(i);
    if (code < 32 || code === 127) return true;
  }
  return false;
}

/** Why the class name cannot be used, or null when it can. */
export function nodeClassProblem(text: string): string | null {
  const name = text.trim();
  if (!name) return 'This is required';
  if (name.length > MAX_NODE_CLASS_LENGTH) {
    return `At most ${MAX_NODE_CLASS_LENGTH} characters`;
  }
  if (hasControlCharacters(name)) return 'Must not contain control characters';
  return null;
}

export function noteProblem(text: string): string | null {
  return text.trim().length > MAX_NODE_CLASS_NOTE_LENGTH
    ? `At most ${MAX_NODE_CLASS_NOTE_LENGTH} characters`
    : null;
}

const NOT_ALLOWED = /uses a class that is not allowed: (.+)$/;

/**
 * The node classes named by the "uses a class that is not allowed" messages of the validator, each
 * once, so the editor can offer to allow them whether the messages came from validating or saving.
 */
export function disallowedClassesFromErrors(errors: string[]): string[] {
  const found = new Set<string>();
  for (const error of errors) {
    const match = NOT_ALLOWED.exec(error);
    if (match?.[1]) found.add(match[1].trim());
  }
  return [...found];
}
