import { DataTypes, Model, Optional, Sequelize } from "sequelize";

export interface WorkflowAttributes {
    id: number;
    workflowKey: string;
    version: number;
    // JSON documents, stored as text because MySQL JSON columns reorder object keys.
    graph: string;
    params: string;
    outputs: string;
    contextProviders: string | null;
    sourceIds: string | null;
    note: string | null;
    isActive: boolean;
    createdBy: number | null;
}

type WorkflowCreation = Optional<
    WorkflowAttributes,
    "id" | "contextProviders" | "sourceIds" | "note" | "isActive" | "createdBy"
>;

export class WorkflowRecord
    extends Model<WorkflowAttributes, WorkflowCreation>
    implements WorkflowAttributes
{
    declare id: number;
    declare workflowKey: string;
    declare version: number;
    declare graph: string;
    declare params: string;
    declare outputs: string;
    declare contextProviders: string | null;
    declare sourceIds: string | null;
    declare note: string | null;
    declare isActive: boolean;
    declare createdBy: number | null;
    declare readonly createdAt: Date;
}

export function defineWorkflow(sequelize: Sequelize) {
    return WorkflowRecord.init(
        {
            id: { type: DataTypes.INTEGER, autoIncrement: true, primaryKey: true },
            workflowKey: { type: DataTypes.STRING(64), allowNull: false },
            version: { type: DataTypes.INTEGER, allowNull: false },
            graph: { type: DataTypes.TEXT("long"), allowNull: false },
            params: { type: DataTypes.TEXT("long"), allowNull: false },
            outputs: { type: DataTypes.TEXT("long"), allowNull: false },
            contextProviders: { type: DataTypes.TEXT, allowNull: true },
            sourceIds: { type: DataTypes.TEXT("long"), allowNull: true },
            note: { type: DataTypes.STRING(255), allowNull: true },
            isActive: { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: false },
            createdBy: { type: DataTypes.INTEGER, allowNull: true },
        },
        {
            sequelize,
            modelName: "Workflow",
            tableName: "workflows",
            timestamps: true,
            indexes: [{ unique: true, fields: ["workflowKey", "version"] }],
        },
    );
}

export interface NodeClassAttributes {
    id: number;
    className: string;
    // The kind of file a loader class loads; null when the class is not a loader.
    loaderKind: "image" | "video" | "audio" | null;
    note: string | null;
    createdBy: number | null;
}

type NodeClassCreation = Optional<NodeClassAttributes, "id" | "note" | "createdBy">;

// A node class an admin allowed in the app, on top of the list in the code.
export class NodeClassRecord
    extends Model<NodeClassAttributes, NodeClassCreation>
    implements NodeClassAttributes
{
    declare id: number;
    declare className: string;
    declare loaderKind: "image" | "video" | "audio" | null;
    declare note: string | null;
    declare createdBy: number | null;
    declare readonly createdAt: Date;
}

export function defineNodeClass(sequelize: Sequelize) {
    return NodeClassRecord.init(
        {
            id: { type: DataTypes.INTEGER, autoIncrement: true, primaryKey: true },
            // BINARY: class names are case sensitive, "KSampler" and "ksampler" are two classes,
            // while MySQL compares text without regard to case by default.
            className: { type: DataTypes.STRING(128).BINARY, allowNull: false, unique: true },
            loaderKind: { type: DataTypes.ENUM("image", "video", "audio"), allowNull: true },
            note: { type: DataTypes.STRING(255), allowNull: true },
            createdBy: { type: DataTypes.INTEGER, allowNull: true },
        },
        {
            sequelize,
            modelName: "NodeClass",
            tableName: "workflow_node_classes",
            timestamps: true,
        },
    );
}

export interface OrderInputAttributes {
    id: number;
    orderId: string;
    slot: string;
    kind: string;
    storageKey: string;
    mime: string;
    sizeBytes: number;
}

type OrderInputCreation = Optional<OrderInputAttributes, "id">;

// A file the user uploaded for an order. One file per slot of the workflow.
export class OrderInput
    extends Model<OrderInputAttributes, OrderInputCreation>
    implements OrderInputAttributes
{
    declare id: number;
    declare orderId: string;
    declare slot: string;
    declare kind: string;
    declare storageKey: string;
    declare mime: string;
    declare sizeBytes: number;
}

export function defineOrderInput(sequelize: Sequelize) {
    return OrderInput.init(
        {
            id: { type: DataTypes.INTEGER, autoIncrement: true, primaryKey: true },
            orderId: { type: DataTypes.CHAR(36), allowNull: false },
            slot: { type: DataTypes.STRING(64), allowNull: false },
            kind: { type: DataTypes.STRING(16), allowNull: false },
            storageKey: { type: DataTypes.STRING(255), allowNull: false },
            mime: { type: DataTypes.STRING(64), allowNull: false },
            sizeBytes: { type: DataTypes.INTEGER, allowNull: false, defaultValue: 0 },
        },
        {
            sequelize,
            modelName: "OrderInput",
            tableName: "order_inputs",
            timestamps: true,
            indexes: [{ unique: true, fields: ["orderId", "slot"] }],
        },
    );
}

export interface OrderOutputAttributes {
    id: number;
    orderId: string;
    name: string;
    kind: string;
    role: string;
    idx: number;
    storageKey: string;
    mime: string;
}

type OrderOutputCreation = Optional<OrderOutputAttributes, "id">;

export class OrderOutput
    extends Model<OrderOutputAttributes, OrderOutputCreation>
    implements OrderOutputAttributes
{
    declare id: number;
    declare orderId: string;
    declare name: string;
    declare kind: string;
    declare role: string;
    declare idx: number;
    declare storageKey: string;
    declare mime: string;
}

export function defineOrderOutput(sequelize: Sequelize) {
    return OrderOutput.init(
        {
            id: { type: DataTypes.INTEGER, autoIncrement: true, primaryKey: true },
            orderId: { type: DataTypes.CHAR(36), allowNull: false },
            name: { type: DataTypes.STRING(64), allowNull: false },
            kind: { type: DataTypes.STRING(16), allowNull: false },
            role: { type: DataTypes.STRING(16), allowNull: false },
            idx: { type: DataTypes.INTEGER, allowNull: false, defaultValue: 0 },
            storageKey: { type: DataTypes.STRING(255), allowNull: false },
            mime: { type: DataTypes.STRING(64), allowNull: false },
        },
        {
            sequelize,
            modelName: "OrderOutput",
            tableName: "order_outputs",
            timestamps: true,
            indexes: [{ fields: ["orderId"] }],
        },
    );
}
