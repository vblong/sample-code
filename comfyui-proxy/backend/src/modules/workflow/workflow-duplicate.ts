import { clone } from "./workflow-graph.js";
import { WorkflowDefinition, WorkflowDraft } from "./workflow.types.js";

// What a copy of a workflow version starts from: everything the version holds, deep-copied so
// the copy and the original can never share an object.
export function draftFromDefinition(def: WorkflowDefinition): WorkflowDraft {
    const draft: WorkflowDraft = {
        graph: clone(def.graph),
        params: clone(def.params),
        outputs: clone(def.outputs),
    };
    if (def.contextProviders) draft.contextProviders = [...def.contextProviders];
    if (def.sourceIds) draft.sourceIds = { ...def.sourceIds };
    return draft;
}

// The note of the first version of a copy, so the version list says where it came from.
export const copyNote = (key: string, version: number) => `Copy of ${key} v${version}`;
