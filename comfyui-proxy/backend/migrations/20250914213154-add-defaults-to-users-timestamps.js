"use strict";

/** @type {import('sequelize-cli').Migration} */
export async function up(queryInterface, Sequelize) {
  await queryInterface.changeColumn("users", "createdAt", {
    allowNull: true,
    type: Sequelize.DATE,
    defaultValue: Sequelize.literal("CURRENT_TIMESTAMP"),
  });

  await queryInterface.changeColumn("users", "updatedAt", {
    allowNull: true,
    type: Sequelize.DATE,
    defaultValue: Sequelize.literal(
      "CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP"
    ),
  });
}

export async function down(queryInterface, Sequelize) {
  await queryInterface.changeColumn("users", "createdAt", {
    allowNull: true,
    type: Sequelize.DATE,
  });

  await queryInterface.changeColumn("users", "updatedAt", {
    allowNull: true,
    type: Sequelize.DATE,
  });
}
