// The PayPal routes now live in TypeScript, on the shared payment ledger. This file only keeps
// the import path that main.js has always used. The live and sandbox credentials that were here
// are gone; they come from PAYPAL_CLIENT_ID, PAYPAL_SECRET and PAYPAL_MODE in .env.
export { router } from "../src/modules/payments/paypal.routes.js";
