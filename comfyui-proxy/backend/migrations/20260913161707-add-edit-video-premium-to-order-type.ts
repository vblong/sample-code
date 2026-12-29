"use strict";

import { DataTypes, QueryInterface, Sequelize } from "sequelize";
import { OrderType } from "../modules/orders/orders.model.js";

/** @type {import('sequelize-cli').Migration} */
export async function up(q: QueryInterface, s: Sequelize) {
  /**
   * Add altering commands here.
   *
   * Example:
   * await queryInterface.createTable('users', { id: Sequelize.INTEGER });
   */
  await q.changeColumn("orders", "type", {
    type: DataTypes.ENUM(...Object.values(OrderType)),
  });
}

export async function down(q: QueryInterface, s: Sequelize) {
  /**
   * Add reverting commands here.
   *
   * Example:
   * await queryInterface.dropTable('users');
   */
  await q.changeColumn("orders", "type", {
    type: DataTypes.ENUM(
      ...Object.values(OrderType).filter(
        (e) => e !== OrderType.EDIT_VIDEO_PREMIUM,
      ),
    ),
  });
}
