"use strict";

import { QueryInterface } from "sequelize";

// The five bundles that used to be the PRICE_LIST constant in consts.ts. They are inserted only
// when the table is empty, so an admin's edits are never overwritten.
const BUNDLES = [
  { code: "starter", name: "Starter", priceCents: 500, tokens: 1500, sortOrder: 10 },
  { code: "standard", name: "Standard", priceCents: 1000, tokens: 3000, sortOrder: 20 },
  { code: "plus", name: "Plus", priceCents: 3000, tokens: 9000, sortOrder: 30 },
  { code: "pro", name: "Pro", priceCents: 5000, tokens: 15000, sortOrder: 40 },
  { code: "studio", name: "Studio", priceCents: 10000, tokens: 30000, sortOrder: 50 },
];

async function countBundles(q: QueryInterface): Promise<number> {
  const [rows] = await q.sequelize.query("SELECT COUNT(*) AS n FROM price_bundles");
  return Number((rows as { n: number }[])[0]?.n ?? 0);
}

export async function up(q: QueryInterface) {
  if ((await countBundles(q)) > 0) return;

  const now = new Date();
  await q.bulkInsert(
    "price_bundles",
    BUNDLES.map((bundle) => ({
      ...bundle,
      currency: "USD",
      isActive: true,
      createdAt: now,
      updatedAt: now,
    })),
  );
}

// Only the seeded rows are removed; bundles an admin made are left alone.
export async function down(q: QueryInterface) {
  await q.bulkDelete("price_bundles", {
    code: BUNDLES.map((bundle) => bundle.code),
  });
}
