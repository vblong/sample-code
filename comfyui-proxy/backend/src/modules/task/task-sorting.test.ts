import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { WorkflowError } from "../workflow/workflow.types.js";
import {
    MAX_ORDERED_TASKS,
    parseTaskOrderInput,
    planTaskOrder,
    SORT_ORDER_STEP,
} from "./task-sorting.js";

const refused = (body: unknown, message: RegExp) =>
    assert.throws(() => parseTaskOrderInput(body), (err: unknown) => err instanceof WorkflowError && err.status === 400 && message.test(err.message));

const tasks = (...pairs: [number, number][]) => pairs.map(([id, sortOrder]) => ({ id, sortOrder }));

describe("parseTaskOrderInput", () => {
    it("reads the ids in order", () => {
        assert.deepEqual(parseTaskOrderInput({ ids: [3, 1, 2] }), [3, 1, 2]);
        assert.deepEqual(parseTaskOrderInput({ ids: [7], other: "ignored" }), [7]);
    });

    it("refuses anything that is not a list of task ids", () => {
        for (const body of [null, undefined, "x", [], {}, { ids: "1,2" }, { ids: {} }, { ids: [] }]) {
            refused(body, /ids must be a list/);
        }
        refused({ ids: Array.from({ length: MAX_ORDERED_TASKS + 1 }, (_, i) => i + 1) }, /ids must be a list/);
        for (const ids of [[0], [-1], [1.5], ["1"], [null], [Number.NaN], [1, "2"]]) {
            refused({ ids }, /whole numbers above 0/);
        }
    });

    it("refuses a task twice", () => {
        refused({ ids: [1, 2, 1] }, /twice/);
    });

    it("takes as many as the limit", () => {
        const ids = Array.from({ length: MAX_ORDERED_TASKS }, (_, i) => i + 1);
        assert.equal(parseTaskOrderInput({ ids }).length, MAX_ORDERED_TASKS);
    });
});

describe("planTaskOrder", () => {
    const current = tasks([1, 10], [2, 20], [3, 30], [4, 40]);

    it("numbers the tasks in the order asked, in steps of ten", () => {
        assert.deepEqual(planTaskOrder(current, [4, 3, 2, 1]), tasks([4, 10], [3, 20], [2, 30], [1, 40]));
        assert.equal(SORT_ORDER_STEP, 10);
    });

    it("only returns what changes", () => {
        assert.deepEqual(planTaskOrder(current, [1, 2, 3, 4]), []);
        assert.deepEqual(planTaskOrder(current, [1, 3, 2, 4]), tasks([3, 20], [2, 30]));
        assert.deepEqual(planTaskOrder(current, [2, 1, 3, 4]), tasks([2, 10], [1, 20]));
    });

    it("puts tasks that were not mentioned after the others, in their current order", () => {
        // a task was made in the meantime, or the list that was sent is stale
        assert.deepEqual(planTaskOrder(tasks([1, 10], [2, 20], [5, 30], [6, 40]), [2, 1]), tasks([2, 10], [1, 20]));
        assert.deepEqual(planTaskOrder(current, [3]), tasks([3, 10], [1, 20], [2, 30]));
    });

    it("numbers everything again, which repairs equal values", () => {
        const equal = tasks([1, 0], [2, 0], [3, 0]);
        assert.deepEqual(planTaskOrder(equal, [1, 2, 3]), tasks([1, 10], [2, 20], [3, 30]));
        assert.deepEqual(planTaskOrder(tasks([1, -5], [2, 999]), [2, 1]), tasks([2, 10], [1, 20]));
    });

    it("refuses a task that does not exist, and names it", () => {
        assert.throws(
            () => planTaskOrder(current, [1, 99, 100]),
            (err: unknown) => err instanceof WorkflowError && err.status === 404 && /Task 99, 100 was not found/.test(err.message),
        );
    });

    it("never gives two tasks the same position", () => {
        const plan = planTaskOrder(tasks([1, 5], [2, 5], [3, 5], [4, 5]), [3, 1]);
        const all = new Map(tasks([1, 5], [2, 5], [3, 5], [4, 5]).map((t) => [t.id, t.sortOrder]));
        for (const t of plan) all.set(t.id, t.sortOrder);
        assert.equal(new Set(all.values()).size, 4);
    });
});
