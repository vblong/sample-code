import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { paypalAmount, paypalCaptureId } from "./paypal.client.js";

describe("paypalAmount", () => {
    it("turns cents into the decimal string PayPal wants", () => {
        assert.equal(paypalAmount(500), "5.00");
        assert.equal(paypalAmount(1), "0.01");
        assert.equal(paypalAmount(12345), "123.45");
    });

    it("refuses an amount that is not a positive whole number of cents", () => {
        for (const amount of [0, -1, 1.5, Number.NaN]) {
            assert.throws(() => paypalAmount(amount), /positive whole number/);
        }
    });
});

describe("paypalCaptureId", () => {
    it("reads the capture id", () => {
        assert.equal(
            paypalCaptureId({
                purchase_units: [{ payments: { captures: [{ id: "CAPTURE-1" }] } }],
            }),
            "CAPTURE-1",
        );
    });

    it("returns null when there is no capture", () => {
        for (const result of [null, undefined, {}, { purchase_units: [] }, { purchase_units: [{}] }, { purchase_units: [{ payments: {} }] }]) {
            assert.equal(paypalCaptureId(result), null);
        }
    });
});
