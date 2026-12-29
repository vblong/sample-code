import { COMFYUI_URL } from "../../../../consts.js";
import { diManager } from "../../../../main.js";
import { ComfyUIWebSocketService } from "../../comfy/comfy-ui-socket.service.js";
import schedule from "node-schedule";
import { DiToken } from "../dependency-injector/service-token.js";
import { OrderService } from "../../../../modules/orders/orders.service.js";

export const comfyUIWebSocketFactory = new ComfyUIWebSocketService({
    wsUrl: `${COMFYUI_URL}/ws?clientId=${process.env.COMFY_CLIENT_ID}`,
    persistIntervalMs: 5000,
    onProgress: async (promptId, progress) => {
        console.log("yes something is here lets update it", promptId);
        console.log(progress);
        const orderService: OrderService = diManager.get(DiToken.Order);
        await orderService.updateProgress(promptId, progress);
    },
});

export function setupComfyWebSocketScheduler() {
    // Checking open jobs & do job
    // Schedule a job to run every 5 seconds
    const job = schedule.scheduleJob("*/5 * * * * *", async () => {
        console.log("Checking comfy status...");
        const comfyService = diManager.get(DiToken.ComfyUI);
        const comfyWebSocketService: ComfyUIWebSocketService = diManager.get(
            DiToken.ComfyUISocket,
        );
        const queue = await comfyService.getQueue();
        if (queue?.queue_running?.length) {
            comfyWebSocketService.start();
        } else {
            comfyWebSocketService.stop();
        }
    });

    return job;
}

export async function checkComfyProgress() {
    try {
        console.log("Checking comfy status...");
        const comfyService = diManager.get(DiToken.ComfyUI);
        const comfyWebSocketService: ComfyUIWebSocketService = diManager.get(
            DiToken.ComfyUISocket,
        );
        const queue = await comfyService.getQueue();
        if (queue?.queue_running?.length) {
            comfyWebSocketService.start();
        } else {
            comfyWebSocketService.stop();
        }
    } catch { }
}
