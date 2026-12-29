import { DataTypes, Model, Optional, Sequelize } from "sequelize";

export interface TaskOptionImageAttributes {
    id: number;
    taskId: number;
    // The name of the option (a user scoped param of the workflow) and the value the picture
    // is for, as text in the canonical form of task-option-images.ts ("true", "5", "Beach").
    param: string;
    value: string;
    // The S3 key of the uploaded picture ("task-images/<taskId>/option-<uuid>.<webp|mp4|webm>").
    imageKey: string;
}

type TaskOptionImageCreation = Optional<TaskOptionImageAttributes, "id">;

// An example picture for one value of one option of a task, shown to the user when they pick
// that value. No foreign key: tasks are soft deleted, so the id never disappears.
export class TaskOptionImage
    extends Model<TaskOptionImageAttributes, TaskOptionImageCreation>
    implements TaskOptionImageAttributes
{
    declare id: number;
    declare taskId: number;
    declare param: string;
    declare value: string;
    declare imageKey: string;
    declare readonly createdAt: Date;
    declare readonly updatedAt: Date;
}

export function defineTaskOptionImage(sequelize: Sequelize) {
    return TaskOptionImage.init(
        {
            id: { type: DataTypes.INTEGER, autoIncrement: true, primaryKey: true },
            taskId: { type: DataTypes.INTEGER, allowNull: false },
            // BINARY: "Beach" and "beach" are two values, while MySQL compares text without
            // regard to case by default.
            param: { type: DataTypes.STRING(64).BINARY, allowNull: false },
            value: { type: DataTypes.STRING(100).BINARY, allowNull: false },
            imageKey: { type: DataTypes.STRING(512), allowNull: false },
        },
        {
            sequelize,
            modelName: "TaskOptionImage",
            tableName: "task_option_images",
            timestamps: true,
            indexes: [{ unique: true, fields: ["taskId", "param", "value"] }],
        },
    );
}
