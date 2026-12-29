import axios from "axios";
import { API } from "../../../../../consts.js";
import { loadFile } from "../../../../../helper/fileHelper.js";
import {
    changeJobStatus,
    declineJob,
} from "../../../../../helper/order-helper.js";
import { s3V3UploadFile } from "../../../../../helper/s3.js";
import { diManager } from "../../../../../main.js";
import {
    Order,
    OrderStatus,
    OrderType,
} from "../../../../../modules/orders/orders.model.js";
import { OrderService } from "../../../../../modules/orders/orders.service.js";
import {
    ComfyJobStatus,
    ComfyUIService,
} from "../../../comfy/comfy-ui.service.js";
import { DiToken } from "../../../core/dependency-injector/service-token.js";
import { videoEditStandardPrompt } from "./prompts/video-edit-standard-api.js";
import { videoEditPremiumPrompt } from "./prompts/video-edit-premium-api.js";

export class ImageToVideoSolver {
    async run(order: Order) {
        try {
            if (order.status === OrderStatus.OPEN) {
                this.processWaitingOrder(order);
            } else {
                this.processRunningOrder(order);
            }
        } catch (err: any) {
            throw new Error(err);
        }
    }

    async processWaitingOrder(order: Order) {
        console.log("EDIT VIDEO ORDER IS WAITING, PROCESS IT");
        try {
            const comfyService: ComfyUIService = diManager.get(DiToken.ComfyUI);
            const inputFilename = `${order.id}_input_image.jpg`;
            const inputImage = loadFile(order.id, `input_image`, "jpg");
            if (!inputImage?.length) {
                declineJob(order.id, "Image not uploaded or deleted");
                throw new Error("Image not found");
            }

            const orderService: OrderService = diManager.get(DiToken.Order);
            const prompt = await this.buildPrompt(order, inputFilename);

            await comfyService.uploadImage(inputFilename, inputImage);

            const response = await axios.post(API.ComfyUI.prompt, { prompt });
            const comfyJobId = response?.data?.prompt_id;
            if (comfyJobId?.length) {
                console.log("EDIT VIDEO SENT TO COMFY SUCCESSFULLY");
                await orderService.updateOrder(order.id, {
                    status: OrderStatus.STAGE1,
                    comfyJobId,
                });
            } else {
                console.log(
                    "EDIT VIDEO ORDER DECLINED: COMFY DOES NOT GIVE JOB ID",
                );
                declineJob(order.id, "Error: job not generated");
                changeJobStatus(order.id, OrderStatus.DECLINE);
            }
        } catch (err: any) {
            throw new Error(err);
        }
    }

    async processRunningOrder(order: Order) {
        try {
            console.log("EDIT VIDEO IS RUNNING, CHECKING ITS STATUS");
            const comfyService: ComfyUIService = diManager.get(DiToken.ComfyUI);
            if (order?.comfyJobId?.length === 0) {
                console.log(
                    "EDIT VIDEO IS RUNNING BUT COMFY JOB IS NOT ASSIGNED",
                );
                declineJob(order.id, "Error: job not assigned");
                changeJobStatus(order.id, OrderStatus.DECLINE);
            }
            const comfyOrderStatus = await comfyService.jobStatus(order.comfyJobId);
            if (comfyOrderStatus === ComfyJobStatus.ERROR) {
                declineJob(order.id, "Job failed");
                changeJobStatus(order.id, OrderStatus.DECLINE);
                return;
            }

            const comfyOrderHistory = await comfyService.getHistory(order.comfyJobId);
            if (Object.keys(comfyOrderHistory).length === 0) {
                console.log("Comfy lost the job histroy, reopen the job");
                changeJobStatus(order.id, OrderStatus.OPEN);
            } else {
                console.log(
                    "EDIT VIDEO Comfy finished the job, extracting its output and finish the order",
                );
                const fileName = `${order.id}_output_video.mp4`;
                console.log("lets download thjis one", comfyOrderHistory);
                await comfyService.downloadVideoAuto(
                    comfyOrderHistory,
                    order.comfyJobId,
                    fileName,
                    "i2v",
                );

                // upload to s3
                await s3V3UploadFile(fileName, "vui-ai-storage");
                await changeJobStatus(order.id, OrderStatus.OFFER);
            }
        } catch (err: any) {
            throw new Error(err);
        }
    }

    async buildPrompt(order: Order, filename: string) {
        try {
            let prompt;
            const optionsParsed = JSON.parse(order.options);

            if (order.type === OrderType.EDIT_VIDEO_FREE) {
                prompt = videoEditStandardPrompt;
                prompt["310"].inputs.image = filename;
                prompt["347"].inputs.select =
                    (optionsParsed?.highQuality ?? false) === true ? 2 : 1;
            } else {
                prompt = videoEditPremiumPrompt;
                prompt["96"].inputs.index =
                    optionsParsed?.mode?.toLowerCase() === "premium" ? 1 : 0;
                prompt["27"].inputs.image = filename;
                prompt["61"].inputs.select =
                    (optionsParsed?.highQuality ?? false) === true ? 2 : 1;
            }

            return prompt;
        } catch (err: any) {
            throw new Error(err);
        }
    }
}
