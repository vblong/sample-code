"use strict";

import { DataTypes, QueryInterface } from "sequelize";

// sync() may create the table before the migrations run (the model is registered at startup),
// so a table that already exists is not an error.
async function tableExists(q: QueryInterface, name: string) {
  const tables = (await q.showAllTables()).map((t) =>
    typeof t === "string" ? t : String((t as { tableName?: string }).tableName),
  );
  return tables.includes(name);
}

export async function up(q: QueryInterface) {
  if (await tableExists(q, "price_bundles")) return;

  await q.createTable("price_bundles", {
    id: { type: DataTypes.INTEGER, autoIncrement: true, primaryKey: true },
    code: { type: DataTypes.STRING(64), allowNull: false, unique: true },
    name: { type: DataTypes.STRING(120), allowNull: false },
    priceCents: { type: DataTypes.INTEGER.UNSIGNED, allowNull: false },
    currency: {
      type: DataTypes.CHAR(3),
      allowNull: false,
      defaultValue: "USD",
    },
    tokens: { type: DataTypes.INTEGER.UNSIGNED, allowNull: false },
    isActive: { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: true },
    sortOrder: { type: DataTypes.INTEGER, allowNull: false, defaultValue: 0 },
    createdAt: { type: DataTypes.DATE, allowNull: false },
    updatedAt: { type: DataTypes.DATE, allowNull: false },
  });
}

export async function down(q: QueryInterface) {
  if (await tableExists(q, "price_bundles")) {
    await q.dropTable("price_bundles");
  }
}
