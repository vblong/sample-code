import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { splitTokenCost } from "./token-cost.js";

describe("splitTokenCost", () => {
    it("pays a premium only order with premium tokens", () => {
        assert.deepEqual(splitTokenCost(40, true, { free: 100, premium: 40 }), { ok: true, free: 0, premium: 40 });
        assert.deepEqual(splitTokenCost(40, true, { free: 100, premium: 39 }), { ok: false });
    });

    it("uses free tokens first, then premium tokens", () => {
        assert.deepEqual(splitTokenCost(25, false, { free: 100, premium: 0 }), { ok: true, free: 25, premium: 0 });
        assert.deepEqual(splitTokenCost(25, false, { free: 10, premium: 50 }), { ok: true, free: 10, premium: 15 });
        assert.deepEqual(splitTokenCost(25, false, { free: 0, premium: 25 }), { ok: true, free: 0, premium: 25 });
    });

    it("refuses an order that the balance cannot pay", () => {
        assert.deepEqual(splitTokenCost(25, false, { free: 10, premium: 14 }), { ok: false });
        assert.deepEqual(splitTokenCost(1, false, { free: 0, premium: 0 }), { ok: false });
    });

    it("lets a free order through for anyone", () => {
        assert.deepEqual(splitTokenCost(0, false, { free: 0, premium: 0 }), { ok: true, free: 0, premium: 0 });
        assert.deepEqual(splitTokenCost(0, true, { free: 0, premium: 0 }), { ok: true, free: 0, premium: 0 });
    });

    it("rejects costs that are not whole, non negative numbers", () => {
        for (const cost of [-1, 1.5, Number.NaN, Number.POSITIVE_INFINITY]) {
            assert.deepEqual(splitTokenCost(cost, false, { free: 100, premium: 100 }), { ok: false });
        }
    });

    it("ignores a negative balance instead of counting it as credit", () => {
        assert.deepEqual(splitTokenCost(10, false, { free: -50, premium: 10 }), { ok: true, free: 0, premium: 10 });
        assert.deepEqual(splitTokenCost(10, false, { free: -50, premium: 9 }), { ok: false });
    });

    it("never pays more than the balance and always pays the full cost", () => {
        for (const premiumOnly of [false, true]) {
            for (let cost = 0; cost <= 12; cost++) {
                for (let free = 0; free <= 12; free += 3) {
                    for (let premium = 0; premium <= 12; premium += 3) {
                        const split = splitTokenCost(cost, premiumOnly, { free, premium });
                        if (!split.ok) {
                            const total = premiumOnly ? premium : free + premium;
                            assert.ok(total < cost, `${cost} ${premiumOnly} ${free} ${premium}`);
                            continue;
                        }
                        assert.equal(split.free + split.premium, cost);
                        assert.ok(split.free <= free && split.premium <= premium);
                        if (premiumOnly) assert.equal(split.free, 0);
                    }
                }
            }
        }
    });
});
