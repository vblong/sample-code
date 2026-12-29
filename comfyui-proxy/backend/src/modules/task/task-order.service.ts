import { CONSTS } from "../../../consts.js";
import { s3V3UploadFile } from "../../../helper/s3.js";
import {
    Order,
    OrderStatus,
    OrderType,
} from "../../../modules/orders/orders.model.js";
import { User } from "../../../modules/user/user.model.js";
import {
    buildWorkflow,
    inputSlots,
    userValues,
} from "../workflow/workflow-engine.js";
import { WorkflowError } from "../workflow/workflow.types.js";
import { OrderInput } from "../workflow/workflow.model.js";
import { splitTokenCost } from "./token-cost.js";
import { ReceivedFile } from "./task-upload.js";
import { TaskService } from "./task.service.js";

export type TaskContext = Awaited<ReturnType<TaskService["getForOrder"]>>;

export interface CreateTaskOrderInput {
    userId: number;
    orderId: string;
    // What the user chose, not yet validated.
    options: Record<string, unknown>;
    // Files that passed the content checks and already have their final names.
    files: ReceivedFile[];
}

export class TaskOrderService {
    // Validates everything first, then charges and creates the order in one transaction.
    // Nothing is charged when the options or the balance are not right.
    async create(ctx: TaskContext, input: CreateTaskOrderInput) {
        const { task, def, presets } = ctx;

        // The file params are keyed by param name, the uploads by slot.
        const uploaded = new Map(input.files.map((f) => [f.slot, f.storageKey]));
        const server: Record<string, unknown> = {};
        for (const slot of inputSlots(def)) {
            const storageKey = uploaded.get(slot.slot);
            if (storageKey) server[slot.param] = storageKey;
        }

        // Builds the whole graph, so an order that could not be submitted is refused up front.
        const built = buildWorkflow(def, { user: input.options, task: presets, server });
        const cost = task.tokenCost + built.extraCost;

        const sequelize = Order.sequelize!;
        const result = await sequelize.transaction(async (transaction) => {
            const user = await User.findByPk(input.userId, {
                transaction,
                lock: transaction.LOCK.UPDATE,
            });
            if (!user) throw new WorkflowError("User not found", 404);

            const split = splitTokenCost(cost, task.isPremium, {
                free: user.free_coins,
                premium: user.available_coins,
            });
            if (!split.ok) throw new WorkflowError("Insufficient tokens", 402);

            user.free_coins -= split.free;
            user.available_coins -= split.premium;
            await user.save({ transaction });

            const order = await Order.create(
                {
                    id: input.orderId,
                    userId: input.userId,
                    type: OrderType.TASK,
                    status: OrderStatus.OPEN,
                    taskId: task.id,
                    options: JSON.stringify(userValues(def, built.values)),
                    // What was really paid, so a declined order can be refunded exactly.
                    tokenCostFree: split.free,
                    tokenCostPremium: split.premium,
                },
                { transaction },
            );
            await OrderInput.bulkCreate(
                input.files.map((f) => ({
                    orderId: input.orderId,
                    slot: f.slot,
                    kind: f.kind,
                    storageKey: f.storageKey,
                    mime: f.mime,
                    sizeBytes: f.size,
                })),
                { transaction },
            );
            return { order, user, split };
        });

        // The archive copy in S3. The order already has its local files, so a failure here
        // is logged by the helper and does not fail the order.
        await Promise.all(
            input.files.map((f) => s3V3UploadFile(f.storageKey, CONSTS.AMAZON_S3.BUCKET_NAME)),
        );

        return {
            orderId: result.order.id,
            status: result.order.status,
            cost: { free: result.split.free, premium: result.split.premium },
            balance: {
                free_coins: result.user.free_coins,
                available_coins: result.user.available_coins,
            },
        };
    }
}
