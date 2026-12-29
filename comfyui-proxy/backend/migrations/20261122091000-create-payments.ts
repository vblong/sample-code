"use strict";

import { DataTypes, QueryInterface } from "sequelize";

// The old `purchase` rows are copied into `payments` (with amountCents = amount * 100) so the
// history survives. New rows go to `payments` only; `purchase` stays read-only until it is
// dropped in a later release.
async function tableExists(q: QueryInterface, name: string) {
  const tables = (await q.showAllTables()).map((t) =>
    typeof t === "string" ? t : String((t as { tableName?: string }).tableName),
  );
  return tables.includes(name);
}

async function hasIndex(q: QueryInterface, table: string, name: string) {
  const indexes = (await q.showIndex(table)) as { name?: string }[];
  return indexes.some((index) => index.name === name);
}

async function ensureIndex(
  q: QueryInterface,
  table: string,
  name: string,
  fields: string[],
  unique = false,
) {
  if (await hasIndex(q, table, name)) return;
  await q.addIndex(table, fields, { name, unique });
}

export async function up(q: QueryInterface) {
  if (!(await tableExists(q, "payments"))) {
    await q.createTable("payments", {
      id: {
        type: DataTypes.UUID,
        defaultValue: DataTypes.UUIDV4,
        primaryKey: true,
      },
      userId: {
        type: DataTypes.INTEGER,
        allowNull: false,
        references: { model: "users", key: "id" },
      },
      bundleId: {
        type: DataTypes.INTEGER,
        allowNull: true,
        references: { model: "price_bundles", key: "id" },
        onDelete: "SET NULL",
      },
      provider: { type: DataTypes.STRING(20), allowNull: false },
      providerOrderId: { type: DataTypes.STRING(255), allowNull: true },
      providerPaymentId: { type: DataTypes.STRING(255), allowNull: true },
      amountCents: { type: DataTypes.INTEGER.UNSIGNED, allowNull: false },
      currency: {
        type: DataTypes.CHAR(3),
        allowNull: false,
        defaultValue: "USD",
      },
      tokens: { type: DataTypes.INTEGER.UNSIGNED, allowNull: false },
      status: {
        type: DataTypes.ENUM(
          "pending",
          "completed",
          "failed",
          "cancelled",
          "refunded",
        ),
        allowNull: false,
        defaultValue: "pending",
      },
      metadata: { type: DataTypes.TEXT, allowNull: true },
      legacyPurchaseId: {
        type: DataTypes.INTEGER,
        allowNull: true,
        unique: true,
      },
      createdAt: { type: DataTypes.DATE, allowNull: false },
      updatedAt: { type: DataTypes.DATE, allowNull: false },
    });
  }

  await ensureIndex(q, "payments", "payments_provider_order", [
    "provider",
    "providerOrderId",
  ], true);
  await ensureIndex(q, "payments", "payments_user_created", [
    "userId",
    "createdAt",
  ]);

  if (!(await tableExists(q, "purchase"))) return;

  // A completed purchase stored the PayPal order id in `metadata`; it is kept in the JSON, not
  // in providerOrderId, because older rows may share or miss it and the column is unique.
  await q.sequelize.query(`
    INSERT INTO payments
      (id, userId, bundleId, provider, providerOrderId, providerPaymentId,
       amountCents, currency, tokens, status, metadata, legacyPurchaseId,
       createdAt, updatedAt)
    SELECT
      UUID(), p.userId, pb.id, 'paypal', NULL, NULL,
      p.amount * 100,
      COALESCE(pb.currency, 'USD'),
      COALESCE(
        pb.tokens,
        CASE p.amount
          WHEN 5 THEN 1500
          WHEN 10 THEN 3000
          WHEN 30 THEN 9000
          WHEN 50 THEN 15000
          WHEN 100 THEN 30000
          ELSE 0
        END
      ),
      CASE p.status
        WHEN 'completed' THEN 'completed'
        WHEN 'open' THEN 'pending'
        ELSE 'failed'
      END,
      JSON_OBJECT('legacyStatus', p.status, 'legacyMetadata', p.metadata),
      p.id,
      COALESCE(p.createdAt, NOW()),
      COALESCE(p.createdAt, NOW())
    FROM purchase p
    LEFT JOIN price_bundles pb
      ON pb.priceCents = p.amount * 100 AND pb.currency = 'USD'
    WHERE NOT EXISTS (
      SELECT 1 FROM payments x WHERE x.legacyPurchaseId = p.id
    )
  `);
}

export async function down(q: QueryInterface) {
  if (await tableExists(q, "payments")) {
    await q.dropTable("payments");
  }
}
