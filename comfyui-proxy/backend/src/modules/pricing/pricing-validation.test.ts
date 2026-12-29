import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { WorkflowError } from "../workflow/workflow.types.js";
import {
    BUNDLE_SORT_STEP,
    parseBundleInput,
    parseBundleOrderInput,
    parseBundleUpdate,
    parseSettingsInput,
    planBundleOrder,
} from "./pricing-validation.js";

const refused = (fn: () => unknown, status: number, message: RegExp) =>
    assert.throws(
        fn,
        (err: unknown) =>
            err instanceof WorkflowError && err.status === status && message.test(err.message),
    );

describe("parseBundleInput", () => {
    it("reads a full bundle", () => {
        assert.deepEqual(
            parseBundleInput({
                code: "starter",
                name: " Starter ",
                priceCents: 500,
                currency: "usd",
                tokens: 1500,
                isActive: false,
                sortOrder: 10,
            }),
            {
                code: "starter",
                name: "Starter",
                priceCents: 500,
                currency: "USD",
                tokens: 1500,
                isActive: false,
                sortOrder: 10,
            },
        );
    });

    it("defaults the optional fields", () => {
        assert.deepEqual(parseBundleInput({ code: "starter", name: "Starter", priceCents: 500, tokens: 1500 }), {
            code: "starter",
            name: "Starter",
            priceCents: 500,
            currency: "USD",
            tokens: 1500,
            isActive: true,
            sortOrder: 0,
        });
    });

    it("refuses a code that is not a slug", () => {
        for (const code of ["", "Starter", "1starter", "start er", "a", "a".repeat(65)]) {
            refused(() => parseBundleInput({ code, name: "Starter", priceCents: 500, tokens: 1500 }), 400, /code/);
        }
    });

    it("refuses a price or token amount that is not a positive whole number", () => {
        for (const priceCents of [0, -1, 1.5, "500", null]) {
            refused(
                () => parseBundleInput({ code: "starter", name: "Starter", priceCents, tokens: 1500 }),
                400,
                /priceCents/,
            );
        }
        for (const tokens of [0, -1, 1.5, "1500"]) {
            refused(
                () => parseBundleInput({ code: "starter", name: "Starter", priceCents: 500, tokens }),
                400,
                /tokens/,
            );
        }
    });

    it("refuses a currency that is not three letters", () => {
        for (const currency of ["US", "USDX", "12$", 5]) {
            refused(
                () => parseBundleInput({ code: "starter", name: "Starter", priceCents: 500, tokens: 1500, currency }),
                400,
                /currency/,
            );
        }
    });

    it("refuses a body that is not an object", () => {
        for (const body of [null, undefined, "x", [], 5]) {
            refused(() => parseBundleInput(body), 400, /object/);
        }
    });
});

describe("parseBundleUpdate", () => {
    it("returns only the fields that were sent", () => {
        assert.deepEqual(parseBundleUpdate({ priceCents: 750 }), { priceCents: 750 });
        assert.deepEqual(parseBundleUpdate({ name: " New ", isActive: false }), {
            name: "New",
            isActive: false,
        });
    });

    it("validates every field it does send", () => {
        refused(() => parseBundleUpdate({ tokens: 0 }), 400, /tokens/);
        refused(() => parseBundleUpdate({ code: "Not A Slug" }), 400, /code/);
    });

    it("allows an empty body, which changes nothing", () => {
        assert.deepEqual(parseBundleUpdate({}), {});
    });
});

describe("parseBundleOrderInput", () => {
    it("reads the ids in order", () => {
        assert.deepEqual(parseBundleOrderInput({ ids: [3, 1, 2] }), [3, 1, 2]);
    });

    it("refuses a body that is not a list of unique ids", () => {
        for (const body of [null, {}, { ids: [] }, { ids: "1,2" }, { ids: [1, 1] }, { ids: [0] }, { ids: [1.5] }]) {
            refused(() => parseBundleOrderInput(body), 400, /ids/);
        }
    });
});

describe("planBundleOrder", () => {
    const current = [
        { id: 1, sortOrder: 10 },
        { id: 2, sortOrder: 20 },
        { id: 3, sortOrder: 30 },
    ];

    it("numbers the bundles in the order asked, in steps of ten", () => {
        assert.deepEqual(planBundleOrder(current, [3, 1, 2]), [
            { id: 3, sortOrder: 10 },
            { id: 1, sortOrder: 20 },
            { id: 2, sortOrder: 30 },
        ]);
        assert.equal(BUNDLE_SORT_STEP, 10);
    });

    it("only returns what changes", () => {
        assert.deepEqual(planBundleOrder(current, [1, 2, 3]), []);
        assert.deepEqual(planBundleOrder(current, [2, 1, 3]), [
            { id: 2, sortOrder: 10 },
            { id: 1, sortOrder: 20 },
        ]);
    });

    it("puts bundles that were not mentioned after the others", () => {
        assert.deepEqual(planBundleOrder(current, [3]), [
            { id: 3, sortOrder: 10 },
            { id: 1, sortOrder: 20 },
            { id: 2, sortOrder: 30 },
        ]);
    });

    it("refuses a bundle that does not exist", () => {
        refused(() => planBundleOrder(current, [1, 99]), 404, /99/);
    });
});

describe("parseSettingsInput", () => {
    it("reads the known settings", () => {
        assert.deepEqual(parseSettingsInput({ free_tokens_amount: 50, signup_bonus: 0 }), {
            free_tokens_amount: 50,
            signup_bonus: 0,
        });
    });

    it("ignores unknown keys", () => {
        assert.deepEqual(parseSettingsInput({ free_tokens_amount: 50, other: 1 }), {
            free_tokens_amount: 50,
        });
    });

    it("refuses a value that is not a non-negative whole number", () => {
        for (const value of [-1, 1.5, "50", null]) {
            refused(() => parseSettingsInput({ free_tokens_amount: value }), 400, /free_tokens_amount/);
        }
    });

    it("refuses a body with nothing to update", () => {
        refused(() => parseSettingsInput({}), 400, /Nothing/);
    });
});
