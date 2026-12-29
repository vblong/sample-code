import express from "express";
import {
    authenticateToken,
    authorizeRoles,
} from "../../../helper/authentication.js";
import { diManager } from "../../../main.js";
import { DiToken } from "../core/dependency-injector/service-token.js";
import {
    PAYMENT_PROVIDERS,
    PAYMENT_STATUSES,
    PaymentProvider,
    PaymentStatus,
} from "./payment.model.js";
import { PaymentService } from "./payment.service.js";

const payments = (): PaymentService => diManager.get(DiToken.Payment);

function fail(res: express.Response, err: any) {
    console.error("[payments]", err);
    return res.status(500).json({ message: "Something went wrong" });
}

function nonNegativeInteger(value: unknown, fallback: number): number {
    const parsed = Number(value);
    return Number.isInteger(parsed) && parsed >= 0 ? parsed : fallback;
}

export const paymentsRoutes = express.Router();

// The user's own purchases. Only the fields a wallet screen needs, never the provider metadata.
paymentsRoutes.get("/payments/me", authenticateToken, async (req: any, res) => {
    try {
        const rows = await payments().listForUser(
            req.user.id,
            nonNegativeInteger(req.query.limit, 50),
            nonNegativeInteger(req.query.offset, 0),
        );
        return res.json({ payments: rows });
    } catch (err: any) {
        return fail(res, err);
    }
});

export const paymentsAdminRoutes = express.Router();
paymentsAdminRoutes.use(
    authenticateToken,
    authorizeRoles(["admin"]),
    express.json({ limit: "1mb" }),
);

paymentsAdminRoutes.get("/", async (req, res) => {
    try {
        const provider = req.query.provider;
        if (
            provider !== undefined &&
            !(PAYMENT_PROVIDERS as readonly unknown[]).includes(provider)
        ) {
            return res.status(400).json({ message: "Unknown payment provider" });
        }

        const status = req.query.status;
        if (
            status !== undefined &&
            !(PAYMENT_STATUSES as readonly unknown[]).includes(status)
        ) {
            return res.status(400).json({ message: "Unknown payment status" });
        }

        const userId = req.query.userId;
        if (userId !== undefined) {
            const parsed = Number(userId);
            if (!Number.isInteger(parsed) || parsed < 1) {
                return res.status(400).json({ message: "userId must be a whole number above 0" });
            }
        }

        return res.json({
            payments: await payments().listAll({
                ...(provider !== undefined
                    ? { provider: provider as PaymentProvider }
                    : {}),
                ...(status !== undefined ? { status: status as PaymentStatus } : {}),
                ...(userId !== undefined ? { userId: Number(userId) } : {}),
                limit: nonNegativeInteger(req.query.limit, 100),
                offset: nonNegativeInteger(req.query.offset, 0),
            }),
        });
    } catch (err: any) {
        return fail(res, err);
    }
});
