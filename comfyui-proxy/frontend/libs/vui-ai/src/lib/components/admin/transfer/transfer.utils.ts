import {
  TransferBundle,
  TransferNodeClassPlan,
  TransferResult,
  TransferTaskPlan,
  TransferWorkflowPlan,
} from '@vui/ui';

const FORMAT = 'vui-transfer';

/** `vui-export-2026-11-10.json`, from the local date. */
export function exportFileName(now: Date = new Date()): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `vui-export-${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(
    now.getDate()
  )}.json`;
}

/** Saves the data as a JSON file through the browser. */
export function downloadJson(fileName: string, data: unknown): void {
  const blob = new Blob([JSON.stringify(data, null, 2)], {
    type: 'application/json',
  });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = fileName;
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
}

/**
 * Reads the text of a chosen file. Only the outer shape is checked here, so a wrong file is
 * refused at once; the server validates everything inside.
 */
export function parseBundleText(text: string): {
  bundle: TransferBundle | null;
  error: string | null;
} {
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch (err) {
    return {
      bundle: null,
      error: `Not valid JSON: ${err instanceof Error ? err.message : err}`,
    };
  }
  const bundle = parsed as Partial<TransferBundle> | null;
  if (
    typeof bundle !== 'object' ||
    bundle === null ||
    Array.isArray(bundle) ||
    bundle.format !== FORMAT
  ) {
    return { bundle: null, error: 'This is not an export file of this app' };
  }
  return { bundle: bundle as TransferBundle, error: null };
}

const plural = (n: number, one: string, many: string) =>
  `${n} ${n === 1 ? one : many}`;

/** "2 workflows, 1 task, 1 node class"; empty parts are left out. */
export function describeCounts(counts: {
  workflows: number;
  tasks: number;
  nodeClasses: number;
}): string {
  const parts = [
    counts.workflows ? plural(counts.workflows, 'workflow', 'workflows') : '',
    counts.tasks ? plural(counts.tasks, 'task', 'tasks') : '',
    counts.nodeClasses
      ? plural(counts.nodeClasses, 'node class', 'node classes')
      : '',
  ].filter(Boolean);
  return parts.length ? parts.join(', ') : 'nothing';
}

export function nodeClassStatusText(item: TransferNodeClassPlan): string {
  switch (item.status) {
    case 'new':
      return 'New: will be allowed';
    case 'exists':
      return 'Already allowed here';
    case 'differs':
      return 'Already allowed here with another loader type; it is left as it is';
    case 'builtIn':
      return 'Built in';
    case 'environment':
      return 'Allowed by the server configuration';
  }
}

export function workflowStatusText(item: TransferWorkflowPlan): string {
  switch (item.status) {
    case 'new':
      return 'New: will be saved as version 1';
    case 'changed':
      return `Differs from version ${item.currentVersion} here: will be saved as a new version`;
    case 'unchanged':
      return `Identical to version ${item.currentVersion} here`;
    case 'invalid':
      return 'Not valid: cannot be imported';
  }
}

export function taskStatusText(item: TransferTaskPlan): string {
  return item.status === 'new'
    ? 'New: will be created, hidden'
    : 'A task with this name exists here: will be created as a copy, hidden';
}

/** Whether the item can be picked at all: a class only when it is new, a workflow unless invalid. */
export const nodeClassSelectable = (item: TransferNodeClassPlan) =>
  item.status === 'new';
export const workflowSelectable = (item: TransferWorkflowPlan) =>
  item.status !== 'invalid';

export function resultsSummary(results: TransferResult[]): string {
  const count = (outcome: TransferResult['outcome']) =>
    results.filter((r) => r.outcome === outcome).length;
  return `${count('created')} created, ${count('skipped')} skipped, ${count(
    'failed'
  )} failed`;
}

export function resultIcon(outcome: TransferResult['outcome']): string {
  return outcome === 'created'
    ? 'check_circle'
    : outcome === 'failed'
    ? 'error'
    : 'remove_circle_outline';
}

export function kindLabel(kind: TransferResult['kind']): string {
  return kind === 'nodeClass'
    ? 'Node class'
    : kind === 'workflow'
    ? 'Workflow'
    : 'Task';
}
