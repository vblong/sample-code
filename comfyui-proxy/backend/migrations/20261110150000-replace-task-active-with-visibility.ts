"use strict";

import { DataTypes, QueryInterface } from "sequelize";

// tasks.isActive (a task is shown to everybody or to nobody) becomes tasks.visibility:
// hidden, test (admins only) or live. A task that was active is live, any other is hidden.
// The tasks table may not exist yet (sync() creates it, already with visibility, at the same
// startup), so a missing table or a column that is already there is not an error.
async function tasksColumns(q: QueryInterface) {
  const tables = (await q.showAllTables()).map((t) =>
    typeof t === "string" ? t : String((t as { tableName?: string }).tableName),
  );
  return tables.includes("tasks") ? await q.describeTable("tasks") : null;
}

export async function up(q: QueryInterface) {
  const columns = await tasksColumns(q);
  if (!columns) return;

  if (!columns["visibility"]) {
    await q.addColumn("tasks", "visibility", {
      type: DataTypes.ENUM("hidden", "test", "live"),
      allowNull: false,
      defaultValue: "hidden",
    });
  }
  if (columns["isActive"]) {
    await q.sequelize.query(
      "UPDATE tasks SET visibility = CASE WHEN isActive = 1 THEN 'live' ELSE 'hidden' END",
    );
    await q.removeColumn("tasks", "isActive");
  }
}

// A test task goes back to hidden: the old flag cannot express "admins only".
export async function down(q: QueryInterface) {
  const columns = await tasksColumns(q);
  if (!columns) return;

  if (!columns["isActive"]) {
    await q.addColumn("tasks", "isActive", {
      type: DataTypes.BOOLEAN,
      allowNull: false,
      defaultValue: false,
    });
  }
  if (columns["visibility"]) {
    await q.sequelize.query("UPDATE tasks SET isActive = (visibility = 'live')");
    await q.removeColumn("tasks", "visibility");
  }
}
