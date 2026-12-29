import { UniqueConstraintError } from "sequelize";
import { parseNodeClassInput } from "./node-class-input.js";
import { setCustomNodeClasses } from "./node-class-registry.js";
import { NodeClassRecord } from "./workflow.model.js";
import { builtInNodeClasses, extraNodeClasses, isFixedNodeClass } from "./workflow.policy.js";
import { WorkflowError } from "./workflow.types.js";

const present = (row: NodeClassRecord) => ({
    id: row.id,
    className: row.className,
    loaderKind: row.loaderKind,
    note: row.note,
    createdBy: row.createdBy,
    createdAt: row.createdAt,
});

// The node classes workflows may use: the list in the code, the environment, and the classes
// an admin allowed in the app. What is allowed in the app lives in a table and is also kept in
// memory (node-class-registry.ts), so the validator stays synchronous. Removing a class only
// affects workflows saved afterwards: a saved version keeps running.
export class NodeClassService {
    // At startup and after every change. A failure leaves the previous state in place, and the
    // built-in classes keep working either way.
    async load() {
        const rows = await NodeClassRecord.findAll();
        setCustomNodeClasses(rows);
    }

    async list() {
        const rows = await NodeClassRecord.findAll({ order: [["className", "ASC"]] });
        return {
            builtIn: builtInNodeClasses(),
            fromEnvironment: extraNodeClasses(),
            custom: rows.map(present),
        };
    }

    async add(body: unknown, userId?: number) {
        const { value, errors } = parseNodeClassInput(body);
        if (!value) throw new WorkflowError(errors, 400);
        if (isFixedNodeClass(value.className)) {
            throw new WorkflowError(`"${value.className}" is already allowed (built in)`, 409);
        }

        let row: NodeClassRecord;
        try {
            row = await NodeClassRecord.create({
                className: value.className,
                loaderKind: value.loaderKind,
                note: value.note,
                createdBy: userId ?? null,
            });
        } catch (err) {
            if (err instanceof UniqueConstraintError) {
                throw new WorkflowError(`"${value.className}" is already allowed`, 409);
            }
            throw err;
        }
        await this.load();
        console.log(
            `[node-classes] user ${userId ?? "?"} allowed "${value.className}" (loader: ${value.loaderKind ?? "no"})`,
        );
        return present(row);
    }

    async remove(id: number, userId?: number) {
        const row = await NodeClassRecord.findByPk(id);
        if (!row) throw new WorkflowError("Node class not found", 404);
        await row.destroy();
        await this.load();
        console.log(`[node-classes] user ${userId ?? "?"} removed "${row.className}"`);
    }
}
