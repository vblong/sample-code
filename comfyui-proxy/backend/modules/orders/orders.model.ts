import { DataTypes, Model, Optional, Sequelize } from "sequelize";

export enum OrderStatus {
  OPEN = "open",
  STAGE1 = "stage1",
  STAGE2 = "stage2",
  DECLINE = "decline",
  OFFER = "offer",
  COMPLETE = "complete",
}

export enum OrderType {
  TXT2IMG = "txt2img",
  IMG2IMG = "img2img",
  EDIT = "edit",
  EDIT_FREE = "edit_free",
  EDIT_PREVIEW = "edit_preview",
  FACESWAP_TEXT_BASIC = "faceswap_text_basic",
  FACESWAP_TEXT_PREMIUM = "faceswap_text_premium",
  FACESWAP_IMG = "faceswap_img",
  EDIT_VIDEO_FREE = "edit_video_free",
  EDIT_VIDEO_PREMIUM = "edit_video_premium",
  IMG2VID = "img2vid",
  // Created from a task; the work is described by the workflow of order.taskId.
  TASK = "task",
}

export enum OrderOptionType {
  VID_ASPECT_RATIO_1_1 = "vid-aspect-ratio-1-1",
  VID_ASPECT_RATIO_16_9 = "vid-aspect-ratio-16-19",
  VID_ASPECT_RATIO_9_16 = "vid-aspect-ratio-9-16",
  VID_DURATION_5_SEC = "vid-duration-5-sec",
  VID_DURATION_10_SEC = "vid-duration-10-sec",
  VID_RESOLUTION_480 = "vid-resolution-480",
  VID_RESOLUTION_720 = "vid-resolution-720",
}

export interface OrderAttributes {
  id: string;
  userId: number;
  status: OrderStatus;
  type: OrderType;
  width: number;
  height: number;
  options: string;
  inputImage: string;
  maskImage: string;
  imageUrl: string;
  privacy: string;
  comfyJobId: string;
  tokenCostFree: number;
  tokenCostPremium: number;
  taskId: number | null;
  // The workflow version the order was submitted with, so a running order is
  // collected with the same workflow even when a newer version goes live.
  workflowKey: string | null;
  workflowVersion: number | null;
}

export type OrderCreationAttributes = Optional<
  OrderAttributes,
  | "id"
  | "userId"
  | "width"
  | "height"
  | "options"
  | "inputImage"
  | "maskImage"
  | "status"
  | "imageUrl"
  | "privacy"
  | "comfyJobId"
  | "tokenCostFree"
  | "tokenCostPremium"
  | "taskId"
  | "workflowKey"
  | "workflowVersion"
>;

export class Order
  extends Model<OrderAttributes, OrderCreationAttributes>
  implements OrderAttributes {
  declare id: string;
  declare userId: number;
  declare status: OrderStatus;
  declare type: OrderType;
  declare width: number;
  declare height: number;
  declare options: string;
  declare inputImage: string;
  declare maskImage: string;
  declare imageUrl: string;
  declare privacy: string;
  declare comfyJobId: string;
  declare tokenCostFree: number;
  declare tokenCostPremium: number;
  declare taskId: number | null;
  declare workflowKey: string | null;
  declare workflowVersion: number | null;
}

export function defineOrder(sequelize: Sequelize) {
  return Order.init(
    {
      id: {
        type: DataTypes.CHAR(36),
        primaryKey: true,
        allowNull: false,
      },
      userId: {
        type: DataTypes.INTEGER,
        allowNull: false,
        references: {
          model: "users", // name of the table (not model)
          key: "id",
        },
        onDelete: "CASCADE",
      },
      status: {
        type: DataTypes.ENUM(...Object.values(OrderStatus)),
        allowNull: false,
      },
      type: {
        type: DataTypes.ENUM(...Object.values(OrderType)),
        allowNull: false,
      },
      width: {
        type: DataTypes.INTEGER,
      },
      height: {
        type: DataTypes.INTEGER,
      },
      options: {
        type: DataTypes.TEXT,
      },
      inputImage: {
        type: DataTypes.STRING(255),
      },
      maskImage: {
        type: DataTypes.STRING(255),
      },
      imageUrl: {
        type: DataTypes.STRING(255),
      },
      privacy: {
        type: DataTypes.STRING(255),
        defaultValue: "private",
      },
      comfyJobId: {
        type: DataTypes.STRING,
        allowNull: true,
      },
      tokenCostFree: {
        type: DataTypes.INTEGER,
        allowNull: false,
        defaultValue: 0,
      },
      tokenCostPremium: {
        type: DataTypes.INTEGER,
        allowNull: false,
        defaultValue: 0,
      },
      // No database foreign key: tasks are soft deleted, so the id never disappears,
      // and the column must also be addable by a migration on a database that has no
      // tasks table yet.
      taskId: {
        type: DataTypes.INTEGER,
        allowNull: true,
      },
      workflowKey: {
        type: DataTypes.STRING(64),
        allowNull: true,
      },
      workflowVersion: {
        type: DataTypes.INTEGER,
        allowNull: true,
      },
    },
    {
      sequelize,
      modelName: "Order",
      tableName: "orders",
      timestamps: true,
    },
  );
}
