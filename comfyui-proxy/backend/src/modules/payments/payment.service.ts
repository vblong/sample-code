import { WhereOptions } from "sequelize";
import { User } from "../../../modules/user/user.model.js";
import { PriceBundle } from "../pricing/price-bundle.model.js";
import { WorkflowError } from "../workflow/workflow.types.js";
import { Payment, PaymentProvider, PaymentStatus } from "./payment.model.js";

export interface CreatePaymentInput {
    userId: number;
    bundle: PriceBundle;
    provider: PaymentProvider;
}

export interface CreditDetails {
    providerPaymentId?: string | null;
    metadata?: Record<string, unknown>;
}

export type CreditOutcome =
    | { ok: true; credited: boolean; payment: Payment }
    | { ok: false; reason: "notFound" | "wrongState"; payment: Payment | null };

export interface PaymentFilters {
    provider?: PaymentProvider;
    status?: PaymentStatus;
    userId?: number;
    limit?: number;
    offset?: number;
}

function parseMetadata(value: string | null): Record<string, unknown> {
    if (!value) return {};
    try {
        const parsed = JSON.parse(value) as unknown;
        return typeof parsed === "object" && parsed !== null && !Array.isArray(parsed)
            ? (parsed as Record<string, unknown>)
            : {};
    } catch {
        return {};
    }
}

function positiveInteger(value: unknown, fallback: number, max: number): number {
    const parsed = Number(value);
    return Number.isInteger(parsed) && parsed > 0 ? Math.min(parsed, max) : fallback;
}

export class PaymentService {
    // The row is created before the provider is called, so the price and the token amount are
    // fixed on the server and the provider order can always be traced back to it.
    async createPending(input: CreatePaymentInput): Promise<Payment> {
        return Payment.create({
            userId: input.userId,
            bundleId: input.bundle.id,
            provider: input.provider,
            amountCents: input.bundle.priceCents,
            currency: input.bundle.currency,
            tokens: input.bundle.tokens,
            status: "pending",
        });
    }

    async setProviderOrderId(payment: Payment, providerOrderId: string): Promise<Payment> {
        payment.providerOrderId = providerOrderId;
        await payment.save();
        return payment;
    }

    async findByProviderOrderId(
        provider: PaymentProvider,
        providerOrderId: string,
    ): Promise<Payment | null> {
        return Payment.findOne({ where: { provider, providerOrderId } });
    }

    // The only place that adds purchased tokens. One transaction, both rows locked, and only a
    // pending payment may be credited: calling it twice (a retried capture, a webhook) is a no-op.
    async credit(paymentId: string, details: CreditDetails = {}): Promise<CreditOutcome> {
        const sequelize = Payment.sequelize;
        if (!sequelize) throw new WorkflowError("The database is not ready", 500);

        return sequelize.transaction(async (transaction) => {
            const payment = await Payment.findByPk(paymentId, {
                transaction,
                lock: transaction.LOCK.UPDATE,
            });
            if (!payment) return { ok: false, reason: "notFound", payment: null } as const;
            if (payment.status === "completed") {
                return { ok: true, credited: false, payment } as const;
            }
            if (payment.status !== "pending") {
                return { ok: false, reason: "wrongState", payment } as const;
            }

            const user = await User.findByPk(payment.userId, {
                transaction,
                lock: transaction.LOCK.UPDATE,
            });
            if (!user) throw new WorkflowError("User not found", 404);

            user.available_coins += payment.tokens;
            await user.save({ transaction });

            payment.status = "completed";
            if (details.providerPaymentId) {
                payment.providerPaymentId = details.providerPaymentId;
            }
            if (details.metadata) {
                payment.metadata = JSON.stringify({
                    ...parseMetadata(payment.metadata),
                    ...details.metadata,
                });
            }
            await payment.save({ transaction });
            return { ok: true, credited: true, payment } as const;
        });
    }

    // A failed or cancelled attempt. A completed payment is never changed.
    async markStatus(
        paymentId: string,
        status: Extract<PaymentStatus, "failed" | "cancelled" | "refunded">,
        metadata?: Record<string, unknown>,
    ): Promise<Payment | null> {
        const payment = await Payment.findByPk(paymentId);
        if (!payment) return null;
        if (payment.status === "completed" && status !== "refunded") return payment;
        payment.status = status;
        if (metadata) {
            payment.metadata = JSON.stringify({
                ...parseMetadata(payment.metadata),
                ...metadata,
            });
        }
        await payment.save();
        return payment;
    }

    async listForUser(userId: number, limit = 50, offset = 0) {
        return Payment.findAll({
            where: { userId },
            attributes: [
                "id",
                "bundleId",
                "provider",
                "amountCents",
                "currency",
                "tokens",
                "status",
                "createdAt",
                "updatedAt",
            ],
            order: [["createdAt", "DESC"]],
            limit: positiveInteger(limit, 50, 100),
            offset: Number.isInteger(offset) && offset >= 0 ? offset : 0,
        });
    }

    async listAll(filters: PaymentFilters = {}) {
        const where: WhereOptions = {};
        if (filters.provider) where.provider = filters.provider;
        if (filters.status) where.status = filters.status;
        if (filters.userId) where.userId = filters.userId;

        const offset =
            filters.offset !== undefined &&
            Number.isInteger(filters.offset) &&
            filters.offset >= 0
                ? filters.offset
                : 0;

        return Payment.findAll({
            where,
            order: [["createdAt", "DESC"]],
            limit: positiveInteger(filters.limit, 100, 500),
            offset,
        });
    }
}
