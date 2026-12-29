import paypal from "@paypal/checkout-server-sdk";
import { WorkflowError } from "../workflow/workflow.types.js";

function env(name: string): string | null {
    const value = process.env[name];
    return typeof value === "string" && value.trim() ? value.trim() : null;
}

// GET /system tells the frontend whether checkout can work at all, so it can hide the PayPal
// button instead of failing when a bundle is bought.
export function paypalConfigured(): boolean {
    return Boolean(env("PAYPAL_CLIENT_ID") && env("PAYPAL_SECRET"));
}

function environment() {
    const clientId = env("PAYPAL_CLIENT_ID");
    const secret = env("PAYPAL_SECRET");
    if (!clientId || !secret) {
        throw new WorkflowError("PayPal is not configured", 503);
    }
    const mode = (env("PAYPAL_MODE") ?? "sandbox").toLowerCase();
    return mode === "live"
        ? new paypal.core.LiveEnvironment(clientId, secret)
        : new paypal.core.SandboxEnvironment(clientId, secret);
}

let cached: { key: string; client: any } | null = null;

function client() {
    const key = `${env("PAYPAL_MODE") ?? "sandbox"}:${env("PAYPAL_CLIENT_ID") ?? ""}`;
    if (!cached || cached.key !== key) {
        cached = { key, client: new paypal.core.PayPalHttpClient(environment()) };
    }
    return cached.client;
}

// PayPal wants a decimal string ("5.00"), the database keeps cents.
export function paypalAmount(amountCents: number): string {
    if (!Number.isInteger(amountCents) || amountCents <= 0) {
        throw new WorkflowError(
            "The amount must be a positive whole number of cents",
        );
    }
    return (amountCents / 100).toFixed(2);
}

export interface PayPalOrder {
    id: string;
    status?: string;
}

export async function createPayPalOrder(
    amountCents: number,
    currency: string,
): Promise<PayPalOrder> {
    const request = new paypal.orders.OrdersCreateRequest();
    request.prefer("return=representation");
    request.requestBody({
        intent: "CAPTURE",
        purchase_units: [
            {
                amount: {
                    currency_code: currency,
                    value: paypalAmount(amountCents),
                },
            },
        ],
    });
    const order = await client().execute(request);
    return order.result as PayPalOrder;
}

export interface PayPalCapture {
    id?: string;
    status: string;
    purchase_units?: unknown[];
}

export async function capturePayPalOrder(
    orderId: string,
): Promise<PayPalCapture> {
    const request = new paypal.orders.OrdersCaptureRequest(orderId);
    request.requestBody({});
    const capture = await client().execute(request);
    return capture.result as PayPalCapture;
}

// The id of the capture (the actual money movement), for reconciliation.
export function paypalCaptureId(result: unknown): string | null {
    if (typeof result !== "object" || result === null) return null;
    const units = (result as { purchase_units?: unknown }).purchase_units;
    if (!Array.isArray(units)) return null;
    const payments = (units[0] as { payments?: unknown } | undefined)?.payments;
    const captures = (payments as { captures?: unknown } | undefined)?.captures;
    if (!Array.isArray(captures)) return null;
    const id = (captures[0] as { id?: unknown } | undefined)?.id;
    return typeof id === "string" ? id : null;
}
