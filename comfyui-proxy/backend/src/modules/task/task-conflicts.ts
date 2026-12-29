import { validatePresets } from "../workflow/workflow-engine.js";
import { WorkflowDefinition } from "../workflow/workflow.types.js";
import { parsePresets } from "./task-logic.js";
import { Task } from "./task.model.js";

export interface TaskConflict {
    taskId: number;
    name: string;
    issues: string[];
}

// Tasks that point at `workflowKey` and could no longer be ordered if `def` became the
// active version, because their presets do not fit it (unknown key, missing required one).
// Lives apart from both services so the workflow and the task side can share it.
export async function findTaskConflicts(
    workflowKey: string,
    def: Pick<WorkflowDefinition, "params">,
): Promise<TaskConflict[]> {
    const tasks = await Task.findAll({ where: { workflowKey } });
    return tasks
        .map((task) => ({
            taskId: task.id,
            name: task.name,
            issues: validatePresets(def, parsePresets(task.presets)),
        }))
        .filter((conflict) => conflict.issues.length > 0);
}

export async function findTasksUsing(workflowKey: string) {
    const tasks = await Task.findAll({ where: { workflowKey }, attributes: ["id", "name"] });
    return tasks.map((task) => ({ taskId: task.id, name: task.name }));
}
