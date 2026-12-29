"use strict";

import { DataTypes, QueryInterface } from "sequelize";

// The tasks table may not exist yet (sync() creates it, with the column, at the same startup),
// so a missing table or an existing column is not an error.
async function tasksColumns(q: QueryInterface) {
  const tables = (await q.showAllTables()).map((t) =>
    typeof t === "string" ? t : String((t as { tableName?: string }).tableName),
  );
  return tables.includes("tasks") ? await q.describeTable("tasks") : null;
}

export async function up(q: QueryInterface) {
  const columns = await tasksColumns(q);
  if (columns && !columns["estimatedMinutes"]) {
    await q.addColumn("tasks", "estimatedMinutes", {
      type: DataTypes.INTEGER,
      allowNull: true,
    });
  }
}

export async function down(q: QueryInterface) {
  const columns = await tasksColumns(q);
  if (columns?.["estimatedMinutes"]) await q.removeColumn("tasks", "estimatedMinutes");
}
