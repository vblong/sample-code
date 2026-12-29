import { DataTypes } from "sequelize";

export function defineKolPostContent(sequelize) {
  return sequelize.define(
    "kol_post_content",
    {
      id: {
        type: DataTypes.BIGINT,
        autoIncrement: true,
        primaryKey: true,
      },
      source_url: {
        type: DataTypes.STRING(2000),
        allowNull: false,
      },
      online_url: {
        type: DataTypes.STRING(2000),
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
      hash: {
        type: DataTypes.BLOB("binary"), // BINARY(32) = fixed-length binary
        allowNull: false,
      },
      phash: {
        type: DataTypes.BIGINT,
        allowNull: false,
      },
      kol_post_id: {
        type: DataTypes.INTEGER,
        allowNull: false,
        references: {
          model: "kol_post", // must match tableName from KolPost
          key: "id",
        },
        onDelete: "CASCADE",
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
      timestamps: true, // auto adds createdAt, updatedAt
      createdAt: "createdAt",
      updatedAt: "updatedAt",
      tableName: "kol_post_content",
    }
  );
}
