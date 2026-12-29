export interface Balance {
    free: number;
    premium: number;
}

export type TokenSplit =
    | { ok: true; free: number; premium: number }
    | { ok: false };

// How an order is paid. Premium-only orders use premium tokens. Everything else uses free
// tokens first and premium tokens for the rest. The result is what to subtract, and what to
// give back if the order is declined.
export function splitTokenCost(
    cost: number,
    premiumOnly: boolean,
    balance: Balance,
): TokenSplit {
    if (!Number.isInteger(cost) || cost < 0) return { ok: false };
    const free = Math.max(0, balance.free);
    const premium = Math.max(0, balance.premium);

    if (premiumOnly) {
        return premium >= cost ? { ok: true, free: 0, premium: cost } : { ok: false };
    }
    const fromFree = Math.min(free, cost);
    const fromPremium = cost - fromFree;
    return fromPremium <= premium
        ? { ok: true, free: fromFree, premium: fromPremium }
        : { ok: false };
}
