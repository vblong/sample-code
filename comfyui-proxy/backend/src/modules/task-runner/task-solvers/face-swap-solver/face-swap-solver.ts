import axios from "axios";
import { loadFile } from "../../../../../helper/fileHelper.js";
import {
    changeJobStatus,
    declineJob,
} from "../../../../../helper/order-helper.js";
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
import { faceSwapFreePrompt } from "./prompts/face-swap-free.prompt.js";
import { API } from "../../../../../consts.js";
import { s3V3UploadFile } from "../../../../../helper/s3.js";
import { faceSwapPremiumPrompt } from "./prompts/face-swap-premium.prompt.js";

export type InputFaceFiles = {
    filename: string;
    image: string;
};

export class FaceSwapSolver {
    async run(order: Order) {
        try {
            console.log("Solving FACE SWAP Order", order);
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
        console.log("FACE SWAP ORDER IS WAITING, PROCESS IT");
        try {
            const comfyService: ComfyUIService = diManager.get(DiToken.ComfyUI);
            const inputFiles: InputFaceFiles[] = [];
            [1, 2, 3, 4, 5].forEach((val: number) => {
                const inputFilename = `${order.id}_face_image_${val}.jpg`;
                const inputImage = loadFile(order.id, `face_image_${val}`, "jpg");
                if (inputImage) {
                    inputFiles.push({
                        filename: inputFilename,
                        image: inputImage,
                    });
                }
            });

            if (inputFiles.length === 0) {
                declineJob(order.id, "Face image not uploaded or deleted");
                throw new Error("Face image not found");
            }

            console.log(`${inputFiles.length} face images found`);

            for (const files of inputFiles) {
                if (files.image)
                    await comfyService.uploadImage(files.filename, files.image);
            }

            const orderService: OrderService = diManager.get(DiToken.Order);
            const prompt = await this.buildPrompt(order, inputFiles);

            const response = await axios.post(API.ComfyUI.prompt, { prompt });
            const comfyJobId = response?.data?.prompt_id;
            if (comfyJobId?.length) {
                console.log("FACE SWAP ORDER SENT TO COMFY SUCCESSFULLY");
                await orderService.updateOrder(order.id, {
                    status: OrderStatus.STAGE1,
                    comfyJobId: comfyJobId,
                });
            } else {
                console.log("FACE SWAP ORDER DECLINED: COMFY DOES NOT GIVE JOB ID");
                declineJob(order.id, "Error: job not generated");
                changeJobStatus(order.id, OrderStatus.DECLINE);
            }
        } catch (err: any) {
            throw new Error(err);
        }
    }

    async processRunningOrder(order: Order) {
        console.log("FACE SWAP ORDER IS RUNNING, CHECKING ITS STATUS");
        try {
            const comfyService: ComfyUIService = diManager.get(DiToken.ComfyUI);
            if (order?.comfyJobId?.length === 0) {
                console.log("FACE SWAP ORDER IS RUNNING BUT COMFY JOB IS NOT ASSIGNED");
                declineJob(order.id, "Error: job not assigned");
                changeJobStatus(order.id, OrderStatus.DECLINE);
                return;
            }
            const comfyOrderStatus = await comfyService.jobStatus(order.comfyJobId);
            if (comfyOrderStatus === ComfyJobStatus.ERROR) {
                declineJob(order.id, "Job failed");
                changeJobStatus(order.id, OrderStatus.DECLINE);
                return;
            }
            const comfyOrderHistory = await comfyService.getHistory(order.comfyJobId);

            if (Object.keys(comfyOrderHistory).length === 0) {
                console.log("Comfy lost the job history, reopen the job");
                changeJobStatus(order.id, OrderStatus.OPEN);
            } else {
                console.log(
                    "FACE SWAP Comfy finished the job, extracting its output and finish the order",
                );
                const fileName = `${order.id}_output_image.jpg`;
                await comfyService.downloadImageAuto(
                    comfyOrderHistory,
                    order.comfyJobId,
                    fileName,
                    "face_swap",
                );

                // upload to s3
                await s3V3UploadFile(fileName, "vui-ai-storage");
                await changeJobStatus(order.id, OrderStatus.OFFER);
            }
        } catch (err: any) {
            throw new Error(err);
        }
    }

    async buildPrompt(order: Order, inputFiles: InputFaceFiles[]) {
        try {
            if (order.type === OrderType.FACESWAP_TEXT_PREMIUM)
                return await this.buildPromptFaceSwapPremium(order, inputFiles);
            else return await this.buildPromptFaceSwapFree(order, inputFiles);
        } catch (err: any) {
            throw new Error(err);
        }
    }

    async buildPromptFaceSwapFree(order: Order, inputFiles: InputFaceFiles[]) {
        try {
            let prompt: any = faceSwapFreePrompt;
            for (let i = 0; i < inputFiles.length; i++) {
                prompt[`${i + 1}`].inputs.image = inputFiles[i]?.filename;
            }

            for (let i = inputFiles.length; i < 5; i++) {
                delete prompt["16"].inputs[`images.image${i}`];
            }

            return prompt;
        } catch (err: any) {
            throw new Error(err);
        }
    }

    async buildPromptFaceSwapPremium(order: Order, inputFiles: InputFaceFiles[]) {
        try {
            const orderService: OrderService = diManager.get(DiToken.Order);
            const { modelName, posPrompt, negPrompt } =
                await orderService.getOrderDatas(order);

            let prompt: any = faceSwapPremiumPrompt;
            for (let i = 0; i < inputFiles.length; i++) {
                prompt[`${i + 1}`].inputs.image = inputFiles[i]?.filename;
            }

            for (let i = inputFiles.length; i < 5; i++) {
                delete prompt["16"].inputs[`images.image${i}`];
            }

            prompt["61"].inputs.ckpt_name = modelName;
            prompt["65"].inputs.String = posPrompt;
            prompt["37"].inputs.String = negPrompt;

            return prompt;
        } catch (err: any) {
            throw new Error(err);
        }
    }
}
