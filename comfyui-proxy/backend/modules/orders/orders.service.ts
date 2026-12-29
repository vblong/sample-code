import { GetObjectCommand } from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import { CONSTS, TaskCosts } from "../../consts.js";
import { s3V3Client, s3V3UploadFile } from "../../helper/s3.js";
import { getAllModels } from "../../services/sdmodel_service.js";
import { ErrorEnum, newError } from "../errors/error.enum.js";
import { User } from "../user/user.model.js";
import { WorkflowService } from "../../src/modules/workflow/workflow.service.js";
import { OrderOutput } from "../../src/modules/workflow/workflow.model.js";
import { Order, OrderStatus, OrderType } from "./orders.model.js";

const workflowService = new WorkflowService();

export interface OrderCreationDTO {
    id: string;
    userId: number;
    width: number;
    height: number;
    options: string;
    type: OrderType;
}

export class OrderService {
    async getById(id: string) {
        try {
            const order = await Order.findByPk(id, { raw: true });
            return order;
        } catch (err: any) {
            throw new Error(err);
        }
    }

    async setComfyOrder(orderId: string, comfyId: string) {
        try {
            const order = await Order.findByPk(orderId);
            if (!order) throw newError(ErrorEnum.NotFound);
            order.comfyJobId = comfyId;
            await order.save();
            return order;
        } catch (err: any) {
            throw new Error(err);
        }
    }

    async updateOrder(orderId: string, updatedOrder: Partial<Order>) {
        try {
            const order = await Order.findByPk(orderId);
            if (!order) throw newError(ErrorEnum.NotFound);
            if (updatedOrder.status) order.status = updatedOrder.status;
            if (updatedOrder.imageUrl) order.imageUrl = updatedOrder.imageUrl;
            if (updatedOrder.privacy) order.privacy = updatedOrder.privacy;
            if (updatedOrder.comfyJobId) order.comfyJobId = updatedOrder.comfyJobId;
            if (updatedOrder.options) order.options = updatedOrder.options;
            if (updatedOrder.workflowKey) order.workflowKey = updatedOrder.workflowKey;
            if (updatedOrder.workflowVersion) order.workflowVersion = updatedOrder.workflowVersion;
            await order.save();
            return order;
        } catch (err: any) {
            throw new Error(err);
        }
    }

    // Declines an order that has not finished and gives back exactly what it cost.
    // Safe to call more than once: only an order that is still open or running is declined,
    // and only that call refunds. Returns whether this call did the refund.
    async declineAndRefund(orderId: string, reason: string): Promise<boolean> {
        return Order.sequelize!.transaction(async (transaction) => {
            const order = await Order.findByPk(orderId, {
                transaction,
                lock: transaction.LOCK.UPDATE,
            });
            const refundable = [OrderStatus.OPEN, OrderStatus.STAGE1, OrderStatus.STAGE2];
            if (!order || !refundable.includes(order.status)) return false;

            let options: Record<string, unknown> = {};
            try {
                options = JSON.parse(order.options ?? "{}") ?? {};
            } catch {
                // an unreadable options text is replaced
            }
            order.status = OrderStatus.DECLINE;
            order.options = JSON.stringify({ ...options, declineReason: reason });
            await order.save({ transaction });

            if (order.tokenCostFree > 0 || order.tokenCostPremium > 0) {
                const user = await User.findByPk(order.userId, {
                    transaction,
                    lock: transaction.LOCK.UPDATE,
                });
                if (user) {
                    user.free_coins += order.tokenCostFree;
                    user.available_coins += order.tokenCostPremium;
                    await user.save({ transaction });
                }
            }
            return true;
        });
    }

    async getOrderDatas(order: Order) {
        try {
            const aiModels: any = await getAllModels();
            const options = JSON.parse(order?.options);

            // Build model name
            const modelId = options["model"] ?? -1;
            let modelName = "";
            let aiModel;
            if (modelId > -1)
                aiModel = aiModels.find((e: any) => e.id === modelId) ?? null;
            else aiModel = aiModels[0] ?? null;

            if (!aiModel) throw new Error("Error fetching model");
            modelName = `${aiModel?.name}.safetensors`;

            // Build pos prompt
            let posPrompt = aiModel?.initialPrompt;
            if (options?.prompt) {
                posPrompt += options?.prompt ?? "";
            } else if (options?.characters) {
                posPrompt += options?.characters?.join(",") ?? "";
            }

            // Build neg prompt
            let negPrompt = aiModel?.initialNegPrompt;
            if (options?.negativePrompt) {
                negPrompt += options?.negativePrompt ?? "";
            }

            return {
                modelName,
                posPrompt,
                negPrompt,
            };
        } catch (err: any) {
            throw new Error(err);
        }
    }

