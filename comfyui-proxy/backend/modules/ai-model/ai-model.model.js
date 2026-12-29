import { DataTypes } from "sequelize";

export function defineAiModel(sequelize) {
  return sequelize.define(
    "AiModel",
    {
      id: {
        type: DataTypes.INTEGER,
        autoIncrement: true,
        primaryKey: true,
      },
      label: {
        type: DataTypes.STRING(255),
        allowNull: true,
      },
      name: {
        type: DataTypes.TEXT,
        allowNull: true,
      },
      tokenType: {
        type: DataTypes.ENUM("free", "premium"),
        allowNull: true,
      },
      maxSize: {
        type: DataTypes.INTEGER,
        allowNull: true,
      },
      samplerName: {
        type: DataTypes.STRING(255),
        allowNull: true,
      },
      samplerIndex: {
        type: DataTypes.STRING(255),
        allowNull: true,
      },
      initialPrompt: {
        type: DataTypes.TEXT,
        allowNull: true,
      },
      initialNegPrompt: {
        type: DataTypes.TEXT,
        allowNull: true,
      },
      createdAt: {
        type: DataTypes.DATE,
        defaultValue: DataTypes.NOW,
      },
      updatedAt: {
        type: DataTypes.DATE,
        defaultValue: DataTypes.NOW,
      },
    },
    {
      tableName: "aimodel",
      timestamps: true, // Sequelize will auto-manage createdAt/updatedAt
      createdAt: "createdAt",
      updatedAt: "updatedAt",
    }
  );
}
