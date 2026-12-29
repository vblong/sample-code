import { DataTypes, Model, Optional, Sequelize } from "sequelize";

// Small key/value store for the numbers an admin may change without a deploy. The value is
// JSON text, so it can hold a number, a boolean or an object.
export interface AppSettingAttributes {
    key: string;
    value: string;
}

type AppSettingCreation = Optional<AppSettingAttributes, never>;

export class AppSetting
    extends Model<AppSettingAttributes, AppSettingCreation>
    implements AppSettingAttributes
{
    declare key: string;
    declare value: string;
    declare readonly createdAt: Date;
    declare readonly updatedAt: Date;
}

export function defineAppSetting(sequelize: Sequelize) {
    return AppSetting.init(
        {
            key: {
                type: DataTypes.STRING(64),
                primaryKey: true,
                allowNull: false,
            },
            value: { type: DataTypes.TEXT, allowNull: false },
        },
        {
            sequelize,
            tableName: "app_settings",
            modelName: "AppSetting",
            timestamps: true,
        },
    );
}
