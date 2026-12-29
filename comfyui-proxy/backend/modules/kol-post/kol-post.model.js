import { DataTypes } from "sequelize";

export function defineKolPost(sequelize) {
  return sequelize.define(
    "kol_post",
    {
      id: {
        type: DataTypes.INTEGER,
        autoIncrement: true,
        primaryKey: true,
      },
      source_url: {
        type: DataTypes.STRING(255),
        allowNull: false,
      },
      num_likes: {
        type: DataTypes.INTEGER,
        defaultValue: 0,
      },
      num_views: {
        type: DataTypes.INTEGER,
        defaultValue: 0,
      },
      num_content: {
        type: DataTypes.INTEGER,
        defaultValue: 0,
      },
      done: {
        type: DataTypes.TINYINT, // Sequelize has BOOLEAN too, but TINYINT matches SQL
        defaultValue: 0,
      },
      createdBy: {
        type: DataTypes.INTEGER,
      },
      kol_id: {
        type: DataTypes.INTEGER,
        allowNull: false,
        references: {
          model: "kol_model", // must match tableName from KolModel
          key: "id",
        },
        onDelete: "CASCADE",
      },
    },
    {
      timestamps: true, // Sequelize auto-manages createdAt / updatedAt
      createdAt: "createdAt",
      updatedAt: "updatedAt",
      tableName: "kol_post",
    }
  );
}
