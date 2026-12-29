import { DataTypes, Model, Optional, Sequelize } from "sequelize";

// "stripe" is deliberately not listed yet; the provider column is text so adding it later is
// a code change, not a column change.
export const PAYMENT_PROVIDERS = ["paypal", "manual"] as const;
export type PaymentProvider = (typeof PAYMENT_PROVIDERS)[number];

export const PAYMENT_STATUSES = [
    "pending",
    "completed",
    "failed",
    "cancelled",
    "refunded",
] as const;
export type PaymentStatus = (typeof PAYMENT_STATUSES)[number];

// One row per checkout attempt. The row is created before the provider is called, so a payment
// can always be traced back from the provider order id. `legacyPurchaseId` links a row that was
// copied from the old `purchase` table by the migration.
export interface PaymentAttributes {
    id: string;
    userId: number;
    bundleId: number | null;
    provider: PaymentProvider;
    providerOrderId: string | null;
    providerPaymentId: string | null;
    amountCents: number;
    currency: string;
    tokens: number;
    status: PaymentStatus;
    metadata: string | null;
    legacyPurchaseId: number | null;
}

type PaymentCreation = Optional<
    PaymentAttributes,
    | "id"
    | "bundleId"
    | "providerOrderId"
    | "providerPaymentId"
    | "currency"
    | "status"
    | "metadata"
    | "legacyPurchaseId"
>;

export class Payment
    extends Model<PaymentAttributes, PaymentCreation>
    implements PaymentAttributes
{
    declare id: string;
    declare userId: number;
    declare bundleId: number | null;
    declare provider: PaymentProvider;
    declare providerOrderId: string | null;
    declare providerPaymentId: string | null;
    declare amountCents: number;
    declare currency: string;
    declare tokens: number;
    declare status: PaymentStatus;
    declare metadata: string | null;
    declare legacyPurchaseId: number | null;
    declare readonly createdAt: Date;
    declare readonly updatedAt: Date;
}

export function definePayment(sequelize: Sequelize) {
    return Payment.init(
        {
            id: {
                type: DataTypes.UUID,
                defaultValue: DataTypes.UUIDV4,
                primaryKey: true,
            },
            userId: {
                type: DataTypes.INTEGER,
                allowNull: false,
                references: { model: "users", key: "id" },
            },
            bundleId: {
                type: DataTypes.INTEGER,
                allowNull: true,
                references: { model: "price_bundles", key: "id" },
                onDelete: "SET NULL",
            },
            provider: {
                type: DataTypes.STRING(20),
                allowNull: false,
            },
            // The id of the order/session at the provider. Unique per provider, so the same
            // order can never be credited twice through a second row.
            providerOrderId: {
                type: DataTypes.STRING(255),
                allowNull: true,
            },
            // The id of the capture/charge at the provider, for reconciliation.
            providerPaymentId: {
                type: DataTypes.STRING(255),
                allowNull: true,
            },
            amountCents: {
                type: DataTypes.INTEGER.UNSIGNED,
                allowNull: false,
            },
            currency: {
                type: DataTypes.CHAR(3),
                allowNull: false,
                defaultValue: "USD",
            },
            tokens: {
                type: DataTypes.INTEGER.UNSIGNED,
                allowNull: false,
            },
            status: {
                type: DataTypes.ENUM(...PAYMENT_STATUSES),
                allowNull: false,
                defaultValue: "pending",
            },
            metadata: { type: DataTypes.TEXT, allowNull: true },
            legacyPurchaseId: {
                type: DataTypes.INTEGER,
                allowNull: true,
                unique: true,
            },
        },
        {
            sequelize,
            tableName: "payments",
            modelName: "Payment",
            timestamps: true,
            indexes: [
                {
                    name: "payments_provider_order",
                    unique: true,
                    fields: ["provider", "providerOrderId"],
                },
                {
                    name: "payments_user_created",
                    fields: ["userId", "createdAt"],
                },
            ],
        },
    );
}