    async createOrder(
        orderInput: OrderCreationDTO,
        orderType: OrderType,
        userId: number,
        uploadFiles: string[],
        options: string = "",
    ) {
        try {
            const user = await User.findByPk(userId);
            if (!user) throw newError(ErrorEnum.NotFound);
            // Extract options
            const optionsParsed = JSON.parse(options);
            // Validates the options of workflow driven types and prices the optional extras
            const quote = await workflowService.quote(orderType, optionsParsed);
            const {
                canProceeed,
                cost,
                premium,
                calculatedFreeCoins,
                calculatedPremiumCoins,
            } = this.analyzeCost(
                orderType,
                JSON.parse(options),
                optionsParsed?.highQuality ?? false,
                user,
                quote?.extraCost ?? 0,
            );
            if (!canProceeed) throw new Error("InsufficientFunds");

            const order = await Order.create({
                id: orderInput.id,
                userId: userId,
                width: orderInput.width,
                height: orderInput.height,
                options: orderInput.options,
                type: orderInput.type,
                status: OrderStatus.OPEN,
                tokenCostFree: premium ? 0 : cost,
                tokenCostPremium: premium ? cost : 0,
            });

            if (calculatedFreeCoins !== undefined && calculatedFreeCoins >= 0) {
                user.free_coins = calculatedFreeCoins;
            }
            if (calculatedPremiumCoins !== undefined && calculatedPremiumCoins >= 0) {
                user.available_coins = calculatedPremiumCoins;
            }
            await user.save();

            for (let f of uploadFiles)
                await s3V3UploadFile(f, CONSTS.AMAZON_S3.BUCKET_NAME);

            return order;
        } catch (err: any) {
            throw new Error(err);
        }
    }

    analyzeCost(
        orderType: OrderType,
        options: any,
        highQuality: boolean,
        user: User,
        extraCost: number = 0,
    ) {
        try {
            let cost = 0;
            let canProceeed = true;
            let needPremium = false;
            const taskCost = TaskCosts.find((e) => e.type === orderType);
            if (!taskCost) return { cost, canProceeed };
            cost =
                taskCost.cost +
                (highQuality ? CONSTS.VIDEO_720_COST : CONSTS.VIDEO_480_COST) +
                extraCost;
            needPremium = taskCost.premium || highQuality;

            let userFreeCoins = user.free_coins;
            let userPremiumCoins = user.available_coins;
            let calculatedFreeCoins: number = 0;
            let calculatedPremiumCoins: number = 0;

            // Option cost
            // Only premium tokens allowed
            if (needPremium) {
                canProceeed = userPremiumCoins >= cost;
                calculatedPremiumCoins = userPremiumCoins - cost; // premium tokens subtracted by cost
                calculatedFreeCoins = userFreeCoins; // free tokens stay the same
            } else {
                // Use both free and premium tokens
                canProceeed = userPremiumCoins + userFreeCoins >= cost;
                if (userFreeCoins >= cost) {
                    // if there are enough free tokens then use them
                    calculatedFreeCoins = userFreeCoins - cost; // free tokens subtracted by cost
                    calculatedPremiumCoins = userPremiumCoins; // premium tokens stay the same
                } else {
                    // otherwise use all free tokens then use premium tokens
                    // use up all free tokens (already set as 0 above)

                    const remainingCost = cost - userFreeCoins; // remaining tokens to be paid
                    calculatedPremiumCoins = userPremiumCoins - remainingCost; // and used by premium tokens
                }
            }

            return {
                cost,
                canProceeed,
                userFreeCoins,
                userPremiumCoins,
                premium: taskCost.premium,
                calculatedFreeCoins,
                calculatedPremiumCoins,
                needPremium,
            };
        } catch (err: any) {
            throw new Error(err);
        }
    }

    async getOrderOutputSignedUrl(orderId: string): Promise<string> {
        try {
            const order = await Order.findByPk(orderId);
            if (!order) throw newError(ErrorEnum.NotFound);

            // Task orders keep their files in order_outputs; the first final one is "the" output.
            if (order.type === OrderType.TASK) {
                const outputs = await OrderOutput.findAll({
                    where: { orderId },
                    order: [["id", "ASC"]],
                });
                const output = outputs.find((o) => o.role === "final") ?? outputs[0];
                if (!output) throw newError(ErrorEnum.NotFound);
                return getSignedUrl(
                    s3V3Client,
                    new GetObjectCommand({
                        Bucket: CONSTS.AMAZON_S3.BUCKET_NAME,
                        Key: output.storageKey,
                        ResponseContentType: output.mime,
                    }),
                    { expiresIn: 3600 },
                );
            }

            const isVideo = [
                OrderType.IMG2VID,
                OrderType.EDIT_VIDEO_FREE,
                OrderType.EDIT_VIDEO_PREMIUM,
            ].includes(order.type);

            const key = `${orderId}_${isVideo ? "output_video.mp4" : "output_image.jpg"}`;

            const command = new GetObjectCommand({
                Bucket: CONSTS.AMAZON_S3.BUCKET_NAME,
                Key: key,
                ResponseContentType: isVideo ? "video/mp4" : "image/jpeg",
            });

            return getSignedUrl(s3V3Client, command, {
                expiresIn: 3600, // 1 hour
            });
        } catch (err: any) {
            throw new Error(err);
        }
    }

    async updateProgress(comfyJobId: string, progress: number) {
        try {
            const order: Order | null = await Order.findOne({
                where: {
                    comfyJobId,
                },
            });

            if (!order) return;

            let orderOptions = JSON.parse(order.options);
            orderOptions = {
                ...orderOptions,
                progress,
            };
            console.log("updated order", orderOptions);
            order.options = JSON.stringify(orderOptions);
            await order.save();
            return;
        } catch (err: any) {
            throw new Error(err);
        }
    }
}
