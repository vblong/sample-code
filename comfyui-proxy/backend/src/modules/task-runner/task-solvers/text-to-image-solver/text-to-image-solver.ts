import axios from "axios";
import {
    Order,
    OrderStatus,
} from "../../../../../modules/orders/orders.model.js";
import { getAllModels } from "../../../../../services/sdmodel_service.js";
import { API } from "../../../../../consts.js";
import {
    changeJobStatus,
    declineJob,
} from "../../../../../helper/order-helper.js";
import { OrderService } from "../../../../../modules/orders/orders.service.js";
import { diManager } from "../../../../../main.js";
import { DiToken } from "../../../core/dependency-injector/service-token.js";
import { ComfyUIService } from "../../../comfy/comfy-ui.service.js";
import { s3V3UploadFile } from "../../../../../helper/s3.js";

export class TextToImageSolver {
    async run(order: Order) {
        try {
            const comfyService: ComfyUIService = diManager.get(DiToken.ComfyUI);
            //  it's running
            if (order.status === OrderStatus.STAGE1) {
                console.log("TXT2IMG ORDER IS RUNNING, CHECKING ITS STATUS");
                if (order.comfyJobId?.length === 0) {
                    console.log("TXT2IMG ORDER IS RUNNING BUT COMFY JOB IS NOT ASSIGNED");
                    declineJob(order.id, "Error: job not assigned");
                    return;
                }
                const comfyOrderHistory = await comfyService.getHistory(
                    order.comfyJobId,
                );
                if (Object.keys(comfyOrderHistory).length === 0) {
                    console.log("Comfy lost the job history, reopen the job");
                    changeJobStatus(order.id, OrderStatus.OPEN);
                } else {
                    console.log(
                        "TXT2IMG Comfy finished the job, extracting its output and finish the order",
                    );
                    const fileName = `${order.id}_output_image.jpg`;
                    await comfyService.downloadImage(
                        comfyOrderHistory,
                        order.comfyJobId,
                        fileName,
                        "7", // the id is in the prompt, node save image
                    );
                    // upload to s3
                    await s3V3UploadFile(fileName, "vui-ai-storage");
                    await changeJobStatus(order.id, OrderStatus.OFFER);
                }
                return;
            }

            const orderService: OrderService = diManager.get(DiToken.Order);
            const allAIModels = await getAllModels();
            const prompt = this.buildPrompt(order, allAIModels);
            const response = await axios.post(API.ComfyUI.prompt, { prompt });
            const comfyJobId = response?.data?.prompt_id;
            if (comfyJobId?.length) {
                console.log("TXT2IMG ORDER SENT TO COMFY SUCCESSFULLY");
                await orderService.updateOrder(order.id, {
                    status: OrderStatus.STAGE1,
                    comfyJobId: comfyJobId,
                });
            } else {
                console.log("TXT2IMG ORDER DECLINED: COMFY DOES NOT GIVE JOB ID");
                declineJob(order.id, "Error: job not generated");
            }
        } catch (err: any) {
            throw new Error(err);
        }
    }

    buildPrompt(order: Order, aiModels: any) {
        const options = JSON.parse(order?.options);

        // Build model name
        const modelId = options["model"] ?? -1;
        let modelName = "";
        let aiModel;
        if (modelId) aiModel = aiModels.find((e: any) => e.id === modelId) ?? null;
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

        return this.applySettings(modelName, posPrompt, negPrompt);
    }

    applySettings(
        modelName: string,
        positivePrompt: string,
        negativePrompt: string,
        width: number = 1024,
        height: number = 1024,
    ) {
        return {
            "1": {
                inputs: {
                    ckpt_name: modelName,
                },
                class_type: "CheckpointLoaderSimple",
                _meta: {
                    title: "Load Checkpoint",
                },
            },
            "2": {
                inputs: {
                    text: positivePrompt,
                    clip: ["1", 1],
                },
                class_type: "CLIPTextEncode",
                _meta: {
                    title: "CLIP Text Encode (Prompt)",
                },
            },
            "3": {
                inputs: {
                    text: negativePrompt,
                    clip: ["1", 1],
                },
                class_type: "CLIPTextEncode",
                _meta: {
                    title: "CLIP Text Encode (Prompt)",
                },
            },
            "4": {
                inputs: {
                    width: width,
                    height: height,
                    batch_size: 1,
                },
                class_type: "EmptyLatentImage",
                _meta: {
                    title: "Empty Latent Image",
                },
            },
            "5": {
                inputs: {
                    seed: ["9", 0],
                    steps: 20,
                    cfg: 8,
                    sampler_name: "euler",
                    scheduler: "simple",
                    denoise: 1,
                    model: ["1", 0],
                    positive: ["2", 0],
                    negative: ["3", 0],
                    latent_image: ["4", 0],
                },
                class_type: "KSampler",
                _meta: {
                    title: "KSampler",
                },
            },
            "6": {
                inputs: {
                    samples: ["5", 0],
                    vae: ["1", 2],
                },
                class_type: "VAEDecode",
                _meta: {
                    title: "VAE Decode",
                },
            },
            "7": {
                inputs: {
                    filename_prefix: "ComfyUI",
                    images: ["6", 0],
                },
                class_type: "SaveImage",
                _meta: {
                    title: "Save Image",
                },
            },
            "9": {
                inputs: {
                    seed: -1,
                },
                class_type: "Seed (rgthree)",
                _meta: {
                    title: "Seed (rgthree)",
                },
            },
        };
    }

    // START ===== UNFINISHED R&D
    // applySetting(setting: PromptSettingEntry, value: any, workflow: any) {
    //     const settingKeys = setting.key.split("."); // e.g ['1', 'inputs', 'ckpt_name']
    //     workflow = this.injectValues(workflow, settingKeys, value);
    //     return workflow;
    // }

    // injectValues(object: any, keys: string[], value: any) {
    //     if (object === undefined || object === null) return object;
    //     if (!keys) return object;
    //     if (keys.length === 0) return object;
    //     const firstKey = keys[0];
    //     if (!firstKey) return object;
    //     if (object[firstKey] && keys.length > 1) {
    //         object[firstKey] = this.injectValues(
    //             object[firstKey],
    //             keys.splice(1),
    //             value,
    //         );
    //     } else {
    //         object[firstKey] = value;
    //     }
    //     return object;
    // }

    // END ===== UNFINISHED R&D
}
