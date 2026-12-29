import { paramScope } from "../workflow/workflow-engine.js";
import { isFileParamType, ParamDef, WorkflowDefinition, WorkflowError } from "../workflow/workflow.types.js";

// Every value of every option a user chooses can have an example picture: a switch (true or
// false), a number, a text, a choice. The picture is stored under the value as text, in one
// canonical form, so what the admin typed and what the user ends up with meet:
//   bool "true" | "false"; int and float the number as JavaScript prints it ("5", "0.5");
//   enum and string the text as it is.
// The frontend builds the same text (`optionValueKey` in task-order.utils.ts).
export const MAX_OPTION_VALUE_LENGTH = 100;
// Together with the 8 MB limit of a picture this bounds what one task can put into the bucket.
export const MAX_OPTION_IMAGES_PER_TASK = 100;

const INT_RE = /^-?\d+$/;
const FLOAT_RE = /^-?(\d+(\.\d+)?|\.\d+)$/;

export type CanonicalValue = { ok: true; value: string } | { ok: false; reason: string };

const bad = (reason: string): CanonicalValue => ({ ok: false, reason });

// The canonical text of `raw` for this param, or why it cannot have a picture. The param must
// be a user option (what users choose); task presets, server values and files cannot.
export function canonicalOptionValue(param: ParamDef | undefined, raw: unknown): CanonicalValue {
    if (!param) return bad("This workflow has no such option");
    if (paramScope(param) !== "user" || isFileParamType(param.type)) {
        return bad("Only options that users choose can have pictures");
    }
    if (typeof raw !== "string" || raw.length === 0) return bad("The value is required");
    if (raw.length > MAX_OPTION_VALUE_LENGTH) {
        return bad(`The value must be at most ${MAX_OPTION_VALUE_LENGTH} characters`);
    }

    switch (param.type) {
        case "bool":
            return raw === "true" || raw === "false" ? { ok: true, value: raw } : bad("The value must be true or false");
        case "int":
        case "float": {
            const text = raw.trim();
            if (!(param.type === "int" ? INT_RE : FLOAT_RE).test(text)) {
                return bad(param.type === "int" ? "The value must be a whole number" : "The value must be a number");
            }
            const n = Number(text);
            if (!Number.isFinite(n) || (param.type === "int" && !Number.isSafeInteger(n))) {
                return bad("The value is not a usable number");
            }
            if (param.min !== undefined && n < param.min) return bad(`The value must be at least ${param.min}`);
            if (param.max !== undefined && n > param.max) return bad(`The value must be at most ${param.max}`);
            return { ok: true, value: String(n) };
        }
        case "enum":
            return param.values?.some((v) => String(v) === raw)
                ? { ok: true, value: raw }
                : bad("The value is not one of the choices of this option");
        case "string":
            return param.maxLength !== undefined && raw.length > param.maxLength
                ? bad(`The value must be at most ${param.maxLength} characters`)
                : { ok: true, value: raw };
        default:
            return bad("Only options that users choose can have pictures");
    }
}

// What the admin or the user may do with a stored picture. A value that is not valid any more
// (a choice that was renamed or removed, a range that was narrowed) is stale: it is left out of
// every answer, and removed for good the next time the task is saved.
export function isOptionImageValid(def: Pick<WorkflowDefinition, "params">, param: string, value: string): boolean {
    const result = canonicalOptionValue(Object.hasOwn(def.params, param) ? def.params[param] : undefined, value);
    return result.ok && result.value === value;
}

export interface OptionImageRow {
    param: string;
    value: string;
    imageKey: string;
}

export type OptionImageMap = Record<string, Record<string, string>>;

// { param: { value: imageKey } } of the rows that are still valid for the workflow.
export function validOptionImages(
    rows: readonly OptionImageRow[],
    def: Pick<WorkflowDefinition, "params"> | null,
): OptionImageMap {
    const map: OptionImageMap = {};
    if (!def) return map;
    for (const row of rows) {
        if (!isOptionImageValid(def, row.param, row.value)) continue;
        (map[row.param] ??= {})[row.value] = row.imageKey;
    }
    return map;
}

export function staleOptionImages<T extends OptionImageRow>(
    rows: readonly T[],
    def: Pick<WorkflowDefinition, "params">,
): T[] {
    return rows.filter((row) => !isOptionImageValid(def, row.param, row.value));
}

export function assertCanAddOptionImage(existing: number, replacing: boolean) {
    if (!replacing && existing >= MAX_OPTION_IMAGES_PER_TASK) {
        throw new WorkflowError(`A task can have at most ${MAX_OPTION_IMAGES_PER_TASK} option pictures`);
    }
}
