import axios from "axios";
import { API } from "../../../../../consts.js";
import { loadFile } from "../../../../../helper/fileHelper.js";
import { isAllBlack } from "../../../../../helper/imageHelper.js";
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
import { ComfyUIService } from "../../../comfy/comfy-ui.service.js";
import { DiToken } from "../../../core/dependency-injector/service-token.js";
import { editPrompt } from "./prompts/edit-prompt.js";
import { editPromptNoMask } from "./prompts/edit-prompt-no-mask.js";
import { editFreeBlurWithMask } from "./prompts/edit-free-blur-with-mask.prompt.js";
import { editFreeBlurWithoutMask } from "./prompts/edit-free-blur-without-mask.prompt.js";
import { editStandardWithoutMask } from "./prompts/edit-standard-without-mask.prompt.js";
import { editStandardWithMask } from "./prompts/edit-standard-with-mask.prompt.js";

export class EditSolver {
    async run(order: Order) {
        try {
            console.log("Solving EDIT Order", order);
            const comfyService: ComfyUIService = diManager.get(DiToken.ComfyUI);

            if (order.status === OrderStatus.STAGE1) {
                console.log("EDIT ORDER IS RUNNING, CHECKING ITS STATUS");
                if (order?.comfyJobId?.length === 0) {
                    console.log("EDIT ORDER IS RUNNING BUT COMFY JOB IS NOT ASSIGNED");
                    declineJob(order.id, "Error: job not assigned");
                }
                const comfyOrderHistory = await comfyService.getHistory(
                    order.comfyJobId,
                );

                console.log("========================= the history", comfyOrderHistory);

                if (Object.keys(comfyOrderHistory).length === 0) {
                    console.log("Comfy lost the job history, reopen the job");
                    changeJobStatus(order.id, OrderStatus.OPEN);
                } else {
                    console.log(
                        "EDIT Comfy finished the job, extracting its output and finish the order",
                    );
                    const fileName = `${order.id}_output_image.jpg`;
                    await comfyService.downloadImageAuto(
                        comfyOrderHistory,
                        order.comfyJobId,
                        fileName,
                        "inpaint",
                    );
                    const maskFileName = `${order.id}_mask_image.jpg`;
                    await comfyService.downloadImageAuto(
                        comfyOrderHistory,
                        order.comfyJobId,
                        maskFileName,
                        "mask",
                    );

                    // set SAM = done in option

                    try {
                        const orderService: OrderService = diManager.get(DiToken.Order);
                        let options: any = JSON.parse(order.options);
                        if (options?.["sam"]) options["sam"] = "done";
                        await orderService.updateOrder(order.id, {
                            options: JSON.stringify(options),
                        });
                    } catch { }
                    // upload to s3
                    await s3V3UploadFile(fileName, "vui-ai-storage");
                    await s3V3UploadFile(maskFileName, "vui-ai-storage");
                    await changeJobStatus(order.id, OrderStatus.OFFER);
                }
                return;
            }

            // if order.status === stage1 => it's running
            // same operation from textToImageSolver
            // 1. Upload images to comfy and verify
            const inputFilename = `${order.id}_input_image.jpg`;
            const maskFilename = `${order.id}_mask_image.jpg`;
            const inputImage = loadFile(order.id, "input_image", "jpg");
            const maskImage = loadFile(order.id, "mask_image", "jpg");

            if (!inputImage || !maskImage) {
                declineJob(order.id, "Input image not found");
                throw new Error("Input image not found");
            }

            await comfyService.uploadImage(inputFilename, inputImage);
            await comfyService.uploadImage(maskFilename, maskImage);

            const isMaskBlack = await isAllBlack(maskImage);
            const orderService: OrderService = diManager.get(DiToken.Order);
            const prompt = await this.buildPrompt(
                order,
                inputFilename,
                maskFilename,
                isMaskBlack,
            );

            const response = await axios.post(API.ComfyUI.prompt, { prompt });
            const comfyJobId = response?.data?.prompt_id;
            if (comfyJobId?.length) {
                console.log("EDIT ORDER SENT TO COMFY SUCCESSFULLY");
                await orderService.updateOrder(order.id, {
                    status: OrderStatus.STAGE1,
                    comfyJobId: comfyJobId,
                });
            } else {
                console.log("EDIT ORDER DECLINED: COMFY DOES NOT GIVE JOB ID");
                declineJob(order.id, "Error: job not generated");
            }
        } catch (err: any) {
            throw new Error(err);
        }
    }

    async buildPrompt(
        order: Order,
        inputFilename: string,
        maskFileName: string,
        skipMask: boolean = false,
    ): Promise<any> {
        try {
            const orderService: OrderService = diManager.get(DiToken.Order);
            const { modelName, posPrompt, negPrompt } =
                await orderService.getOrderDatas(order);

            let prompt: any = {};
            if (order.type === OrderType.EDIT) {
                prompt = this.buildPromptEdit(
                    modelName,
                    posPrompt,
                    negPrompt,
                    inputFilename,
                    maskFileName,
                    skipMask,
                );
            } else if (order.type === OrderType.EDIT_FREE) {
                prompt = this.buildPromptEditStandard(
                    inputFilename,
                    maskFileName,
                    skipMask,
                );
            } else if (order.type === OrderType.EDIT_PREVIEW) {
                prompt = this.buildPromptEditPreview(
                    posPrompt,
                    negPrompt,
                    inputFilename,
                    maskFileName,
                    skipMask,
                );
            }
            return prompt;
        } catch (err: any) {
            throw new Error(err);
        }
    }

    // Premium
    buildPromptEdit(
        modelName: string,
        positivePrompt: string,
        negativePrompt: string,
        inputImageFileName: string,
        maskImageFileName: string,
        skipMask: boolean,
    ) {
        // Refer to ./edit-prompt.ts to know where to apply the settings;
        let prompt: any = skipMask ? editPromptNoMask : editPrompt;
        prompt["1225"].inputs.ckpt_name = modelName;
        prompt["1199"].inputs.text += positivePrompt;
        prompt["1200"].inputs.text += negativePrompt;
        prompt["1206"].inputs.image = inputImageFileName;
        if (skipMask === false) prompt["1283"].inputs.image = maskImageFileName;
        console.log("the built prompt", prompt);
        return prompt;
    }

    // Free - standard
    buildPromptEditStandard(
        inputImageFileName: string,
        maskImageFileName: string,
        skipMask: boolean,
    ) {
        // Refer to edit-standard-with/without-mask.prompt.ts to know where to apply the settings
        let prompt: any = skipMask
            ? editStandardWithoutMask
            : editStandardWithMask;
        if (skipMask) {
            //without mask
            prompt["19"].inputs.image = inputImageFileName;
        } else {
            // with mask
            prompt["22"].inputs.image = inputImageFileName;
            prompt["34"].inputs.image = maskImageFileName;
        }
        return prompt;
    }

    // Preview - edit then blur it
    buildPromptEditPreview(
        positivePrompt: string,
        negativePrompt: string,
        inputImageFileName: string,
        maskImageFileName: string,
        skipMask: boolean,
    ) {
        // Refer to ./edit-free-blur... to know where to aply the settings
        let prompt: any = skipMask
            ? editFreeBlurWithoutMask
            : editFreeBlurWithMask;
        prompt["34"].inputs.text += positivePrompt;
        prompt["5"].inputs.text += negativePrompt;
        prompt["42"].inputs.image = inputImageFileName;
        if (skipMask === false) prompt["47"].inputs.image = maskImageFileName;

        return prompt;
    }
}
