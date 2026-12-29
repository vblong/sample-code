import { TaskOrderOutput } from '@vui/ui';

/**
 * What a history card shows of a task order: its final files, or, when the workflow marks none
 * as final, just the first file it produced (a card has room for the result, not for every
 * preview). The order the server sent them in is kept.
 */
export function historyOutputs(outputs: TaskOrderOutput[]): TaskOrderOutput[] {
  const final = outputs.filter((o) => o.role === 'final');
  if (final.length) return final;
  return outputs.slice(0, 1);
}
