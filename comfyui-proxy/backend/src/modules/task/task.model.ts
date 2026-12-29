import { DataTypes, Model, Optional, Sequelize } from "sequelize";
import { TASK_VISIBILITIES, TaskVisibility } from "./task-visibility.js";

export interface TaskAttributes {
    id: number;
    name: string;
    description: string | null;
    category: string;
    sortOrder: number;
    // The S3 key of an uploaded image ("task-images/<taskId>/<kind>-<uuid>.webp"), set only by
    // the upload endpoints. Rows from before uploads existed may hold a link or a path.
    beforeImageUrl: string | null;
    afterImageUrl: string | null;
    // The workflow that runs the task. Null while none is assigned; the task is then
    // not offered to users. A key, not a foreign key, because the workflow table
    // holds one row per version.
    workflowKey: string | null;
    // JSON object { paramName: value } for the task scoped params of the workflow.
    // Null means no presets.
    presets: string | null;
    isPremium: boolean;
    tokenCost: number;
    // How long a run usually takes, in minutes. Only shown to users as an idea of the duration
    // (never a countdown). Null means no estimate.
    estimatedMinutes: number | null;
    // hidden: nobody sees it, test: admins only, live: everybody (see task-visibility.ts).
    visibility: TaskVisibility;
}

type TaskCreation = Optional<
    TaskAttributes,
    | "id"
    | "description"
    | "category"
    | "sortOrder"
    | "beforeImageUrl"
    | "afterImageUrl"
    | "workflowKey"
    | "presets"
    | "isPremium"
    | "tokenCost"
    | "estimatedMinutes"
    | "visibility"
>;

export class Task
    extends Model<TaskAttributes, TaskCreation>
    implements TaskAttributes
{
    declare id: number;
    declare name: string;
    declare description: string | null;
    declare category: string;
    declare sortOrder: number;
    declare beforeImageUrl: string | null;
    declare afterImageUrl: string | null;
    declare workflowKey: string | null;
    declare presets: string | null;
    declare isPremium: boolean;
    declare tokenCost: number;
    declare estimatedMinutes: number | null;
    declare visibility: TaskVisibility;
    declare readonly createdAt: Date;
    declare readonly updatedAt: Date;
    declare readonly deletedAt: Date | null;
}

export function defineTask(sequelize: Sequelize) {
    return Task.init(
        {
            id: { type: DataTypes.INTEGER, autoIncrement: true, primaryKey: true },
            name: { type: DataTypes.STRING(120), allowNull: false },
            description: { type: DataTypes.TEXT, allowNull: true },
            category: {
                type: DataTypes.STRING(64),
                allowNull: false,
                defaultValue: "general",
            },
            sortOrder: { type: DataTypes.INTEGER, allowNull: false, defaultValue: 0 },
            beforeImageUrl: { type: DataTypes.STRING(512), allowNull: true },
            afterImageUrl: { type: DataTypes.STRING(512), allowNull: true },
            workflowKey: { type: DataTypes.STRING(64), allowNull: true },
            presets: { type: DataTypes.TEXT("long"), allowNull: true },
            isPremium: { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: false },
            tokenCost: {
                type: DataTypes.INTEGER,
                allowNull: false,
                defaultValue: 0,
                validate: { min: 0 },
            },
            estimatedMinutes: { type: DataTypes.INTEGER, allowNull: true },
            visibility: {
                type: DataTypes.ENUM(...TASK_VISIBILITIES),
                allowNull: false,
                defaultValue: "hidden",
            },
        },
        {
            sequelize,
            modelName: "Task",
            tableName: "tasks",
            timestamps: true,
            // Orders refer to a task, so deleting one only marks it (deletedAt).
            paranoid: true,
        },
    );
}
