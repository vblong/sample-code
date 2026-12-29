import { DataTypes } from "sequelize";

export function defineModelOption(sequelize) {
  return sequelize.define(
    "model_option",
    {
      modelId: {
        type: DataTypes.INTEGER,
        allowNull: false,
        references: {
          model: "model", // or Model if you import the actual model
          key: "id",
        },
        onDelete: "CASCADE",
        primaryKey: true,
      },
      optionId: {
        type: DataTypes.INTEGER,
        allowNull: false,
        references: {
          model: "options", // or Option if you import it
          key: "id",
        },
        onDelete: "CASCADE",
        primaryKey: true,
      },
    },
    {
      tableName: "model_option",
      timestamps: false,
    }
  );
}
