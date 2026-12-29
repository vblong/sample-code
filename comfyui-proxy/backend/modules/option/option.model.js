import { DataTypes } from "sequelize";

export function defineOption(sequelize) {
  return sequelize.define(
    "Option",
    {
      id: {
        type: DataTypes.INTEGER,
        autoIncrement: true,
        primaryKey: true,
      },
      name: {
        type: DataTypes.STRING(255),
        allowNull: true,
      },
      prefix: {
        type: DataTypes.TEXT,
        allowNull: true,
      },
      suffix: {
        type: DataTypes.TEXT,
        allowNull: true,
      },
      prompt: {
        type: DataTypes.TEXT,
        allowNull: true,
      },
      tokenType: {
        type: DataTypes.ENUM("free", "premium"),
        allowNull: true,
      },
    },
    {
      tableName: "options",
      timestamps: true, // uses createdAt & updatedAt
    }
  );
}
