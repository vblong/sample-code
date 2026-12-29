import { diManager } from "../../../main.js";
import { ErrorEnum, newError } from "../../../modules/errors/error.enum.js";
import { Order, OrderType } from "../../../modules/orders/orders.model.js";
import { OrderService } from "../../../modules/orders/orders.service.js";
import { DiToken } from "../core/dependency-injector/service-token.js";
import { WorkflowRunner } from "../workflow/workflow-runner.js";
import { WorkflowService } from "../workflow/workflow.service.js";
import { ImageToVideoSolver } from "./task-solvers/image-to-video-solver/image-to-video-solver.js";
import { TextToImageSolver } from "./task-solvers/text-to-image-solver/text-to-image-solver.js";

export class TaskRunnerService {
    async runTaskByOrderId(orderId: string) {
        try {
            const orderService: OrderService = diManager.get(DiToken.Order);
            const order: Order | null = await orderService.getById(orderId);
            if (!order) throw newError(ErrorEnum.NotFound);

            // Orders of a task run the workflow (and presets) of the task
            if (order.type === OrderType.TASK) {
                const runner: WorkflowRunner = diManager.get(DiToken.WorkflowRunner);
                await runner.runTaskOrder(order);
                return;
            }

            // Orders whose type has a stored workflow are handled by the generic runner
            const workflowService: WorkflowService = diManager.get(DiToken.Workflow);
            const workflow = await workflowService.resolveForOrder(order);
            if (workflow) {
                const runner: WorkflowRunner = diManager.get(DiToken.WorkflowRunner);
                await runner.run(order, workflow);
                return;
            }

            if (order.type === OrderType.TXT2IMG) {
                const txt2imgService: TextToImageSolver = diManager.get(
                    DiToken.TextToImageSolver,
                );
                await txt2imgService.run(order);
            } else if (
                [
                    OrderType.EDIT_VIDEO_FREE,
                    OrderType.IMG2VID,
                    OrderType.EDIT_VIDEO_PREMIUM,
                ].includes(order.type)
            ) {
                const img2vidService: ImageToVideoSolver = diManager.get(
                    DiToken.ImageToVideoSolver,
                );
                await img2vidService.run(order);
            } else {
                console.log(
                    "++++++++++++++++++++to be IMPLEMENTED ++++++++++++++++++++",
                );
            }
        } catch (err: any) {
            throw new Error(err);
        }
    }
}
