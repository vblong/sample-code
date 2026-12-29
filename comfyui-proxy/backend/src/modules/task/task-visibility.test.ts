import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
    isTaskVisibility,
    TASK_VISIBILITIES,
    visibilitiesFor,
    visibleTo,
} from "./task-visibility.js";

describe("task visibility", () => {
    it("has three states", () => {
        assert.deepEqual([...TASK_VISIBILITIES], ["hidden", "test", "live"]);
        for (const state of TASK_VISIBILITIES) assert.equal(isTaskVisibility(state), true);
        for (const other of ["", "Live", "active", true, 1, null, undefined, {}]) {
            assert.equal(isTaskVisibility(other), false, String(other));
        }
    });

    it("shows live tasks to everybody and test tasks to admins only", () => {
        for (const role of ["user", "admin", undefined, null, "", "Admin", "ADMIN", "root", 1, {}]) {
            assert.equal(visibleTo("live", role), true, `live for ${String(role)}`);
            assert.equal(visibleTo("hidden", role), false, `hidden for ${String(role)}`);
        }
        assert.equal(visibleTo("test", "admin"), true);
        for (const role of ["user", undefined, null, "", "Admin", " admin", "admin ", "administrator", ["admin"], {}]) {
            assert.equal(visibleTo("test", role), false, `test for ${JSON.stringify(role)}`);
        }
    });

    it("lists the states a role can see", () => {
        assert.deepEqual(visibilitiesFor("admin"), ["test", "live"]);
        assert.deepEqual(visibilitiesFor("user"), ["live"]);
        assert.deepEqual(visibilitiesFor(undefined), ["live"]);
    });
});
