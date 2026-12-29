import { DataTypes, Model, Optional, Sequelize } from "sequelize";

// What a user can buy. The price is kept in cents (an integer) so no rounding happens on the
// way to a payment provider; the API also returns dollars for the existing screens.
export interface PriceBundleAttributes {
    id: number;
    code: string;
    name: string;
    priceCents: number;
    currency: string;
    tokens: number;
    isActive: boolean;
    sortOrder: number;
}

type PriceBundleCreation = Optional<
    PriceBundleAttributes,
    "id" | "currency" | "isActive" | "sortOrder"
>;

export class PriceBundle
    extends Model<PriceBundleAttributes, PriceBundleCreation>
    implements PriceBundleAttributes
{
    declare id: number;
    declare code: string;
    declare name: string;
    declare priceCents: number;
    declare currency: string;
    declare tokens: number;
    declare isActive: boolean;
    declare sortOrder: number;
    declare readonly createdAt: Date;
    declare readonly updatedAt: Date;
}

export function definePriceBundle(sequelize: Sequelize) {
    return PriceBundle.init(
        {
            id: { type: DataTypes.INTEGER, autoIncrement: true, primaryKey: true },
            code: {
                type: DataTypes.STRING(64),
                allowNull: false,
                unique: true,
            },
            name: { type: DataTypes.STRING(120), allowNull: false },
            priceCents: {
                type: DataTypes.INTEGER.UNSIGNED,
                allowNull: false,
                validate: { min: 1 },
            },
            currency: {
                type: DataTypes.CHAR(3),
                allowNull: false,
                defaultValue: "USD",
            },
            tokens: {
                type: DataTypes.INTEGER.UNSIGNED,
                allowNull: false,
                validate: { min: 1 },
            },
            isActive: {
                type: DataTypes.BOOLEAN,
                allowNull: false,
                defaultValue: true,
            },
            sortOrder: {
                type: DataTypes.INTEGER,
                allowNull: false,
                defaultValue: 0,
            },
        },
        {
            sequelize,
            tableName: "price_bundles",
            modelName: "PriceBundle",
            timestamps: true,
        },
    );
}
