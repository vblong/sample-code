import { DataTypes } from "sequelize";
import { sequelize } from "../db/sequelize.js";

export const UserPost = sequelize.define("UserPost", {
  id: {
    type: DataTypes.INTEGER,
    primaryKey: true,
    autoIncrement: true,
    allowNull: false,
  },
  model_id: {
    type: DataTypes.INTEGER,
    allowNull: false,
    defaultValue: 0,
  },
  base_model: {
    type: DataTypes.STRING,
    allowNull: false,
    defaultValue: "",
  },
  source_url: {
    type: DataTypes.STRING,
    allowNull: false,
    unique: true,
    defaultValue: "",
  },
  url: {
    type: DataTypes.STRING,
    allowNull: false,
    defaultValue: "",
  },
  hash: {
    type: DataTypes.STRING,
    allowNull: false,
    defaultValue: "",
  },
  width: {
    type: DataTypes.INTEGER,
    allowNull: false,
    defaultValue: 0,
  },
  height: {
    type: DataTypes.INTEGER,
    allowNull: false,
    defaultValue: 0,
  },
  postId: {
    type: DataTypes.INTEGER,
    allowNull: false,
    defaultValue: 0,
  },
  stats_cryCount: {
    type: DataTypes.INTEGER,
    allowNull: false,
    defaultValue: 0,
  },
  stats_laughCount: {
    type: DataTypes.INTEGER,
    allowNull: false,
    defaultValue: 0,
  },
  stats_likeCount: {
    type: DataTypes.INTEGER,
    allowNull: false,
    defaultValue: 0,
  },
  stats_dislikeCount: {
    type: DataTypes.INTEGER,
    allowNull: false,
    defaultValue: 0,
  },
  stats_heartCount: {
    type: DataTypes.INTEGER,
    allowNull: false,
    defaultValue: 0,
  },
  stats_commentCount: {
    type: DataTypes.INTEGER,
    allowNull: false,
    defaultValue: 0,
  },
  stats_viewCount: {
    type: DataTypes.INTEGER,
    allowNull: false,
    defaultValue: 0,
  },
  metadata_seed: {
    type: DataTypes.BIGINT,
    allowNull: false,
    defaultValue: 0,
  },
  metadata_modelId: {
    type: DataTypes.INTEGER,
    allowNull: false,
    defaultValue: -1,
  },
  metadata_prompt: {
    type: DataTypes.TEXT,
    allowNull: false,
    defaultValue: "",
  },
  metadata_negativePrompt: {
    type: DataTypes.TEXT,
    allowNull: false,
    defaultValue: "",
  },
  metadata_steps: {
    type: DataTypes.INTEGER,
    allowNull: false,
    defaultValue: 0,
  },
  metadata_cfg: {
    type: DataTypes.INTEGER,
    allowNull: false,
    defaultValue: 0,
  },
  metadata_sampler: {
    type: DataTypes.TEXT,
    allowNull: false,
    defaultValue: 0,
  },
  metadata_createCount: {
    type: DataTypes.INTEGER,
    allowNull: false,
    defaultValue: 0,
  },
});
