import { WorkflowError } from "../workflow/workflow.types.js";

// A bundle code is used in URLs and checkout bodies, so it follows the same shape as a workflow
// key: lowercase, no spaces, starts with a letter.
export const BUNDLE_CODE_RE = /^[a-z][a-z0-9_-]{1,63}$/;
export const MAX_PRICE_CENTS = 100_000_000; // 1,000,000.00
export const MAX_TOKENS = 100_000_000;
export const MAX_ORDERED_BUNDLES = 2000;
export const BUNDLE_SORT_STEP = 10;

export const SETTING_KEYS = ["free_tokens_amount", "signup_bonus"] as const;
export type SettingKey = (typeof SETTING_KEYS)[number];

export interface PriceBundleInput {
    code: string;
    name: string;
    priceCents: number;
    currency: string;
    tokens: number;
    isActive: boolean;
    sortOrder: number;
}

export function isPlainObject(value: unknown): value is Record<string, unknown> {
    return typeof value === "object" && value !== null && !Array.isArray(value);
}

function text(value: unknown, field: string, max: number): string {
    if (typeof value !== "string") throw new WorkflowError(`${field} must be text`);
    const trimmed = value.trim();
    if (!trimmed.length || trimmed.length > max) {
        throw new WorkflowError(`${field} must be 1 to ${max} characters`);
    }
    return trimmed;
}

function integer(value: unknown, field: string, min: number, max: number): number {
    if (!Number.isInteger(value) || (value as number) < min || (value as number) > max) {
        throw new WorkflowError(`${field} must be a whole number from ${min} to ${max}`);
    }
    return value as number;
}

function boolean(value: unknown, field: string): boolean {
    if (typeof value !== "boolean") {
        throw new WorkflowError(`${field} must be true or false`);
    }
    return value;
}

function currency(value: unknown): string {
    if (typeof value !== "string" || !/^[A-Za-z]{3}$/.test(value.trim())) {
        throw new WorkflowError("currency must be a three letter code like USD");
    }
    return value.trim().toUpperCase();
}

function code(value: unknown): string {
    const parsed = text(value, "code", 64);
    if (!BUNDLE_CODE_RE.test(parsed)) {
        throw new WorkflowError(
            "code must start with a letter and use lowercase letters, digits, - or _",
        );
    }
    return parsed;
}

// The body of POST /admin/price-bundles.
export function parseBundleInput(body: unknown): PriceBundleInput {
    if (!isPlainObject(body)) throw new WorkflowError("A price bundle must be an object");
    return {
        code: code(body["code"]),
        name: text(body["name"], "name", 120),
        priceCents: integer(body["priceCents"], "priceCents", 1, MAX_PRICE_CENTS),
        currency: body["currency"] === undefined ? "USD" : currency(body["currency"]),
        tokens: integer(body["tokens"], "tokens", 1, MAX_TOKENS),
        isActive:
            body["isActive"] === undefined ? true : boolean(body["isActive"], "isActive"),
        sortOrder:
            body["sortOrder"] === undefined
                ? 0
                : integer(body["sortOrder"], "sortOrder", 0, 1_000_000),
    };
}

// The body of PUT /admin/price-bundles/:id. Only the fields that are sent are returned.
export function parseBundleUpdate(body: unknown): Partial<PriceBundleInput> {
    if (!isPlainObject(body)) throw new WorkflowError("A price bundle must be an object");
    const patch: Partial<PriceBundleInput> = {};
    if (body["code"] !== undefined) patch.code = code(body["code"]);
    if (body["name"] !== undefined) patch.name = text(body["name"], "name", 120);
    if (body["priceCents"] !== undefined) {
        patch.priceCents = integer(body["priceCents"], "priceCents", 1, MAX_PRICE_CENTS);
    }
    if (body["currency"] !== undefined) patch.currency = currency(body["currency"]);
    if (body["tokens"] !== undefined) {
        patch.tokens = integer(body["tokens"], "tokens", 1, MAX_TOKENS);
    }
    if (body["isActive"] !== undefined) patch.isActive = boolean(body["isActive"], "isActive");
    if (body["sortOrder"] !== undefined) {
        patch.sortOrder = integer(body["sortOrder"], "sortOrder", 0, 1_000_000);
    }
    return patch;
}

// The body of PUT /admin/price-bundles/order: { ids: [bundleId, ...] }, first to last.
export function parseBundleOrderInput(body: unknown): number[] {
    const ids = isPlainObject(body) ? body["ids"] : undefined;
    if (!Array.isArray(ids) || ids.length === 0 || ids.length > MAX_ORDERED_BUNDLES) {
        throw new WorkflowError(`ids must be a list of 1 to ${MAX_ORDERED_BUNDLES} bundle ids`);
    }
    if (!ids.every((id) => Number.isInteger(id) && id > 0)) {
        throw new WorkflowError("ids must be whole numbers above 0");
    }
    if (new Set(ids).size !== ids.length) {
        throw new WorkflowError("ids must not contain a bundle twice");
    }
    return ids as number[];
}

export interface OrderedBundle {
    id: number;
    sortOrder: number;
}

// The new sortOrder of every bundle that has to change. Bundles that were not mentioned (made in
// the meantime) follow in their current order, so a stale list never loses anything.
export function planBundleOrder(
    current: readonly OrderedBundle[],
    requested: readonly number[],
): OrderedBundle[] {
    const known = new Set(current.map((bundle) => bundle.id));
    const unknown = requested.filter((id) => !known.has(id));
    if (unknown.length) {
        throw new WorkflowError(`Price bundle ${unknown.join(", ")} was not found`, 404);
    }

    const asked = new Set(requested);
    const ids = [
        ...requested,
        ...current.filter((bundle) => !asked.has(bundle.id)).map((bundle) => bundle.id),
    ];
    const before = new Map(current.map((bundle) => [bundle.id, bundle.sortOrder]));
    return ids
        .map((id, index) => ({ id, sortOrder: (index + 1) * BUNDLE_SORT_STEP }))
        .filter((bundle) => before.get(bundle.id) !== bundle.sortOrder);
}

// The body of PUT /admin/settings: { free_tokens_amount?: number, signup_bonus?: number }.
export function parseSettingsInput(body: unknown): Partial<Record<SettingKey, number>> {
    if (!isPlainObject(body)) throw new WorkflowError("The settings must be an object");
    const patch: Partial<Record<SettingKey, number>> = {};
    for (const key of SETTING_KEYS) {
        if (body[key] === undefined) continue;
        patch[key] = integer(body[key], key, 0, MAX_TOKENS);
    }
    if (!Object.keys(patch).length) throw new WorkflowError("Nothing to update");
    return patch;
}
