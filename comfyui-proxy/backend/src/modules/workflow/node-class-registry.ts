import { FileParamType } from "./workflow.types.js";

// The node classes an admin allowed in the app (table workflow_node_classes), kept in memory so
// the validator can stay synchronous. The service loads it at startup and after every change.
// The value is the kind of file the class loads, or null when it is not a loader.
export interface CustomNodeClass {
    className: string;
    loaderKind: FileParamType | null;
}

let custom: ReadonlyMap<string, FileParamType | null> = new Map();

export function setCustomNodeClasses(entries: Iterable<CustomNodeClass>) {
    custom = new Map([...entries].map((e) => [e.className, e.loaderKind]));
}

export const isCustomNodeClass = (className: string) => custom.has(className);

// undefined when the class was not allowed in the app at all.
export const customLoaderKind = (className: string) => custom.get(className);

// Runs `fn` as if these classes were allowed in the app as well, then restores the real list.
// `fn` must be synchronous, which keeps the override invisible to any other request: nothing
// else can run while it is in place.
export function withCustomNodeClasses<T>(extra: Iterable<CustomNodeClass>, fn: () => T): T {
    const previous = custom;
    custom = new Map([...previous, ...[...extra].map((e): [string, FileParamType | null] => [e.className, e.loaderKind])]);
    try {
        return fn();
    } finally {
        custom = previous;
    }
}
