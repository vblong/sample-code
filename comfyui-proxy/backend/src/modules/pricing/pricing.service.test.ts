import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { CONSTS } from "../../../consts.js";
import { PriceBundle } from "./price-bundle.model.js";
import { PricingService } from "./pricing.service.js";
import type { TaskService } from "../task/task.service.js";

const bundle = (priceCents: number, tokens: number, id = 1): PriceBundle =>
    ({
        id,
        code: `bundle-${id}`,
        name: `Bundle ${id}`,
        priceCents,
        tokens,
        currency: "USD",
        isActive: true,
        sortOrder: id * 10,
    }) as unknown as PriceBundle;

function service(
    range: { min: number; max: number } | null,
    bundles: PriceBundle[],
): PricingService {
    const pricing = new PricingService({
        tokenCostRange: async () => range,
    } as unknown as TaskService);
    pricing.listActive = async () => bundles;
    return pricing;
}

describe("computeSystemPriceList", () => {
    it("builds the per-generation range from the cheapest and the most expensive task", async () => {
        const [row] = await service({ min: 25, max: 125 }, [bundle(500, 1500)])
            .computeSystemPriceList();
        assert.ok(row);

        assert.equal(row.totalImages, 60);
        assert.equal(row.totalImagesMax, 12);
        assert.equal(row.usdPerImage, 5 / 60);
        assert.equal(row.usdPerImageMax, 5 / 12);
    });

    it("follows the tasks, not the old constants, when they differ", async () => {
        const [row] = await service({ min: 40, max: 80 }, [bundle(1000, 4000)])
            .computeSystemPriceList();
        assert.ok(row);

        assert.equal(row.totalImages, 100);
        assert.equal(row.totalImagesMax, 50);
        assert.equal(row.usdPerImage, 10 / 100);
        assert.equal(row.usdPerImageMax, 10 / 50);
    });

    it("falls back to the old constants when no task can be ordered", async () => {
        const [row] = await service(null, [bundle(500, 1500)]).computeSystemPriceList();
        assert.ok(row);

        assert.equal(row.totalImages, 1500 / CONSTS.IMG2IMG_COST);
        assert.equal(row.totalImagesMax, 1500 / CONSTS.FACESWAP_IMG_PREMIUM_1024_COST);
    });

    it("computes the saving against the first bundle", async () => {
        const rows = await service({ min: 25, max: 25 }, [
            bundle(500, 1500, 1),
            bundle(1000, 4500, 2),
        ]).computeSystemPriceList();

        assert.equal(rows[0]?.save, 0);
        assert.ok((rows[1]?.save ?? 0) > 0);
        assert.ok((rows[1]?.save ?? 0) < 100);
    });
});
