import { WorkflowError } from "../workflow/workflow.types.js";

// The positions users see are `sortOrder` values, lower first. They are handed out in steps of
// ten, so a value typed into the task editor can still be squeezed in between two tasks.
export const SORT_ORDER_STEP = 10;
export const MAX_ORDERED_TASKS = 2000;

// The body of "put the tasks in this order": { ids: [taskId, ...] }, first to last.
export function parseTaskOrderInput(body: unknown): number[] {
    const ids = typeof body === "object" && body !== null ? (body as Record<string, unknown>)["ids"] : undefined;
    if (!Array.isArray(ids) || ids.length === 0 || ids.length > MAX_ORDERED_TASKS) {
        throw new WorkflowError(`ids must be a list of 1 to ${MAX_ORDERED_TASKS} task ids`);
    }
    if (!ids.every((id) => Number.isInteger(id) && id > 0)) {
        throw new WorkflowError("ids must be whole numbers above 0");
    }
    if (new Set(ids).size !== ids.length) {
        throw new WorkflowError("ids must not contain a task twice");
    }
    return ids as number[];
}

export interface OrderedTask {
    id: number;
    sortOrder: number;
}

// The new `sortOrder` of every task that has to change. `current` is every task in the order it
// is shown now. The requested tasks come first, as asked; tasks that were not mentioned (one made
// in the meantime, say) follow in their current order, so a stale list never loses or reorders
// anything it did not know about. Every task is numbered again, which also repairs duplicates.
export function planTaskOrder(
    current: readonly OrderedTask[],
    requested: readonly number[],
): OrderedTask[] {
    const known = new Set(current.map((task) => task.id));
    const unknown = requested.filter((id) => !known.has(id));
    if (unknown.length) {
        throw new WorkflowError(`Task ${unknown.join(", ")} was not found`, 404);
    }

    const asked = new Set(requested);
    const ids = [...requested, ...current.filter((task) => !asked.has(task.id)).map((task) => task.id)];
    const before = new Map(current.map((task) => [task.id, task.sortOrder]));
    return ids
        .map((id, index) => ({ id, sortOrder: (index + 1) * SORT_ORDER_STEP }))
        .filter((task) => before.get(task.id) !== task.sortOrder);
}
