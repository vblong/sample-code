import { OrderService } from "../../../../modules/orders/orders.service.js";
import { PaymentService } from "../../payments/payment.service.js";
import { PricingService } from "../../pricing/pricing.service.js";
import { ComfyUIWebSocketService } from "../../comfy/comfy-ui-socket.service.js";
import { ComfyUIService } from "../../comfy/comfy-ui.service.js";
import { TaskRunnerService } from "../../task-runner/task-runner.service.js";
import { FaceSwapSolver } from "../../task-runner/task-solvers/face-swap-solver/face-swap-solver.js";
import { ImageToVideoSolver } from "../../task-runner/task-solvers/image-to-video-solver/image-to-video-solver.js";
import { TextToImageSolver } from "../../task-runner/task-solvers/text-to-image-solver/text-to-image-solver.js";
import { EditSolver } from "../../task-runner/task-solvers/edit-solver/edit-solver.js";
import { TaskOrderService } from "../../task/task-order.service.js";
import { TaskService } from "../../task/task.service.js";
import { TransferService } from "../../transfer/transfer.service.js";
import { NodeClassService } from "../../workflow/node-class.service.js";
import { WorkflowRunner } from "../../workflow/workflow-runner.js";
import { WorkflowService } from "../../workflow/workflow.service.js";
import { comfyUIWebSocketFactory } from "../app-initializers/init-comfy-websocket.js";
import { DiToken } from "./service-token.js";

type Constructor<T> = new (...args: any[]) => T;
type Factory<T> = () => T;

export class DependencyManager {
    private readonly services = new Map<string, any>();

    constructor() {
        this.initialRegister();
    }

    private initialRegister() {
        this.register(DiToken.Order, OrderService);
        this.register(DiToken.TaskRunner, TaskRunnerService);
        this.register(DiToken.TextToImageSolver, TextToImageSolver);
        this.register(DiToken.EditSolver, EditSolver);
        this.register(DiToken.FaceSwapSolver, FaceSwapSolver);
        this.register(DiToken.ImageToVideoSolver, ImageToVideoSolver);
        this.register(DiToken.ComfyUI, ComfyUIService);
        this.register(DiToken.Workflow, WorkflowService);
        this.register(DiToken.NodeClass, NodeClassService);
        this.register(DiToken.Transfer, TransferService);
        this.register(DiToken.WorkflowRunner, WorkflowRunner);
        this.register(DiToken.Task, TaskService);
        this.register(DiToken.TaskOrder, TaskOrderService);
        this.register(DiToken.Pricing, PricingService);
        this.register(DiToken.Payment, PaymentService);
        this.registerFactory(DiToken.ComfyUISocket, () => comfyUIWebSocketFactory);
    }

    register<T>(token: string, clazz: Constructor<T>) {
        this.services.set(token, new clazz());
    }

    registerFactory<T>(token: string, factory: Factory<T>): void {
        this.services.set(token, factory());
    }

    get<T>(token: string) {
        const service = this.services.get(token);
        if (!service) throw new Error(`Service ${token} not registered`);
        return service;
    }
}
