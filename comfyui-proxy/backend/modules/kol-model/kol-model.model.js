import { DataTypes } from "sequelize";

export function defineKolModel(sequelize) {
  return sequelize.define(
    "kol_model",
    {
      id: {
        type: DataTypes.INTEGER,
        autoIncrement: true,
        primaryKey: true,
      },
      name: {
        type: DataTypes.STRING(255),
        allowNull: false,
      },
      other_name: {
        type: DataTypes.TEXT,
      },
      avatar: {
        type: DataTypes.STRING(255),
      },
      num_posts: {
        type: DataTypes.INTEGER,
        defaultValue: 0,
      },
      num_likes: {
        type: DataTypes.INTEGER,
        defaultValue: 0,
      },
      num_views: {
        type: DataTypes.INTEGER,
        defaultValue: 0,
      },
      instagram: {
        type: DataTypes.STRING(255),
      },
      latest_post_url: {
        type: DataTypes.STRING(255),
      },
      last_crawl_page: {
        type: DataTypes.INTEGER,
        defaultValue: 0,
      },
      onlyfans: {
        type: DataTypes.STRING(255),
      },
      fansly: {
        type: DataTypes.STRING(255),
      },
      candfans: {
        type: DataTypes.STRING(255),
      },
      twitter: {
        type: DataTypes.STRING(255),
      },
      camsoda: {
        type: DataTypes.STRING(255),
      },
      createdBy: {
        type: DataTypes.INTEGER,
        references: {
          model: "users", // matches your users table
          key: "id",
        },
        onDelete: "CASCADE",
      },
    },
    {
      timestamps: true, // Sequelize will auto-manage createdAt & updatedAt
      createdAt: "createdAt",
      updatedAt: "updatedAt",
      tableName: "kol_model",
    }
  );
}
