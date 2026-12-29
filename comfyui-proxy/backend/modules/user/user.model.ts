import { DataTypes, Model, Optional, Sequelize } from "sequelize";

export enum UserRole {
  ADMIN = "admin",
  MODERATOR = "moderator",
  USER = "user",
}

export interface UserAttributes {
  id: number;
  email: string;
  role: UserRole;
  password: string;
  available_coins: number;
  free_coins: number;
  total_images: number;
  registeredDate: Date;
  lastFreeCoinsAdded: Date;
  createdAt: Date;
  updatedAt: Date;
}

export type UserCreationAttributes = Optional<
  UserAttributes,
  | "id"
  | "available_coins"
  | "free_coins"
  | "total_images"
  | "registeredDate"
  | "lastFreeCoinsAdded"
  | "createdAt"
  | "updatedAt"
>;

export class User
  extends Model<UserAttributes, UserCreationAttributes>
  implements UserAttributes {
  declare id: number;
  declare email: string;
  declare role: UserRole;
  declare password: string;
  declare available_coins: number;
  declare free_coins: number;
  declare total_images: number;
  declare registeredDate: Date;
  declare lastFreeCoinsAdded: Date;
  declare createdAt: Date;
  declare updatedAt: Date;
}

export function defineUser(sequelize: Sequelize) {
  return User.init(
    {
      id: {
        type: DataTypes.INTEGER,
        autoIncrement: true,
        primaryKey: true,
      },
      email: {
        type: DataTypes.STRING(255),
        allowNull: false,
        unique: true,
        validate: {
          isEmail: true,
        },
      },
      role: {
        type: DataTypes.ENUM("admin", "moderator", "user"),
        allowNull: false,
        defaultValue: "user",
      },
      password: {
        type: DataTypes.STRING(255),
        allowNull: false,
      },
      available_coins: {
        type: DataTypes.INTEGER,
        defaultValue: 0,
      },
      free_coins: {
        type: DataTypes.INTEGER,
        defaultValue: 0,
      },
      total_images: {
        type: DataTypes.INTEGER,
        defaultValue: 0,
      },
      registeredDate: {
        type: DataTypes.DATE,
        defaultValue: DataTypes.NOW,
      },
      lastFreeCoinsAdded: {
        type: DataTypes.DATE,
        defaultValue: DataTypes.NOW,
      },
      createdAt: {
        type: DataTypes.DATE,
        allowNull: false,
        defaultValue: DataTypes.NOW,
      },
      updatedAt: {
        type: DataTypes.DATE,
        allowNull: false,
        defaultValue: DataTypes.NOW,
      },
    },
    {
      sequelize,
      tableName: "users",
      modelName: "Users",
      timestamps: true, // Enable automatic timestamp management
    },
  );
}
