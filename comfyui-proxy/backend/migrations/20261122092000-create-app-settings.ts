"use strict";

import { DataTypes, QueryInterface } from "sequelize";

// sync() may create the table before the migrations run, so a table that already exists is not
// an error.
async function tableExists(q: QueryInterface, name: string) {
  const tables = (await q.showAllTables()).map((t) =>
    typeof t === "string" ? t : String((t as { tableName?: string }).tableName),
  );
  return tables.includes(name);
}

export async function up(q: QueryInterface) {
  if (!(await tableExists(q, "app_settings"))) {
    await q.createTable("app_settings", {
      key: {
        type: DataTypes.STRING(64),
        primaryKey: true,
        allowNull: false,
      },
      value: { type: DataTypes.TEXT, allowNull: false },
      createdAt: { type: DataTypes.DATE, allowNull: false },
      updatedAt: { type: DataTypes.DATE, allowNull: false },
    });
  }

  // INSERT IGNORE keeps an admin's value when the row already exists.
  await q.sequelize.query(`
    INSERT IGNORE INTO app_settings (\`key\`, value, createdAt, updatedAt) VALUES
      ('free_tokens_amount', '100', NOW(), NOW()),
      ('signup_bonus', '100', NOW(), NOW())
  `);
}

export async function down(q: QueryInterface) {
  if (await tableExists(q, "app_settings")) {
    await q.dropTable("app_settings");
  }
}
