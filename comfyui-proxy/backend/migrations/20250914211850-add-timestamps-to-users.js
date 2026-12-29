"use strict";

export async function up(queryInterface, Sequelize) {
  // First add the columns as nullable
  await queryInterface.addColumn("users", "createdAt", {
    type: Sequelize.DATE,
    allowNull: true,
  });

  await queryInterface.addColumn("users", "updatedAt", {
    type: Sequelize.DATE,
    allowNull: true,
  });
}

export async function down(queryInterface, Sequelize) {
  await queryInterface.removeColumn("users", "createdAt");
  await queryInterface.removeColumn("users", "updatedAt");
}
