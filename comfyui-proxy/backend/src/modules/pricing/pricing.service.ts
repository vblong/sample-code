import { UniqueConstraintError } from "sequelize";
import { CONSTS } from "../../../consts.js";
import { AppSetting } from "../settings/app-setting.model.js";
import { TaskService } from "../task/task.service.js";
import { WorkflowError } from "../workflow/workflow.types.js";
import { PriceBundle } from "./price-bundle.model.js";
import {
    planBundleOrder,
    parseBundleInput,
    parseBundleOrderInput,
    parseBundleUpdate,
    parseSettingsInput,
    PriceBundleInput,
    SETTING_KEYS,
    SettingKey,
} from "./pricing-validation.js";

export interface SystemPrice {
    id: number;
    code: string;
    name: string;
    price: number;
    priceCents: number;
    currency: string;
    tokens: number;
    save: number;
    usdPerImage: number;
    usdPerImageMax: number;
    totalImages: number;
    totalImagesMax: number;
}

export type PublicSettings = Record<SettingKey, number>;

// Used when a settings row is missing (for example on a database where the seed did not run).
const DEFAULT_SETTINGS: PublicSettings = {
    free_tokens_amount: 100,
    signup_bonus: 100,
};

export class PricingService {
    constructor(private readonly tasks: TaskService = new TaskService()) {}

    async listActive(): Promise<PriceBundle[]> {
        return PriceBundle.findAll({
            where: { isActive: true },
            order: [
                ["sortOrder", "ASC"],
                ["id", "ASC"],
            ],
        });
    }

    async listAll(): Promise<PriceBundle[]> {
        return PriceBundle.findAll({
            order: [
                ["sortOrder", "ASC"],
                ["id", "ASC"],
            ],
        });
    }

    async getById(id: number): Promise<PriceBundle | null> {
        return PriceBundle.findByPk(id);
    }

    async getByCode(code: string): Promise<PriceBundle | null> {
        return PriceBundle.findOne({ where: { code } });
    }

    async create(body: unknown): Promise<PriceBundle> {
        const input = parseBundleInput(body);
        try {
            return await PriceBundle.create(input);
        } catch (err) {
            if (err instanceof UniqueConstraintError) {
                throw new WorkflowError("A bundle with that code already exists", 409);
            }
            throw err;
        }
    }

    async update(id: number, body: unknown): Promise<PriceBundle> {
        const bundle = await PriceBundle.findByPk(id);
        if (!bundle) throw new WorkflowError("Price bundle not found", 404);

        const patch = parseBundleUpdate(body);
        try {
            await bundle.update(patch);
            return bundle;
        } catch (err) {
            if (err instanceof UniqueConstraintError) {
                throw new WorkflowError("A bundle with that code already exists", 409);
            }
            throw err;
        }
    }

    // Soft delete: payments may point at the bundle, and the old price should stay readable.
    async deactivate(id: number): Promise<PriceBundle> {
        const bundle = await PriceBundle.findByPk(id);
        if (!bundle) throw new WorkflowError("Price bundle not found", 404);
        bundle.isActive = false;
        await bundle.save();
        return bundle;
    }

    async reorder(body: unknown) {
        const ids = parseBundleOrderInput(body);
        const sequelize = PriceBundle.sequelize;
        if (!sequelize) throw new WorkflowError("The database is not ready", 500);

        return sequelize.transaction(async (transaction) => {
            const current = await PriceBundle.findAll({
                transaction,
                lock: transaction.LOCK.UPDATE,
                order: [
                    ["sortOrder", "ASC"],
                    ["id", "ASC"],
                ],
            });
            const plan = planBundleOrder(
                current.map((bundle) => ({ id: bundle.id, sortOrder: bundle.sortOrder })),
                ids,
            );
            const byId = new Map(current.map((bundle) => [bundle.id, bundle]));
            for (const change of plan) {
                const bundle = byId.get(change.id);
                if (!bundle) continue;
                bundle.sortOrder = change.sortOrder;
                await bundle.save({ transaction });
            }
            return plan;
        });
    }

    // The shape GET /system has always returned, computed from the active bundles. The old
    // constant was mutated in place on every request; this always builds new objects.
    async computeSystemPriceList(): Promise<SystemPrice[]> {
        const [bundles, costRange] = await Promise.all([
            this.listActive(),
            this.tasks.tokenCostRange(),
        ]);
        // The range follows the tasks admins actually offer. The constants are only a
        // fallback for a database with no orderable task yet, so the page still shows an
        // estimate instead of zeroes.
        const minCost = costRange?.min ?? CONSTS.IMG2IMG_COST;
        const maxCost = costRange?.max ?? CONSTS.FACESWAP_IMG_PREMIUM_1024_COST;
        const rows: SystemPrice[] = bundles.map((bundle) => {
            const price = bundle.priceCents / 100;
            const totalImages = bundle.tokens / minCost;
            const totalImagesMax = bundle.tokens / maxCost;
            return {
                id: bundle.id,
                code: bundle.code,
                name: bundle.name,
                price,
                priceCents: bundle.priceCents,
                currency: bundle.currency,
                tokens: bundle.tokens,
                save: 0,
                usdPerImage: totalImages > 0 ? price / totalImages : 0,
                usdPerImageMax: totalImagesMax > 0 ? price / totalImagesMax : 0,
                totalImages,
                totalImagesMax,
            };
        });

        const first = rows[0];
        if (first) {
            for (const row of rows) {
                row.save =
                    first.usdPerImage > 0
                        ? 100 - (row.usdPerImage / first.usdPerImage) * 100
                        : 0;
            }
            first.save = 0;
        }
        return rows;
    }

    async getSetting(key: SettingKey): Promise<number> {
        const row = await AppSetting.findByPk(key);
        if (!row) return DEFAULT_SETTINGS[key];
        try {
            const parsed = JSON.parse(row.value) as unknown;
            return Number.isInteger(parsed) && (parsed as number) >= 0
                ? (parsed as number)
                : DEFAULT_SETTINGS[key];
        } catch {
            return DEFAULT_SETTINGS[key];
        }
    }

    async getSettings(): Promise<PublicSettings> {
        const [freeTokens, signupBonus] = await Promise.all([
            this.getSetting("free_tokens_amount"),
            this.getSetting("signup_bonus"),
        ]);
        return { free_tokens_amount: freeTokens, signup_bonus: signupBonus };
    }

    async setSetting(key: SettingKey, value: number): Promise<void> {
        await AppSetting.upsert({ key, value: JSON.stringify(value) });
    }

    async setSettings(body: unknown): Promise<PublicSettings> {
        const patch = parseSettingsInput(body);
        for (const key of SETTING_KEYS) {
            const value = patch[key];
            if (value !== undefined) await this.setSetting(key, value);
        }
        return this.getSettings();
    }

    async getFreeTokensAmount(): Promise<number> {
        return this.getSetting("free_tokens_amount");
    }

    async getSignupBonus(): Promise<number> {
        return this.getSetting("signup_bonus");
    }
}
