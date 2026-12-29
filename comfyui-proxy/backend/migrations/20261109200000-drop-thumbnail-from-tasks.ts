"use strict";

import { DataTypes, QueryInterface } from "sequelize";

// The task thumbnail was dropped: the card shows the "after" image. The tasks table may not
// exist yet (sync() creates it, without the column, at the same startup), so a missing table
// or column is not an error.
async function tasksColumns(q: QueryInterface) {
  const tables = (await q.showAllTables()).map((t) =>
    typeof t === "string" ? t : String((t as { tableName?: string }).tableName),
  );
  return tables.includes("tasks") ? await q.describeTable("tasks") : null;
}

export async function up(q: QueryInterface) {
  const columns = await tasksColumns(q);
  if (columns?.["thumbnailUrl"]) await q.removeColumn("tasks", "thumbnailUrl");
}

export async function down(q: QueryInterface) {
  const columns = await tasksColumns(q);
  if (columns && !columns["thumbnailUrl"]) {
    await q.addColumn("tasks", "thumbnailUrl", {
      type: DataTypes.STRING(512),
      allowNull: true,
    });
  }
}
