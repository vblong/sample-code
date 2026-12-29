import { FILE_PARAM_TYPES, FileParamType, isFileParamType } from "./workflow.types.js";

export const MAX_NODE_CLASS_LENGTH = 128;
const MAX_NOTE_LENGTH = 255;
const CONTROL_CHARACTERS = /[\u0000-\u001f\u007f]/;

export interface NodeClassInput {
    className: string;
    loaderKind: FileParamType | null;
    note: string | null;
}

// The body of "allow a node class". Only these three fields are read. Class names of ComfyUI
// nodes are free text ("Seed (rgthree)", "PlaySound|pysssss"), so the only rules are the ones
// that keep out garbage: something to compare with, of a sane length, without control characters.
export function parseNodeClassInput(body: unknown): { value: NodeClassInput | null; errors: string[] } {
    if (typeof body !== "object" || body === null || Array.isArray(body)) {
        return { value: null, errors: ["Body must be an object"] };
    }
    const given = body as Record<string, unknown>;
    const errors: string[] = [];

    const rawName = given["className"];
    let className = "";
    if (typeof rawName !== "string") {
        errors.push("className is required");
    } else {
        className = rawName.trim();
        if (!className || className.length > MAX_NODE_CLASS_LENGTH) {
            errors.push(`className must be between 1 and ${MAX_NODE_CLASS_LENGTH} characters`);
        } else if (CONTROL_CHARACTERS.test(className)) {
            errors.push("className must not contain control characters");
        }
    }

    const rawKind = given["loaderKind"];
    let loaderKind: FileParamType | null = null;
    if (rawKind !== undefined && rawKind !== null) {
        if (isFileParamType(rawKind)) loaderKind = rawKind;
        else errors.push(`loaderKind must be ${FILE_PARAM_TYPES.join(", ")} or null`);
    }

    const rawNote = given["note"];
    let note: string | null = null;
    if (rawNote !== undefined && rawNote !== null) {
        if (typeof rawNote !== "string") errors.push("note must be a string");
        else if (rawNote.trim().length > MAX_NOTE_LENGTH) {
            errors.push(`note must be at most ${MAX_NOTE_LENGTH} characters`);
        } else note = rawNote.trim() || null;
    }

    return errors.length ? { value: null, errors } : { value: { className, loaderKind, note }, errors };
}
