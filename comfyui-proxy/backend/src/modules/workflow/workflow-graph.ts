import { ComfyLink } from "./workflow.types.js";

// Node ids may contain ":" (ComfyUI subgraphs) but never ".", which separates target path segments.
export const NODE_ID_RE = /^[A-Za-z0-9_:-]+$/;
export const FIELD_RE = /^[A-Za-z0-9_ .-]+$/;
const FORBIDDEN_KEYS = new Set(["__proto__", "constructor", "prototype"]);

export function isSafeKey(key: string): boolean {
    return !FORBIDDEN_KEYS.has(key);
}

export function isLink(value: unknown): value is ComfyLink {
    return (
        Array.isArray(value) &&
        value.length === 2 &&
        typeof value[0] === "string" &&
        Number.isInteger(value[1])
    );
}

export function parseTarget(
    target: string,
): { nodeId: string; field: string } | null {
    const marker = ".inputs.";
    const index = target.indexOf(marker);
    if (index <= 0) return null;
    const nodeId = target.slice(0, index);
    const field = target.slice(index + marker.length);
    if (!NODE_ID_RE.test(nodeId) || !isSafeKey(nodeId)) return null;
    if (!FIELD_RE.test(field) || !isSafeKey(field)) return null;
    return { nodeId, field };
}

export function clone<T>(value: T): T {
    return structuredClone(value);
}

export function slugify(text: string): string {
    return text
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, "_")
        .replace(/^_+|_+$/g, "");
}
