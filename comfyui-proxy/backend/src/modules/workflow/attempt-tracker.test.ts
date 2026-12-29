import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { AttemptTracker } from "./attempt-tracker.js";

describe("AttemptTracker", () => {
    it("counts consecutive failures per key", () => {
        const tracker = new AttemptTracker();
        assert.equal(tracker.failure("a"), 1);
        assert.equal(tracker.failure("a"), 2);
        assert.equal(tracker.failure("b"), 1);
        assert.deepEqual([tracker.count("a"), tracker.count("b"), tracker.count("c")], [2, 1, 0]);
    });

    it("starts over after a success", () => {
        const tracker = new AttemptTracker();
        tracker.failure("a");
        tracker.failure("a");
        tracker.clear("a");
        assert.equal(tracker.count("a"), 0);
        assert.equal(tracker.failure("a"), 1);
        tracker.clear("unknown");
    });
});
