"use strict";

import { DataTypes, QueryInterface, Sequelize } from "sequelize";

/** @type {import('sequelize-cli').Migration} */
export async function up(q: QueryInterface, s: Sequelize) {
   /**
    * Add altering commands here.
    *
    * Example:
    * await queryInterface.createTable('users', { id: Sequelize.INTEGER });
    */
   await q.addColumn("orders", "tokenCostFree", {
      type: DataTypes.INTEGER,
      allowNull: false,
      defaultValue: 0,
   });
   await q.addColumn("orders", "tokenCostPremium", {
      type: DataTypes.INTEGER,
      allowNull: false,
      defaultValue: 0,
   });
}

export async function down(q: QueryInterface, s: Sequelize) {
   /**
    * Add reverting commands here.
    *
    * Example:
    * await queryInterface.dropTable('users');
    */
   await q.removeColumn("orders", "tokenCostFree");
   await q.removeColumn("orders", "tokenCostPremium");
}
