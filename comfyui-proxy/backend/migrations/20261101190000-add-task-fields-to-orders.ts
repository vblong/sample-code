"use strict";

import { DataTypes, QueryInterface } from "sequelize";
import { OrderType } from "../modules/orders/orders.model.js";

const TASK_COLUMNS = {
  taskId: { type: DataTypes.INTEGER, allowNull: true },
  workflowKey: { type: DataTypes.STRING(64), allowNull: true },
  workflowVersion: { type: DataTypes.INTEGER, allowNull: true },
};

// changeColumn drops NOT NULL when allowNull is not given, so the current setting is kept.
async function setOrderTypes(q: QueryInterface, types: string[]) {
  const current = await readOrderTypes(q);
  if (current.length === types.length && types.every((t) => current.includes(t))) {
    return;
  }
  const column = (await q.describeTable("orders"))["type"];
  await q.changeColumn("orders", "type", {
    type: DataTypes.ENUM(...types),
    allowNull: column?.allowNull ?? false,
  });
}

// describeTable does not report the values of an enum on MySQL.
async function readOrderTypes(q: QueryInterface): Promise<string[]> {
  const [rows] = await q.sequelize.query("SHOW COLUMNS FROM orders LIKE 'type'");
  const definition = String((rows as { Type?: string }[])[0]?.Type ?? "");
  return [...definition.matchAll(/'((?:[^']|'')*)'/g)].map((m) =>
    (m[1] ?? "").replace(/''/g, "'"),
  );
}

export async function up(q: QueryInterface) {
  await setOrderTypes(q, Object.values(OrderType));

  // sync() may have created the columns already on a fresh database.
  const table = await q.describeTable("orders");
  for (const [name, definition] of Object.entries(TASK_COLUMNS)) {
    if (!table[name]) await q.addColumn("orders", name, definition);
  }
}

export async function down(q: QueryInterface) {
  const [rows] = await q.sequelize.query(
    "SELECT COUNT(*) AS n FROM orders WHERE type = 'task'",
  );
  if (Number((rows as { n: number }[])[0]?.n) > 0) {
    throw new Error("Cannot undo: there are orders of type 'task'");
  }

  const table = await q.describeTable("orders");
  for (const name of Object.keys(TASK_COLUMNS)) {
    if (table[name]) await q.removeColumn("orders", name);
  }
  await setOrderTypes(
    q,
    Object.values(OrderType).filter((t) => t !== OrderType.TASK),
  );
}
