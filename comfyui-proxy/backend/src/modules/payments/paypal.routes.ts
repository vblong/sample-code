import express from "express";
import { authenticateToken } from "../../../helper/authentication.js";
import { diManager } from "../../../main.js";
import { DiToken } from "../core/dependency-injector/service-token.js";
import { PriceBundle } from "../pricing/price-bundle.model.js";
import { PricingService } from "../pricing/pricing.service.js";
import { WorkflowError } from "../workflow/workflow.types.js";
import { PaymentService } from "./payment.service.js";
import {
    capturePayPalOrder,
    createPayPalOrder,
    paypalCaptureId,
} from "./paypal.client.js";

const pricing = (): PricingService => diManager.get(DiToken.Pricing);
const payments = (): PaymentService => diManager.get(DiToken.Payment);

function fail(res: express.Response, err: any) {
    if (err instanceof WorkflowError) {
        return res
            .status(err.status)
            .json({ message: err.message, errors: err.errors });
    }
    console.error("[paypal]", err);
    return res.status(500).json({ message: err?.message ?? "Something went wrong" });
}

function isObject(value: unknown): value is Record<string, unknown> {
    return typeof value === "object" && value !== null && !Array.isArray(value);
}

// The client sends what the user picked, never the price. `value` is still accepted for the old
// frontend, but only when it matches an active bundle exactly, so an amount cannot be invented.
async function resolveBundle(body: unknown): Promise<PriceBundle> {
    const input = isObject(body) ? body : {};

    if (input["bundleId"] !== undefined) {
        const id = Number(input["bundleId"]);
        if (!Number.isInteger(id) || id < 1) {
            throw new WorkflowError("bundleId must be a whole number above 0");
        }
        const bundle = await pricing().getById(id);
        if (!bundle || !bundle.isActive) {
            throw new WorkflowError("Price bundle not found", 404);
        }
        return bundle;
    }

    if (input["code"] !== undefined) {
        const code = input["code"];
        if (typeof code !== "string" || !code.trim()) {
            throw new WorkflowError("code must be text");
        }
        const bundle = await pricing().getByCode(code.trim());
        if (!bundle || !bundle.isActive) {
            throw new WorkflowError("Price bundle not found", 404);
        }
        return bundle;
    }

    if (input["value"] !== undefined) {
        const dollars = Number(input["value"]);
        if (!Number.isFinite(dollars) || dollars <= 0) {
            throw new WorkflowError("value must be a positive amount");
        }
        const matches = await PriceBundle.findAll({
            where: { priceCents: Math.round(dollars * 100), isActive: true },
        });
        if (!matches.length) throw new WorkflowError("Unknown price", 400);
        if (matches.length > 1) {
            throw new WorkflowError(
                "More than one bundle has that price; send bundleId or code",
            );
        }
        return matches[0]!;
    }

    throw new WorkflowError("bundleId, code or value is required");
}

async function createOrder(req: any, res: express.Response) {
    try {
        const bundle = await resolveBundle(req.body);
        const payment = await payments().createPending({
            userId: req.user.id,
            bundle,
            provider: "paypal",
        });

        let order;
        try {
            order = await createPayPalOrder(bundle.priceCents, bundle.currency);
        } catch (err: any) {
            await payments().markStatus(payment.id, "failed", {
                createError: String(err?.message ?? err),
            });
            throw err;
        }

        await payments().setProviderOrderId(payment, order.id);
        return res.json({ id: order.id, paymentId: payment.id });
    } catch (err: any) {
        return fail(res, err);
    }
}

async function captureOrder(req: any, res: express.Response) {
    const body = isObject(req.body) ? req.body : {};
    const orderID = body["orderID"];
    if (typeof orderID !== "string" || !orderID.trim()) {
        return res.status(400).json({ error: "Order ID is required" });
    }

    try {
        const payment = await payments().findByProviderOrderId("paypal", orderID);
        if (!payment || payment.userId !== req.user.id) {
            return res.status(404).json({ error: "Payment not found" });
        }

        // A retried capture must not reach PayPal again; the credit already happened.
        if (payment.status === "completed") {
            return res.json({ id: orderID, status: "COMPLETED" });
        }

        const capture = await capturePayPalOrder(orderID);
        if (capture.status === "COMPLETED") {
            const credited = await payments().credit(payment.id, {
                providerPaymentId: paypalCaptureId(capture),
                metadata: {
                    paypalOrderId: orderID,
                    paypalStatus: capture.status,
                },
            });
            if (!credited.ok) {
                return res
                    .status(409)
                    .json({ error: "Payment cannot be credited" });
            }
            return res.json(capture);
        }

        await payments().markStatus(payment.id, "failed", {
            paypalOrderId: orderID,
            paypalStatus: capture.status,
        });
        return res.status(400).json({ error: "Order not successful" });
    } catch (err: any) {
        return fail(res, err);
    }
}

export const router = express.Router();

// The paths the frontend already uses.
router.post("/paypal/create-order", authenticateToken, createOrder);
router.post("/paypal/capture-order", authenticateToken, captureOrder);

// The same calls under the payments namespace, for the new screens.
router.post("/payments/paypal/create-order", authenticateToken, createOrder);
router.post("/payments/paypal/capture-order", authenticateToken, captureOrder);
